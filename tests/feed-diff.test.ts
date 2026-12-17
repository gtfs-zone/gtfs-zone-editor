/**
 * Full diff of the ordinary tables: with no edits the diff is empty; a
 * reference that differs only in formatting gives only formatting-flagged
 * changes, none hidden; an added, removed and changed row each show with
 * the right kind and columns; with duplicate keys an entry shows the live
 * row it was matched with, not the first row with that key. A column with
 * values on one side only is reported once per table and flags only the rows
 * with a value there; a column empty in every row counts as absent.
 * A re-keyed stop or route that pairs by content is one renamed entry, and
 * rows that only point at it stay unchanged; an ambiguous one stays removed
 * and added. A re-keyed trip pairs its stop_times, which have no entry
 * unless their rows differ; a re-keyed shape with the same points is one
 * renamed shape with no differing point. A re-keyed service defined in
 * calendar_dates only is one renamed calendar_dates entry, its date rows
 * unchanged; one with a calendar row shows on calendar only, and adding a
 * calendar row for it drops the calendar_dates entry.
 * Asking for many keys at once gives only the ones that differ.
 * The feed database runs on fake-indexeddb, a fresh one per test. Node has no
 * OPFS, so base files are bytes in memory, written and read by the real
 * base file format.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedStore } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { StoreContext } from 'gtfs-zone-web-common/gtfs/store/store-worker-core';
import { FeedDiff } from '../src/feed/feed-diff';
import { batch, deleteOp, insertOp, updateOp } from '../src/feed/patch-build';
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

/** The fixture of tests/reference-store.test.ts. */
const CSVS: Csvs = {
  agency:
    'agency_id,agency_name,agency_url,agency_timezone\nA,Agency,https://example.com,Europe/Zurich\n',
  stops:
    'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.0,8.0\nS2,Two,47.1,8.1\n',
  routes:
    'route_id,agency_id,route_short_name,route_type,network_id\nR1,A,1,3,N1\n',
  calendar:
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWD,1,1,1,1,1,0,0,20260101,20261231\n',
  trips: 'route_id,service_id,trip_id,shape_id\nR1,WD,T1,SH1\n',
  stop_times:
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,08:00:00,08:00:00,S1,1\nT1,08:10:00,08:10:00,S2,2\n',
  shapes:
    'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nSH1,47.0,8.0,1\nSH1,47.1,8.1,2\n',
};

/** A table's summary with no differences. */
const NONE = {
  added: 0,
  removed: 0,
  changed: 0,
  formatting: 0,
  renamed: 0,
  addedColumns: [],
  removedColumns: [],
};

/** Stops with a `platform_code` column: a value on S1, `""` on S2. */
const PLATFORMS: Csvs = {
  ...CSVS,
  stops:
    'stop_id,stop_name,stop_lat,stop_lon,platform_code\nS1,One,47.0,8.0,A\nS2,Two,47.1,8.1,\n',
};

/** A worker API over an imported, committed feed. */
async function imported(csvs: Csvs = CSVS) {
  let store: FeedStore = (await importZip(zipCsvs(csvs))).store;
  const ctx: StoreContext = {
    store: () => store,
    stream: () => ({}) as ReturnType<StoreContext['stream']>,
    replaceStore: (s) => {
      store = s;
    },
  };
  const api = feedWorkerApi(ctx);
  await api.commitImport('Test', { url: null, modified: null });
  return api;
}

beforeEach(() => {
  files.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({}) } });
});

describe('feed diff', () => {
  it('is empty with no edits', async () => {
    const api = await imported();
    await api.openReference();
    expect(api.diffSummary()).toEqual({});
    expect(api.diffList('stops', 0, 100)).toEqual([]);
    expect(api.diffEntity('stops', 'S1')).toBeNull();
  });

  it('flags a formatting-only reference as formatting, hiding nothing', async () => {
    const withFrequency: Csvs = {
      ...CSVS,
      routes:
        'route_id,agency_id,route_short_name,route_type,route_color\nR1,A,1,3,FF0000\n',
      frequencies:
        'trip_id,start_time,end_time,headway_secs\nT1,08:00:00,09:00:00,600\n',
    };
    const reformatted: Csvs = {
      ...withFrequency,
      stops:
        'stop_id,stop_name,stop_lat,stop_lon,stop_desc\nS1,One,47,8.0,\nS2,Two,47.1,8.1,\n',
      routes:
        'route_id,agency_id,route_short_name,route_type,route_color\nR1,A,1,3.0,ff0000\n',
      frequencies:
        'trip_id,start_time,end_time,headway_secs\nT1,8:00:00,9:00:00,600\n',
    };
    const ref = (await importZip(zipCsvs(withFrequency))).store;
    const live = (await importZip(zipCsvs(reformatted))).store;
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      frequencies: { ...NONE, changed: 1, formatting: 1 },
      routes: { ...NONE, changed: 1, formatting: 1 },
      stops: { ...NONE, changed: 1, formatting: 1 },
    });
    expect(diff.list('stops', 0, 10)).toEqual([
      { key: 'S1', kind: 'changed', changed: ['stop_lat'], formatting: true },
    ]);
    expect(diff.list('routes', 0, 10)).toEqual([
      {
        key: 'R1',
        kind: 'changed',
        changed: ['route_type', 'route_color'],
        formatting: true,
      },
    ]);
    // The key's start time differs in formatting only, so the rows pair.
    expect(diff.list('frequencies', 0, 10)).toEqual([
      {
        key: 'T1:8:00:00',
        kind: 'changed',
        changed: ['start_time', 'end_time'],
        formatting: true,
      },
    ]);
    expect(diff.entity(live, 'frequencies', 'T1:8:00:00')).toMatchObject({
      reference: { start_time: '08:00:00' },
      live: { start_time: '8:00:00' },
    });
  });

  it('shows an added, a removed and a changed row', async () => {
    const api = await imported();
    const s1 = {
      stop_id: 'S1',
      stop_name: 'One',
      stop_lat: '47.0',
      stop_lon: '8.0',
    };
    const s2 = {
      stop_id: 'S2',
      stop_name: 'Two',
      stop_lat: '47.1',
      stop_lon: '8.1',
    };
    const s3 = {
      stop_id: 'S3',
      stop_name: 'Three',
      stop_lat: '47.2',
      stop_lon: '8.2',
    };
    const patch = batch([
      insertOp('stops', s3),
      deleteOp('stops', s2),
      updateOp('stops', s1, { ...s1, stop_name: 'Uno', stop_lat: '47.00' }),
    ]);
    await api.edit(patch!);
    await api.openReference();

    expect(api.diffSummary()).toEqual({
      stops: { ...NONE, added: 1, removed: 1, changed: 1 },
    });
    const list = api.diffList('stops', 0, 10);
    expect(list).toHaveLength(3);
    expect(list.find((e) => e.key === 'S3')).toEqual({
      key: 'S3',
      kind: 'added',
      changed: [],
      formatting: false,
    });
    expect(list.find((e) => e.key === 'S2')).toEqual({
      key: 'S2',
      kind: 'removed',
      changed: [],
      formatting: false,
    });
    // A real change next to a formatting one is not formatting only.
    expect(list.find((e) => e.key === 'S1')).toEqual({
      key: 'S1',
      kind: 'changed',
      changed: ['stop_name', 'stop_lat'],
      formatting: false,
    });
    expect(api.diffList('stops', 1, 1)).toEqual([list[1]]);

    expect(api.diffEntity('stops', 'S1')).toMatchObject({
      reference: { stop_name: 'One', stop_lat: '47.0' },
      live: { stop_name: 'Uno', stop_lat: '47.00' },
    });
    expect(api.diffEntity('stops', 'S2')).toMatchObject({
      kind: 'removed',
      reference: s2,
      live: null,
    });
    expect(api.diffEntity('stops', 'S3')).toMatchObject({
      kind: 'added',
      reference: null,
      live: s3,
    });

    api.closeReference();
    expect(() => api.diffSummary()).toThrow(/no diff/);
  });

  it('gives the differing entities of many keys in one call', async () => {
    const api = await imported();
    const s1 = {
      stop_id: 'S1',
      stop_name: 'One',
      stop_lat: '47.0',
      stop_lon: '8.0',
    };
    await api.edit(
      batch([updateOp('stops', s1, { ...s1, stop_name: 'Uno' })])!
    );
    await api.openReference();

    const entities = api.diffEntities('stops', ['S2', 'S1', 'nope']);
    expect(entities).toHaveLength(1);
    expect(entities[0]).toMatchObject({
      key: 'S1',
      kind: 'changed',
      changed: ['stop_name'],
      reference: { stop_name: 'One' },
      live: { stop_name: 'Uno' },
    });
    expect(api.diffEntities('stops', [])).toEqual([]);
  });

  it('shows the matched live row when keys are duplicated', async () => {
    const ref = (
      await importZip(
        zipCsvs({
          ...CSVS,
          stops:
            'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.0,8.0\nS1,Two,47.1,8.1\nS1,Three,47.2,8.2\n',
        })
      )
    ).store;
    const live = (
      await importZip(
        zipCsvs({
          ...CSVS,
          stops:
            'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.0,8.0\nS1,Two,47.10,8.1\nS1,Drei,47.2,8.2\n',
        })
      )
    ).store;
    const diff = FeedDiff.compute(ref, live);

    expect(diff.list('stops', 0, 10)).toEqual([
      { key: 'S1', kind: 'changed', changed: ['stop_lat'], formatting: true },
      { key: 'S1#2', kind: 'removed', changed: [], formatting: false },
      { key: 'S1#3', kind: 'added', changed: [], formatting: false },
    ]);
    expect(diff.entity(live, 'stops', 'S1')).toMatchObject({
      reference: { stop_name: 'Two', stop_lat: '47.1' },
      live: { stop_name: 'Two', stop_lat: '47.10' },
    });
    expect(diff.entity(live, 'stops', 'S1#2')).toMatchObject({
      reference: { stop_name: 'Three' },
      live: null,
    });
    expect(diff.entity(live, 'stops', 'S1#3')).toMatchObject({
      reference: null,
      live: { stop_name: 'Drei' },
    });
  });

  it('reports a column added in live once, flagging only rows with a value', async () => {
    const ref = (await importZip(zipCsvs(CSVS))).store;
    const live = (await importZip(zipCsvs(PLATFORMS))).store;
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      stops: { ...NONE, changed: 1, addedColumns: ['platform_code'] },
    });
    expect(diff.list('stops', 0, 10)).toEqual([
      {
        key: 'S1',
        kind: 'changed',
        changed: ['platform_code'],
        formatting: false,
      },
    ]);
  });

  it('reports a column present only in the reference as removed', async () => {
    const ref = (await importZip(zipCsvs(PLATFORMS))).store;
    const live = (await importZip(zipCsvs(CSVS))).store;
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      stops: { ...NONE, changed: 1, removedColumns: ['platform_code'] },
    });
    expect(diff.list('stops', 0, 10)).toEqual([
      {
        key: 'S1',
        kind: 'changed',
        changed: ['platform_code'],
        formatting: false,
      },
    ]);
  });

  it('ignores a column written empty in every row on one side', async () => {
    const ref = (await importZip(zipCsvs(CSVS))).store;
    const live = (
      await importZip(
        zipCsvs({
          ...CSVS,
          stops:
            'stop_id,stop_name,stop_lat,stop_lon,platform_code\nS1,One,47.0,8.0,\nS2,Two,47.1,8.1,\n',
        })
      )
    ).store;
    expect(FeedDiff.compute(ref, live).summary()).toEqual({});
    expect(FeedDiff.compute(live, ref).summary()).toEqual({});
  });

  it('is empty after an insert that adds a column, then its undo', async () => {
    const api = await imported();
    const s3 = {
      stop_id: 'S3',
      stop_name: 'Three',
      stop_lat: '47.2',
      stop_lon: '8.2',
      platform_code: 'A',
    };
    await api.edit(batch([insertOp('stops', s3)])!);
    await api.undo();
    await api.openReference();
    expect(api.diffSummary()).toEqual({});
  });

  it('follows an edit, its undo and its redo while the reference is open', async () => {
    const api = await imported();
    await api.openReference();
    const s1 = {
      stop_id: 'S1',
      stop_name: 'One',
      stop_lat: '47.0',
      stop_lon: '8.0',
    };
    const t1 = {
      trip_id: 'T1',
      arrival_time: '08:00:00',
      departure_time: '08:00:00',
      stop_id: 'S1',
      stop_sequence: '1',
    };
    await api.edit(
      batch([
        updateOp('stops', s1, { ...s1, stop_name: 'Uno', platform_code: 'A' }),
        updateOp('stop_times', t1, { ...t1, arrival_time: '07:59:00' }),
      ])!
    );
    const edited = {
      stops: { ...NONE, changed: 1, addedColumns: ['platform_code'] },
      stop_times: { ...NONE, changed: 1 },
    };
    expect(api.diffSummary()).toEqual(edited);
    expect(api.diffList('stops', 0, 10)).toEqual([
      {
        key: 'S1',
        kind: 'changed',
        changed: ['stop_name', 'platform_code'],
        formatting: false,
      },
    ]);
    await api.undo();
    expect(api.diffSummary()).toEqual({});
    await api.redo();
    expect(api.diffSummary()).toEqual(edited);
  });
});

describe('feed diff: renames', () => {
  const store = async (csvs: Csvs) => (await importZip(zipCsvs(csvs))).store;

  it('shows a re-keyed stop as one renamed entry; rows naming it are unchanged', async () => {
    const withChild: Csvs = {
      ...CSVS,
      stops:
        'stop_id,stop_name,stop_lat,stop_lon,parent_station\nS1,One,47.0,8.0,\nS2,Two,47.1,8.1,\nS3,Three,47.0,8.0,S1\n',
      transfers: 'from_stop_id,to_stop_id,transfer_type\nS1,S2,0\n',
    };
    const ref = await store(withChild);
    const live = await store({
      ...withChild,
      stops: withChild.stops
        .replace('S1,One', 'X1,One')
        .replace(',S1\n', ',X1\n'),
      transfers: withChild.transfers.replace('S1,', 'X1,'),
      stop_times: CSVS.stop_times.replace(',S1,', ',X1,'),
    });
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      stops: { ...NONE, changed: 1, renamed: 1 },
    });
    expect(diff.list('stops', 0, 10)).toEqual([
      {
        key: 'X1',
        kind: 'changed',
        changed: ['stop_id'],
        formatting: false,
        renamedFrom: 'S1',
      },
    ]);
    expect(diff.entity(live, 'stops', 'X1')).toMatchObject({
      reference: { stop_id: 'S1' },
      live: { stop_id: 'X1' },
    });
  });

  it('shows a re-keyed route as one renamed entry; its trips are unchanged', async () => {
    const ref = await store(CSVS);
    const live = await store({
      ...CSVS,
      routes: CSVS.routes.replace('R1,', 'X1,'),
      trips: CSVS.trips.replace('R1,', 'X1,'),
    });
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      routes: { ...NONE, changed: 1, renamed: 1 },
    });
    expect(diff.list('routes', 0, 10)).toEqual([
      {
        key: 'X1',
        kind: 'changed',
        changed: ['route_id'],
        formatting: false,
        renamedFrom: 'R1',
      },
    ]);
  });

  it('pairs the stop_times of a re-keyed trip; equal ones have no entry', async () => {
    const ref = await store(CSVS);
    const rekeyed = {
      ...CSVS,
      trips: CSVS.trips.replace(',T1,', ',X1,'),
      stop_times: CSVS.stop_times.replaceAll('T1,', 'X1,'),
    };
    const live = await store(rekeyed);
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      trips: { ...NONE, changed: 1, renamed: 1 },
    });
    expect(diff.list('trips', 0, 10)).toMatchObject([
      { key: 'X1', changed: ['trip_id'], renamedFrom: 'T1' },
    ]);
  });

  it('keys the stop_times of a re-keyed trip by its live id', async () => {
    const ref = await store(CSVS);
    // Times in seconds match, so the trip still pairs by content.
    const live = await store({
      ...CSVS,
      trips: CSVS.trips.replace(',T1,', ',X1,'),
      stop_times: CSVS.stop_times
        .replaceAll('T1,', 'X1,')
        .replace('08:10:00,08:10:00', '8:10:00,8:10:00'),
    });
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary().stop_times).toEqual({
      ...NONE,
      changed: 1,
      formatting: 1,
      renamed: 1,
    });
    expect(diff.list('stop_times', 0, 10)).toEqual([
      {
        key: 'X1',
        kind: 'changed',
        changed: ['arrival_time', 'departure_time'],
        formatting: true,
        rows: { added: 0, removed: 0, changed: 1, formatting: 1 },
        renamedFrom: 'T1',
      },
    ]);
    const entity = diff.entity(live, 'stop_times', 'X1');
    expect(entity && 'pairs' in entity && entity.pairs).toMatchObject([
      {
        kind: 'unchanged',
        reference: { trip_id: 'T1' },
        live: { trip_id: 'X1' },
      },
      { kind: 'changed', changed: ['arrival_time', 'departure_time'] },
    ]);
  });

  it('shows a re-keyed shape with the same points as one renamed shape', async () => {
    const ref = await store(CSVS);
    const live = await store({
      ...CSVS,
      trips: CSVS.trips.replace(',SH1', ',X1'),
      shapes: CSVS.shapes.replaceAll('SH1,', 'X1,'),
    });
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      shapes: { ...NONE, changed: 1, renamed: 1 },
    });
    expect(diff.list('shapes', 0, 10)).toEqual([
      {
        key: 'X1',
        kind: 'changed',
        changed: ['shape_id'],
        formatting: false,
        rows: { added: 0, removed: 0, changed: 0, formatting: 0 },
        renamedFrom: 'SH1',
      },
    ]);
    const entity = diff.entity(live, 'shapes', 'X1');
    expect(entity && 'pairs' in entity && entity.pairs).toMatchObject([
      {
        kind: 'unchanged',
        reference: { shape_id: 'SH1' },
        live: { shape_id: 'X1' },
      },
      {
        kind: 'unchanged',
        reference: { shape_id: 'SH1' },
        live: { shape_id: 'X1' },
      },
    ]);
  });

  /** A weekend service in calendar_dates only, with a trip on it. */
  const WEEKEND: Csvs = {
    ...CSVS,
    calendar_dates:
      'service_id,date,exception_type\nWE,20260103,1\nWE,20260104,1\n',
    trips: CSVS.trips + 'R1,WE,T2,SH1\n',
  };

  it('shows a re-keyed calendar_dates-only service as one renamed calendar_dates entry', async () => {
    const ref = await store(WEEKEND);
    const live = await store({
      ...WEEKEND,
      calendar_dates: WEEKEND.calendar_dates.replaceAll('WE,', 'X1,'),
      trips: WEEKEND.trips.replace(',WE,', ',X1,'),
    });
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      calendar_dates: { ...NONE, changed: 1, renamed: 1 },
    });
    expect(diff.list('calendar_dates', 0, 10)).toEqual([
      {
        key: 'X1',
        kind: 'changed',
        changed: ['service_id'],
        formatting: false,
        renamedFrom: 'WE',
      },
    ]);
    expect(diff.entity(live, 'calendar_dates', 'X1')).toEqual({
      key: 'X1',
      kind: 'changed',
      changed: ['service_id'],
      formatting: false,
      renamedFrom: 'WE',
      reference: { service_id: 'WE' },
      live: { service_id: 'X1' },
    });
    expect(diff.entity(live, 'calendar_dates', 'X1:20260103')).toBeNull();
  });

  it('shows a re-keyed service with a calendar row on calendar only', async () => {
    const withDates: Csvs = {
      ...CSVS,
      calendar_dates: 'service_id,date,exception_type\nWD,20260101,2\n',
    };
    const ref = await store(withDates);
    const live = await store({
      ...withDates,
      calendar: withDates.calendar.replace('WD,', 'X1,'),
      calendar_dates: withDates.calendar_dates.replace('WD,', 'X1,'),
      trips: withDates.trips.replace(',WD,', ',X1,'),
    });
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      calendar: { ...NONE, changed: 1, renamed: 1 },
    });
  });

  it('drops the calendar_dates entry once a calendar row is added for the service', async () => {
    const api = await imported(WEEKEND);
    await api.openReference();
    const dates = [
      { service_id: 'WE', date: '20260103', exception_type: '1' },
      { service_id: 'WE', date: '20260104', exception_type: '1' },
    ];
    const trip = {
      route_id: 'R1',
      service_id: 'WE',
      trip_id: 'T2',
      shape_id: 'SH1',
    };
    await api.edit(
      batch([
        ...dates.map((r) =>
          updateOp('calendar_dates', r, { ...r, service_id: 'X1' })
        ),
        updateOp('trips', trip, { ...trip, service_id: 'X1' }),
      ])!
    );
    expect(api.diffSummary()).toEqual({
      calendar_dates: { ...NONE, changed: 1, renamed: 1 },
    });
    await api.edit(
      batch([
        insertOp('calendar', {
          service_id: 'X1',
          monday: '0',
          tuesday: '0',
          wednesday: '0',
          thursday: '0',
          friday: '0',
          saturday: '0',
          sunday: '0',
          start_date: '20260101',
          end_date: '20261231',
        }),
      ])!
    );
    const summary = api.diffSummary();
    expect(summary.calendar_dates).toBeUndefined();
    expect(summary.calendar).toEqual({ ...NONE, added: 1 });
  });

  it('keeps an ambiguous re-keyed stop as removed and added', async () => {
    const twins: Csvs = {
      ...CSVS,
      stops:
        'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.0,8.0\nS2,One,47.0,8.0001\n',
    };
    const ref = await store(twins);
    const live = await store({
      ...twins,
      stops: twins.stops.replace('S1,', 'X1,').replace('S2,', 'X2,'),
    });
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary().stops).toEqual({ ...NONE, added: 2, removed: 2 });
  });

  it('follows a route re-keyed by an edit', async () => {
    const api = await imported();
    await api.openReference();
    const r1 = {
      route_id: 'R1',
      agency_id: 'A',
      route_short_name: '1',
      route_type: '3',
      network_id: 'N1',
    };
    await api.edit(batch([updateOp('routes', r1, { ...r1, route_id: 'X1' })])!);
    expect(api.diffSummary().routes).toEqual({
      ...NONE,
      changed: 1,
      renamed: 1,
    });
    await api.undo();
    expect(api.diffSummary()).toEqual({});
  });
});
