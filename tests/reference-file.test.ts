/**
 * Reference file: compaction and the base file sweep keep the file named by
 * `referenceName`, and deleting the stored feed deletes it with the base.
 * Node has no IndexedDB or OPFS, so the feed database and the base files are
 * in-memory stand-ins; the worker and boot code run unchanged.
 * https://github.com/gtfs-zone/gtfs-zone-editor/blob/main/docs/architecture.md#reference-file
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedStore } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { StoreContext } from 'gtfs-zone-web-common/gtfs/store/store-worker-core';
import type { FeedLog, FeedState } from '../src/feed/feed-log';
import type { FeedPatch } from '../src/types/patch';
import { importZip, zipCsvs } from './feed-io';

const { files, stored } = vi.hoisted(() => ({
  /** Base file names on "disk". */
  files: new Set<string>(),
  /** Stored feed states by id. */
  stored: new Map<string, FeedState>(),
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

vi.mock('../src/feed/feed-log', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/feed/feed-log')>();

  /** The feed database over `stored`. */
  class FeedDb {
    async open(): Promise<void> {}
    close(): void {}
    async list(): Promise<FeedState[]> {
      return [...stored.values()];
    }
    async get(id: string): Promise<FeedState | null> {
      return stored.get(id) ?? null;
    }
    async delete(id: string): Promise<FeedState | null> {
      const rec = stored.get(id) ?? null;
      stored.delete(id);
      return rec;
    }
    async fileNames(): Promise<string[]> {
      return (await this.list()).flatMap(orig.feedFiles);
    }
  }

  /** A persistent log: `MemoryFeedLog` for patches, `stored` for state. */
  class IdbFeedLog implements FeedLog {
    readonly persistent = true;
    private readonly mem: InstanceType<typeof orig.MemoryFeedLog>;
    constructor(readonly feedId: string) {
      this.mem = new orig.MemoryFeedLog(feedId);
    }
    async state(): Promise<FeedState | null> {
      return stored.get(this.feedId) ?? null;
    }
    patches(from: number, to: number) {
      return this.mem.patches(from, to);
    }
    bridge() {
      return this.mem.bridge();
    }
    async append(state: FeedState, patch: FeedPatch): Promise<FeedState> {
      const next = await this.mem.append(state, patch);
      stored.set(next.id, next);
      return next;
    }
    async saveState(state: FeedState): Promise<void> {
      stored.set(state.id, state);
    }
    async commitBase(state: FeedState, clearPatches: boolean): Promise<void> {
      await this.mem.commitBase(state, clearPatches);
      stored.set(state.id, state);
    }
    async activate(state: FeedState) {
      const next = { ...state, lastOpened: Date.now() };
      stored.set(next.id, next);
      return { state: next, evicted: [] as string[] };
    }
  }

  return { ...orig, FeedDb, IdbFeedLog };
});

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
  stored.clear();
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
    expect(stored.get(state.id)?.referenceName).toBe(ref);
    expect(stored.get(state.id)?.baseName).toBe(third);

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
    expect(stored.size).toBe(0);
  });
});
