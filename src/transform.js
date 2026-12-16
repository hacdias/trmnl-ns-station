const strings = {
  en: {
    unknown: 'Unknown',
    noData: 'No data. Check the API key and the station.',
    noDirectTrains: 'No direct trains found.',
    directTo: 'Direct to',
    directFrom: 'Direct from',
  },
  nl: {
    unknown: 'Onbekend',
    noData: 'Geen gegevens. Controleer de API-sleutel en het station.',
    noDirectTrains: 'Geen directe treinen gevonden.',
    directTo: 'Direct naar',
    directFrom: 'Direct van',
  },
}

// Time as "HH:MM" — the ISO string already carries the local offset, so slicing
// the time portion avoids any timezone arithmetic.
function clockTime(dateTime) {
  return (dateTime || '').slice(11, 16)
}

// Delay in whole minutes (actual - planned).
function delayMinutes(planned, actual) {
  if (!planned || !actual) return 0
  return Math.round((Date.parse(actual) - Date.parse(planned)) / 60000)
}

function delayText(minutes) {
  return minutes > 0 ? `+${minutes}m` : ''
}

// Trips only carries full station names. Shorten "Centraal" the way NS does in its own
// medium names ("Utrecht C."), so times and delays still fit on one line.
function shortStationName(name) {
  return (name || '').replace(/ Centraal$/, ' C.')
}

// Extra and international trains have no line number.
function productFields(product, t) {
  return {
    line: product.lineNumber || product.categoryCode || '',
    type: product.longCategoryName || product.shortCategoryName || t.unknown,
    operator: product.operatorCode || '',
  }
}

// One row of the regular departures or arrivals board.
function boardService(d, t) {
  const delay = delayMinutes(d.plannedDateTime, d.actualDateTime)

  // Route stations joined into a "via ..." line. Arrivals carry no routeStations.
  const via = (d.routeStations || [])
    .slice(0, 4)
    .map((s) => (s.mediumName || '').replace(/\./g, ''))
    .filter(Boolean)
    .join(', ')

  return {
    time: clockTime(d.actualDateTime || d.plannedDateTime),
    delay_text: d.cancelled ? '' : delayText(delay),
    cancelled: !!d.cancelled,
    // Destination for departures, origin for arrivals.
    place: d.direction || d.origin || '',
    subtitle: via ? `via ${via}` : '',
    track: d.actualTrack || d.plannedTrack || '',
    ...productFields(d.product || {}, t),
  }
}

// Trips responses (travel advice). One polling URL arrives as-is; several arrive as
// IDX_0, IDX_1, ... in polling URL order.
function travelAdvices(input) {
  if (Array.isArray(input.trips)) return [input]
  return Object.keys(input)
    .filter((key) => /^IDX_\d+$/.test(key))
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))
    .map((key) => input[key])
    .filter((advice) => advice && Array.isArray(advice.trips))
}

// Direct trains between the board station and the filter stations. On the departures
// board the filter stations are destinations, on the arrivals board they are origins.
// A train that serves several filter stations becomes one row listing each station it
// reaches.
function directTrains(advices, isArrivals, t) {
  const trains = new Map()

  for (const advice of advices) {
    for (const trip of advice.trips) {
      if (trip.transfers !== 0 || !Array.isArray(trip.legs) || trip.legs.length === 0) {
        continue
      }
      const leg = trip.legs[0]
      const stops = leg.stops || []
      const firstStop = stops.length > 0 ? stops[0] : {}
      const lastStop = stops.length > 0 ? stops[stops.length - 1] : {}

      // The board station is where the leg starts (departures) or ends (arrivals);
      // the filter station is the other end.
      const board = (isArrivals ? leg.destination : leg.origin) || {}
      const filter = (isArrivals ? leg.origin : leg.destination) || {}
      const boardStop = isArrivals ? lastStop : firstStop
      const filterStop = isArrivals ? firstStop : lastStop

      const product = leg.product || {}
      const key = `${product.number || leg.name || ''}|${board.plannedDateTime || ''}`
      if (!trains.has(key)) {
        trains.set(key, { leg, board, cancelled: false, stations: [] })
      }
      const train = trains.get(key)

      // The whole train is cancelled when it does not run or does not call at the board
      // station.
      if (leg.cancelled || boardStop.cancelled) {
        train.cancelled = true
      }

      // A filter station counts as reached unless its own stop is cancelled or the trip
      // is cancelled. Cancellations elsewhere on the route do not matter.
      const reached = !(trip.status === 'CANCELLED' || filterStop.cancelled)

      train.stations.push({
        name: shortStationName(filter.name),
        fullName: filter.name || '',
        planned: filter.plannedDateTime || '',
        time: clockTime(filter.actualDateTime || filter.plannedDateTime),
        delay: delayMinutes(filter.plannedDateTime, filter.actualDateTime),
        reached,
      })
    }
  }

  const services = []
  for (const train of trains.values()) {
    const { leg, board } = train
    const reached = train.stations.filter((s) => s.reached)
    const cancelled = train.cancelled || reached.length === 0
    // Route order: filter stations sorted by their planned time.
    const listed = (cancelled ? train.stations : reached).sort(
      (a, b) => Date.parse(a.planned) - Date.parse(b.planned),
    )

    services.push({
      planned: board.plannedDateTime || '',
      service: {
        time: clockTime(board.actualDateTime || board.plannedDateTime),
        delay_text: cancelled
          ? ''
          : delayText(delayMinutes(board.plannedDateTime, board.actualDateTime)),
        cancelled: cancelled,
        // Departures: the train's last station, like on the regular board. Arrivals: Trips
        // does not say where the train started, so show the first filter station it serves.
        place: isArrivals ? (listed[0] || {}).fullName || '' : leg.direction || '',
        subtitle: listed
          .map((s) =>
            [s.name, s.time, cancelled ? '' : delayText(s.delay)].filter(Boolean).join(' '),
          )
          .join(' · '),
        track: board.actualTrack || board.plannedTrack || '',
        ...productFields(leg.product || {}, t),
      },
    })
  }

  return services
    .sort((a, b) => Date.parse(a.planned) - Date.parse(b.planned))
    .map((s) => s.service)
}

// Footer text naming the filter stations, in polling URL order.
function filterLabel(advices, isArrivals, t) {
  const names = []
  for (const advice of advices) {
    const trip = advice.trips.find((tr) => Array.isArray(tr.legs) && tr.legs.length > 0)
    if (!trip) continue
    const legs = trip.legs
    const end = isArrivals ? legs[0].origin : legs[legs.length - 1].destination
    const name = shortStationName((end || {}).name)
    if (name && !names.includes(name)) names.push(name)
  }
  if (names.length === 0) return ''
  return `${isArrivals ? t.directFrom : t.directTo} ${names.join(', ')}`
}

function transform(input) {
  const payload = input.payload || {}

  const settings = input.trmnl?.plugin_settings?.custom_fields_values || {}
  const lang = settings.language || 'en'
  const t = strings[lang] || strings.en

  // Filtered board: one Trips response per filter station.
  const advices = travelAdvices(input)
  if (advices.length > 0) {
    const isArrivals = settings.mode === 'arrivals'
    const services = directTrains(advices, isArrivals, t)
    return {
      services: services,
      mode: isArrivals ? 'arrivals' : 'departures',
      language: lang,
      filter_label: filterLabel(advices, isArrivals, t),
      disruptions: 0,
      status: services.length > 0 ? '' : t.noDirectTrains,
    }
  }

  // Regular board: the response has either `departures` or `arrivals` depending on the
  // polled URL.
  const isArrivals = Array.isArray(payload.arrivals)
  const list = payload.arrivals || payload.departures || []
  const hasPayload =
    Array.isArray(payload.departures) || Array.isArray(payload.arrivals)

  const services = list.map((d) => boardService(d, t))

  // When the response isn't a valid departures/arrivals payload (e.g. a wrong API key
  // or station on first setup), surface a hint instead of a bare empty board.
  let status = ''
  if (!hasPayload) {
    status = input?.message ? String(input.message) : t.noData
  }

  return {
    services: services,
    mode: isArrivals ? 'arrivals' : 'departures',
    language: lang,
    disruptions: input.meta?.numberOfDisruptions ?? 0,
    status: status,
  }
}
