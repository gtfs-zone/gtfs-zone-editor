/**
 * Reference store: `openReference()` loads the reference file as a
 * read-only store holding the rows as imported, `closeReference()` drops it,
 * a failed load (full disk, out of memory, session mode) leaves none, and on
 * an unedited feed key lookups and `where` read the same rows from it as from
 * the live store.
 * The feed database runs on fake-indexeddb, a fresh one per test. Node has no
 * OPFS, so base files are bytes in memory, written and read by the real
 * base file format.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-reference-store
 */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  FeedStore,
  Row,
} from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { StoreContext } from 'gtfs-zone-web-common/gtfs/store/store-worker-core';
import { FeedReference, type ReferenceStore } from '../src/feed/feed-reference';
import type { Cond } from '../src/feed/feed-worker-api';
import { MEMORY_MESSAGE, QUOTA_MESSAGE } from '../src/feed/quota';
import { importZip, zipCsvs } from './feed-io';

const { files, failNextLoad } = vi.hoisted(() => ({
  /** Base files on "disk", by name. */
  files: new Map<string, Uint8Array>(),
  /** An error the next `loadBaseFile` throws, once. */
  failNextLoad: { error: null as unknown },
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
      if (failNextLoad.error) {
        const err = failNextLoad.error;
        failNextLoad.error = null;
        throw err;
      }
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

const { feedWorkerApi, where } = await import('../src/feed/feed-worker-api');
const { keyOf, rowByKey } = await import('../src/feed/patch-apply');

const FEED = zipCsvs({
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
});

/** Every row of `table`, stop_times per trip and shapes per shape. */
function allRows(s: ReferenceStore, table: string): Row[] {
  if (table === 'stop_times') {
    return s.tripsWithStopTimes().flatMap((id) => s.stopTimesForTrip(id));
  }
  if (table === 'shapes') {
    return s.shapeIds().flatMap((id) => s.shapeRows(id));
  }
  return s.rows(table).map((r) => r.row);
}

/** Every table's rows and every non-table entry, by name. */
function contents(s: ReferenceStore) {
  return {
    tables: Object.fromEntries(
      s
        .tableNames()
        .sort()
        .map((t) => [t, allRows(s, t)])
    ),
    files: Object.fromEntries(
      s
        .fileNames()
        .sort()
        .map((f) => [f, s.file(f)])
    ),
  };
}

/** A worker context over a freshly imported store. */
async function context(): Promise<StoreContext> {
  let store: FeedStore = (await importZip(FEED)).store;
  return {
    store: () => store,
    stream: () => ({}) as ReturnType<StoreContext['stream']>,
    replaceStore: (s) => {
      store = s;
    },
  };
}

/** A worker API over an imported, committed feed, and its reference. */
async function imported() {
  const reference = new FeedReference();
  const ctx = await context();
  const api = feedWorkerApi(ctx, reference);
  await api.commitImport('Test', { url: null, modified: null });
  return { api, ctx, reference };
}

beforeEach(() => {
  files.clear();
  failNextLoad.error = null;
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({}) } });
});

describe('reference store', () => {
  it('holds the imported rows, not the edits made since', async () => {
    const { api, ctx, reference } = await imported();
    await api.editFile('notes.txt', 'edited');
    await api.compact();

    const counts = await api.openReference();
    expect(reference.isOpen).toBe(true);
    const ref = reference.store();
    const asImported = (await importZip(FEED)).store;
    expect(contents(ref)).toEqual(contents(asImported));
    expect(counts).toEqual(asImported.counts());
    expect(ref.file('notes.txt')).toBeNull();
    expect(ctx.store().file('notes.txt')).not.toBeNull();
  });

  it('is gone after closeReference', async () => {
    const { api, reference } = await imported();
    await api.openReference();
    api.closeReference();
    expect(reference.isOpen).toBe(false);
    expect(() => reference.store()).toThrow(/no reference open/);
  });

  it('opens and closes again as no-ops', async () => {
    const { api, reference } = await imported();
    api.closeReference();
    expect(reference.isOpen).toBe(false);
    await api.openReference();
    const first = reference.store();
    await api.openReference();
    expect(reference.store()).toBe(first);
  });

  it('refuses every write', async () => {
    const { api, reference } = await imported();
    await api.openReference();
    const ref = reference.store() as FeedStore;
    const before = contents(ref);
    expect(() => ref.insertRow('stops', { stop_id: 'S3' })).toThrow(
      /read-only/
    );
    expect(() => ref.updateRow('stops', 0, { stop_id: 'X' })).toThrow(
      /read-only/
    );
    expect(() => ref.deleteRow('stops', 0)).toThrow(/read-only/);
    expect(() => ref.setTripStopTimes('T1', [])).toThrow(/read-only/);
    expect(() => ref.setShape('SH1', [])).toThrow(/read-only/);
    expect(() => ref.setFile('notes.txt', new Uint8Array())).toThrow(
      /read-only/
    );
    expect(() => ref.ensureTable('levels', ['level_id'])).toThrow(/read-only/);
    expect(() => ref.fold()).toThrow(/read-only/);
    expect(() => {
      ref.editCount = 1;
    }).toThrow(/read-only/);
    expect(contents(ref)).toEqual(before);
  });

  it('keeps nothing when the disk is full', async () => {
    const { api, reference } = await imported();
    failNextLoad.error = new DOMException('full', 'QuotaExceededError');
    await expect(api.openReference()).rejects.toThrow(QUOTA_MESSAGE);
    expect(reference.isOpen).toBe(false);
    // The next try loads it.
    await api.openReference();
    expect(reference.isOpen).toBe(true);
  });

  it('names an out-of-memory load and keeps nothing', async () => {
    const { api, reference } = await imported();
    failNextLoad.error = new RangeError('Array buffer allocation failed');
    await expect(api.openReference()).rejects.toThrow(MEMORY_MESSAGE);
    expect(reference.isOpen).toBe(false);
  });

  it('fails loudly in session mode', async () => {
    vi.stubGlobal('navigator', { storage: {} });
    const { api, reference } = await imported();
    await expect(api.openReference()).rejects.toThrow(/no reference file/);
    expect(reference.isOpen).toBe(false);
  });

  it('reads the same rows as the live store on an unedited feed', async () => {
    const { api, ctx, reference } = await imported();
    await api.openReference();
    const ref = reference.store();
    const live = ctx.store();
    expect(ref.tableNames().sort()).toEqual(live.tableNames().sort());
    for (const table of ref.tableNames()) {
      const rows = allRows(ref, table);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        const key = keyOf(table, row);
        const hit = rowByKey(ref, table, key);
        expect(hit).toEqual(row);
        expect(hit).toEqual(rowByKey(live, table, key));
      }
    }
    const queries: [string, Cond[]][] = [
      ['stops', [{ col: 'stop_id', eq: 'S2' }]],
      ['stops', [{ col: 'stop_name', in: ['One', 'Two'] }]],
      ['trips', [{ col: 'route_id', eq: 'R1' }]],
      ['stop_times', [{ col: 'trip_id', eq: 'T1' }]],
      ['stop_times', [{ col: 'stop_id', in: ['S2'] }]],
      ['shapes', [{ col: 'shape_id', eq: 'SH1' }]],
      ['calendar', [{ col: 'start_date', gt: '20251231' }]],
    ];
    for (const [table, conds] of queries) {
      const got = where(ref, table, conds);
      expect(got.length).toBeGreaterThan(0);
      expect(got).toEqual(where(live, table, conds));
    }
  });
});
