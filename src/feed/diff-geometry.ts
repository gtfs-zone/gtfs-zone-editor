/**
 * Map geometry of the diff (runs in the feed worker): what the map draws in
 * diff mode, as GeoJSON. Unchanged elements are not returned; the map dims
 * them itself.
 *
 * - stops: added and changed stops at their live position, removed ones at
 *   their reference position. A moved stop (a coordinate differing as a
 *   number) also gives its reference point and a line from it to the live
 *   one.
 * - shapes: added and changed shapes as live lines, removed ones as
 *   reference lines. A changed shape whose points moved also gives its
 *   reference line.
 * - stopLists: trips whose stop list differs and that have no usable shape
 *   on that side, as a line through their stops (live, and the reference as
 *   the old line). Trips sharing a line give one feature, keyed by the first.
 *
 * Built on demand from the current entries and both stores, so it follows
 * every incremental update of the diff.
 */

import { usableShape } from 'gtfs-zone-web-common/gtfs/store/feed-queries';
import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type {
  Feature,
  FeatureCollection,
  LineString,
  Point,
  Position,
} from 'geojson';
import type { GroupIds } from './diff-groups';
import type { DiffEntry, DiffKind } from './feed-diff';
import type { ReferenceStore } from './feed-reference';

export interface DiffFeatureProps {
  /** Store table of the entity: `stops`, `shapes`, or `trips` for stop lists. */
  table: 'stops' | 'shapes' | 'trips';
  /** Entity key as `diffList` gives it: stop key, shape_id or trip_id. */
  key: string;
  state: DiffKind;
  /**
   * Where the geometry comes from: the live feed, the reference (the old
   * point or line of a changed entity, or a removed one), or the line from
   * a moved stop's old point to its new one.
   */
  side: 'live' | 'reference' | 'move';
  /** Every differing column is formatting only. */
  formatting: boolean;
  /** Reference key, when the entity is paired through a rename. */
  renamedFrom?: string;
}

export type DiffFeature = Feature<Point | LineString, DiffFeatureProps>;

export interface DiffGeometry {
  stops: FeatureCollection<Point | LineString, DiffFeatureProps>;
  shapes: FeatureCollection<LineString, DiffFeatureProps>;
  stopLists: FeatureCollection<LineString, DiffFeatureProps>;
}

/** What `diffGeometry` reads from the diff. */
export interface DiffGeometryInput {
  stops: {
    key: string;
    entry: DiffEntry;
    reference: Row | null;
    live: Row | null;
  }[];
  shapes: { key: string; entry: DiffEntry; ids: GroupIds }[];
  trips: { key: string; entry: DiffEntry; ids: GroupIds }[];
  /** Reference stop_id to live stop_id, for comparing stop lists. */
  stopRenames: Map<string, string>;
}

function collection<G extends Point | LineString>(
  features: Feature<G, DiffFeatureProps>[]
): FeatureCollection<G, DiffFeatureProps> {
  return { type: 'FeatureCollection', features };
}

function props(
  table: DiffFeatureProps['table'],
  key: string,
  entry: DiffEntry,
  side: DiffFeatureProps['side']
): DiffFeatureProps {
  return {
    table,
    key,
    state: entry.kind,
    side,
    formatting: entry.formatting,
    ...(entry.renamedFrom !== undefined && { renamedFrom: entry.renamedFrom }),
  };
}

function line(
  coordinates: Position[],
  p: DiffFeatureProps
): Feature<LineString, DiffFeatureProps> {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates },
    properties: p,
  };
}

/** A stop's [lon, lat], or null without numeric coordinates. */
function position(row: Row | null): Position | null {
  if (!row || !row.stop_lon || !row.stop_lat) {
    return null;
  }
  const lon = Number(row.stop_lon);
  const lat = Number(row.stop_lat);
  return Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : null;
}

/** Flat [lon, lat, ...] as positions, skipping non-numeric points. */
function toLine(coords: Float64Array): Position[] {
  const out: Position[] = [];
  for (let i = 0; i + 1 < coords.length; i += 2) {
    if (Number.isFinite(coords[i]) && Number.isFinite(coords[i + 1])) {
      out.push([coords[i], coords[i + 1]]);
    }
  }
  return out;
}

function sameLine(a: Position[], b: Position[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1])
  );
}

function shapeLine(s: ReferenceStore, id: string): Position[] {
  return s.hasTable('shapes') ? toLine(s.shapeCoords(id)) : [];
}

function stopFeatures(input: DiffGeometryInput['stops']): DiffFeature[] {
  const out: DiffFeature[] = [];
  const point = (at: Position, p: DiffFeatureProps): void => {
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: at },
      properties: p,
    });
  };
  for (const { key, entry, reference, live } of input) {
    const from = position(reference);
    const to = position(live);
    if (entry.kind === 'removed') {
      if (from) {
        point(from, props('stops', key, entry, 'reference'));
      }
      continue;
    }
    if (!to) {
      continue;
    }
    point(to, props('stops', key, entry, 'live'));
    if (
      entry.kind === 'changed' &&
      from &&
      (from[0] !== to[0] || from[1] !== to[1])
    ) {
      point(from, props('stops', key, entry, 'reference'));
      out.push(line([from, to], props('stops', key, entry, 'move')));
    }
  }
  return out;
}

function shapeFeatures(
  ref: ReferenceStore,
  live: ReferenceStore,
  input: DiffGeometryInput['shapes']
): Feature<LineString, DiffFeatureProps>[] {
  const out: Feature<LineString, DiffFeatureProps>[] = [];
  for (const { key, entry, ids } of input) {
    const old = entry.kind === 'added' ? [] : shapeLine(ref, ids.ref);
    if (entry.kind === 'removed') {
      if (old.length >= 2) {
        out.push(line(old, props('shapes', key, entry, 'reference')));
      }
      continue;
    }
    const now = shapeLine(live, ids.live);
    if (now.length >= 2) {
      out.push(line(now, props('shapes', key, entry, 'live')));
    }
    if (old.length >= 2 && !sameLine(old, now)) {
      out.push(line(old, props('shapes', key, entry, 'reference')));
    }
  }
  return out;
}

function tripRow(s: ReferenceStore, tripId: string): Row | null {
  return s.hasTable('trips')
    ? (s.find('trips', 'trip_id', tripId)[0]?.row ?? null)
    : null;
}

function hasShape(s: ReferenceStore, trip: Row | null): boolean {
  const id = trip?.shape_id;
  return !!id && s.hasTable('shapes') && usableShape(s.shapeCoords(id));
}

/** Positions of every stop of `s`, by stop_id, read on first use. */
function positionsOf(s: ReferenceStore): () => Map<string, Position> {
  let pos: Map<string, Position> | null = null;
  return () => {
    if (!pos) {
      const out = new Map<string, Position>();
      if (s.hasTable('stops')) {
        s.scan(
          'stops',
          ['stop_id', 'stop_lon', 'stop_lat'],
          ([id, lon, lat]) => {
            const at = position({ stop_lon: lon, stop_lat: lat });
            if (at) {
              out.set(id, at);
            }
          }
        );
      }
      pos = out;
    }
    return pos;
  };
}

function stopListFeatures(
  ref: ReferenceStore,
  live: ReferenceStore,
  input: DiffGeometryInput
): Feature<LineString, DiffFeatureProps>[] {
  const out: Feature<LineString, DiffFeatureProps>[] = [];
  const refPos = positionsOf(ref);
  const livePos = positionsOf(live);
  const drawn = new Set<string>();
  const draw = (
    stops: string[],
    pos: Map<string, Position>,
    p: DiffFeatureProps
  ): void => {
    const coords = stops.flatMap((id) => {
      const at = pos.get(id);
      return at ? [at] : [];
    });
    const once = `${p.side}:${p.state}:${coords.join(';')}`;
    if (coords.length >= 2 && !drawn.has(once)) {
      drawn.add(once);
      out.push(line(coords, p));
    }
  };
  for (const { key, entry, ids } of input.trips) {
    const before =
      entry.kind === 'added'
        ? []
        : ref.tripStops(ids.ref).map((s) => s.stop_id);
    const after =
      entry.kind === 'removed'
        ? []
        : live.tripStops(ids.live).map((s) => s.stop_id);
    if (
      entry.kind === 'changed' &&
      before.map((id) => input.stopRenames.get(id) ?? id).join('\u0000') ===
        after.join('\u0000')
    ) {
      continue;
    }
    if (entry.kind !== 'removed' && !hasShape(live, tripRow(live, ids.live))) {
      draw(after, livePos(), props('trips', key, entry, 'live'));
    }
    if (entry.kind !== 'added' && !hasShape(ref, tripRow(ref, ids.ref))) {
      draw(before, refPos(), props('trips', key, entry, 'reference'));
    }
  }
  return out;
}

/** The map geometry of the diff `input` between `ref` and `live`. */
export function diffGeometry(
  ref: ReferenceStore,
  live: ReferenceStore,
  input: DiffGeometryInput
): DiffGeometry {
  const t0 = performance.now();
  const out: DiffGeometry = {
    stops: collection(stopFeatures(input.stops)),
    shapes: collection(shapeFeatures(ref, live, input.shapes)),
    stopLists: collection(stopListFeatures(ref, live, input)),
  };
  const points = out.shapes.features.reduce(
    (n, f) => n + f.geometry.coordinates.length,
    0
  );
  console.log(
    `[FeedDiff] geometry in ${Math.round(performance.now() - t0)}ms: ${out.stops.features.length} stop feature(s), ${out.shapes.features.length} shape line(s) (${points} point(s)), ${out.stopLists.features.length} stop list line(s)`
  );
  return out;
}
