/**
 * Diff reference store: while the reference is open, the diff after every
 * edit, undo, redo and jump of a random sequence equals a fresh full diff,
 * as it does after re-keying a stop, a trip and a shape;
 * a patch then its undo gives an empty diff; compaction leaves the diff
 * unchanged.
 * The feed database runs on fake-indexeddb. Node has no OPFS, so base files
 * are bytes in memory, written and read by the real base file format.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-reference-store
 */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  FeedStore,
  Row,
} from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { StoreContext } from 'gtfs-zone-web-common/gtfs/store/store-worker-core';
import {
  FeedDiff,
  type DiffCounts,
  type DiffEntity,
  type DiffEntry,
  type DiffGroupEntity,
} from '../src/feed/feed-diff';
import { FeedReference } from '../src/feed/feed-reference';
import { applyPatch } from '../src/feed/patch-apply';
import { batch, deleteOp, insertOp, updateOp } from '../src/feed/patch-build';
import type { SingleGTFSPatch } from '../src/types/patch';
import { importZip, zipCsvs, type Csvs } from './feed-io';

const { files } = vi.hoisted(() => ({
  /** Base files on "disk", by name. */
  files: new Map<string, Uint8Array>(),
}));

vi.mock('gtfs-zone-web-common/gtfs/store/opfs-base', async () => {
  const { readBase, writeBase } =
    await import('gtfs-zone-web-common/gtfs/store/base-file');
  return {
    saveBaseFile: async (
      store: FeedStore,
      stream: Parameters<typeof writeBase>[1],
      name: string
    ) => {
      const chunks: { bytes: Uint8Array; at: number }[] = [];
      const size = writeBase(store, stream, {
        write: (bytes, at) => chunks.push({ bytes: bytes.slice(), at }),
      });
      const out = new Uint8Array(size);
      chunks.forEach((c) => out.set(c.bytes, c.at));
      files.set(name, out);
      return size;
    },
    loadBaseFile: async (name: string) => {
      const bytes = files.get(name);
      if (!bytes) {
        throw new Error(`no base file ${name}`);
      }
      return readBase({
        size: bytes.length,
        read: (into, at) => into.set(bytes.subarray(at, at + into.length)),
      });
    },
    deleteBaseFile: async (name: string) => {
      files.delete(name);
    },
    sweepBaseFiles: async (keep: string[]) => {
      const gone = [...files.keys()].filter((f) => !keep.includes(f));
      gone.forEach((f) => files.delete(f));
      return gone;
    },
  };
});

const { feedWorkerApi } = await import('../src/feed/feed-worker-api');

/**
 * Keyed tables (stops, calendar_dates), a keyed table re-paired on canonical
 * keys (frequencies), an all-fields table (stop_areas), stop_times, shapes.
 * stop_times holds `stop_headsign` empty: an edit that adds a column to an
 * imported store's stop_times breaks reading its unedited trips (the store's
 * column list is shared with its patterns).
 */
const CSVS: Csvs = {
  agency:
    'agency_id,agency_name,agency_url,agency_timezone\nA,Agency,https://example.com,Europe/Zurich\n',
  stops:
    'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.0,8.0\nS2,Two,47.1,8.1\nS3,Three,47.2,8.2\n',
  stop_areas: 'area_id,stop_id\nA1,S1\nA1,S2\nA2,S3\n',
  routes: 'route_id,agency_id,route_short_name,route_type\nR1,A,1,3\n',
  calendar:
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWD,1,1,1,1,1,0,0,20260101,20261231\n',
  calendar_dates:
    'service_id,date,exception_type\nWD,20260101,2\nWD,20260102,2\n',
  trips:
    'route_id,service_id,trip_id,shape_id\nR1,WD,T1,SH1\nR1,WD,T2,SH1\nR1,WD,T:3,SH2\n',
  frequencies:
    'trip_id,start_time,end_time,headway_secs\nT2,06:00:00,09:00:00,600\n',
  stop_times: [
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence,stop_headsign',
    'T1,08:00:00,08:00:00,S1,1,',
    'T1,08:10:00,08:10:00,S2,2,',
    'T1,08:20:00,08:20:00,S3,3,',
    'T2,09:00:00,09:00:00,S3,1,',
    'T2,09:15:00,09:15:00,S1,2,',
    'T:3,10:00:00,10:00:00,S2,1,',
    '',
  ].join('\n'),
  shapes: [
    'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
    'SH1,47.0,8.0,1',
    'SH1,47.1,8.1,2',
    'SH1,47.2,8.2,3',
    'SH2,47.3,8.3,1',
    '',
  ].join('\n'),
};

const STOP_IDS = ['S1', 'S2', 'S3', 'S4', 'S:5'];
const AREA_IDS = ['A1', 'A2', 'A3'];
const DATES = ['20260101', '20260102', '20260103'];
const TRIP_IDS = ['T1', 'T2', 'T:3', 'T4'];
const SHAPE_IDS = ['SH1', 'SH2', 'SH3'];
const SEQUENCES = ['1', '2', '3', '4'];
const TEXTS = ['', 'Main St', 'One', 'a:b'];
const TIMES = ['06:00:00', '6:00:00', '08:05:00', '25:30:00'];

const ACTIONS = [
  'stop.insert',
  'stop.rename',
  'stop.reid',
  'stop.delete',
  'area.insert',
  'area.move',
  'area.delete',
  'date.insert',
  'date.retype',
  'date.redate',
  'date.delete',
  'freq.retime',
  'freq.headway',
  'time.insert',
  'time.retime',
  'time.resequence',
  'time.retrip',
  'time.delete',
  'shape.insert',
  'shape.move',
  'shape.reshape',
  'shape.delete',
] as const;

interface Intent {
  action: (typeof ACTIONS)[number];
  a: number;
  b: number;
  c: number;
}

const intent: fc.Arbitrary<Intent> = fc.record({
  action: fc.constantFrom(...ACTIONS),
  a: fc.nat(),
  b: fc.nat(),
  c: fc.nat(),
});

function pick<T>(list: readonly T[], n: number): T {
  return list[n % list.length];
}

function rowsOf(s: FeedStore, table: string): Row[] {
  return s.hasTable(table) ? s.rows(table).map(({ row }) => row) : [];
}

/**
 * The op an intent makes against the store as it is now, or null when it
 * does not apply. Keys stay unique, as the editor's own forms keep them.
 * Some inserts add a column the table did not have.
 */
function opFor(s: FeedStore, i: Intent): SingleGTFSPatch | null {
  const stops = rowsOf(s, 'stops');
  const areas = rowsOf(s, 'stop_areas');
  const dates = rowsOf(s, 'calendar_dates');
  const freqs = rowsOf(s, 'frequencies');
  const times = s.tripsWithStopTimes().flatMap((t) => s.stopTimesForTrip(t));
  const points = s.shapeIds().flatMap((id) => s.shapeRows(id));
  const hasStop = (id: string) => stops.some((r) => r.stop_id === id);
  const hasArea = (area: string, stop: string) =>
    areas.some((r) => r.area_id === area && r.stop_id === stop);
  const hasDate = (date: string) => dates.some((r) => r.date === date);
  const hasTime = (trip: string, seq: string) =>
    times.some((r) => r.trip_id === trip && r.stop_sequence === seq);
  const hasPoint = (shape: string, seq: string) =>
    points.some((r) => r.shape_id === shape && r.shape_pt_sequence === seq);

  switch (i.action) {
    case 'stop.insert': {
      const id = pick(STOP_IDS, i.a);
      return hasStop(id)
        ? null
        : insertOp('stops', {
            stop_id: id,
            stop_name: pick(TEXTS, i.b),
            ...(i.c % 2 === 0 && { platform_code: 'P' }),
          });
    }
    case 'stop.rename': {
      if (!stops.length) {
        return null;
      }
      const row = pick(stops, i.a);
      return updateOp('stops', row, { ...row, stop_name: pick(TEXTS, i.b) });
    }
    case 'stop.reid': {
      if (!stops.length) {
        return null;
      }
      const row = pick(stops, i.a);
      const id = pick(STOP_IDS, i.b);
      return hasStop(id)
        ? null
        : updateOp('stops', row, { ...row, stop_id: id });
    }
    case 'stop.delete':
      return stops.length ? deleteOp('stops', pick(stops, i.a)) : null;
    case 'area.insert': {
      const area = pick(AREA_IDS, i.a);
      const stop = pick(STOP_IDS, i.b);
      return hasArea(area, stop)
        ? null
        : insertOp('stop_areas', { area_id: area, stop_id: stop });
    }
    case 'area.move': {
      if (!areas.length) {
        return null;
      }
      const row = pick(areas, i.a);
      const area = pick(AREA_IDS, i.b);
      return hasArea(area, row.stop_id)
        ? null
        : updateOp('stop_areas', row, { ...row, area_id: area });
    }
    case 'area.delete':
      return areas.length ? deleteOp('stop_areas', pick(areas, i.a)) : null;
    case 'date.insert': {
      const date = pick(DATES, i.a);
      return hasDate(date)
        ? null
        : insertOp('calendar_dates', {
            service_id: 'WD',
            date,
            exception_type: String(1 + (i.b % 2)),
          });
    }
    case 'date.retype': {
      if (!dates.length) {
        return null;
      }
      const row = pick(dates, i.a);
      return updateOp('calendar_dates', row, {
        ...row,
        exception_type: pick(['1', '2', '01'], i.b),
      });
    }
    case 'date.redate': {
      if (!dates.length) {
        return null;
      }
      const row = pick(dates, i.a);
      const date = pick(DATES, i.b);
      return hasDate(date)
        ? null
        : updateOp('calendar_dates', row, { ...row, date });
    }
    case 'date.delete':
      return dates.length ? deleteOp('calendar_dates', pick(dates, i.a)) : null;
    case 'freq.retime': {
      if (!freqs.length) {
        return null;
      }
      const row = pick(freqs, i.a);
      return updateOp('frequencies', row, {
        ...row,
        start_time: pick(TIMES, i.b),
      });
    }
    case 'freq.headway': {
      if (!freqs.length) {
        return null;
      }
      const row = pick(freqs, i.a);
      return updateOp('frequencies', row, {
        ...row,
        headway_secs: pick(['600', '0600', '900'], i.b),
      });
    }
    case 'time.insert': {
      const trip = pick(TRIP_IDS, i.a);
      const seq = pick(SEQUENCES, i.b);
      const time = pick(TIMES, i.c);
      return hasTime(trip, seq)
        ? null
        : insertOp('stop_times', {
            trip_id: trip,
            arrival_time: time,
            departure_time: time,
            stop_id: pick(STOP_IDS, i.c),
            stop_sequence: seq,
            ...(i.c % 2 === 0 && { stop_headsign: 'Town' }),
          });
    }
    case 'time.retime': {
      if (!times.length) {
        return null;
      }
      const row = pick(times, i.a);
      return updateOp('stop_times', row, {
        ...row,
        arrival_time: pick(TIMES, i.b),
      });
    }
    case 'time.resequence': {
      if (!times.length) {
        return null;
      }
      const row = pick(times, i.a);
      const seq = pick(SEQUENCES, i.b);
      return hasTime(row.trip_id, seq)
        ? null
        : updateOp('stop_times', row, { ...row, stop_sequence: seq });
    }
    case 'time.retrip': {
      if (!times.length) {
        return null;
      }
      const row = pick(times, i.a);
      const trip = pick(TRIP_IDS, i.b);
      return hasTime(trip, row.stop_sequence)
        ? null
        : updateOp('stop_times', row, { ...row, trip_id: trip });
    }
    case 'time.delete':
      return times.length ? deleteOp('stop_times', pick(times, i.a)) : null;
    case 'shape.insert': {
      const shape = pick(SHAPE_IDS, i.a);
      const seq = pick(SEQUENCES, i.b);
      return hasPoint(shape, seq)
        ? null
        : insertOp('shapes', {
            shape_id: shape,
            shape_pt_lat: `47.${i.c % 10}`,
            shape_pt_lon: `8.${i.c % 7}`,
            shape_pt_sequence: seq,
            ...(i.c % 2 === 0 && { shape_dist_traveled: String(i.c % 100) }),
          });
    }
    case 'shape.move': {
      if (!points.length) {
        return null;
      }
      const row = pick(points, i.a);
      return updateOp('shapes', row, {
        ...row,
        shape_pt_lat: pick(['46.5', '47.0', '47.00'], i.b),
      });
    }
    case 'shape.reshape': {
      if (!points.length) {
        return null;
      }
      const row = pick(points, i.a);
      const shape = pick(SHAPE_IDS, i.b);
      return hasPoint(shape, row.shape_pt_sequence)
        ? null
        : updateOp('shapes', row, { ...row, shape_id: shape });
    }
    case 'shape.delete':
      return points.length ? deleteOp('shapes', pick(points, i.a)) : null;
  }
}

/**
 * One patch from a group of intents, each op made against the store after
 * the ones before it. The ops are applied to make the next and taken back
 * before returning, so the store is unchanged.
 */
function patchFor(s: FeedStore, group: Intent[]) {
  const ops: SingleGTFSPatch[] = [];
  for (const i of group) {
    const op = opFor(s, i);
    if (op) {
      applyPatch(s, op, 'forward');
      ops.push(op);
    }
  }
  [...ops].reverse().forEach((op) => applyPatch(s, op, 'inverse'));
  return batch(ops);
}

type Step =
  | { kind: 'edit'; group: Intent[] }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'jump'; to: number }
  | { kind: 'compact' };

const step: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({
      kind: fc.constant('edit' as const),
      group: fc.array(intent, { minLength: 1, maxLength: 3 }),
    }),
  },
  { weight: 2, arbitrary: fc.constant({ kind: 'undo' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'redo' as const }) },
  {
    weight: 1,
    arbitrary: fc.record({ kind: fc.constant('jump' as const), to: fc.nat() }),
  },
  { weight: 1, arbitrary: fc.constant({ kind: 'compact' as const }) }
);

/** What a diff shows: the summary, then every entry with its entity. */
interface DiffReader {
  summary(): Record<string, DiffCounts>;
  list(table: string): (DiffEntry & { key: string })[];
  entity(table: string, key: string): DiffEntity | DiffGroupEntity | null;
}

/**
 * Everything a diff shows, entries sorted by key: an incremental update
 * may list them in another order than a full diff.
 */
function view(r: DiffReader): unknown {
  const summary = r.summary();
  const entries = Object.fromEntries(
    Object.keys(summary).map((t) => [
      t,
      r
        .list(t)
        .sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0))
        .map((e) => ({ ...e, entity: r.entity(t, e.key) })),
    ])
  );
  return { summary, entries };
}

/** A worker API over an imported feed, with its reference open. */
async function opened() {
  let store: FeedStore = (await importZip(zipCsvs(CSVS))).store;
  const ctx: StoreContext = {
    store: () => store,
    stream: () => ({}) as ReturnType<StoreContext['stream']>,
    replaceStore: (s) => {
      store = s;
    },
  };
  const reference = new FeedReference();
  const api = feedWorkerApi(ctx, reference);
  await api.commitImport('Test', { url: null, modified: null });
  await api.openReference();
  const live: DiffReader = {
    summary: () => api.diffSummary(),
    list: (t) => api.diffList(t, 0, Infinity),
    entity: (t, k) => api.diffEntity(t, k),
  };
  /** A full diff of the store as it is now. */
  const fresh = (): DiffReader => {
    const d = FeedDiff.compute(reference.store(), store);
    return {
      summary: () => d.summary(),
      list: (t) => d.list(t, 0, Infinity),
      entity: (t, k) => d.entity(store, t, k),
    };
  };
  return { api, live, fresh, store: () => store };
}

type Opened = Awaited<ReturnType<typeof opened>>;

async function run(o: Opened, s: Step): Promise<void> {
  const { api } = o;
  if (s.kind === 'edit') {
    const patch = patchFor(o.store(), s.group);
    if (patch) {
      await api.edit(patch);
    }
  } else if (s.kind === 'undo') {
    await api.undo();
  } else if (s.kind === 'redo') {
    await api.redo();
  } else if (s.kind === 'jump') {
    await api.jumpTo(s.to % (api.versions().head + 1));
  } else {
    await api.compact();
  }
}

beforeEach(() => {
  files.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({}) } });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('incremental feed diff', () => {
  it('equals a fresh full diff after every edit, undo, redo, jump and compaction', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(step, { minLength: 1, maxLength: 15 }),
        async (steps) => {
          const o = await opened();
          for (const s of steps) {
            await run(o, s);
            expect(view(o.live)).toEqual(view(o.fresh()));
          }
        }
      ),
      { numRuns: 300 }
    );
  }, 60_000);

  it('equals a full diff after re-keying a stop, a trip and a shape', async () => {
    const o = await opened();
    const reid = (
      table: string,
      rows: Row[],
      col: string,
      from: string,
      to: string
    ) =>
      rows
        .filter((r) => r[col] === from)
        .map((r) => updateOp(table, r, { ...r, [col]: to }));
    const times = () =>
      o
        .store()
        .tripsWithStopTimes()
        .flatMap((t) => o.store().stopTimesForTrip(t));
    const edit = async (ops: (SingleGTFSPatch | null)[]) => {
      await o.api.edit(batch(ops.filter((op) => op !== null))!);
      expect(view(o.live)).toEqual(view(o.fresh()));
    };

    await edit([
      ...reid('stops', rowsOf(o.store(), 'stops'), 'stop_id', 'S3', 'X3'),
      ...reid(
        'stop_areas',
        rowsOf(o.store(), 'stop_areas'),
        'stop_id',
        'S3',
        'X3'
      ),
      ...reid('stop_times', times(), 'stop_id', 'S3', 'X3'),
    ]);
    expect(Object.keys(o.api.diffSummary())).toEqual(['stops']);

    await edit([
      ...reid('trips', rowsOf(o.store(), 'trips'), 'trip_id', 'T1', 'X1'),
      ...reid('stop_times', times(), 'trip_id', 'T1', 'X1'),
    ]);
    expect(Object.keys(o.api.diffSummary()).sort()).toEqual(['stops', 'trips']);

    // Same seconds: the trip map holds, so only this trip is re-diffed.
    const [first] = o.store().stopTimesForTrip('X1');
    await edit([
      updateOp('stop_times', first, { ...first, arrival_time: '8:00:00' }),
    ]);
    expect(o.api.diffList('stop_times', 0, 10)).toMatchObject([
      { key: 'X1', formatting: true, renamedFrom: 'T1' },
    ]);

    await edit([
      ...reid('shapes', o.store().shapeRows('SH2'), 'shape_id', 'SH2', 'X2'),
      ...reid('trips', rowsOf(o.store(), 'trips'), 'shape_id', 'SH2', 'X2'),
    ]);
    expect(o.api.diffSummary().shapes).toMatchObject({
      changed: 1,
      renamed: 1,
    });

    for (let n = 0; n < 4; n++) {
      await o.api.undo();
      expect(view(o.live)).toEqual(view(o.fresh()));
    }
    expect(o.api.diffSummary()).toEqual({});
  });

  it('is empty after a patch and its undo', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(intent, { minLength: 1, maxLength: 3 }),
        async (group) => {
          const o = await opened();
          const patch = patchFor(o.store(), group);
          fc.pre(patch !== null);
          await o.api.edit(patch!);
          await o.api.undo();
          expect(o.api.diffSummary()).toEqual({});
        }
      ),
      { numRuns: 150 }
    );
  }, 60_000);

  it('is unchanged by compaction', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(step, { minLength: 1, maxLength: 10 }),
        async (steps) => {
          const o = await opened();
          for (const s of steps) {
            await run(o, s);
          }
          const before = view(o.live);
          await o.api.compact();
          expect(view(o.live)).toEqual(before);
          expect(view(o.live)).toEqual(view(o.fresh()));
        }
      ),
      { numRuns: 50 }
    );
  }, 60_000);
});
