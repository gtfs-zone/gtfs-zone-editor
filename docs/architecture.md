# Architecture

How the editor is put together, and the invariants that keep it correct.
`AGENTS.md` links here for each rule.

## Module groups

All modules live in `src/modules/` and are instantiated and wired together by
`GTFSEditor` in `src/index.ts`, via constructor injection and callbacks (no DI
framework). Circular references are resolved post-construction by passing
references explicitly.

| Group      | Modules                                                                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Feed       | `src/feed/`: `editor-feed.ts` (main-thread client), `feed-worker-api.ts` (store worker, patch log), `feed-loader.ts`, `patch-build.ts`, `patch-apply.ts`, `route-refs.ts` |
| Data       | `gtfs-validator.ts`, `zone-store.ts`                                                                                                                                      |
| Map        | `map-controller.ts`, `route-renderer.ts`, `layer-manager.ts`, `interaction-handler.ts`                                                                                    |
| Editor     | `editor.ts` (Files table viewer, Clusterize grid), `ui.ts` (file list / editor / preview state machine), `history-controller.ts` (Changes panel UI)                       |
| Navigation | `page-state-manager.ts`, `breadcrumbs.ts`, `objects-navigation.ts`, `page-content-renderer.ts`                                                                            |
| Views      | `schedule-controller.ts`, `service-days-controller.ts`, `stop-view-controller.ts`, `timetable-*.ts`                                                                       |
| UI         | `navbar-action-list.ts`, `shortcut-list.ts`, `help-pages.ts`, `tab-lock.ts`                                                                                               |

## State model

There is no centralized state management (no Redux/Zustand). State is distributed:

- **Feed worker** (`EditorFeed`): the feed's columnar store and patch log;
  the base is an OPFS file, the log and its state live in IndexedDB
- **`PageStateManager`**: URL hash-based navigation state
- **Module-level state**: each controller owns its own state
- **DOM state**: tab selection, active view

## Patch system

Every user edit is a patch: build ops with `insertOp` / `updateOp` /
`deleteOp` from `src/feed/patch-build.ts` and send them with
`EditorFeed.apply` (or `edit` for a built patch). The worker applies the patch
to the store and logs it before the call resolves; nothing writes rows any
other way. Non-table entries (passthrough files, `locations.geojson`) are
patched whole with `EditorFeed.editFile`, or as `files` on `apply` to batch
them with row ops.

## Frozen rows

Mirror rows (`EditorFeed.table`, `byKey`) are frozen when they reach the
mirror, and a change replaces the row object instead of mutating it. A row
held across an edit keeps its old values; writing to one throws. Copy a row
(or the array) before handing it to anything that mutates it. Rows read from
the worker (`find`, `where`, `byKeys`, `read`) are copies already.

Values are strings, exactly as in the file; parse numbers where they are
used. An absent value is `''`, so test with `||`, not `??`.

## Networks

GTFS allows two mutually exclusive on-disk forms, `routes.network_id` or the
two network files. In the store it is always the two tables, `networks` +
`route_networks`: import synthesizes them from `routes.network_id` when that is
the form the feed used, then clears `routes.network_id`, and nothing reads it
afterwards. Which
form the feed arrived in is remembered as `networksMode` in the feed state
and decides the export form, unless a network has gained a name (which forces
the files form). Never write `routes.network_id` outside export, with one
exception: when the feed also has the network files, Check's
`route_networks_specified_in_more_than_one_file` fixes clear it (after moving
it into `route_networks`, or on its own), since import left it in place.

## Import and export

A feed imported and exported with no edits comes back with the same tables,
columns and rows (row order aside) and its other entries byte for byte. Import
trims values; export leaves out tables with no rows, writes the networks
form described above, and adds an empty `routes.route_short_name` column when
the feed has none (Google requires it). `tests/round-trip.test.ts` holds this
over every feed in `fixtures/`.

## Reference file

Import saves the feed's first base file and records its name as both
`baseName` and `referenceName` in the feed state. `referenceName` is the diff
reference ([ADR 0001](adr/0001-diff-mode.md)) and never changes: compaction
moves `baseName` to a new file but keeps the reference file, and the base file
sweep keeps every file a stored feed names as base or reference (`feedFiles`
in `src/feed/feed-log.ts`). Deleting the feed, evicting it as unedited, or
Settings -> Reset deletes the reference with the base.
`tests/reference-file.test.ts` holds this.

## Diff reference store

While diff mode is on, the feed worker holds the reference file as a second
store next to the live one: `openReference()` loads it and `closeReference()`
drops it (`FeedReference` in `src/feed/feed-reference.ts`). The store is
read-only: its writes and property sets throw, so nothing but the reference
file decides its rows. A failed load keeps nothing: a full disk throws
`QUOTA_MESSAGE` and session mode, which has no reference file, throws too.
Opening an open reference or closing a closed one does nothing. The worker
lives as long as its feed, so replacing the feed drops the reference with it.
`tests/reference-store.test.ts` holds this.

`openReference()` also diffs the reference against the live store, and
`closeReference()` drops the diff ([Diff core](#diff-core)).

## Diff core

`FeedDiff` in `src/feed/feed-diff.ts` compares the reference store with the
live one ([ADR 0001](adr/0001-diff-mode.md)). It reads content only: the
patch log is never used, so how the live feed was reached never changes the
diff, and an id renamed in the editor pairs by content like any other.
`diffSummary()` gives counts per table, `diffList` its entries and
`diffEntity` both rows (store table names: `stops`, not `stops.txt`).
Entries are kept by key string, never by row id (live row ids change on
every fold), and unchanged rows are not stored.

**Tables.** A keyed table pairs rows by spec primary key (`keyOf`); rows left
over pair again on the key's canonical values, so `8:00:00` and `08:00:00`
pair as a formatting change. A table with duplicate or missing keys, or no
spec key, pairs as a multiset of whole rows, then of canonical rows; its
entries keep their live row. Single-row tables pair by position.

**Groups.** stop_times are diffed per trip and shapes per shape
(`diff-stop-times.ts`, `diff-shapes.ts`, shared pairing in
`diff-groups.ts`): one entry per trip_id or shape_id, with counts of rows
added, removed and changed. Rows pair on their sequence compared as a
number; a renumbered sequence is removed + added, and a repeated one pairs
only its first row. A trip unedited on both sides with the same pattern and
times is unchanged without reading a row; every shape is read.

**Cells.** Each cell is equal, renamed, formatting only or changed
(`CellComparer` in `diff-cells.ts`). Numbers (enums and coordinates
included) compare as numbers, times as seconds, colours without case; ids
and text never normalize. An entry is formatting only when every differing
column is. A missing value reads as `""`, so a column dropped and a column
written empty are equal. A column with a value on one side only is listed
once per table (`addedColumns`, `removedColumns`), not on every row; a
column empty in every row counts as absent, and a table on one side only
lists none.

**Renames.** `findRenames` in `src/feed/diff-renames.ts` pairs a reference
id missing from live with a live id missing from the reference when their
content matches. `RENAME_STEPS` runs in dependency order, since later
signatures read earlier maps: agency (name, timezone), route (mapped
agency, names, type), stop (name and location_type, within 100 m), service
(days in the window both feeds cover), shape (exact coordinates), trip
(mapped route, direction, headsign, service, shape, stop pattern and
times), then services still one-sided settle through the matched trips.
Matching is one-to-one: a signature shared by more than one id on either
side leaves them all removed + added, with no suggestions, and only a log
line. A reference id then reads as its live id everywhere: a cell that
differs only by a rename is equal, so rows that only follow a rename have
no entry, and a row whose own id was renamed (or a renamed shape) is
changed, with `renamedFrom` and its own count (`DiffCounts.renamed`).
A renamed service with no calendar row on either side has no row of its
own, so it shows as one calendar_dates entry keyed by its live service_id,
changed in `service_id` only; `diffEntity` gives just that column on each
side, found again whenever a patch touches calendar or calendar_dates.

**Updates.** While the reference is open, every edit, undo and redo calls
`update` with the keys its patches touch (`touchedKeys` in
`src/feed/patch-build.ts`): for stop_times and shapes, the trip_ids and
shape_ids. The rename steps run again from the earliest one that reads a
touched table; each map found again is first cut back to its size before
that step (`Renames.before`), the earlier steps keep theirs. If any map
changed, everything is re-diffed (logged). Otherwise a table paired by
unique raw key re-diffs only the touched keys; a table paired any other way,
or whose key reads a non-empty rename map, re-diffs whole. Every touched
table's column lists are computed again from the live side (the
reference's are cached). For stop_times and shapes, `FeedDiff` keeps the
live columns of each trip and shape (`GroupPresence`) and reads again only
the groups a patch touched, so a column set on one trip and taken back
counts nowhere. Shapes' are kept from the full diff, which reads every
point; trips' are built on the first update, and both again for a new live
store (a fold). A touched group id finds its pair through the trip
or shape map and its inverse (`groupIds`). That relies on a renamed id
existing on one side only in the table it groups: shape ids come from
shapes itself, and the trip step leaves a trip unrenamed while its id still
has stop_times on the other side. With all this, the diff always equals a
fresh full diff. `tests/feed-diff.test.ts`, `tests/diff-renames.test.ts`
and `tests/feed-diff-incremental.test.ts` hold this.

**Files.** Non-table archive entries are diffed in `src/feed/diff-files.ts`
and sit in the summary and lists under their file name (`notes.md`,
`locations.geojson`; table names never hold a `.`, `isDiffFile`). A
passthrough file is one whole-file entry (key `WHOLE_FILE`, `''`) added,
removed or changed by bytes. `locations.geojson` has one entry per feature
id, its columns the differing members (`geometry`) and property names; its
whole-file entry is added or removed with the file, changed when a member
beside `features` differs, and formatting only when only the bytes differ
(spacing, key or feature order). A `locations.geojson` without a unique,
non-empty id on every feature compares by bytes. `diffFileEntity` gives
both texts (none when either side is not UTF-8) or both features. A patch
that writes a file (a file patch or a batch's `files`, `patchTargets`)
re-diffs that file whole.

**Geometry.** `diffGeometry` (`src/feed/diff-geometry.ts`) gives the map
the differing stops, shapes and stop lists as GeoJSON, each feature with
its table, key, state, side and formatting flag; unchanged elements are
left out. Stops sit at their live position, removed ones at their
reference position, and a stop whose coordinates differ as numbers also
gives its reference point and a move line. A changed shape gives its live
line, and its reference line when the points differ. A trip with no usable
shape whose stop list differs gives a line through its stops on each side,
once per distinct line. It is built on demand from the current entries and
both stores, so it follows every update; nothing is cached.
`tests/diff-geometry.test.ts` holds this.

**Map.** `DiffLayers` (`src/modules/diff-layers.ts`) draws it while diff
mode is on, refetching after every summary refresh and dropping a result
that lands after a newer request. A veil in the base colour dims the
basemap and the normal layers; above it each state takes its theme colour
(success, warning, error), the old point or line of a changed element sits
under the new one hollow or dashed, and a formatting-only change is drawn
faint. The layers are kept on top of any added later. A click opens the
live page of the stop, shape or trip's timetable from any side of it; a
removed element has no page and shows a popup instead.
`tests/diff-map-style.test.ts` holds this.

**Pages.** An entity page shows the diff through `src/modules/page-diff.ts`,
a module cache like the issue markers: a page awaits `loadDiff(table, keys)`,
which lists the table's entry keys once and fetches the differing ones in one
`diffEntities` call, then its fields read `entityDiff` and `fieldDiff`
synchronously as they render. A `locations.geojson` feature has no row, so
the zone page awaits `loadFeatureDiff` for both sides of it instead (and
`removedFeatures` lists the removed ones). Every change of diff mode (on, off, the summary
refresh after an edit) and every feed swap clears it and fires
`onPageDiffChanged`; the open page then redraws if it holds a
`[data-diff-slot]`, which every field of a stored row carries even while diff
mode is off. An edit clears it too, without a redraw, so the edit's own
redraw already reads the updated entities. The HTML of the dot, the struck
old value and the title badge is in `src/utils/diff-field.ts`.
`tests/page-diff.test.ts` and `tests/diff-field.test.ts` hold this.

**Cost.** Measured in Node on MBTA (126614 trips, 3.24 M stop_times rows,
452737 shape points, 2000 frequencies added), on a busy machine, so times
vary up to twice between runs. The full diff against its own import takes
2.7 to 4.9 s with a 140 MB heap peak; against a copy with half of every id
re-keyed, 17 to 31 s with a 380 MB peak. Per edit against its own import: a
stop_times, shapes, stop, calendar_dates or agency edit 130 to 280 ms, most
of it the trip rename step, a frequencies edit under 30 ms, the first
stop_times edit 400 ms more (it builds the trips' live columns), and an
edit that changes a rename map a full re-diff. Against the re-keyed copy, every edit that reaches the
trip step takes over 2.5 s, and a calendar_dates edit that re-pairs a
service a full re-diff.

## Spec overlays

`baseGtfsSpec` in web-common's `gtfs/spec/gtfs-spec.ts` is the MobilityData spec, verbatim.
Additions from other sources are overlays (`GTFSSpecExtension` in
`gtfs/spec/extensions/types.ts`): files, fields (placed with `after`),
enum values and behavior notes. `applyExtensions` layers them onto a copy of
the base and stamps `origin` (e.g. `'google'`) on each item it adds; it throws
when an overlay targets a missing file or field or re-adds an existing name or
value. The result, `gtfsSpec`, is what the adapter and the rest of the app
read, so overlay fields and values are known: they get typed specs, enum
options and Zod schemas like base ones. Every field an overlay adds to a base
file is Optional, so its schema entry is optional and a feed without the
column still parses.

A field an overlay adds to a base file shows only when the rows carry the
column or the user added it (`specFieldShown` in
`src/utils/extension-fields.ts`, the same rule as extension fields); the Add
field dialog offers the hidden ones by name. Labels carry the overlay's badge
and link to its reference, and overlay notes render under the description in
field tooltips and, for file notes, in the Files view (`src/utils/spec-origin.ts`).

Fields of an overlay file carry no `origin` of their own; the file's `origin`
marks them. Enum values inside an overlay field likewise carry `origin` only
when set by hand, so base route types in `stops.txt` `vehicle_type` stay
unmarked.

Never put an overlay item in `gtfs/spec/files/*.ts`. Web-common's
`pnpm check-spec` checks the base against its `reference/gtfs-reference.md`
and every `origin: 'google'` item against `reference/google-reference.md`.

## Extension fields

Extension fields are unknown columns: neither the base spec nor an overlay
names them. (A column an overlay names is a known extension and has a real
spec; see [Spec overlays](#spec-overlays).) An unknown column of a CSV table
exists because rows carry that key, so
`extensionFields(tableName, rows)` in `src/utils/extension-fields.ts` is the
only source of the list, and `extensionFieldSpec` supplies the synthetic
optional-text spec every renderer needs. Both shared field renderers
(`editable-table.ts`'s `columnFields`, `inline-editable-field.ts`'s
`renderInlineEntityFields`) append them after the spec fields that show.

The one thing data-derivation cannot express, a column the user just created
with no values yet, lives in the feed state under `extensionColumns`. Never
add extension fields to the Zod schemas: those are generated from
web-common's `gtfs/spec/`, whose `pnpm check-spec` blocks the divergence.

## IndexedDB requests

No IndexedDB request may be waited on without a way out. An open or delete
queued behind a blocked version-change operation fires no event at all, not
success, not error, not even `blocked`, so a bare `await` on one hangs forever
with nothing logged. Everything on the boot path goes through the helpers in
`src/utils/idb-request.ts`.

A blocked delete is not a completed delete: reporting it as success and
reloading leaves the request queued and wedges every later request on that
database, including the next page load's version probe.

The other half of the rule is never to be the blocker: the open connection
carries a `blocking` handler that closes it when another tab needs an upgrade.

## Yielding on long jobs

Never yield with `setTimeout` on a long job: a hidden tab clamps timers to
about one second, so a pass that yields per step turns into a hang that looks
like a wedged database. Measured in Firefox with the tab hidden: ten
`setTimeout(0)` round trips took 10059ms, ten MessageChannel round trips took
1ms. `yieldToEventLoop` in `src/utils/async-yield.ts` is the only yield
primitive, it posts on a shared MessageChannel, and it stays a macrotask so the
progress bar still paints.

## Feed-scoped caches

Every module is constructed and can read feed data before a feed exists, so a
cache guarded only by `if (this.cache)` or `=== null` pins the empty boot
scaffold for the whole session. Feed-scoped caches key on `feedGeneration` or
subscribe to `onFeedReplaced`.

`EditorFeed.adopt` is the single emit point and fires once the new feed is
open, its log replayed. Use the pull side (`feed.feedGeneration` as part of
the memo key) for anything recomputable synchronously; use `onFeedReplaced`
only when the invalidation needs imperative or async work.

## Check issues

Every issue the Check pass raises names its row as a `ValidationEntity`
(file, key, field, value), so Check lists each row, the entity pages mark the
field and a fix knows what to write. In `src/feed/feed-validate.ts`,
`Sweep.error` and `Sweep.warning` take the entity; `Sweep.feedError` is
the only way to raise without one, and takes only a `FEED_LEVEL_CODES` code
(`src/utils/issue-codes.ts`): an unreadable file, or neither calendar file.
A missing or empty required file goes through `Sweep.fileError`, whose entity
names the file alone. A problem spanning rows (a route_networks conflict, a
fare product's rider categories) is raised once per row.
`tests/issue-entities.test.ts` holds this over a broken feed.

A file-level kind (`IssueKind.oneRow`: unknown, missing or empty files,
unknown or missing columns) groups by code only, so Check lists it as one
row with each file as an instance and the column as its detail.

An issue about the whole row (`IssueKind.wholeRow`: unused rows, duplicates;
or raised on no field) is marked on the row's key field (`service_id`,
`stop_id`), and beside the page title only for files without a single key
field (shapes.txt, feed_info.txt). `tests/whole-row-markers.test.ts` holds
this.

## Units

Metric is the default; the navbar `units-toggle` switches to imperial and
reloads. The setting is read and written only through `getUnits` /
`setUnits` in `src/utils/units.ts`. All maths and stored values are metres
(speeds m/s or km/h); imperial is display only, through `formatDistance`,
`formatLength` and `formatSpeed`, with the metric value in brackets
("0.75 mi (1.2 km)"). The shape tolerance slider has one set of stops in
metres (`SIMPLIFY_LEVELS` in `src/utils/shape-tolerance.ts`), only labelled
in the current units, so a switch never changes the tolerance.

The worker stays metric. A Check issue that shows a distance or speed carries
`text`, a `{ key, params }` message with raw metres (`_m`) or m/s (`_mps`)
params, and Check formats it in the current units when shown
(`src/utils/issue-text.ts`). Deep pass issues carry the same `text`.
