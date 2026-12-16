/**
 * shapes diff, per shape: with no edits the diff is empty; a shape whose
 * points differ is one entry with its added, removed and changed point
 * counts and the changed columns; a reference that differs only in
 * formatting gives only formatting-flagged shapes; edited shapes are read
 * with their edits; renumbered sequences are removed plus added points. A
 * column with values on one side only is reported once; one written empty
 * in every point counts as absent.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import { FeedDiff } from '../src/feed/feed-diff';
import { importZip, zipCsvs, type Csvs } from './feed-io';

const HEADER = 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence';

const SH2 = 'SH2,46.0,7.0,1\nSH2,46.1,7.1,2\n';

const CSVS: Csvs = {
  agency:
    'agency_id,agency_name,agency_url,agency_timezone\nA,Agency,https://example.com,Europe/Zurich\n',
  stops: 'stop_id,stop_name,stop_lat,stop_lon\nS1,One,45.0,8.0\n',
  routes: 'route_id,agency_id,route_short_name,route_type\nR1,A,1,3\n',
  calendar:
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWD,1,1,1,1,1,0,0,20260101,20261231\n',
  trips: 'route_id,service_id,trip_id,shape_id\nR1,WD,T1,SH1\n',
  shapes: `${HEADER}\nSH1,45.0,8.0,1\nSH1,45.1,8.1,2\nSH1,45.2,8.2,3\n${SH2}`,
};

/** CSVS with SH1's points replaced. */
function withSH1(rows: string): Csvs {
  return { ...CSVS, shapes: `${HEADER}\n${rows}${SH2}` };
}

async function store(csvs: Csvs) {
  return (await importZip(zipCsvs(csvs))).store;
}

const NONE = {
  added: 0,
  removed: 0,
  changed: 0,
  formatting: 0,
  renamed: 0,
  addedColumns: [],
  removedColumns: [],
};

const ROWS = { added: 0, removed: 0, changed: 0, formatting: 0 };

describe('shapes diff', () => {
  it('is empty with no edits, and for an edit that writes the same points', async () => {
    const ref = await store(CSVS);
    const live = await store(CSVS);
    expect(FeedDiff.compute(ref, live).summary()).toEqual({});

    live.setShape('SH1', live.shapeRows('SH1'));
    const diff = FeedDiff.compute(ref, live);
    expect(diff.summary()).toEqual({});
    expect(diff.list('shapes', 0, 10)).toEqual([]);
    expect(diff.entity(live, 'shapes', 'SH1')).toBeNull();
  });

  it('shows a moved point as one changed shape with lat and lon', async () => {
    const ref = await store(CSVS);
    const live = await store(
      withSH1('SH1,45.0,8.0,1\nSH1,45.15,8.12,2\nSH1,45.2,8.2,3\n')
    );
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({ shapes: { ...NONE, changed: 1 } });
    expect(diff.list('shapes', 0, 10)).toEqual([
      {
        key: 'SH1',
        kind: 'changed',
        changed: ['shape_pt_lat', 'shape_pt_lon'],
        formatting: false,
        rows: { ...ROWS, changed: 1 },
      },
    ]);
    expect(diff.entity(live, 'shapes', 'SH1')).toMatchObject({
      kind: 'changed',
      pairs: [
        { kind: 'unchanged' },
        {
          kind: 'changed',
          changed: ['shape_pt_lat', 'shape_pt_lon'],
          formatting: false,
          reference: { shape_pt_lat: '45.1', shape_pt_lon: '8.1' },
          live: { shape_pt_lat: '45.15', shape_pt_lon: '8.12' },
        },
        { kind: 'unchanged' },
      ],
    });
    expect(diff.entity(live, 'shapes', 'SH2')).toBeNull();
  });

  it('counts an added and a removed point of an edited shape', async () => {
    const ref = await store(CSVS);
    const live = await store(CSVS);
    const [first, second, third] = live.shapeRows('SH1');
    live.setShape('SH1', [
      second,
      third,
      {
        ...third,
        shape_pt_lat: '45.3',
        shape_pt_lon: '8.3',
        shape_pt_sequence: '4',
      },
    ]);
    const diff = FeedDiff.compute(ref, live);

    expect(diff.list('shapes', 0, 10)).toEqual([
      {
        key: 'SH1',
        kind: 'changed',
        changed: [],
        formatting: false,
        rows: { ...ROWS, added: 1, removed: 1 },
      },
    ]);
    expect(diff.entity(live, 'shapes', 'SH1')).toMatchObject({
      pairs: [
        { kind: 'removed', reference: first, live: null },
        { kind: 'unchanged', reference: { shape_pt_sequence: '2' } },
        { kind: 'unchanged', reference: { shape_pt_sequence: '3' } },
        { kind: 'added', reference: null, live: { shape_pt_lat: '45.3' } },
      ],
    });
  });

  it('shows a shape on one side only as added or removed', async () => {
    const ref = await store(CSVS);
    const live = await store({
      ...CSVS,
      shapes: `${HEADER}\n${SH2}SH3,47.0,9.0,1\n`,
    });
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      shapes: { ...NONE, added: 1, removed: 1 },
    });
    expect(diff.list('shapes', 0, 10)).toEqual([
      {
        key: 'SH1',
        kind: 'removed',
        changed: [],
        formatting: false,
        rows: { ...ROWS, removed: 3 },
      },
      {
        key: 'SH3',
        kind: 'added',
        changed: [],
        formatting: false,
        rows: { ...ROWS, added: 1 },
      },
    ]);
    expect(diff.entity(live, 'shapes', 'SH3')).toMatchObject({
      kind: 'added',
      pairs: [{ kind: 'added', reference: null, live: { shape_id: 'SH3' } }],
    });
  });

  it('flags coordinates and sequences that differ in formatting only', async () => {
    const ref = await store(CSVS);
    const live = await store(
      withSH1('SH1,45.00,8.0,01\nSH1,45.10,8.1,2\nSH1,45.2,8.2,3\n')
    );
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      shapes: { ...NONE, changed: 1, formatting: 1 },
    });
    expect(diff.list('shapes', 0, 10)).toEqual([
      {
        key: 'SH1',
        kind: 'changed',
        changed: ['shape_pt_lat', 'shape_pt_sequence'],
        formatting: true,
        rows: { ...ROWS, changed: 2, formatting: 2 },
      },
    ]);
  });

  it('flags shape_dist_traveled that differs in formatting only', async () => {
    const dist = (d: string): Csvs => ({
      ...CSVS,
      shapes: `${HEADER},shape_dist_traveled\nSH1,45.0,8.0,1,0\nSH1,45.1,8.1,2,${d}\nSH2,46.0,7.0,1,0\n`,
    });
    const ref = await store(dist('1.5'));
    const formatted = await store(dist('1.50'));
    expect(FeedDiff.compute(ref, formatted).list('shapes', 0, 10)).toEqual([
      {
        key: 'SH1',
        kind: 'changed',
        changed: ['shape_dist_traveled'],
        formatting: true,
        rows: { ...ROWS, changed: 1, formatting: 1 },
      },
    ]);
    const moved = await store(dist('1.6'));
    expect(FeedDiff.compute(ref, moved).list('shapes', 0, 10)).toMatchObject([
      { key: 'SH1', changed: ['shape_dist_traveled'], formatting: false },
    ]);
  });

  it('pairs renumbered sequences as removed and added points', async () => {
    const ref = await store(CSVS);
    const live = await store(
      withSH1('SH1,45.0,8.0,10\nSH1,45.1,8.1,20\nSH1,45.2,8.2,30\n')
    );
    expect(FeedDiff.compute(ref, live).list('shapes', 0, 10)).toEqual([
      {
        key: 'SH1',
        kind: 'changed',
        changed: [],
        formatting: false,
        rows: { ...ROWS, added: 3, removed: 3 },
      },
    ]);
  });

  it('reports a column with values in live only once', async () => {
    const ref = await store(CSVS);
    const live = await store({
      ...CSVS,
      shapes: `${HEADER},shape_dist_traveled\nSH1,45.0,8.0,1,0\nSH1,45.1,8.1,2,\nSH1,45.2,8.2,3,\nSH2,46.0,7.0,1,\nSH2,46.1,7.1,2,\n`,
    });
    const diff = FeedDiff.compute(ref, live);
    expect(diff.summary()).toEqual({
      shapes: { ...NONE, changed: 1, addedColumns: ['shape_dist_traveled'] },
    });
    expect(diff.list('shapes', 0, 10)).toEqual([
      {
        key: 'SH1',
        kind: 'changed',
        changed: ['shape_dist_traveled'],
        formatting: false,
        rows: { ...ROWS, changed: 1 },
      },
    ]);
  });

  it('ignores a column written empty in every point on one side', async () => {
    const ref = await store(CSVS);
    const live = await store({
      ...CSVS,
      shapes: `${HEADER},shape_dist_traveled
SH1,45.0,8.0,1,
SH1,45.1,8.1,2,
SH1,45.2,8.2,3,
SH2,46.0,7.0,1,
SH2,46.1,7.1,2,
`,
    });
    expect(FeedDiff.compute(ref, live).summary()).toEqual({});
    expect(FeedDiff.compute(live, ref).summary()).toEqual({});
  });
});
