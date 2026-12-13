/**
 * Content renames: a reference id missing from the live feed pairs with a
 * live id missing from the reference when their entities match on content,
 * one-to-one only. Ties stay unmatched, seed pairs win over content, and
 * every map goes from a reference-only id to a live-only id.
 * https://github.com/gtfs-zone/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import { findRenames } from '../src/feed/diff-renames';
import { importZip, zipCsvs, type Csvs } from './feed-io';

const AGENCY = 'agency_id,agency_name,agency_url,agency_timezone';
const ROUTES = 'route_id,agency_id,route_short_name,route_long_name,route_type';

async function storeOf(csvs: Csvs) {
  return (await importZip(zipCsvs(csvs))).store;
}

/** Agencies and routes as CSV rows (without headers). */
async function feed(agency: string, routes = '') {
  return storeOf({
    agency: `${AGENCY}\n${agency}`,
    routes: `${ROUTES}\n${routes}`,
  });
}

describe('findRenames', () => {
  it('pairs a re-keyed agency by name and timezone', async () => {
    const ref = await feed(
      'A,Bus Co,https://a.example,Europe/Zurich\nK,Kept,https://k.example,Europe/Zurich\n'
    );
    const live = await feed(
      'B,Bus Co,https://b.example,Europe/Zurich\nK,Kept,https://k.example,Europe/Zurich\n'
    );
    const maps = findRenames(ref, live);
    expect([...maps.agency_id]).toEqual([['A', 'B']]);
  });

  it('pairs a re-keyed route, reading its agency through the agency map', async () => {
    const ref = await feed(
      'A,Bus Co,https://a.example,Europe/Zurich\n',
      'R1,A,1,Main,3\nR2,A,2,Side,3\n'
    );
    const live = await feed(
      'B,Bus Co,https://a.example,Europe/Zurich\n',
      'X1,B,1,Main,3\nR2,B,2,Side,3\n'
    );
    const maps = findRenames(ref, live);
    expect([...maps.agency_id]).toEqual([['A', 'B']]);
    expect([...maps.route_id]).toEqual([['R1', 'X1']]);
  });

  it('leaves a route unmatched when its type changed', async () => {
    const ref = await feed(
      'A,Bus Co,https://a.example,Europe/Zurich\n',
      'R1,A,1,Main,3\n'
    );
    const live = await feed(
      'A,Bus Co,https://a.example,Europe/Zurich\n',
      'X1,A,1,Main,0\n'
    );
    expect(findRenames(ref, live).route_id.size).toBe(0);
  });

  it('leaves a tie unmatched', async () => {
    const agency = 'A,Bus Co,https://a.example,Europe/Zurich\n';
    // Two live candidates for one reference route.
    const ref = await feed(agency, 'R1,A,1,Main,3\n');
    const live = await feed(agency, 'X1,A,1,Main,3\nX2,A,1,Main,3\n');
    expect(findRenames(ref, live).route_id.size).toBe(0);
    // Two reference candidates for one live route.
    const ref2 = await feed(agency, 'R1,A,1,Main,3\nR2,A,1,Main,3\n');
    const live2 = await feed(agency, 'X1,A,1,Main,3\n');
    expect(findRenames(ref2, live2).route_id.size).toBe(0);
  });

  it('keeps seed pairs over content matches', async () => {
    const agency = 'A,Bus Co,https://a.example,Europe/Zurich\n';
    const ref = await feed(agency, 'R1,A,1,Main,3\nR2,A,2,Side,3\n');
    const live = await feed(agency, 'X1,A,1,Main,3\nX2,A,2,Side,3\n');
    // Content would pair R1 with X1 and R2 with X2.
    const maps = findRenames(ref, live, {
      route_id: new Map([['R1', 'X2']]),
    });
    expect([...maps.route_id]).toEqual([['R1', 'X2']]);
  });

  it('maps only reference-only ids to live-only ids', async () => {
    const ref = await feed(
      'A,Bus Co,https://a.example,Europe/Zurich\nC,Other,https://c.example,Europe/Zurich\n',
      'R1,A,1,Main,3\nR2,C,2,Side,3\nR3,A,3,Third,3\n'
    );
    const live = await feed(
      'B,Bus Co,https://a.example,Europe/Zurich\nC,Other,https://c.example,Europe/Zurich\n',
      'X1,B,1,Main,3\nR2,C,2,Side,3\nR3,B,3,Third,3\nX4,C,4,New,3\n'
    );
    const maps = findRenames(ref, live);
    const ids = (store: typeof ref, table: string, col: string) => {
      const out = new Set<string>();
      store.scan(table, [col], ([v]) => out.add(v));
      return out;
    };
    for (const [kind, table] of [
      ['agency_id', 'agency'],
      ['route_id', 'routes'],
    ] as const) {
      const refIds = ids(ref, table, kind);
      const liveIds = ids(live, table, kind);
      expect(maps[kind].size).toBeGreaterThan(0);
      for (const [from, to] of maps[kind]) {
        expect(refIds.has(from) && !liveIds.has(from)).toBe(true);
        expect(liveIds.has(to) && !refIds.has(to)).toBe(true);
      }
    }
  });
});

const STOPS = 'stop_id,stop_name,location_type,stop_lat,stop_lon';
const SHAPES = 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence';

/** Stops as CSV rows (without headers). */
async function stops(rows: string) {
  return storeOf({ stops: `${STOPS}\n${rows}` });
}

/** Shapes as CSV rows (without headers). */
async function shapes(rows: string) {
  return storeOf({ shapes: `${SHAPES}\n${rows}` });
}

describe('findRenames: stops', () => {
  // 0.0009 degrees of latitude is about 100 m: 0.0005 is about 56 m,
  // 0.00135 about 150 m.
  it('pairs a re-keyed stop within 100 m', async () => {
    const ref = await stops('S1,Main St,0,47.0,8.0\nK,Kept,0,47.1,8.1\n');
    const live = await stops('X1,Main St,0,47.0005,8.0\nK,Kept,0,47.1,8.1\n');
    expect([...findRenames(ref, live).stop_id]).toEqual([['S1', 'X1']]);
  });

  it('leaves a stop 150 m off unmatched', async () => {
    const ref = await stops('S1,Main St,0,47.0,8.0\n');
    const live = await stops('X1,Main St,0,47.00135,8.0\n');
    expect(findRenames(ref, live).stop_id.size).toBe(0);
  });

  it('leaves a stop with a different location_type unmatched', async () => {
    const ref = await stops('S1,Main St,0,47.0,8.0\n');
    const live = await stops('X1,Main St,1,47.0,8.0\n');
    expect(findRenames(ref, live).stop_id.size).toBe(0);
  });

  it('leaves two equally near candidates unmatched', async () => {
    const ref = await stops('S1,Main St,0,47.0,8.0\n');
    const live = await stops(
      'X1,Main St,0,47.0003,8.0\nX2,Main St,0,46.9997,8.0\n'
    );
    expect(findRenames(ref, live).stop_id.size).toBe(0);
  });

  it('pairs the near candidate when the other is far', async () => {
    const ref = await stops('S1,Main St,0,47.0,8.0\n');
    const live = await stops(
      'X1,Main St,0,47.0003,8.0\nX2,Main St,0,47.1,8.0\n'
    );
    expect([...findRenames(ref, live).stop_id]).toEqual([['S1', 'X1']]);
  });

  it('never pairs stops without coordinates', async () => {
    const ref = await stops('S1,Station,1,,\nS2,Main St,0,abc,8.0\n');
    const live = await stops('X1,Station,1,,\nX2,Main St,0,abc,8.0\n');
    expect(findRenames(ref, live).stop_id.size).toBe(0);
  });
});

describe('findRenames: shapes', () => {
  it('pairs a re-keyed shape with identical points', async () => {
    const ref = await shapes('A,47.0,8.0,1\nA,47.1,8.1,2\nK,46.0,7.0,1\n');
    const live = await shapes('B,47.0,8.0,1\nB,47.1,8.1,2\nK,46.0,7.0,1\n');
    expect([...findRenames(ref, live).shape_id]).toEqual([['A', 'B']]);
  });

  it('leaves a shape with one point moved unmatched', async () => {
    const ref = await shapes('A,47.0,8.0,1\nA,47.1,8.1,2\n');
    const live = await shapes('B,47.0,8.0,1\nB,47.1,8.10001,2\n');
    expect(findRenames(ref, live).shape_id.size).toBe(0);
  });
});
