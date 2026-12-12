---
status: accepted
date: 2026-12-12
---

# Diff mode: compare the live feed with a reference feed in the editor

## Context and Problem Statement

Users edit a feed, or import a new version of one, and want to see what
changed: on the map, in the sidebar and on every element's page, with the
old values next to the new ones. The reference is the feed as first
imported, or another feed the user loads. How is the diff computed, how are
rows paired between the two feeds, and how is it shown?

## Decision Drivers

- Works for any reference, not only the editor's own history
- Predictable pairing: no guesses presented as facts
- Nothing hidden: every difference between the two feeds is visible
- Plain display: few states, the same look on every element

## Considered Options

- Replay the patch log from the import
- Compare the live store with a reference store, row by row
- Keep diffing in diff.gtfs.zone only

## Decision Outcome

Chosen option: compare the live store with a reference store, because it
works the same for the import and for any other feed, and needs no history.

- **Reference**: a read-only second `FeedStore` in the feed worker, loaded
  only while diff mode is on. The diff is computed between it and the live
  store. The patch log is not used, and no history is made up for a
  reference other than the import.
- **Matching**: rows pair by spec primary key (`getGTFSPrimaryKey`), then by
  one-to-one renames: a removed id and an added id whose entities match on
  content, as in diff.gtfs.zone's `renames.ts`. Ambiguous matches stay
  removed + added, with no suggestions. No merge or split heuristics.
  stop_times pair by trip_id (or its rename) + stop_sequence; shapes compare
  per shape_id as a whole line; files without a primary key compare as
  multisets of whole rows.
- **States**: added (success colour), changed (warning), removed (error).
  Unchanged elements stay as today in the sidebar and are dimmed on the map.
- **Removed entities** open a read-only page built from the reference.
- **Formatting-only differences** are shown, not hidden. They count as
  changed, flagged "formatting only" with both raw values shown, so they
  can be told apart from real changes and filtered out. For that flag,
  numbers compare as numbers (`1.0` = `1`), times as seconds (`8:00:00` =
  `08:00:00`), colours case-insensitively (`ff0000` = `FF0000`), and an
  absent column equals `""`. Ids and text never normalize (as in
  diff.gtfs.zone's `normalize.ts`).
- **State**: `diff=1` in the URL hash turns diff mode on; the reference
  choice lives in feed state.
- **Out of scope**: stop merges and splits; smart groups (service window,
  time shifts, pattern and trip count changes); file-level checks (zip CRC,
  headers); GTFS Diff v2 and markdown exports.

### Consequences

- Good, because the import and an uploaded feed are diffed the same way.
- Good, because no pairing is guessed: an unclear rename shows as removed +
  added.
- Good, because formatting noise is visible and flagged, never silently
  dropped.
- Bad, because two stores are in memory while diff mode is on, which
  matters on large feeds.
- Bad, because the reference file must be kept on disk alongside the base.

## More Information

- [docs/architecture.md](../architecture.md) for the feed worker and patch
  system
- [gtfs-zone-diff](https://github.com/gtfs-zone/gtfs-zone-diff) for the
  rename and normalization rules this follows
