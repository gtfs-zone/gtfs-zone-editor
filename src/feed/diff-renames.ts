/**
 * Id renames for diff mode: a reference id missing from the live feed and a
 * live id missing from the reference whose entities match on content.
 *
 * Matching is one-to-one: a signature shared by more than one id on either
 * side stays unmatched (removed + added), with no suggestions. Seed pairs
 * are applied first and never overwritten. Steps run in dependency order,
 * since later signatures read earlier maps.
 */

import { greatCircleM, ownLatLon } from '../utils/stop-rules';
import type { EntityKind } from './diff-cells';
import { Hasher } from './diff-hash';
import { shapeIdsOf } from './diff-shapes';
import type { ReferenceStore } from './feed-reference';

/** Reference id -> live id, per entity. */
export type RenameMaps = Record<EntityKind, Map<string, string>>;

/** No renames: each entity's map is empty. */
export function noRenames(): RenameMaps {
  return {
    agency_id: new Map(),
    route_id: new Map(),
    stop_id: new Map(),
    service_id: new Map(),
    shape_id: new Map(),
    trip_id: new Map(),
  };
}

interface RenameContext {
  ref: ReferenceStore;
  live: ReferenceStore;
  maps: RenameMaps;
  /** Reference and live ids taken by seed pairs, per entity. */
  seeded: Record<EntityKind, { ref: Set<string>; live: Set<string> }>;
}

interface RenameStep {
  kind: EntityKind;
  /** Tables the step reads, besides the maps of earlier steps. */
  tables: string[];
  run: (ctx: RenameContext) => void;
}

type Sig = string | number;

/** Values of `col` in `table`, as a set. */
function idsOf(store: ReferenceStore, table: string, col: string): Set<string> {
  const out = new Set<string>();
  store.scan(table, [col], ([v]) => out.add(v));
  return out;
}

/** The first row's `cols` values per value of `col`. */
function rowsById(
  store: ReferenceStore,
  table: string,
  col: string,
  cols: string[]
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  store.scan(table, [col, ...cols], ([id, ...rest]) => {
    if (!out.has(id)) {
      out.set(id, rest);
    }
  });
  return out;
}

/** Ids of `a` missing from `b`, minus `taken`. */
function onlyIn(a: Set<string>, b: Set<string>, taken: Set<string>): string[] {
  return [...a].filter((id) => !b.has(id) && !taken.has(id));
}

/** Reference-only and live-only ids of `kind`, seed ids left out. */
function churn(
  ctx: RenameContext,
  kind: EntityKind,
  refIds: Set<string>,
  liveIds: Set<string>
): { removed: string[]; added: string[] } {
  return {
    removed: onlyIn(refIds, liveIds, ctx.seeded[kind].ref),
    added: onlyIn(liveIds, refIds, ctx.seeded[kind].live),
  };
}

interface SigGroup {
  ref: string[];
  live: string[];
}

/** Removed and added ids grouped by signature; added ids only join groups. */
function groupBySig(
  removed: string[],
  added: string[],
  sigRef: (id: string) => Sig,
  sigLive: (id: string) => Sig
): Map<Sig, SigGroup> {
  const groups = new Map<Sig, SigGroup>();
  for (const id of removed) {
    const sig = sigRef(id);
    let g = groups.get(sig);
    if (!g) {
      groups.set(sig, (g = { ref: [], live: [] }));
    }
    g.ref.push(id);
  }
  for (const id of added) {
    groups.get(sigLive(id))?.live.push(id);
  }
  return groups;
}

/**
 * Pair the one-sided ids of `kind` by equal signature. Groups with more
 * than one id on either side stay unmatched.
 */
function matchBySig(
  ctx: RenameContext,
  kind: EntityKind,
  refIds: Set<string>,
  liveIds: Set<string>,
  sigRef: (id: string) => Sig,
  sigLive: (id: string) => Sig
): void {
  const { removed, added } = churn(ctx, kind, refIds, liveIds);
  const groups = groupBySig(removed, added, sigRef, sigLive);
  let matched = 0;
  let ambiguous = 0;
  let ambiguousRef = 0;
  let ambiguousLive = 0;
  for (const g of groups.values()) {
    if (g.ref.length === 1 && g.live.length === 1) {
      ctx.maps[kind].set(g.ref[0], g.live[0]);
      matched++;
    } else if (g.live.length > 0) {
      ambiguous++;
      ambiguousRef += g.ref.length;
      ambiguousLive += g.live.length;
    }
  }
  console.log(
    `[DiffRenames] ${kind}: ${matched} matched, ${ctx.seeded[kind].ref.size} seeded, ` +
      `${ambiguous} ambiguous groups (${ambiguousRef} reference, ${ambiguousLive} live ids), ` +
      `${removed.length} removed, ${added.length} added`
  );
}

const mapped = (m: Map<string, string>, v: string): string => m.get(v) ?? v;

const AGENCY_COLS = ['agency_name', 'agency_timezone'];
const ROUTE_COLS = [
  'agency_id',
  'route_short_name',
  'route_long_name',
  'route_type',
];

/** Max metres between a removed and an added stop to pair them. */
const STOP_MATCH_M = 100;
/** Larger stop groups (reference x live ids) are skipped. */
const MAX_STOP_GROUP = 500;

const STOP_COLS = ['stop_name', 'location_type', 'stop_lat', 'stop_lon'];

interface StopInfo {
  sig: string;
  /** [lat, lon], or null when either is empty or not a coordinate. */
  at: [number, number] | null;
}

function stopInfo(store: ReferenceStore): Map<string, StopInfo> {
  const out = new Map<string, StopInfo>();
  for (const [id, [name, type, lat, lon]] of rowsById(
    store,
    'stops',
    'stop_id',
    STOP_COLS
  )) {
    out.set(id, {
      sig: `${name}\x1f${type || '0'}`,
      at: ownLatLon({ stop_lat: lat, stop_lon: lon }),
    });
  }
  return out;
}

/** Both stops have coordinates, at most STOP_MATCH_M apart. */
function near(a: StopInfo, b: StopInfo): boolean {
  return (
    a.at !== null &&
    b.at !== null &&
    greatCircleM(a.at[0], a.at[1], b.at[0], b.at[1]) <= STOP_MATCH_M
  );
}

/**
 * Pair the one-sided stop_ids by name and location_type, within
 * STOP_MATCH_M. A pair needs each stop to be the other's only near
 * candidate; ties and stops without coordinates stay unmatched.
 */
function matchStops(ctx: RenameContext): void {
  const kind = 'stop_id';
  const ref = stopInfo(ctx.ref);
  const live = stopInfo(ctx.live);
  const { removed, added } = churn(
    ctx,
    kind,
    new Set(ref.keys()),
    new Set(live.keys())
  );
  const groups = groupBySig(
    removed,
    added,
    (id) => ref.get(id)!.sig,
    (id) => live.get(id)!.sig
  );
  let matched = 0;
  let skipped = 0;
  const tiedRef = new Set<string>();
  const tiedLive = new Set<string>();
  for (const g of groups.values()) {
    if (g.live.length === 0) {
      continue;
    }
    if (g.ref.length * g.live.length > MAX_STOP_GROUP * MAX_STOP_GROUP) {
      skipped++;
      continue;
    }
    const candRef = new Map<string, string[]>();
    const candLive = new Map<string, string[]>();
    for (const x of g.ref) {
      for (const y of g.live) {
        if (near(ref.get(x)!, live.get(y)!)) {
          (candRef.get(x) ?? candRef.set(x, []).get(x)!).push(y);
          (candLive.get(y) ?? candLive.set(y, []).get(y)!).push(x);
        }
      }
    }
    for (const [x, ys] of candRef) {
      if (ys.length === 1 && candLive.get(ys[0])!.length === 1) {
        ctx.maps[kind].set(x, ys[0]);
        matched++;
      } else {
        tiedRef.add(x);
        ys.forEach((y) => tiedLive.add(y));
      }
    }
  }
  console.log(
    `[DiffRenames] ${kind}: ${matched} matched, ${ctx.seeded[kind].ref.size} seeded, ` +
      `near but ambiguous (${tiedRef.size} reference, ${tiedLive.size} live ids), ` +
      `${skipped} groups over ${MAX_STOP_GROUP}x${MAX_STOP_GROUP} skipped, ` +
      `${removed.length} removed, ${added.length} added`
  );
}

/** Hash of a shape's exact [lon, lat, ...] coordinates. */
function shapeSig(store: ReferenceStore, id: string): number {
  const coords = store.shapeCoords(id);
  const h = new Hasher().num(coords.length);
  const words = new Uint32Array(
    coords.buffer,
    coords.byteOffset,
    coords.length * 2
  );
  for (const w of words) {
    h.num(w);
  }
  return h.value;
}

/** Rename matchers in dependency order. */
export const RENAME_STEPS: RenameStep[] = [
  {
    kind: 'agency_id',
    tables: ['agency'],
    run: (ctx) => {
      const ref = rowsById(ctx.ref, 'agency', 'agency_id', AGENCY_COLS);
      const live = rowsById(ctx.live, 'agency', 'agency_id', AGENCY_COLS);
      matchBySig(
        ctx,
        'agency_id',
        idsOf(ctx.ref, 'agency', 'agency_id'),
        idsOf(ctx.live, 'agency', 'agency_id'),
        (id) => ref.get(id)!.join('\x1f'),
        (id) => live.get(id)!.join('\x1f')
      );
    },
  },
  {
    kind: 'route_id',
    tables: ['routes'],
    run: (ctx) => {
      const ref = rowsById(ctx.ref, 'routes', 'route_id', ROUTE_COLS);
      const live = rowsById(ctx.live, 'routes', 'route_id', ROUTE_COLS);
      // Reference agency_ids read through the agency map.
      matchBySig(
        ctx,
        'route_id',
        idsOf(ctx.ref, 'routes', 'route_id'),
        idsOf(ctx.live, 'routes', 'route_id'),
        (id) => {
          const [agency, ...rest] = ref.get(id)!;
          return [mapped(ctx.maps.agency_id, agency), ...rest].join('\x1f');
        },
        (id) => live.get(id)!.join('\x1f')
      );
    },
  },
  { kind: 'stop_id', tables: ['stops'], run: matchStops },
  {
    kind: 'shape_id',
    tables: ['shapes'],
    run: (ctx) =>
      matchBySig(
        ctx,
        'shape_id',
        new Set(shapeIdsOf(ctx.ref)),
        new Set(shapeIdsOf(ctx.live)),
        (id) => shapeSig(ctx.ref, id),
        (id) => shapeSig(ctx.live, id)
      ),
  },
];

/**
 * Rename maps from `ref` to `live`. `seed` pairs go in first and are never
 * overwritten; their ids are left out of content matching.
 */
export function findRenames(
  ref: ReferenceStore,
  live: ReferenceStore,
  seed?: Partial<RenameMaps>
): RenameMaps {
  const maps = noRenames();
  const seeded = {} as RenameContext['seeded'];
  for (const kind of Object.keys(maps) as EntityKind[]) {
    const pairs = seed?.[kind] ?? new Map<string, string>();
    pairs.forEach((to, from) => maps[kind].set(from, to));
    seeded[kind] = {
      ref: new Set(pairs.keys()),
      live: new Set(pairs.values()),
    };
  }
  const ctx: RenameContext = { ref, live, maps, seeded };
  for (const step of RENAME_STEPS) {
    step.run(ctx);
  }
  return maps;
}
