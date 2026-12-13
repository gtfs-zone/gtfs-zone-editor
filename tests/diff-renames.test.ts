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
