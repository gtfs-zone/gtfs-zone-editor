/**
 * Diff of non-table files: a passthrough file only in live is added, only
 * in the reference removed, with other bytes changed, and gives both texts
 * (none when either side is not text); the same bytes give no entry.
 * `locations.geojson` gives one entry per feature id, its columns the
 * differing geometry and property names; a file differing only in spacing
 * or order is one formatting-only whole-file entry, never hidden; a change
 * beside `features` is a whole-file change; a file not readable per feature
 * compares by bytes. Files sit in the summary under their file name.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WHOLE_FILE } from '../src/feed/diff-files';
import { FeedDiff } from '../src/feed/feed-diff';
import { importZip, zipCsvs } from './feed-io';

const CSVS = {
  agency:
    'agency_id,agency_name,agency_url,agency_timezone\nA,Agency,https://example.com,Europe/Zurich\n',
  stops: 'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.0,8.0\n',
};

const ZONE = 'locations.geojson';

function zone(id: string, name: string, lon = 8): GeoJSON.Feature {
  return {
    type: 'Feature',
    id,
    properties: { stop_name: name },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [lon, 47],
          [lon + 0.1, 47],
          [lon + 0.1, 47.1],
          [lon, 47],
        ],
      ],
    },
  };
}

function collection(features: GeoJSON.Feature[], indent?: number): string {
  return JSON.stringify({ type: 'FeatureCollection', features }, null, indent);
}

/** The diff of a reference and a live feed holding `ref` and `live` files. */
async function diffOf(
  ref: Record<string, string | Uint8Array>,
  live: Record<string, string | Uint8Array>
) {
  const a = (await importZip(zipCsvs(CSVS, ref))).store;
  const b = (await importZip(zipCsvs(CSVS, live))).store;
  const d = FeedDiff.compute(a, b);
  return {
    summary: () => d.summary(),
    list: (name: string) => d.list(name, 0, Infinity),
    entity: (name: string, key: string) => d.fileEntity(b, name, key),
  };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('passthrough files', () => {
  it('gives no entry for the same bytes', async () => {
    const d = await diffOf({ 'notes.md': 'hi' }, { 'notes.md': 'hi' });
    expect(d.summary()).toEqual({});
  });

  it('lists an added, a removed and a changed file with both texts', async () => {
    const d = await diffOf(
      { 'gone.md': 'old', 'notes.md': 'one' },
      { 'new.md': 'fresh', 'notes.md': 'two' }
    );
    expect(Object.keys(d.summary()).sort()).toEqual([
      'gone.md',
      'new.md',
      'notes.md',
    ]);
    expect(d.summary()['notes.md']).toMatchObject({
      added: 0,
      removed: 0,
      changed: 1,
      addedColumns: [],
      removedColumns: [],
    });
    expect(d.list('new.md')).toEqual([
      { key: WHOLE_FILE, kind: 'added', changed: [], formatting: false },
    ]);
    expect(d.list('gone.md')[0].kind).toBe('removed');
    expect(d.entity('notes.md', WHOLE_FILE)).toEqual({
      key: WHOLE_FILE,
      kind: 'changed',
      changed: [],
      formatting: false,
      part: 'file',
      reference: 'one',
      live: 'two',
      binary: false,
    });
    expect(d.entity('gone.md', WHOLE_FILE)).toMatchObject({
      reference: 'old',
      live: null,
    });
  });

  it('gives no text when a side is not UTF-8', async () => {
    const d = await diffOf(
      { 'logo.png': new Uint8Array([0x89, 0xff, 0xfe]) },
      { 'logo.png': new Uint8Array([0x89, 0xff, 0xfd]) }
    );
    expect(d.entity('logo.png', WHOLE_FILE)).toMatchObject({
      kind: 'changed',
      reference: null,
      live: null,
      binary: true,
    });
  });
});

describe('locations.geojson', () => {
  it('lists features added, removed and changed by id', async () => {
    const d = await diffOf(
      { [ZONE]: collection([zone('Z1', 'One'), zone('Z2', 'Two')]) },
      {
        [ZONE]: collection([
          zone('Z1', 'Uno', 9),
          zone('Z3', 'Three'),
          zone('Z4', 'Four'),
        ]),
      }
    );
    expect(d.summary()[ZONE]).toMatchObject({
      added: 2,
      removed: 1,
      changed: 1,
    });
    const byKey = Object.fromEntries(d.list(ZONE).map((e) => [e.key, e]));
    expect(byKey.Z1).toMatchObject({
      kind: 'changed',
      changed: ['geometry', 'stop_name'],
      formatting: false,
    });
    expect(byKey.Z2.kind).toBe('removed');
    expect(byKey.Z3.kind).toBe('added');
    expect(WHOLE_FILE in byKey).toBe(false);
    expect(d.entity(ZONE, 'Z1')).toMatchObject({
      part: 'feature',
      reference: zone('Z1', 'One'),
      live: zone('Z1', 'Uno', 9),
    });
    expect(d.entity(ZONE, 'Z2')).toMatchObject({ live: null });
  });

  it('flags a file differing only in spacing and order as formatting', async () => {
    const d = await diffOf(
      { [ZONE]: collection([zone('Z1', 'One'), zone('Z2', 'Two')]) },
      { [ZONE]: collection([zone('Z2', 'Two'), zone('Z1', 'One')], 2) }
    );
    expect(d.list(ZONE)).toEqual([
      { key: WHOLE_FILE, kind: 'changed', changed: [], formatting: true },
    ]);
    expect(d.summary()[ZONE]).toMatchObject({ changed: 1, formatting: 1 });
  });

  it('gives a whole-file change beside the features', async () => {
    const d = await diffOf(
      { [ZONE]: collection([zone('Z1', 'One')]) },
      {
        [ZONE]: JSON.stringify({
          type: 'FeatureCollection',
          name: 'zones',
          features: [zone('Z1', 'One')],
        }),
      }
    );
    expect(d.list(ZONE)).toEqual([
      { key: WHOLE_FILE, kind: 'changed', changed: [], formatting: false },
    ]);
  });

  it('lists the file and its features when added whole', async () => {
    const d = await diffOf({}, { [ZONE]: collection([zone('Z1', 'One')]) });
    expect(d.list(ZONE).map((e) => [e.key, e.kind])).toEqual([
      [WHOLE_FILE, 'added'],
      ['Z1', 'added'],
    ]);
    expect(d.entity(ZONE, 'Z1')).toMatchObject({
      reference: null,
      live: zone('Z1', 'One'),
    });
  });

  it('compares by bytes when a side is not readable per feature', async () => {
    for (const bad of [
      '{not json',
      collection([zone('Z1', 'One'), zone('Z1', 'Again')]),
      collection([{ ...zone('Z1', 'One'), id: undefined }]),
    ]) {
      const d = await diffOf(
        { [ZONE]: collection([zone('Z1', 'One')]) },
        { [ZONE]: bad }
      );
      expect(d.list(ZONE)).toEqual([
        { key: WHOLE_FILE, kind: 'changed', changed: [], formatting: false },
      ]);
      expect(d.entity(ZONE, WHOLE_FILE)).toMatchObject({ live: bad });
    }
  });
});
