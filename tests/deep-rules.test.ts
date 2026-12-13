// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Deep rules: the heavy validator notices that run only on demand ("Run
 * deeper validation"), each reported under its validator notice on the row
 * it names. Cases follow the validator's own tests
 * (StopStationDistanceValidatorTest, DuplicateTripsValidatorTest,
 * BlockTripsWithOverlappingStopTimesValidatorTest,
 * StopTimeTravelSpeedValidatorTest, ShapeToStopMatchingValidatorTest,
 * StopToShapeMatcherTest), down to their numbers for the shape matcher.
 * docs/validation-coverage.md maps each notice; docs/architecture.md
 * "Check issues" says every issue names its row.
 */

import { describe, expect, it } from 'vitest';
import type {
  DeepFeed,
  DeepIssue,
  DeepRun,
  Row,
} from '../src/utils/deep-rules/deep-feed';
import { toLatLon, toPoint } from '../src/utils/deep-rules/geo';
import {
  DEFAULT_MATCHER_SETTINGS,
  type MatcherSettings,
  ShapePoints,
  StopToShapeMatcher,
  stopPointsFromStopTimes,
} from '../src/utils/deep-rules/shape-matching';
import { shapeStopRule } from '../src/utils/deep-rules/shape-stop-rules';
import { stopDistanceRule } from '../src/utils/deep-rules/stop-distance-rules';
import {
  blockOverlapRule,
  duplicateTripsRule,
  speedKph,
  travelSpeedRule,
} from '../src/utils/deep-rules/trip-rules';
import { stopsById } from '../src/utils/deep-rules/deep-feed';

interface Tables {
  stops?: Row[];
  levels?: Row[];
  routes?: Row[];
  trips?: Row[];
  calendar?: Row[];
  calendarDates?: Row[];
  stopTimes?: Row[];
  shapes?: Row[];
}

function feedOf(t: Tables): DeepFeed {
  const bySeq = (a: Row, b: Row, f: string) => Number(a[f]) - Number(b[f]);
  return {
    stops: t.stops ?? [],
    levels: t.levels ?? [],
    routes: t.routes ?? [],
    trips: t.trips ?? [],
    calendar: t.calendar ?? [],
    calendarDates: t.calendarDates ?? [],
    stopTimes: (tripId) =>
      (t.stopTimes ?? [])
        .filter((r) => r.trip_id === tripId)
        .sort((a, b) => bySeq(a, b, 'stop_sequence')),
    shapeIds: () => [...new Set((t.shapes ?? []).map((r) => r.shape_id!))],
    shapeRows: (id) =>
      (t.shapes ?? [])
        .filter((r) => r.shape_id === id)
        .sort((a, b) => bySeq(a, b, 'shape_pt_sequence')),
  };
}

function issuesOf(
  rule: (feed: DeepFeed, out: (i: DeepIssue) => void) => DeepRun,
  tables: Tables
): DeepIssue[] {
  const out: DeepIssue[] = [];
  const g = rule(feedOf(tables), (i) => out.push(i));
  while (!g.next().done) {
    // Drain.
  }
  return out;
}

const brief = (issues: DeepIssue[]) =>
  issues.map((i) => [i.code, i.id, i.field]);

// ─── Stop and station distance ───────────────────────────────────────────────

const BASE_LAT = 45.5017;
const BASE_LON = -73.5673;
const CLOSE_LAT = BASE_LAT + 0.00001;
const FAR_LAT = BASE_LAT + 0.00003;

function loc(
  id: string,
  type: string,
  lat: number | null,
  lon: number | null,
  parent = '',
  level = ''
): Row {
  return {
    stop_id: id,
    location_type: type,
    stop_lat: lat === null ? '' : String(lat),
    stop_lon: lon === null ? '' : String(lon),
    parent_station: parent,
    level_id: level,
  };
}

const distance = (stops: Row[], levels: Row[] = []) =>
  brief(issuesOf(stopDistanceRule, { stops, levels }));

describe('stop and station distance', () => {
  it('reports stations less than 2 m apart, on the later one', () => {
    expect(
      distance([
        loc('station1', '1', BASE_LAT, BASE_LON),
        loc('station2', '1', CLOSE_LAT, BASE_LON),
      ])
    ).toEqual([['stations_too_close', 'station2', 'stop_id']]);
    expect(
      distance([
        loc('station1', '1', BASE_LAT, BASE_LON),
        loc('station2', '1', FAR_LAT, BASE_LON),
      ])
    ).toEqual([]);
  });

  it('reports stops less than 2 m apart', () => {
    expect(
      distance([
        loc('stop1', '0', BASE_LAT, BASE_LON),
        loc('stop2', '', CLOSE_LAT, BASE_LON),
      ])
    ).toEqual([['stops_too_close', 'stop2', 'stop_id']]);
    expect(
      distance([
        loc('stop1', '0', BASE_LAT, BASE_LON),
        loc('stop2', '0', FAR_LAT, BASE_LON),
      ])
    ).toEqual([]);
  });

  it('reports a stop near a station that is not its parent, on the stop', () => {
    expect(
      distance([
        loc('stop1', '0', BASE_LAT, BASE_LON),
        loc('station1', '1', CLOSE_LAT, BASE_LON),
      ])
    ).toEqual([
      ['stop_too_close_to_non_parent_station', 'stop1', 'parent_station'],
    ]);
    expect(
      distance([
        loc('station1', '1', BASE_LAT, BASE_LON),
        loc('stop1', '0', CLOSE_LAT, BASE_LON, 'other_station'),
      ])
    ).toEqual([
      ['stop_too_close_to_non_parent_station', 'stop1', 'parent_station'],
    ]);
    expect(
      distance([
        loc('station1', '1', BASE_LAT, BASE_LON),
        loc('stop1', '0', CLOSE_LAT, BASE_LON, 'station1'),
      ])
    ).toEqual([]);
  });

  it('skips missing coordinates, other types, and points near the origin or a pole', () => {
    expect(
      distance([
        loc('stop1', '0', null, BASE_LON),
        loc('stop2', '0', null, null),
        loc('stop3', '0', BASE_LAT, BASE_LON),
      ])
    ).toEqual([]);
    expect(
      distance([
        loc('entrance1', '2', BASE_LAT, BASE_LON, 'station1'),
        loc('node1', '3', CLOSE_LAT, BASE_LON, 'station1'),
        loc('boarding1', '4', BASE_LAT, BASE_LON, 'stop1'),
        loc('stop1', '0', BASE_LAT, BASE_LON),
      ])
    ).toEqual([]);
    expect(
      distance([
        loc('stop1', '0', 0, 0),
        loc('stop2', '0', 0, 0),
        loc('stop3', '0', 89.5, 0),
        loc('stop4', '0', 89.500001, 0),
      ])
    ).toEqual([]);
    expect(
      distance([
        loc('eq1', '0', 0, BASE_LON),
        loc('eq2', '0', 0.00001, BASE_LON),
      ])
    ).toEqual([['stops_too_close', 'eq2', 'stop_id']]);
  });

  it('finds the one close pair among many stops', () => {
    const stops = Array.from({ length: 200 }, (_, i) =>
      loc(`stop_${i}`, '0', BASE_LAT + i * 0.001, BASE_LON + i * 0.001)
    );
    stops.push(loc('close_stop', '0', CLOSE_LAT, BASE_LON));
    expect(distance(stops)).toEqual([
      ['stops_too_close', 'close_stop', 'stop_id'],
    ]);
  });

  it('skips stops levels.txt puts on different floors', () => {
    const levels = [
      { level_id: 'ground', level_index: '0' },
      { level_id: 'sub1', level_index: '-1' },
      { level_id: 'elev1', level_index: '1' },
    ];
    // Same station, different levels.
    expect(
      distance(
        [
          loc('a', '0', BASE_LAT, BASE_LON, 'st', 'ground'),
          loc('b', '0', CLOSE_LAT, BASE_LON, 'st', 'sub1'),
        ],
        levels
      )
    ).toEqual([]);
    // Different stations, one at ground level and one above.
    expect(
      distance(
        [
          loc('a', '0', BASE_LAT, BASE_LON, 'A', 'ground'),
          loc('b', '0', CLOSE_LAT, BASE_LON, 'B', 'elev1'),
        ],
        levels
      )
    ).toEqual([]);
    // Different stations, both at ground level.
    expect(
      distance(
        [
          loc('a', '0', BASE_LAT, BASE_LON, 'A', 'ground'),
          loc('b', '0', CLOSE_LAT, BASE_LON, 'B', 'ground'),
        ],
        levels
      )
    ).toEqual([['stops_too_close', 'b', 'stop_id']]);
    // Without levels.txt the level ids are not compared.
    expect(
      distance([
        loc('a', '0', BASE_LAT, BASE_LON, 'st', 'ground'),
        loc('b', '0', CLOSE_LAT, BASE_LON, 'st', 'sub1'),
      ])
    ).toEqual([['stops_too_close', 'b', 'stop_id']]);
  });
});

// ─── Trips ───────────────────────────────────────────────────────────────────

function stopTimesOf(
  tripId: string,
  stops: string[],
  times: (string | null)[]
): Row[] {
  return stops.map((stop, i) => ({
    trip_id: tripId,
    stop_id: stop,
    stop_sequence: String(i),
    arrival_time: times[i] ?? '',
    departure_time: times[i] ?? '',
  }));
}

describe('duplicate_trips', () => {
  const stopTimes = [
    ...stopTimesOf('trip1', ['A', 'B'], ['08:00:00', '08:10:00']),
    ...stopTimesOf('trip2', ['A', 'B'], ['08:00:00', '08:10:00']),
    ...stopTimesOf('trip3', ['A', 'B'], ['08:00:00', '08:11:00']),
  ];

  it('reports a trip with the same service, stops and times, on the later trip', () => {
    const trips = ['trip1', 'trip2', 'trip3'].map((trip_id) => ({
      trip_id,
      service_id: 'WEEKDAY',
    }));
    expect(brief(issuesOf(duplicateTripsRule, { trips, stopTimes }))).toEqual([
      ['duplicate_trips', 'trip2', 'trip_id'],
    ]);
  });

  it('accepts the same times on another service', () => {
    const trips = [
      { trip_id: 'trip1', service_id: 'WEEKDAY' },
      { trip_id: 'trip2', service_id: 'WEEKEND' },
    ];
    expect(issuesOf(duplicateTripsRule, { trips, stopTimes })).toEqual([]);
  });

  it('skips trips with a stop_time without a stop_id', () => {
    const trips = ['f1', 'f2'].map((trip_id) => ({
      trip_id,
      service_id: 'WEEKDAY',
    }));
    const flex = [
      ...stopTimesOf('f1', [''], ['08:00:00']),
      ...stopTimesOf('f2', [''], ['08:00:00']),
    ];
    expect(issuesOf(duplicateTripsRule, { trips, stopTimes: flex })).toEqual(
      []
    );
  });
});

describe('block_trips_with_overlapping_stop_times', () => {
  const weekdays = {
    monday: '1',
    tuesday: '1',
    wednesday: '1',
    thursday: '1',
    friday: '1',
    saturday: '0',
    sunday: '0',
    start_date: '20210104',
    end_date: '20210404',
  };
  const calendar = [
    { service_id: 'WEEK', ...weekdays },
    { service_id: 'WEEK-ALT', ...weekdays },
    {
      ...weekdays,
      service_id: 'SAT',
      monday: '0',
      tuesday: '0',
      wednesday: '0',
      thursday: '0',
      friday: '0',
      saturday: '1',
    },
  ];
  const tripsOf = (services: string[]) =>
    services.map((service_id, i) => ({
      trip_id: `t${i}`,
      service_id,
      block_id: 'b1',
    }));
  const times = (spans: [string, string][]) =>
    spans.flatMap(([from, to], i) =>
      stopTimesOf(`t${i}`, ['s0', 's1'], [from, to])
    );

  it('accepts trips that follow each other, or run on other days', () => {
    expect(
      issuesOf(blockOverlapRule, {
        calendar,
        trips: tripsOf(['WEEK', 'WEEK', 'SAT', 'SAT']),
        stopTimes: times([
          ['08:00:00', '09:00:00'],
          ['10:00:00', '11:00:00'],
          ['08:00:00', '09:00:00'],
          ['08:30:00', '10:00:00'],
        ]).filter((st) => st.trip_id !== 't3'),
      })
    ).toEqual([]);
  });

  it('reports overlapping trips of one block on a shared date', () => {
    const issues = issuesOf(blockOverlapRule, {
      calendar,
      trips: tripsOf(['WEEK', 'WEEK', 'WEEK']),
      stopTimes: times([
        ['08:00:00', '09:00:00'],
        ['08:30:00', '09:30:00'],
        ['12:00:00', '13:00:00'],
      ]),
    });
    expect(brief(issues)).toEqual([
      ['block_trips_with_overlapping_stop_times', 't1', 'block_id'],
    ]);
    expect(issues[0].message).toContain('20210104');
  });

  it('reports overlaps across service ids with a shared date', () => {
    expect(
      brief(
        issuesOf(blockOverlapRule, {
          calendar,
          trips: tripsOf(['WEEK', 'WEEK-ALT']),
          stopTimes: times([
            ['08:00:00', '09:00:00'],
            ['08:30:00', '09:30:00'],
          ]),
        })
      )
    ).toEqual([['block_trips_with_overlapping_stop_times', 't1', 'block_id']]);
  });

  it('accepts overlaps on services with no shared date', () => {
    expect(
      issuesOf(blockOverlapRule, {
        calendar,
        trips: tripsOf(['WEEK', 'SAT']),
        stopTimes: times([
          ['08:00:00', '09:00:00'],
          ['08:30:00', '09:30:00'],
        ]),
      })
    ).toEqual([]);
  });

  it('handles trips with 0 or 1 stop', () => {
    expect(
      issuesOf(blockOverlapRule, {
        calendar,
        trips: tripsOf(['WEEK', 'WEEK']),
        stopTimes: stopTimesOf('t0', ['s0'], ['08:00:00']),
      })
    ).toEqual([]);
  });
});

describe('fast travel', () => {
  const stopsAt = (points: [number, number][]) =>
    points.map(([lat, lon], i) => ({
      stop_id: `s${i}`,
      stop_lat: String(lat),
      stop_lon: String(lon),
    }));
  const two = stopsAt([
    [47.457962, 8.555991],
    [47.414149, 8.540938],
  ]);
  const three = stopsAt([
    [47.457962, 8.555991],
    [47.414149, 8.540938],
    [47.365122, 8.52494],
  ]);
  const run = (routeType: string, stops: Row[], times: (string | null)[]) =>
    brief(
      issuesOf(travelSpeedRule, {
        routes: [{ route_id: 'route0', route_type: routeType }],
        trips: [{ trip_id: 'trip0', route_id: 'route0' }],
        stops,
        stopTimes: stopTimesOf(
          'trip0',
          stops.map((s) => s.stop_id!),
          times
        ),
      })
    );

  it('accepts a bus at 90 km/h and reports one at 180 km/h', () => {
    expect(run('3', two, ['08:00:00', '08:03:20'])).toEqual([]);
    expect(run('3', two, ['08:00:00', '08:01:40'])).toEqual([
      ['fast_travel_between_consecutive_stops', 'trip0:1', 'arrival_time'],
    ]);
  });

  it('allows rail more speed, and a minute of slack on minute times', () => {
    expect(run('2', two, ['08:00:00', '08:01:40'])).toEqual([]);
    expect(run('2', two, ['08:00:00', '08:00:00'])).toEqual([]);
  });

  it('reports far stops crossed too fast', () => {
    expect(run('3', three, ['08:00:00', '08:02:30', '08:05:00'])).toEqual([]);
    expect(run('3', three, ['08:00:00', '08:01:15', '08:02:30'])).toEqual([
      ['fast_travel_between_consecutive_stops', 'trip0:1', 'arrival_time'],
      ['fast_travel_between_consecutive_stops', 'trip0:2', 'arrival_time'],
      ['fast_travel_between_far_stops', 'trip0:2', 'arrival_time'],
    ]);
  });

  it('skips a stop without times, measuring from the stop before it', () => {
    expect(run('3', three, ['08:00:00', null, '08:02:30'])).toEqual([
      ['fast_travel_between_consecutive_stops', 'trip0:2', 'arrival_time'],
      ['fast_travel_between_far_stops', 'trip0:2', 'arrival_time'],
    ]);
  });

  it('counts a minute for travel back in time or no time at all', () => {
    const at = (time: string) => ({ arrival_time: time, departure_time: time });
    expect(speedKph(1, at('08:01:00'), at('08:00:00'))).toBe(60);
    expect(speedKph(2, at('08:00:00'), at('08:00:00'))).toBe(120);
  });
});

// ─── Shapes ──────────────────────────────────────────────────────────────────

const SHAPE: [number, number][] = [
  [47.365399, 8.525138],
  [47.366013, 8.524972],
  [47.366073, 8.525384],
  [47.36412, 8.525886],
  [47.364046, 8.525559],
  [47.364376, 8.525376],
  [47.364976, 8.525258],
  [47.365016, 8.525666],
  [47.365103, 8.52565],
  [47.365143, 8.526015],
];
const shapeRows: Row[] = SHAPE.map(([lat, lon], i) => ({
  shape_id: 'shape1',
  shape_pt_sequence: String(i),
  shape_pt_lat: String(lat),
  shape_pt_lon: String(lon),
  shape_dist_traveled: String(i),
}));

function shapeStops(points: [number, number][]): Row[] {
  return points.map(([lat, lon], i) => ({
    stop_id: `s${i}`,
    stop_lat: String(lat),
    stop_lon: String(lon),
  }));
}

function shapeStopTimes(dists: (number | null)[]): Row[] {
  return dists.map((d, i) => ({
    trip_id: 'trip1',
    stop_id: `s${i}`,
    stop_sequence: String(i),
    shape_dist_traveled: d === null ? '' : String(d),
  }));
}

function match(
  settings: Partial<MatcherSettings>,
  dists: (number | null)[],
  points: [number, number][],
  large = false
) {
  const stopTimes = shapeStopTimes(dists);
  const stopPoints = stopPointsFromStopTimes(
    stopTimes,
    stopsById(shapeStops(points)),
    large
  );
  const matcher = new StopToShapeMatcher({
    ...DEFAULT_MATCHER_SETTINGS,
    ...settings,
  });
  return { matcher, stopPoints, shape: ShapePoints.fromRows(shapeRows) };
}

/** index, user distance, geo distance, distance to shape, lat, lon. */
type Expected = [number, number, number, number, number, number];

function expectMatch(
  m: {
    index: number;
    userDistance: number;
    geoDistance: number;
    geoDistanceToShape: number;
    location: readonly [number, number, number];
  },
  [index, user, geo, toShape, lat, lon]: Expected
) {
  expect(m.index).toBe(index);
  expect(m.userDistance).toBeCloseTo(user, 1);
  expect(Math.abs(m.geoDistance - geo)).toBeLessThan(0.1);
  expect(Math.abs(m.geoDistanceToShape - toShape)).toBeLessThan(0.1);
  const at = toLatLon(m.location);
  // 0.1 m is about 1e-6 degrees.
  expect(Math.abs(at.lat - lat)).toBeLessThan(2e-6);
  expect(Math.abs(at.lon - lon)).toBeLessThan(2e-6);
}

describe('stop to shape matcher', () => {
  it('matches by user distance', () => {
    const { matcher, stopPoints, shape } = match(
      { maxDistanceFromStopToShapeM: 150 },
      [0.2, 2.4, 6.8],
      [
        [47.365478, 8.525152],
        [47.365051, 8.525622],
        [47.364991, 8.525632],
      ]
    );
    const r = matcher.matchUsingUserDistance(stopPoints, shape);
    expect(r.problems).toEqual([]);
    expectMatch(r.matches[0], [0, 0.2, 13.8, 6.0, 47.3655218, 8.5251048]);
    expectMatch(r.matches[1], [2, 2.4, 189.3, 26.9, 47.3652918, 8.5255848]);
    expectMatch(r.matches[2], [6, 6.8, 478.9, 4.1, 47.365008, 8.5255844]);
  });

  it('matches a stop without user distance by position', () => {
    const { matcher, stopPoints, shape } = match(
      { maxDistanceFromStopToShapeM: 150 },
      [0.2, null, 6.8],
      [
        [47.365478, 8.525152],
        [47.365061, 8.525682],
        [47.364991, 8.525632],
      ]
    );
    const r = matcher.matchUsingUserDistance(stopPoints, shape);
    expect(r.problems).toEqual([]);
    expectMatch(r.matches[1], [2, 0, 215.9, 2.8, 47.3650567, 8.5256452]);
  });

  it('reports a stop too far by user distance', () => {
    const { matcher, stopPoints, shape } = match(
      { maxDistanceFromStopToShapeM: 150 },
      [0.2, 2.4, 6.8],
      [
        [47.365478, 8.525152],
        [47.366375, 8.527333],
        [47.364991, 8.525632],
      ]
    );
    const r = matcher.matchUsingUserDistance(stopPoints, shape);
    expect(r.matches).toEqual([]);
    expect(r.problems.map((p) => p.type)).toEqual(['stop_too_far_from_shape']);
    expect(r.problems[0].stopTime.stop_id).toBe('s1');
    expectMatch(
      r.problems[0].match,
      [2, 2.4, 189.3, 178.4, 47.3652918, 8.5255848]
    );
  });

  it('matches by position', () => {
    const { matcher, stopPoints, shape } = match(
      { maxDistanceFromStopToShapeM: 150 },
      [null, null, null],
      [
        [47.365478, 8.525152],
        [47.364169, 8.525843],
        [47.364991, 8.525632],
      ]
    );
    const r = matcher.matchUsingGeoDistance(stopPoints, shape);
    expect(r.problems).toEqual([]);
    expectMatch(r.matches[0], [0, 0, 8.5, 2.6, 47.3654738, 8.5251178]);
    expectMatch(r.matches[1], [2, 0, 315.7, 2.2, 47.3641725, 8.5258725]);
    expectMatch(r.matches[2], [6, 0, 482.2, 2.4, 47.3650122, 8.5256275]);
  });

  it('reports too many matches', () => {
    const { matcher, stopPoints, shape } = match(
      {
        maxDistanceFromStopToShapeM: 20,
        potentialMatchesForStopProblemThreshold: 2,
      },
      [null],
      [[47.365033, 8.525638]]
    );
    const r = matcher.matchUsingGeoDistance(stopPoints, shape);
    expect(r.matches).toHaveLength(1);
    expect(r.problems.map((p) => [p.type, p.matchCount])).toEqual([
      ['stop_has_too_many_matches', 3],
    ]);
    expectMatch(r.problems[0].match, [2, 0, 218.4, 1.0, 47.3650345, 8.5256509]);
  });

  it('reports stops that match out of order', () => {
    const { matcher, stopPoints, shape } = match(
      { maxDistanceFromStopToShapeM: 20 },
      [null, null],
      [
        [47.364107, 8.525701],
        [47.366026, 8.525189],
      ]
    );
    const r = matcher.matchUsingGeoDistance(stopPoints, shape);
    expect(r.matches).toEqual([]);
    const [p] = r.problems;
    expect(p.type).toBe('stops_match_out_of_order');
    expect(p.stopTime.stop_id).toBe('s1');
    expect(p.prevStopTime?.stop_id).toBe('s0');
    expectMatch(p.match, [1, 0, 85.7, 2.0, 47.3660438, 8.5251834]);
    expectMatch(p.prevMatch!, [3, 0, 335.2, 3.0, 47.364081, 8.5257138]);
  });

  it('reports a stop too far by position', () => {
    const { matcher, stopPoints, shape } = match(
      { maxDistanceFromStopToShapeM: 150 },
      [null, null, null],
      [
        [47.365478, 8.525152],
        [47.366375, 8.527333],
        [47.364991, 8.525632],
      ]
    );
    const r = matcher.matchUsingGeoDistance(stopPoints, shape);
    expect(r.matches).toEqual([]);
    expect(r.problems.map((p) => p.type)).toEqual(['stop_too_far_from_shape']);
    expectMatch(r.problems[0].match, [1, 0, 101.1, 150.6, 47.366073, 8.525384]);
  });

  it('gives the end stations of rail trips a larger threshold', () => {
    const points: [number, number][] = [
      [47.365478, 8.525152],
      [47.364169, 8.525843],
      [47.365748, 8.528508],
    ];
    const large = match(
      { maxDistanceFromStopToShapeM: 150 },
      [null, null, null],
      points,
      true
    );
    expect(
      large.matcher.matchUsingGeoDistance(large.stopPoints, large.shape).matches
    ).not.toEqual([]);
    const small = match(
      { maxDistanceFromStopToShapeM: 150 },
      [null, null, null],
      points
    );
    expect(
      small.matcher.matchUsingGeoDistance(small.stopPoints, small.shape).matches
    ).toEqual([]);
  });
});

describe('stops against shapes', () => {
  const tables = (points: [number, number][], dists: (number | null)[]) => ({
    stops: shapeStops(points),
    routes: [{ route_id: 'route1', route_type: '3' }],
    trips: [{ trip_id: 'trip1', route_id: 'route1', shape_id: 'shape1' }],
    stopTimes: shapeStopTimes(dists),
    shapes: shapeRows,
  });
  const run = (t: Tables, settings: Partial<MatcherSettings>) => {
    const out: DeepIssue[] = [];
    const g = shapeStopRule(
      feedOf(t),
      (i) => out.push(i),
      new StopToShapeMatcher({ ...DEFAULT_MATCHER_SETTINGS, ...settings })
    );
    while (!g.next().done) {
      // Drain.
    }
    return out;
  };

  it('accepts stops along the shape', () => {
    expect(
      run(
        tables(
          [
            [47.365478, 8.525152],
            [47.365051, 8.525622],
            [47.364991, 8.525632],
          ],
          [0.2, 2.4, 6.8]
        ),
        {}
      )
    ).toEqual([]);
  });

  it('reports a stop too far from the shape once, on its stop_time', () => {
    const issues = run(
      tables(
        [
          [47.365478, 8.525152],
          [47.366375, 8.527333],
          [47.364991, 8.525632],
        ],
        [0.2, 2.4, 6.8]
      ),
      { maxDistanceFromStopToShapeM: 150 }
    );
    expect(brief(issues)).toEqual([
      ['stop_too_far_from_shape', 'trip1:1', 'stop_id'],
    ]);
    expect(issues[0].message).toContain('151 m');
    expect(issues[0].text?.params.distance_m).toBeCloseTo(150.6, 1);
  });

  it('reports too many matches and stops out of order', () => {
    expect(
      brief(
        run(tables([[47.365033, 8.525638]], [null]), {
          maxDistanceFromStopToShapeM: 20,
          potentialMatchesForStopProblemThreshold: 2,
        })
      )
    ).toEqual([['stop_has_too_many_matches_for_shape', 'trip1:0', 'stop_id']]);
    expect(
      brief(
        run(
          tables(
            [
              [47.364107, 8.525701],
              [47.366026, 8.525189],
            ],
            [null, null]
          ),
          { maxDistanceFromStopToShapeM: 20 }
        )
      )
    ).toEqual([['stops_match_shape_out_of_order', 'trip1:1', 'stop_id']]);
  });
});

describe('sphere geometry', () => {
  it('round-trips a coordinate through a unit vector', () => {
    const at = toLatLon(toPoint(47.365399, 8.525138));
    expect(at.lat).toBeCloseTo(47.365399, 9);
    expect(at.lon).toBeCloseTo(8.525138, 9);
  });
});
