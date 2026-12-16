/**
 * stop_times diff, per trip: with no edits the diff is empty; a trip whose
 * rows differ is one entry with its added, removed and changed row counts
 * and the changed columns; a reference that differs only in formatting
 * gives only formatting-flagged trips; edited trips are read with their
 * edits. A column with values on one side only is reported once; one
 * written empty in every row counts as absent.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import { FeedDiff } from '../src/feed/feed-diff';
import { importZip, zipCsvs, type Csvs } from './feed-io';

const HEADER = 'trip_id,arrival_time,departure_time,stop_id,stop_sequence';

const CSVS: Csvs = {
  agency:
    'agency_id,agency_name,agency_url,agency_timezone\nA,Agency,https://example.com,Europe/Zurich\n',
  stops:
    'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.0,8.0\nS2,Two,47.1,8.1\nS3,Three,47.2,8.2\n',
  routes: 'route_id,agency_id,route_short_name,route_type\nR1,A,1,3\n',
  calendar:
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWD,1,1,1,1,1,0,0,20260101,20261231\n',
  trips: 'route_id,service_id,trip_id\nR1,WD,T1\nR1,WD,T2\n',
  stop_times: `${HEADER}
T1,08:00:00,08:00:00,S1,1
T1,08:10:00,08:10:00,S2,2
T2,09:00:00,09:00:00,S1,1
T2,09:10:00,09:10:00,S2,2
`,
};

/** CSVS with T1's stop_times rows replaced; T2's rows padded to `header`. */
function withT1(header: string, rows: string): Csvs {
  const pad = ','.repeat(header.split(',').length - HEADER.split(',').length);
  return {
    ...CSVS,
    stop_times: `${header}\n${rows}T2,09:00:00,09:00:00,S1,1${pad}\nT2,09:10:00,09:10:00,S2,2${pad}\n`,
  };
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

describe('stop_times diff', () => {
  it('is empty with no edits, and for an edit that writes the same rows', async () => {
    const ref = await store(CSVS);
    const live = await store(CSVS);
    expect(FeedDiff.compute(ref, live).summary()).toEqual({});

    live.setTripStopTimes('T1', live.stopTimesForTrip('T1'));
    const diff = FeedDiff.compute(ref, live);
    expect(diff.summary()).toEqual({});
    expect(diff.list('stop_times', 0, 10)).toEqual([]);
    expect(diff.entity(live, 'stop_times', 'T1')).toBeNull();
  });

  it('shows a changed time as one changed trip with the column', async () => {
    const ref = await store(CSVS);
    const live = await store(
      withT1(HEADER, 'T1,08:00:00,08:00:00,S1,1\nT1,08:12:00,08:10:00,S2,2\n')
    );
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({ stop_times: { ...NONE, changed: 1 } });
    expect(diff.list('stop_times', 0, 10)).toEqual([
      {
        key: 'T1',
        kind: 'changed',
        changed: ['arrival_time'],
        formatting: false,
        rows: { ...ROWS, changed: 1 },
      },
    ]);
    expect(diff.entity(live, 'stop_times', 'T1')).toMatchObject({
      kind: 'changed',
      pairs: [
        { kind: 'unchanged', changed: [] },
        {
          kind: 'changed',
          changed: ['arrival_time'],
          formatting: false,
          reference: { arrival_time: '08:10:00' },
          live: { arrival_time: '08:12:00' },
        },
      ],
    });
    expect(diff.entity(live, 'stop_times', 'T2')).toBeNull();
  });

  it('counts an added and a removed row of an edited trip', async () => {
    const ref = await store(CSVS);
    const live = await store(CSVS);
    const [first, second] = live.stopTimesForTrip('T1');
    live.setTripStopTimes('T1', [
      second,
      {
        ...second,
        arrival_time: '08:20:00',
        departure_time: '08:20:00',
        stop_id: 'S3',
        stop_sequence: '3',
      },
    ]);
    const diff = FeedDiff.compute(ref, live);

    expect(diff.list('stop_times', 0, 10)).toEqual([
      {
        key: 'T1',
        kind: 'changed',
        changed: [],
        formatting: false,
        rows: { ...ROWS, added: 1, removed: 1 },
      },
    ]);
    const entity = diff.entity(live, 'stop_times', 'T1');
    expect(entity).toMatchObject({
      pairs: [
        { kind: 'removed', reference: first, live: null },
        { kind: 'unchanged', reference: { stop_id: 'S2' } },
        { kind: 'added', reference: null, live: { stop_id: 'S3' } },
      ],
    });
  });

  it('shows trips with stop_times on one side only as added or removed', async () => {
    const ref = await store(CSVS);
    const live = await store({
      ...CSVS,
      stop_times: `${HEADER}\nT2,09:00:00,09:00:00,S1,1\nT2,09:10:00,09:10:00,S2,2\nT3,10:00:00,10:00:00,S1,1\n`,
    });
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      stop_times: { ...NONE, added: 1, removed: 1 },
    });
    expect(diff.list('stop_times', 0, 10)).toEqual([
      {
        key: 'T1',
        kind: 'removed',
        changed: [],
        formatting: false,
        rows: { ...ROWS, removed: 2 },
      },
      {
        key: 'T3',
        kind: 'added',
        changed: [],
        formatting: false,
        rows: { ...ROWS, added: 1 },
      },
    ]);
    expect(diff.entity(live, 'stop_times', 'T1')).toMatchObject({
      kind: 'removed',
      pairs: [
        { kind: 'removed', live: null },
        { kind: 'removed', live: null },
      ],
    });
  });

  it('flags times and sequences that differ in formatting only', async () => {
    const ref = await store(CSVS);
    const live = await store(
      withT1(HEADER, 'T1,8:00:00,8:00:00,S1,01\nT1,08:10:00,08:10:00,S2,2\n')
    );
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      stop_times: { ...NONE, changed: 1, formatting: 1 },
    });
    expect(diff.list('stop_times', 0, 10)).toEqual([
      {
        key: 'T1',
        kind: 'changed',
        changed: ['arrival_time', 'departure_time', 'stop_sequence'],
        formatting: true,
        rows: { ...ROWS, changed: 1, formatting: 1 },
      },
    ]);
  });

  it('pairs renumbered sequences as removed and added rows', async () => {
    const ref = await store(CSVS);
    const live = await store(
      withT1(HEADER, 'T1,08:00:00,08:00:00,S1,10\nT1,08:10:00,08:10:00,S2,20\n')
    );
    expect(FeedDiff.compute(ref, live).list('stop_times', 0, 10)).toEqual([
      {
        key: 'T1',
        kind: 'changed',
        changed: [],
        formatting: false,
        rows: { ...ROWS, added: 2, removed: 2 },
      },
    ]);
  });

  it('reports a column with values in live only once', async () => {
    const ref = await store(CSVS);
    const live = await store(
      withT1(
        `${HEADER},shape_dist_traveled`,
        'T1,08:00:00,08:00:00,S1,1,0\nT1,08:10:00,08:10:00,S2,2,1.5\n'
      )
    );
    const diff = FeedDiff.compute(ref, live);

    expect(diff.summary()).toEqual({
      stop_times: {
        ...NONE,
        changed: 1,
        addedColumns: ['shape_dist_traveled'],
      },
    });
    expect(diff.list('stop_times', 0, 10)).toEqual([
      {
        key: 'T1',
        kind: 'changed',
        changed: ['shape_dist_traveled'],
        formatting: false,
        rows: { ...ROWS, changed: 2 },
      },
    ]);
    expect(FeedDiff.compute(live, ref).summary()).toEqual({
      stop_times: {
        ...NONE,
        changed: 1,
        removedColumns: ['shape_dist_traveled'],
      },
    });
  });

  it('ignores a column written empty in every row on one side', async () => {
    const ref = await store(CSVS);
    const live = await store(
      withT1(
        `${HEADER},shape_dist_traveled`,
        'T1,08:00:00,08:00:00,S1,1,\nT1,08:10:00,08:10:00,S2,2,\n'
      )
    );
    expect(FeedDiff.compute(ref, live).summary()).toEqual({});
    expect(FeedDiff.compute(live, ref).summary()).toEqual({});
  });
});
