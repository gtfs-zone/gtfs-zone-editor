/**
 * Reference file: compaction and the base file sweep keep the file named by
 * `referenceName`, and deleting or evicting the stored feed deletes it with
 * the base.
 * The feed database runs on fake-indexeddb, a fresh one per test. Node has no
 * OPFS, so the base files are an in-memory stand-in.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#reference-file
 */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedStore } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { StoreContext } from 'gtfs-zone-web-common/gtfs/store/store-worker-core';
import { FeedDb, storedBytes } from '../src/feed/feed-log';
import { importZip, zipCsvs } from './feed-io';

const { files } = vi.hoisted(() => ({
  /** Base file names on "disk". */
  files: new Set<string>(),
}));

vi.mock('gtfs-zone-web-common/gtfs/store/opfs-base', () => ({
  saveBaseFile: async (_store: unknown, _stream: unknown, name: string) => {
    files.add(name);
    return 1;
  },
  deleteBaseFile: async (name: string) => {
    files.delete(name);
  },
  sweepBaseFiles: async (keep: string[]) => {
    const gone = [...files].filter((f) => !keep.includes(f));
    gone.forEach((f) => files.delete(f));
    return gone;
  },
  clearBaseFiles: async () => files.clear(),
}));

const { feedWorkerApi } = await import('../src/feed/feed-worker-api');
const { deleteStoredFeed } = await import('../src/feed/feed-boot');

const FEED = zipCsvs({
  agency:
    'agency_id,agency_name,agency_url,agency_timezone\nA,Agency,https://example.com,Europe/Zurich\n',
  stops:
    'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.0,8.0\nS2,Two,47.1,8.1\n',
  routes: 'route_id,agency_id,route_short_name,route_type\nR1,A,1,3\n',
  calendar:
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWD,1,1,1,1,1,0,0,20260101,20261231\n',
  trips: 'route_id,service_id,trip_id\nR1,WD,T1\n',
  stop_times:
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,08:00:00,08:00:00,S1,1\nT1,08:10:00,08:10:00,S2,2\n',
});

/** The stored feeds, read through a fresh connection. */
async function storedFeeds() {
  const db = new FeedDb();
  try {
    return await db.list();
  } finally {
    db.close();
  }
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

beforeEach(() => {
  files.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({}) } });
});

describe('reference file', () => {
  it('is the imported base, kept through compaction and sweeps', async () => {
    const api = feedWorkerApi(await context());
    const { state } = await api.commitImport('Test', {
      url: null,
      modified: null,
    });
    const ref = state.referenceName;
    expect(ref).not.toBe('');
    expect(ref).toBe(state.baseName);
    expect([...files]).toEqual([ref]);

    await api.editFile('notes.txt', 'one');
    const second = await api.compact();
    expect(second).not.toBe(ref);
    expect(new Set(files)).toEqual(new Set([ref, second]));

    await api.editFile('notes.txt', 'two');
    const third = await api.compact();
    expect(new Set(files)).toEqual(new Set([ref, third]));
    const [rec] = await storedFeeds();
    expect(rec.referenceName).toBe(ref);
    expect(rec.baseName).toBe(third);
    // Each stand-in file is 1 byte: the base plus the reference.
    expect(storedBytes(rec)).toBe(2);

    // Opening the feed again sweeps files no feed keeps.
    files.add('base-stray.bin');
    const reopened = feedWorkerApi(await context());
    await reopened.open(state.id, third);
    expect(new Set(files)).toEqual(new Set([ref, third]));
  });

  it('is deleted with the stored feed', async () => {
    const api = feedWorkerApi(await context());
    const { state } = await api.commitImport('Test', {
      url: null,
      modified: null,
    });
    await api.editFile('notes.txt', 'one');
    await api.compact();
    expect(files.size).toBe(2);

    await deleteStoredFeed(state.id);
    expect(files.size).toBe(0);
    expect(await storedFeeds()).toEqual([]);
  });

  it('is deleted when an unedited feed is evicted', async () => {
    const first = feedWorkerApi(await context());
    const { state } = await first.commitImport('First', {
      url: null,
      modified: null,
    });
    // Compacting with no edits gives a second file, but no edits to keep.
    await first.compact();
    expect(files.size).toBe(2);

    const second = feedWorkerApi(await context());
    const { state: next } = await second.commitImport('Second', {
      url: null,
      modified: null,
    });
    expect([...files]).toEqual([next.baseName]);
    expect((await storedFeeds()).map((f) => f.id)).toEqual([next.id]);
    expect(next.id).not.toBe(state.id);
  });
});
