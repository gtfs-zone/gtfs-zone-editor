# GTFS.zone

[![CI](https://img.shields.io/github/actions/workflow/status/gtfs-zone/gtfs-zone-editor/check.yml?branch=main&label=CI)](https://github.com/gtfs-zone/gtfs-zone-editor/actions/workflows/check.yml?query=branch%3Amain) [![License: AGPL-3.0-or-later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue)](LICENSE.txt) [![edit.gtfs.zone](https://img.shields.io/website?url=https%3A%2F%2Fedit.gtfs.zone&label=edit.gtfs.zone)](https://edit.gtfs.zone)

A browser-based editor for GTFS (General Transit Feed Specification) transit
data, inspired by geojson.io. Load a feed from a ZIP or a URL, view it on a map,
edit it, and export it again. There is no login and no backend: all data stays
in the browser, in IndexedDB.

Live: [edit.gtfs.zone](https://edit.gtfs.zone)

## Screenshots

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/01-home-overview.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/01-home-overview.webp" alt="The MBTA network on the map.">
</picture>

The MBTA network on the map.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/03-search-typing.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/03-search-typing.webp" alt="Search across stops and routes.">
</picture>

Search across stops and routes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/05-route-red.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/05-route-red.webp" alt="A route page with its services and stop diagram.">
</picture>

A route page with its services and stop diagram.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/10-stop-station.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/10-stop-station.webp" alt="A station, with its pathways and nodes on the map.">
</picture>

A station, with its pathways and nodes on the map.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/12-stop-inline-edit.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/12-stop-inline-edit.webp" alt="Editing a stop field in place.">
</picture>

Editing a stop field in place.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/15-pathway.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/15-pathway.webp" alt="A pathway between station nodes.">
</picture>

A pathway between station nodes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/18-timetable-dense.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/18-timetable-dense.webp" alt="A timetable with a trip every 10 minutes.">
</picture>

A timetable with a trip every 10 minutes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/19-timetable-cr.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/19-timetable-cr.webp" alt="A commuter rail timetable.">
</picture>

A commuter rail timetable.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/26-service-page.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/26-service-page.webp" alt="A service calendar with its weekly pattern and exceptions.">
</picture>

A service calendar with its weekly pattern and exceptions.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/27-fares.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/27-fares.webp" alt="Fares v2 tables.">
</picture>

Fares v2 tables.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/31-feed-issues.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/31-feed-issues.webp" alt="Feed issues found on load.">
</picture>

Feed issues found on load.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/32-history.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/32-history.webp" alt="Edit history, with undo and redo.">
</picture>

Edit history, with undo and redo.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://data.gtfs.zone/screenshots/edit/latest/dark/39-zone-page.webp">
  <img src="https://data.gtfs.zone/screenshots/edit/latest/light/39-zone-page.webp" alt="An on-demand zone.">
</picture>

An on-demand zone.

<img src="https://data.gtfs.zone/screenshots/edit/latest/mobile/43-mobile-route.webp" alt="A route page on a phone." width="390">

A route page on a phone.

Map data OpenStreetMap contributors. Transit data MBTA.

## Quick start

```bash
pnpm install
pnpm dev      # dev server on http://localhost:8080
pnpm build    # production build into dist/
```

## Stack

- TypeScript
- MapLibre GL
- Vite
- Tailwind CSS v4 + DaisyUI 5
- IndexedDB (via `idb`)
- Zod
- [gtfs-zone-web-common](https://github.com/gtfs-zone/gtfs-zone-web-common), the UI, map and
  GTFS modules shared with the other gtfs.zone apps

## GTFS support

Not every GTFS Schedule file has a dedicated view. See
[docs/gtfs-implementation-status.md](docs/gtfs-implementation-status.md) for
which files have their own editor and which are only in the table viewer.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bugs and feature requests go to the
[issue tracker](https://github.com/gtfs-zone/gtfs-zone-editor/issues).

## Security

See [SECURITY.md](SECURITY.md) for how to report a vulnerability.

## License

GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`), see
[LICENSE.txt](LICENSE.txt). Per-file licensing is declared in
[REUSE.toml](REUSE.toml), with the license texts in [LICENSES/](LICENSES/).

### Third-party content

`src/assets/gtfs-spec/` is derived from the
[GTFS Schedule reference](https://github.com/google/transit), Copyright Google
Inc. and contributors (maintained by MobilityData), licensed under the
[Apache License 2.0](LICENSES/Apache-2.0.txt).

## Links

- [GTFS Schedule reference](https://gtfs.org/documentation/schedule/reference/)
- [Issue tracker](https://github.com/gtfs-zone/gtfs-zone-editor/issues)
