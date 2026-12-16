/**
 * Id renames for diff mode: a reference id missing from the live feed and a
 * live id missing from the reference whose entities match on content.
 *
 * Matching is one-to-one: a signature shared by more than one id on either
 * side stays unmatched (removed + added), with no suggestions. Steps run
 * in dependency order, since later signatures read earlier maps: agency,
 * route, stop, service, shape, trip, then services still one-sided are
 * settled through the matched trips.
 */

import { greatCircleM, ownLatLon } from '../utils/stop-rules';
import {
  clip,
  daysHash,
  serviceDates,
  serviceWindow,
  type ServiceDates,
} from './diff-calendars';
import type { EntityKind } from './diff-cells';
import { Hasher } from './diff-hash';
import { shapeIdsOf } from './diff-shapes';
import { tripsOf } from './diff-stop-times';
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
  /** Service dates of both sides, read on first use. */
  services?: Services;
}

interface Services {
  ref: ServiceDates;
  live: ServiceDates;
  /** Days both feeds cover, or null when their windows do not overlap. */
  common: { start: number; end: number } | null;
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
function onlyIn(
  a: Set<string>,
  b: Set<string>,
  taken = new Set<string>()
): string[] {
  return [...a].filter((id) => !b.has(id) && !taken.has(id));
}

/** Reference-only and live-only ids. */
function churn(
  refIds: Set<string>,
  liveIds: Set<string>
): { removed: string[]; added: string[] } {
  return {
    removed: onlyIn(refIds, liveIds),
    added: onlyIn(liveIds, refIds),
  };
}

interface SigGroup {
  ref: string[];
  live: string[];
}

/**
 * Removed and added ids grouped by signature; added ids only join groups.
 * Ids without a signature (null) are left out.
 */
function groupBySig(
  removed: string[],
  added: string[],
  sigRef: (id: string) => Sig | null,
  sigLive: (id: string) => Sig | null
): Map<Sig, SigGroup> {
  const groups = new Map<Sig, SigGroup>();
  for (const id of removed) {
    const sig = sigRef(id);
    if (sig === null) {
      continue;
    }
    let g = groups.get(sig);
    if (!g) {
      groups.set(sig, (g = { ref: [], live: [] }));
    }
    g.ref.push(id);
  }
  for (const id of added) {
    const sig = sigLive(id);
    if (sig !== null) {
      groups.get(sig)?.live.push(id);
    }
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
  sigRef: (id: string) => Sig | null,
  sigLive: (id: string) => Sig | null
): void {
  const { removed, added } = churn(refIds, liveIds);
  // With nothing to pair, no signature is read (the trip ones read every trip).
  const groups =
    removed.length > 0 && added.length > 0
      ? groupBySig(removed, added, sigRef, sigLive)
      : new Map<Sig, SigGroup>();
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
    `[DiffRenames] ${kind}: ${matched} matched, ` +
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
  const { removed, added } = churn(new Set(ref.keys()), new Set(live.keys()));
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
    `[DiffRenames] ${kind}: ${matched} matched, ` +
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

const CALENDAR_TABLES = ['calendar', 'calendar_dates'];

/** Both sides' service dates and their shared window, read once per context. */
function servicesOf(ctx: RenameContext): Services {
  if (!ctx.services) {
    const ref = serviceDates(ctx.ref);
    const live = serviceDates(ctx.live);
    const wr = serviceWindow(ref);
    const wl = serviceWindow(live);
    const start = wr && wl ? Math.max(wr.start, wl.start) : 0;
    const end = wr && wl ? Math.min(wr.end, wl.end) : -1;
    ctx.services = {
      ref,
      live,
      common: start <= end ? { start, end } : null,
    };
  }
  return ctx.services;
}

/** Hash of a service's days inside the shared window; null when it has none. */
function serviceSig(
  s: Services,
  dates: ServiceDates,
  id: string
): number | null {
  const days = dates.get(id);
  if (!days || !s.common) {
    return null;
  }
  const inside = clip(days, s.common.start, s.common.end);
  return inside.length > 0 ? daysHash(inside) : null;
}

/** Pair the one-sided service_ids by their days in the shared window. */
function matchServices(ctx: RenameContext): void {
  const s = servicesOf(ctx);
  matchBySig(
    ctx,
    'service_id',
    new Set(s.ref.keys()),
    new Set(s.live.keys()),
    (id) => serviceSig(s, s.ref, id),
    (id) => serviceSig(s, s.live, id)
  );
}

const TRIP_COLS = [
  'route_id',
  'direction_id',
  'trip_headsign',
  'service_id',
  'shape_id',
];
/** stop_times columns left out of a trip's stop pattern. */
const TIME_COLS = new Set(['trip_id', 'arrival_time', 'departure_time']);

/**
 * A stop pattern in `PatternReader.patternKey` layout, built from a trip's
 * rows: per row, the non-empty cells as `name=value` by column name.
 */
function rowsKey(rows: Record<string, string>[]): string {
  return rows
    .map((row) =>
      Object.keys(row)
        .filter((c) => !TIME_COLS.has(c) && row[c] !== '')
        .sort()
        .map((c) => `${c}=${row[c]}`)
        .join('\x1f')
    )
    .join('\x1e');
}

/** Hash of a pattern key, its stop_ids read through `stops` when given. */
function patternSig(key: string, stops: Map<string, string> | null): number {
  const h = new Hasher();
  for (const row of key.split('\x1e')) {
    for (const cell of row.split('\x1f')) {
      h.str(
        stops && cell.startsWith('stop_id=')
          ? `stop_id=${mapped(stops, cell.slice(8))}`
          : cell
      );
    }
    h.str('\x1e');
  }
  return h.value;
}

/**
 * Trip signatures of one side: route, direction, headsign, service, shape,
 * stop pattern and times. On the reference side, ids read through the maps
 * of earlier steps. The service counts by its days in the shared window,
 * or by its (mapped) id when it has none there.
 */
function tripSigs(
  ctx: RenameContext,
  side: 'ref' | 'live'
): (id: string) => number {
  const store = ctx[side];
  const own = side === 'live';
  const via = (m: Map<string, string>, v: string) => (own ? v : mapped(m, v));
  const s = servicesOf(ctx);
  const rows = rowsById(store, 'trips', 'trip_id', TRIP_COLS);
  const withStops = new Set(tripsOf(store));
  const p = withStops.size > 0 ? store.patternReader() : null;
  const timed = p?.hasTimes ?? true;
  const stops = own ? null : ctx.maps.stop_id;
  const pats = new Map<number, number>();
  const svc = new Map<string, string>();
  return (id) => {
    const [route, dir, headsign, service, shape] = rows.get(id)!;
    let serviceKey = svc.get(service);
    if (serviceKey === undefined) {
      const days = serviceSig(s, s[side], service);
      serviceKey =
        days !== null ? `d:${days}` : `i:${via(ctx.maps.service_id, service)}`;
      svc.set(service, serviceKey);
    }
    const h = new Hasher()
      .str(via(ctx.maps.route_id, route))
      .str(dir)
      .str(headsign)
      .str(serviceKey)
      .str(via(ctx.maps.shape_id, shape));
    if (!withStops.has(id)) {
      return h.str('\x00no-stop-times').value;
    }
    // Unedited trips read their pattern once per pattern; edited ones their rows.
    const t = p ? p.tripIndex(id) : -1;
    if (t >= 0 && !p!.isEdited(t)) {
      const k = p!.tripPattern(t);
      let sig = pats.get(k);
      if (sig === undefined) {
        sig = patternSig(p!.patternKey(k), stops);
        pats.set(k, sig);
      }
      h.num(sig);
    } else {
      h.num(patternSig(rowsKey(store.stopTimesForTrip(id)), stops));
    }
    if (timed) {
      const times = store.tripTimes(id)!;
      for (let k = 0; k < times.arr.length; k++) {
        // Empty or unreadable times count as -1.
        h.num(Number.isNaN(times.arr[k]) ? -1 : times.arr[k]);
        h.num(Number.isNaN(times.dep[k]) ? -1 : times.dep[k]);
      }
    }
    return h.value;
  };
}

/**
 * Pair the service_ids still one-sided through the trips: a reference
 * service whose matched trips all run on one live service, which gets
 * trips from no other reference service.
 */
function settleServicesByTrips(ctx: RenameContext): void {
  const map = ctx.maps.service_id;
  const s = servicesOf(ctx);
  const removed = new Set(
    onlyIn(new Set(s.ref.keys()), new Set(s.live.keys()), new Set(map.keys()))
  );
  const added = new Set(
    onlyIn(new Set(s.live.keys()), new Set(s.ref.keys()), new Set(map.values()))
  );
  if (removed.size === 0 || added.size === 0) {
    console.log('[DiffRenames] service_id: 0 settled by trips');
    return;
  }
  const svcRef = rowsById(ctx.ref, 'trips', 'trip_id', ['service_id']);
  const svcLive = rowsById(ctx.live, 'trips', 'trip_id', ['service_id']);
  const targets = new Map<string, Set<string>>();
  const sources = new Map<string, Set<string>>();
  for (const [trip, [sr]] of svcRef) {
    if (!removed.has(sr)) {
      continue;
    }
    const sl = svcLive.get(mapped(ctx.maps.trip_id, trip))?.[0];
    if (sl === undefined || !added.has(sl)) {
      continue;
    }
    (targets.get(sr) ?? targets.set(sr, new Set()).get(sr)!).add(sl);
    (sources.get(sl) ?? sources.set(sl, new Set()).get(sl)!).add(sr);
  }
  let settled = 0;
  for (const [sr, sls] of targets) {
    const [sl] = sls;
    if (sls.size === 1 && sources.get(sl)!.size === 1) {
      map.set(sr, sl);
      settled++;
    }
  }
  console.log(`[DiffRenames] service_id: ${settled} settled by trips`);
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
  { kind: 'service_id', tables: CALENDAR_TABLES, run: matchServices },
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
  {
    kind: 'trip_id',
    tables: ['trips', 'stop_times', ...CALENDAR_TABLES],
    run: (ctx) => {
      // stop_times diff by trip_id: a renamed id with stop_times on the
      // other side would name two groups there.
      let sides: {
        refStops: Set<string>;
        liveStops: Set<string>;
        sigRef: (id: string) => number;
        sigLive: (id: string) => number;
      } | null = null;
      const read = () =>
        (sides ??= {
          refStops: new Set(tripsOf(ctx.ref)),
          liveStops: new Set(tripsOf(ctx.live)),
          sigRef: tripSigs(ctx, 'ref'),
          sigLive: tripSigs(ctx, 'live'),
        });
      matchBySig(
        ctx,
        'trip_id',
        idsOf(ctx.ref, 'trips', 'trip_id'),
        idsOf(ctx.live, 'trips', 'trip_id'),
        (id) => (read().liveStops.has(id) ? null : read().sigRef(id)),
        (id) => (read().refStops.has(id) ? null : read().sigLive(id))
      );
    },
  },
  {
    kind: 'service_id',
    tables: ['trips', ...CALENDAR_TABLES],
    run: settleServicesByTrips,
  },
];

/** Rename maps, with what each step found. */
export interface Renames {
  maps: RenameMaps;
  /** Size of the step's map before each step of `RENAME_STEPS` ran. */
  before: number[];
}

/** The first `n` entries of `map`, in insertion order. */
function head(map: Map<string, string>, n: number): Map<string, string> {
  return new Map([...map].slice(0, n));
}

/**
 * Rename maps from `ref` to `live`, by content only. With `from`, the
 * steps before `from.step` keep what they found in `from.prior` and only
 * that step and the later ones run again.
 */
export function findRenames(
  ref: ReferenceStore,
  live: ReferenceStore,
  from?: { step: number; prior: Renames }
): Renames {
  const start = from?.step ?? 0;
  const maps = noRenames();
  const before = from ? from.prior.before.slice(0, start) : [];
  if (from) {
    for (const kind of Object.keys(maps) as EntityKind[]) {
      const at = RENAME_STEPS.findIndex(
        (s, i) => i >= start && s.kind === kind
      );
      const prior = from.prior.maps[kind];
      // A kind found again later is cut back to what the steps before found.
      maps[kind] = at < 0 ? prior : head(prior, from.prior.before[at]);
    }
  }
  const ctx: RenameContext = { ref, live, maps };
  for (const step of RENAME_STEPS.slice(start)) {
    before.push(maps[step.kind].size);
    step.run(ctx);
  }
  return { maps, before };
}
