/**
 * Content renames: a reference id missing from the live feed pairs with a
 * live id missing from the reference when their entities match on content,
 * one-to-one only. Ties stay unmatched, seed pairs win over content, and
 * every map goes from a reference-only id to a live-only id.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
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

const CALENDAR =
  'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date';
const TRIPS = 'route_id,service_id,trip_id,direction_id,trip_headsign,shape_id';
const STOP_TIMES = 'trip_id,arrival_time,departure_time,stop_id,stop_sequence';

/** Calendars as CSV rows (without headers). */
async function calendars(rows: string) {
  return storeOf({ calendar: `${CALENDAR}\n${rows}` });
}

/** A whole feed: agency A, the given rows for every other table. */
async function full(t: {
  routes: string;
  stops: string;
  calendar: string;
  trips: string;
  stopTimes: string;
}) {
  return storeOf({
    agency: `${AGENCY}\nA,Bus Co,https://a.example,Europe/Zurich\n`,
    routes: `${ROUTES}\n${t.routes}`,
    stops: `${STOPS}\n${t.stops}`,
    calendar: `${CALENDAR}\n${t.calendar}`,
    trips: `${TRIPS}\n${t.trips}`,
    stop_times: `${STOP_TIMES}\n${t.stopTimes}`,
  });
}

const WEEKDAYS_2026 = '1,1,1,1,1,0,0,20260105,20261231';
const WEEKENDS_2026 = '0,0,0,0,0,1,1,20260105,20261231';
const STOP_ROWS = 'S1,Main St,0,47.0,8.0\nS2,Station,0,47.01,8.0\n';
const BASE = {
  routes: 'R1,A,1,Main,3\n',
  stops: STOP_ROWS,
  calendar: `WK,${WEEKDAYS_2026}\nWE,${WEEKENDS_2026}\n`,
  trips: 'R1,WK,T1,0,North,\nR1,WE,T2,0,North,\n',
  stopTimes:
    'T1,08:00:00,08:00:00,S1,1\nT1,08:10:00,08:10:00,S2,2\n' +
    'T2,09:00:00,09:00:00,S1,1\nT2,09:10:00,09:10:00,S2,2\n',
};

describe('findRenames: services', () => {
  it('pairs a re-keyed service with identical days', async () => {
    const ref = await calendars(`WK,${WEEKDAYS_2026}\nWE,${WEEKENDS_2026}\n`);
    const live = await calendars(`X,${WEEKDAYS_2026}\nWE,${WEEKENDS_2026}\n`);
    expect([...findRenames(ref, live).service_id]).toEqual([['WK', 'X']]);
  });

  it('compares days only inside the shared window', async () => {
    // The live feed starts later: the days before it do not count.
    const ref = await calendars(`WK,${WEEKDAYS_2026}\n`);
    const live = await calendars('X,1,1,1,1,1,0,0,20260601,20261231\n');
    expect([...findRenames(ref, live).service_id]).toEqual([['WK', 'X']]);
  });

  it('leaves a service with different days unmatched', async () => {
    const ref = await calendars(`WK,${WEEKDAYS_2026}\n`);
    const live = await calendars('X,1,1,1,1,0,0,0,20260105,20261231\n');
    expect(findRenames(ref, live).service_id.size).toBe(0);
  });

  it('pairs no services when the windows do not overlap', async () => {
    const ref = await calendars('WK,1,1,1,1,1,0,0,20250105,20251231\n');
    const live = await calendars(`X,${WEEKDAYS_2026}\n`);
    expect(findRenames(ref, live).service_id.size).toBe(0);
  });
});

describe('findRenames: trips', () => {
  it('pairs a re-keyed trip with the same content', async () => {
    const ref = await full(BASE);
    const live = await full({
      ...BASE,
      trips: 'R1,WK,X1,0,North,\nR1,WE,T2,0,North,\n',
      stopTimes: BASE.stopTimes.replace(/^T1,/gm, 'X1,'),
    });
    expect([...findRenames(ref, live).trip_id]).toEqual([['T1', 'X1']]);
  });

  it('leaves a re-keyed trip with a changed time unmatched', async () => {
    const ref = await full(BASE);
    const live = await full({
      ...BASE,
      trips: 'R1,WK,X1,0,North,\nR1,WE,T2,0,North,\n',
      stopTimes: BASE.stopTimes
        .replace(/^T1,/gm, 'X1,')
        .replace('08:10:00,08:10:00', '08:11:00,08:11:00'),
    });
    expect(findRenames(ref, live).trip_id.size).toBe(0);
  });

  it('reads an edited trip from its rows like an unedited one', async () => {
    const ref = await full(BASE);
    const live = await full({
      ...BASE,
      trips: 'R1,WK,X1,0,North,\nR1,WE,T2,0,North,\n',
      stopTimes: BASE.stopTimes.replace(/^T1,/gm, 'X1,'),
    });
    live.setTripStopTimes('X1', live.stopTimesForTrip('X1'));
    expect(live.editedTripIds()).toEqual(['X1']);
    expect([...findRenames(ref, live).trip_id]).toEqual([['T1', 'X1']]);
  });

  it('pairs chained renames: route, stop, service and trip all re-keyed', async () => {
    const ref = await full(BASE);
    const live = await full({
      routes: 'Q1,A,1,Main,3\n',
      stops: 'P1,Main St,0,47.0,8.0\nS2,Station,0,47.01,8.0\n',
      calendar: `XK,${WEEKDAYS_2026}\nWE,${WEEKENDS_2026}\n`,
      trips: 'Q1,XK,X1,0,North,\nQ1,WE,T2,0,North,\n',
      stopTimes:
        'X1,08:00:00,08:00:00,P1,1\nX1,08:10:00,08:10:00,S2,2\n' +
        'T2,09:00:00,09:00:00,P1,1\nT2,09:10:00,09:10:00,S2,2\n',
    });
    const maps = findRenames(ref, live);
    expect([...maps.route_id]).toEqual([['R1', 'Q1']]);
    expect([...maps.stop_id]).toEqual([['S1', 'P1']]);
    expect([...maps.service_id]).toEqual([['WK', 'XK']]);
    expect([...maps.trip_id]).toEqual([['T1', 'X1']]);
  });

  it('leaves identical re-keyed trips unmatched', async () => {
    const ref = await full(BASE);
    const live = await full({
      ...BASE,
      trips: 'R1,WK,X1,0,North,\nR1,WK,X2,0,North,\nR1,WE,T2,0,North,\n',
      stopTimes:
        BASE.stopTimes.replace(/^T1,/gm, 'X1,') +
        'X2,08:00:00,08:00:00,S1,1\nX2,08:10:00,08:10:00,S2,2\n',
    });
    expect(findRenames(ref, live).trip_id.size).toBe(0);
  });

  it('settles a service whose days changed through its trips', async () => {
    const ref = await full(BASE);
    // WK loses Fridays and becomes XK; its trip keeps its id.
    const live = await full({
      ...BASE,
      calendar: `XK,1,1,1,1,0,0,0,20260105,20261231\nWE,${WEEKENDS_2026}\n`,
      trips: 'R1,XK,T1,0,North,\nR1,WE,T2,0,North,\n',
    });
    expect([...findRenames(ref, live).service_id]).toEqual([['WK', 'XK']]);
  });

  it('does not settle a service whose trips split over two services', async () => {
    const ref = await full({
      ...BASE,
      trips: 'R1,WK,T1,0,North,\nR1,WK,T2,0,North,\n',
    });
    const live = await full({
      ...BASE,
      calendar:
        'XA,1,1,0,0,0,0,0,20260105,20261231\nXB,0,0,1,1,0,0,0,20260105,20261231\n',
      trips: 'R1,XA,T1,0,North,\nR1,XB,T2,0,North,\n',
    });
    expect(findRenames(ref, live).service_id.size).toBe(0);
  });

  it('keeps seed pairs over content matches for trips and services', async () => {
    const ref = await full(BASE);
    const live = await full({
      ...BASE,
      calendar: `XK,${WEEKDAYS_2026}\nXE,${WEEKENDS_2026}\n`,
      trips: 'R1,XK,X1,0,North,\nR1,XE,X2,0,North,\n',
      stopTimes: BASE.stopTimes
        .replace(/^T1,/gm, 'X1,')
        .replace(/^T2,/gm, 'X2,'),
    });
    // Content would pair T1 with X1, T2 with X2, WK with XK and WE with XE.
    const maps = findRenames(ref, live, {
      trip_id: new Map([['T1', 'X2']]),
      service_id: new Map([['WK', 'XE']]),
    });
    expect([...maps.trip_id]).toEqual([['T1', 'X2']]);
    expect([...maps.service_id]).toEqual([['WK', 'XE']]);
  });
});
