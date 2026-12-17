/**
 * Diff map geometry: only differing stops, shapes and shapeless stop lists
 * are returned; an added stop sits at its live position and a removed one
 * at its reference position; a moved stop gives both points and the line
 * between them, a formatting-only move gives one point; a changed shape
 * gives its live and reference lines; a trip without a shape whose stop
 * list changed gives both stop list lines. After an edit the geometry
 * equals a fresh diff's, and the edit's undo gives no geometry.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiffFeature } from '../src/feed/diff-geometry';
import { FeedDiff } from '../src/feed/feed-diff';
import { applyPatch } from '../src/feed/patch-apply';
import { touchedKeys, updateOp } from '../src/feed/patch-build';
import { importZip, zipCsvs, type Csvs } from './feed-io';

const CSVS: Csvs = {
  agency:
    'agency_id,agency_name,agency_url,agency_timezone\nA,Agency,https://example.com,Europe/Zurich\n',
  stops:
    'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.0,8.0\nS2,Two,47.1,8.1\nS3,Three,47.2,8.2\n',
  routes: 'route_id,agency_id,route_short_name,route_type\nR1,A,1,3\n',
  calendar:
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWD,1,1,1,1,1,0,0,20260101,20261231\n',
  trips: 'route_id,service_id,trip_id,shape_id\nR1,WD,T1,SH1\nR1,WD,T2,\n',
  stop_times: [
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence',
    'T1,08:00:00,08:00:00,S1,1',
    'T1,08:10:00,08:10:00,S2,2',
    'T2,09:00:00,09:00:00,S1,1',
    'T2,09:10:00,09:10:00,S2,2',
    '',
  ].join('\n'),
  shapes: [
    'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
    'SH1,47.0,8.0,1',
    'SH1,47.1,8.1,2',
    '',
  ].join('\n'),
};

async function store(csvs: Csvs) {
  return (await importZip(zipCsvs(csvs))).store;
}

/** Features as comparable tuples, in a stable order. */
function view(features: DiffFeature[]) {
  return features
    .map((f) => ({
      key: f.properties.key,
      state: f.properties.state,
      side: f.properties.side,
      formatting: f.properties.formatting,
      coords: f.geometry.coordinates,
    }))
    .sort((a, b) => (`${a.key}${a.side}` < `${b.key}${b.side}` ? -1 : 1));
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('diff geometry', () => {
  it('is empty with no differences', async () => {
    const g = FeedDiff.compute(await store(CSVS), await store(CSVS)).geometry(
      await store(CSVS)
    );
    expect(g.stops.features).toEqual([]);
    expect(g.shapes.features).toEqual([]);
    expect(g.stopLists.features).toEqual([]);
  });

  it('places added, removed and moved stops', async () => {
    const live = await store({
      ...CSVS,
      stops:
        'stop_id,stop_name,stop_lat,stop_lon\nS1,One,47.05,8.0\nS2,Two,47.10,8.1\nS4,Four,47.4,8.4\n',
    });
    const g = FeedDiff.compute(await store(CSVS), live).geometry(live);
    expect(view(g.stops.features)).toEqual([
      {
        key: 'S1',
        state: 'changed',
        side: 'live',
        formatting: false,
        coords: [8.0, 47.05],
      },
      {
        key: 'S1',
        state: 'changed',
        side: 'move',
        formatting: false,
        coords: [
          [8.0, 47.0],
          [8.0, 47.05],
        ],
      },
      {
        key: 'S1',
        state: 'changed',
        side: 'reference',
        formatting: false,
        coords: [8.0, 47.0],
      },
      {
        key: 'S2',
        state: 'changed',
        side: 'live',
        formatting: true,
        coords: [8.1, 47.1],
      },
      {
        key: 'S3',
        state: 'removed',
        side: 'reference',
        formatting: false,
        coords: [8.2, 47.2],
      },
      {
        key: 'S4',
        state: 'added',
        side: 'live',
        formatting: false,
        coords: [8.4, 47.4],
      },
    ]);
  });

  it('gives a changed shape its live and reference lines', async () => {
    const live = await store({
      ...CSVS,
      shapes: CSVS.shapes.replace('SH1,47.1,8.1,2', 'SH1,47.15,8.1,2'),
    });
    const g = FeedDiff.compute(await store(CSVS), live).geometry(live);
    expect(view(g.shapes.features)).toEqual([
      {
        key: 'SH1',
        state: 'changed',
        side: 'live',
        formatting: false,
        coords: [
          [8.0, 47.0],
          [8.1, 47.15],
        ],
      },
      {
        key: 'SH1',
        state: 'changed',
        side: 'reference',
        formatting: false,
        coords: [
          [8.0, 47.0],
          [8.1, 47.1],
        ],
      },
    ]);
    expect(g.stopLists.features).toEqual([]);
  });

  it('draws the stop lists of a shapeless trip whose stops changed, not of one with a shape', async () => {
    const live = await store({
      ...CSVS,
      stop_times: CSVS.stop_times
        .replace('T2,09:10:00,09:10:00,S2,2', 'T2,09:10:00,09:10:00,S3,2')
        .replace('T1,08:10:00,08:10:00,S2,2', 'T1,08:10:00,08:10:00,S3,2'),
    });
    const g = FeedDiff.compute(await store(CSVS), live).geometry(live);
    expect(view(g.stopLists.features)).toEqual([
      {
        key: 'T2',
        state: 'changed',
        side: 'live',
        formatting: false,
        coords: [
          [8.0, 47.0],
          [8.2, 47.2],
        ],
      },
      {
        key: 'T2',
        state: 'changed',
        side: 'reference',
        formatting: false,
        coords: [
          [8.0, 47.0],
          [8.1, 47.1],
        ],
      },
    ]);
  });

  it('follows an edit, and is empty after its undo', async () => {
    const ref = await store(CSVS);
    const live = await store(CSVS);
    const diff = FeedDiff.compute(ref, live);
    const s1 = live.find('stops', 'stop_id', 'S1')[0].row;
    const op = updateOp('stops', s1, { ...s1, stop_lat: '46.9' })!;

    applyPatch(live, op, 'forward');
    diff.update(live, touchedKeys(op));
    const g = diff.geometry(live);
    expect(g).toEqual(FeedDiff.compute(ref, live).geometry(live));
    expect(g.stops.features.map((f) => f.properties.side).sort()).toEqual([
      'live',
      'move',
      'reference',
    ]);

    applyPatch(live, op, 'inverse');
    diff.update(live, touchedKeys(op));
    const after = diff.geometry(live);
    expect(after.stops.features).toEqual([]);
    expect(after.shapes.features).toEqual([]);
    expect(after.stopLists.features).toEqual([]);
  });
});
