/**
 * Id renames for diff mode: a reference id missing from the live feed and a
 * live id missing from the reference whose entities match on content.
 *
 * Matching is one-to-one: a signature shared by more than one id on either
 * side stays unmatched (removed + added), with no suggestions. Seed pairs
 * are applied first and never overwritten. Steps run in dependency order,
 * since later signatures read earlier maps.
 */

import type { EntityKind } from './diff-cells';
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

/**
 * Pair the one-sided ids of `kind` in `table` by equal signature. Groups
 * with more than one id on either side stay unmatched.
 */
function matchBySig(
  ctx: RenameContext,
  kind: EntityKind,
  table: string,
  sigRef: (id: string) => Sig,
  sigLive: (id: string) => Sig
): void {
  const refIds = idsOf(ctx.ref, table, kind);
  const liveIds = idsOf(ctx.live, table, kind);
  const removed = onlyIn(refIds, liveIds, ctx.seeded[kind].ref);
  const added = onlyIn(liveIds, refIds, ctx.seeded[kind].live);
  const groups = new Map<Sig, { ref: string[]; live: string[] }>();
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
        'agency',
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
        'routes',
        (id) => {
          const [agency, ...rest] = ref.get(id)!;
          return [mapped(ctx.maps.agency_id, agency), ...rest].join('\x1f');
        },
        (id) => live.get(id)!.join('\x1f')
      );
    },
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
