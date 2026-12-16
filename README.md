# TRMNL NS Station Plugin

A [TRMNL](https://trmnl.com/) plugin which allows you to see the coming Departures or Arrivals at a certain train station in the Netherlands.

![NS Station Departures from Amersfoort Centraal](./screenshot.png)

## Filter Stations

Optionally, pick up to four filter stations to only show **direct** trains. In the plugin settings on TRMNL, choose your station and the board type as usual, then select stations in **Filter Stations** (hold ⌘ or Ctrl to select more than one). To go back to the regular board, select only **No filter**.

- On the departures board, the filter stations are destinations. Each row shows the train's final destination, with the arrival time and delay at each filter station it serves underneath.
- On the arrivals board, the filter stations are origins. Each row shows the arrival time at your station, with the departure time and delay at each filter station it serves underneath.

The footer lists the active filter stations. Stations are matched exactly: Amsterdam Centraal does not include trains that only stop at Amsterdam Zuid.

The filtered board uses the Trips endpoint of the NS Reisinformatie API, one request per filter station, so it only lists the direct trains NS would advise for that journey. Without filter stations, the plugin shows the regular departures or arrivals board.

## Development

You can run this plugin locally for development by copying `.env.example` into `.env` and filling the required environment variables. Then, run:

```
./bin/trmnlp serve
```

## Contributing

Feel free to open an issue or a pull request.

## License

[CC-BY 4.0](LICENSE) © [Henrique Dias](https://hacdias.com)
