/**
 * A page's diff cache answers only for the diff mode it was filled under:
 * it lists a table's entries once and fetches only the keys that differ,
 * every change of diff mode (on, off, a refresh after an edit) and every
 * feed swap empties it and tells listeners, and a load that spans a clear
 * leaves nothing behind. A field reads its old value, a new column without
 * one, formatting only and a rename of its id; an added entity marks no
 * field. A page's removed entities come with their reference rows from the
 * same cache, and so do a `locations.geojson` feature's two sides.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedEditEvent } from '../src/feed/editor-feed';
import type { DiffCounts, DiffEntity } from '../src/feed/feed-diff';
import type { DiffView } from '../src/modules/diff-controller';
import type { DiffFileEntity } from '../src/feed/diff-files';

type PageDiff = typeof import('../src/modules/page-diff');

const COUNTS: DiffCounts = {
  added: 0,
  removed: 0,
  changed: 1,
  formatting: 0,
  renamed: 0,
  addedColumns: [],
  removedColumns: [],
};

const ENTITIES: Record<string, DiffEntity> = {
  S1: {
    key: 'S1',
    kind: 'changed',
    changed: ['stop_name', 'stop_lat', 'platform_code'],
    formatting: false,
    reference: { stop_id: 'S1', stop_name: 'One', stop_lat: '47.0' },
    live: {
      stop_id: 'S1',
      stop_name: 'Uno',
      stop_lat: '47',
      platform_code: 'A',
    },
  },
  X2: {
    key: 'X2',
    kind: 'changed',
    changed: ['stop_id'],
    formatting: false,
    renamedFrom: 'S2',
    reference: { stop_id: 'S2' },
    live: { stop_id: 'X2' },
  },
  S3: {
    key: 'S3',
    kind: 'added',
    changed: [],
    formatting: false,
    reference: null,
    live: { stop_id: 'S3', stop_name: 'Three' },
  },
};

function fakes(on = true) {
  let view: DiffView = {
    status: on ? 'on' : 'off',
    summary: on
      ? { stops: { ...COUNTS, addedColumns: ['platform_code'] } }
      : null,
    totals: null,
  };
  const changeListeners: ((v: DiffView) => void)[] = [];
  const editListeners: ((e: FeedEditEvent) => void)[] = [];
  const replacedListeners: (() => void)[] = [];
  let gate: Promise<void> = Promise.resolve();
  const feed = {
    diffList: vi.fn(async (table: string) => {
      await gate;
      return table === 'stops'
        ? Object.values(ENTITIES).map(({ key, kind, changed, formatting }) => ({
            key,
            kind,
            changed,
            formatting,
          }))
        : [];
    }),
    diffEntities: vi.fn(async (_table: string, keys: string[]) => {
      await gate;
      return keys.flatMap((k) => ENTITIES[k] ?? []);
    }),
    diffFileEntity: vi.fn(
      async (_name: string, _key: string): Promise<DiffFileEntity | null> =>
        null
    ),
    onEdit: (l: (e: FeedEditEvent) => void) => {
      editListeners.push(l);
      return () => {};
    },
    onFeedReplaced: (l: () => void) => {
      replacedListeners.push(l);
    },
  };
  const diff = {
    get view() {
      return view;
    },
    onChange: (l: (v: DiffView) => void) => {
      changeListeners.push(l);
    },
  };
  return {
    feed,
    diff,
    setView(next: DiffView) {
      view = next;
      changeListeners.forEach((l) => l(view));
    },
    edit: () => editListeners.forEach((l) => l({} as FeedEditEvent)),
    replace: () => replacedListeners.forEach((l) => l()),
    hold(): () => void {
      let release!: () => void;
      gate = new Promise((r) => {
        release = r;
      });
      return release;
    },
  };
}

let pd: PageDiff;

beforeEach(async () => {
  vi.resetModules();
  pd = await import('../src/modules/page-diff');
});

describe('page diff cache', () => {
  it('lists a table once and fetches only keys that differ', async () => {
    const f = fakes();
    pd.installPageDiff(f);
    await pd.loadDiff('stops', ['S1', 'S9']);
    await pd.loadDiff('stops', ['S1', 'X2']);
    expect(f.feed.diffList).toHaveBeenCalledTimes(1);
    expect(f.feed.diffEntities.mock.calls).toEqual([
      ['stops', ['S1']],
      ['stops', ['X2']],
    ]);
    expect(pd.entityDiff('stops', 'S1')?.kind).toBe('changed');
    expect(pd.entityDiff('stops', 'S9')).toBeNull();
  });

  it('asks nothing while diff mode is off', async () => {
    const f = fakes(false);
    pd.installPageDiff(f);
    await pd.loadDiff('stops', ['S1']);
    expect(pd.pageDiffOn()).toBe(false);
    expect(f.feed.diffList).not.toHaveBeenCalled();
  });

  it('asks nothing for a table with no differences', async () => {
    const f = fakes();
    pd.installPageDiff(f);
    await pd.loadDiff('routes', ['R1']);
    expect(f.feed.diffList).not.toHaveBeenCalled();
  });

  it('shares one listing between entries and loads', async () => {
    const f = fakes();
    pd.installPageDiff(f);
    const listed = await pd.diffEntries('stops');
    await pd.loadDiff('stops', ['S1']);
    expect([...(listed?.keys() ?? [])]).toEqual(['S1', 'X2', 'S3']);
    expect(f.feed.diffList).toHaveBeenCalledTimes(1);
    expect(pd.tableDiffCounts('stops')?.addedColumns).toEqual([
      'platform_code',
    ]);
    expect(await pd.diffEntries('routes')).toBeNull();
  });

  it('gives no entries or counts while diff mode is off', async () => {
    const f = fakes(false);
    pd.installPageDiff(f);
    expect(await pd.diffEntries('stops')).toBeNull();
    expect(pd.tableDiffCounts('stops')).toBeNull();
  });

  it('is cleared and tells listeners on every diff mode change', async () => {
    const f = fakes();
    pd.installPageDiff(f);
    const changed = vi.fn();
    pd.onPageDiffChanged(changed);
    await pd.loadDiff('stops', ['S1']);

    f.setView({ ...f.diff.view });
    expect(pd.entityDiff('stops', 'S1')).toBeNull();
    expect(changed).toHaveBeenCalledTimes(1);

    await pd.loadDiff('stops', ['S1']);
    expect(f.feed.diffList).toHaveBeenCalledTimes(2);

    f.setView({ status: 'off', summary: null, totals: null });
    expect(pd.entityDiff('stops', 'S1')).toBeNull();
    expect(changed).toHaveBeenCalledTimes(2);
    // Off to loading changes nothing a page shows.
    f.setView({ status: 'loading', summary: null, totals: null });
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('is cleared by an edit and by a feed swap', async () => {
    const f = fakes();
    pd.installPageDiff(f);
    await pd.loadDiff('stops', ['S1']);
    f.edit();
    expect(pd.entityDiff('stops', 'S1')).toBeNull();
    await pd.loadDiff('stops', ['S1']);
    f.replace();
    expect(pd.entityDiff('stops', 'S1')).toBeNull();
  });

  it('drops a load that a clear overtook', async () => {
    const f = fakes();
    pd.installPageDiff(f);
    const release = f.hold();
    const loading = pd.loadDiff('stops', ['S1']);
    f.edit();
    release();
    await loading;
    expect(pd.entityDiff('stops', 'S1')).toBeNull();
  });
});

describe('fieldDiff', () => {
  beforeEach(async () => {
    pd.installPageDiff(fakes());
    await pd.loadDiff('stops', ['S1', 'X2', 'S3']);
  });

  it('gives the old value of a changed field', () => {
    expect(pd.fieldDiff('stops', 'S1', 'stop_name')).toEqual({
      state: 'changed',
      formatting: false,
      old: 'One',
      renamed: false,
    });
    expect(pd.fieldDiff('stops', 'S1', 'stop_lon')).toBeNull();
  });

  it('flags a field that differs in formatting only', () => {
    expect(pd.fieldDiff('stops', 'S1', 'stop_lat')).toMatchObject({
      formatting: true,
      old: '47.0',
    });
  });

  it('marks a value in a column the reference lacks, with no old value', () => {
    expect(pd.fieldDiff('stops', 'S1', 'platform_code')).toEqual({
      state: 'columnAdded',
      formatting: false,
      old: null,
      renamed: false,
    });
  });

  it('marks a renamed id with its old id', () => {
    expect(pd.fieldDiff('stops', 'X2', 'stop_id')).toMatchObject({
      old: 'S2',
      renamed: true,
    });
  });

  it('marks no field of an added entity', () => {
    expect(pd.fieldDiff('stops', 'S3', 'stop_name')).toBeNull();
  });
});

describe('removedEntities', () => {
  const removed = (key: string): DiffEntity => ({
    key,
    kind: 'removed',
    changed: [],
    formatting: false,
    reference: { stop_id: key },
    live: null,
  });
  const all = [removed('R1'), ENTITIES.S1, removed('R2')];

  function install(on: boolean) {
    const f = fakes(on);
    f.feed.diffList.mockImplementation(async () => all);
    f.feed.diffEntities.mockImplementation(async (_t, keys) =>
      all.filter((e) => keys.includes(e.key))
    );
    pd.installPageDiff(f);
    return f;
  }

  it('gives each removed entity with its reference row, fetched once', async () => {
    const f = install(true);
    const expected = [
      { key: 'R1', row: { stop_id: 'R1' } },
      { key: 'R2', row: { stop_id: 'R2' } },
    ];
    expect(await pd.removedEntities('stops')).toEqual(expected);
    expect(await pd.removedEntities('stops')).toEqual(expected);
    expect(f.feed.diffList).toHaveBeenCalledTimes(1);
    expect(f.feed.diffEntities.mock.calls).toEqual([['stops', ['R1', 'R2']]]);
  });

  it('lists and fetches again after a clear', async () => {
    const f = install(true);
    await pd.removedEntities('stops');
    f.edit();
    await pd.removedEntities('stops');
    expect(f.feed.diffList).toHaveBeenCalledTimes(2);
    expect(f.feed.diffEntities).toHaveBeenCalledTimes(2);
  });

  it('gives nothing when a clear overtook the fetch', async () => {
    const f = install(true);
    const release = f.hold();
    const loading = pd.removedEntities('stops');
    f.edit();
    release();
    expect(await loading).toEqual([]);
  });

  it('gives nothing while diff mode is off or the table does not differ', async () => {
    const f = install(false);
    expect(await pd.removedEntities('stops')).toEqual([]);
    expect(await pd.removedEntities('routes')).toEqual([]);
    expect(f.feed.diffList).not.toHaveBeenCalled();
  });

  it('refuses the tables whose entities are not rows', async () => {
    install(true);
    await expect(pd.removedEntities('stop_times')).rejects.toThrow();
    await expect(pd.removedEntities('shapes')).rejects.toThrow();
  });
});

describe('feature diffs', () => {
  const feature = (id: string, name: string): GeoJSON.Feature => ({
    type: 'Feature',
    id,
    properties: { stop_name: name },
    geometry: { type: 'Point', coordinates: [0, 0] },
  });
  const entries = [
    { key: '', kind: 'changed' as const, changed: [], formatting: false },
    {
      key: 'Z1',
      kind: 'changed' as const,
      changed: ['stop_name'],
      formatting: false,
    },
    { key: 'Z2', kind: 'removed' as const, changed: [], formatting: false },
  ];
  const sides: Record<string, DiffFileEntity> = {
    Z1: {
      ...entries[1],
      part: 'feature',
      reference: feature('Z1', 'Old'),
      live: feature('Z1', 'New'),
    },
    Z2: {
      ...entries[2],
      part: 'feature',
      reference: feature('Z2', 'Gone'),
      live: null,
    },
  };

  function install() {
    const f = fakes();
    f.setView({
      ...f.diff.view,
      summary: { 'locations.geojson': COUNTS },
    });
    f.feed.diffList.mockImplementation(async () => entries);
    f.feed.diffFileEntity.mockImplementation(
      async (_name, key) => sides[key] ?? null
    );
    pd.installPageDiff(f);
    return f;
  }

  it('fetches a differing feature once, and nothing for others', async () => {
    const f = install();
    expect(
      (await pd.loadFeatureDiff('locations.geojson', 'Z1'))?.reference
    ).toEqual(feature('Z1', 'Old'));
    await pd.loadFeatureDiff('locations.geojson', 'Z1');
    expect(await pd.loadFeatureDiff('locations.geojson', 'Z9')).toBeNull();
    expect(await pd.loadFeatureDiff('locations.geojson', '')).toBeNull();
    expect(f.feed.diffFileEntity.mock.calls).toEqual([
      ['locations.geojson', 'Z1'],
    ]);
  });

  it('gives the removed features with their reference side', async () => {
    install();
    const removed = await pd.removedFeatures('locations.geojson');
    expect(removed.map((r) => r.reference)).toEqual([feature('Z2', 'Gone')]);
  });

  it('fetches again after a clear', async () => {
    const f = install();
    await pd.loadFeatureDiff('locations.geojson', 'Z1');
    f.edit();
    await pd.loadFeatureDiff('locations.geojson', 'Z1');
    expect(f.feed.diffFileEntity).toHaveBeenCalledTimes(2);
  });
});
