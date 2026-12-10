// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Trip rules: a trip's times are complete at its ends, paired, never go
 * back and match its timepoints; its distances increase and sit on stops;
 * its headsign and distances agree with its stops and shape; a block keeps
 * to one route_type. Each is reported under the validator notice for the
 * rule. Cases follow the validator's own tests (MissingTripEdgeValidatorTest,
 * StopTimeArrivalAndDepartureTimeValidatorTest, TimepointTimeValidatorTest,
 * TooManyConsecutiveStopTimesWithSameTimeValidatorTest,
 * StopTimeIncreasingDistanceValidatorTest,
 * StopTimesShapeDistTraveledPresenceValidatorTest, TripUsabilityValidatorTest,
 * TripHeadsignValidatorTest,
 * TripWithShapeDistTraveledButNoShapeDistancesValidatorTest,
 * TripAndShapeDistanceValidatorTest,
 * InconsistentRouteTypeForBlockIdValidatorTest). docs/validation-coverage.md
 * maps each notice.
 * https://gtfs.org/documentation/schedule/reference/#stop_timestxt
 */

import { describe, expect, it } from 'vitest';
import {
  inconsistentBlocks,
  type StopListFlags,
  stopListProblems,
  summarizeStopList,
  tripProblems,
  tripTimeProblems,
} from '../src/utils/trip-rules';
import { shapeSummary } from '../src/utils/shape-rules';

type Row = Record<string, string>;

const flags = (
  n: number,
  timepoint: string[] | null = null
): StopListFlags => ({
  timepoint,
  windowed: new Array<boolean>(n).fill(false),
});

/** [offset, code, field] of each time problem. */
function times(
  arr: string[],
  dep: string[],
  f: StopListFlags = flags(arr.length)
): [number, string, string][] {
  return tripTimeProblems(arr, dep, f).map((p) => [p.k, p.code, p.field]);
}

describe('trip edges', () => {
  it('accepts a trip timed at both ends', () => {
    expect(
      times(['08:00:00', '', '08:10:00'], ['08:00:00', '', '08:10:00'])
    ).toEqual([]);
  });

  it('reports a first and last stop without times', () => {
    expect(times(['', '08:05:00', ''], ['', '08:05:00', '08:10:00'])).toEqual([
      [2, 'stop_time_with_only_arrival_or_departure_time', 'departure_time'],
      [0, 'missing_trip_edge', 'arrival_time'],
      [0, 'missing_trip_edge', 'departure_time'],
      [2, 'missing_trip_edge', 'arrival_time'],
    ]);
  });

  it('leaves an edge with a pickup/drop-off window alone', () => {
    const f = flags(2);
    f.windowed[0] = true;
    f.windowed[1] = true;
    expect(times(['', ''], ['', ''], f)).toEqual([]);
  });
});

describe('arrival and departure times', () => {
  it('reports an arrival before the previous departure', () => {
    expect(
      times(
        ['08:00:00', '08:04:00', '08:10:00'],
        ['08:05:00', '08:04:00', '08:10:00']
      )
    ).toEqual([
      [
        1,
        'stop_time_with_arrival_before_previous_departure_time',
        'arrival_time',
      ],
    ]);
  });

  it('compares with the last departure, skipping untimed rows', () => {
    expect(
      times(['08:00:00', '', '07:59:00'], ['08:00:00', '', '08:10:00'])
    ).toEqual([
      [
        2,
        'stop_time_with_arrival_before_previous_departure_time',
        'arrival_time',
      ],
    ]);
  });

  it('reports a row with only an arrival', () => {
    expect(
      times(['08:00:00', '08:05:00', '08:10:00'], ['08:00:00', '', '08:10:00'])
    ).toEqual([
      [1, 'stop_time_with_only_arrival_or_departure_time', 'arrival_time'],
    ]);
  });
});

describe('timepoints', () => {
  it('reports a timepoint without times and a time without a timepoint', () => {
    expect(
      times(
        ['08:00:00', '', '08:10:00'],
        ['08:00:00', '', '08:10:00'],
        flags(3, ['1', '1', ''])
      )
    ).toEqual([
      [1, 'stop_time_timepoint_without_times', 'arrival_time'],
      [1, 'stop_time_timepoint_without_times', 'departure_time'],
      [2, 'missing_timepoint_value', 'timepoint'],
    ]);
  });

  it('skips both rules without a timepoint column', () => {
    expect(times(['08:00:00', '08:10:00'], ['08:00:00', '08:10:00'])).toEqual(
      []
    );
  });
});

describe('consecutive stop_times at one time', () => {
  const same = (n: number) => new Array<string>(n).fill('01:00:00');

  it('accepts five', () => {
    expect(times(same(5), same(5))).toEqual([]);
  });

  it('reports six on the first row of the run', () => {
    const arr = ['00:58:20', ...same(6)];
    expect(times(arr, arr)).toEqual([
      [1, 'too_many_consecutive_stop_times_with_same_time', 'arrival_time'],
    ]);
  });

  it('counts untimed rows a later time confirms', () => {
    const arr = ['01:00:00', '01:00:00', '', '', '', '01:00:00'];
    const p = tripTimeProblems(arr, arr, flags(6)).filter(
      (x) => x.code === 'too_many_consecutive_stop_times_with_same_time'
    );
    expect(p.map((x) => [x.k, x.level])).toEqual([[0, 'info']]);
  });
});

describe('stop list distances', () => {
  it('reports a decreasing or equal shape_dist_traveled', () => {
    const rows: Row[] = [
      { stop_id: 's0', shape_dist_traveled: '10' },
      { stop_id: 's1', shape_dist_traveled: '10' },
      { stop_id: 's2', shape_dist_traveled: '' },
      { stop_id: 's3', shape_dist_traveled: '5' },
      { location_id: 'z', shape_dist_traveled: '1' },
    ];
    expect(stopListProblems(rows).map((p) => [p.k, p.code])).toEqual([
      [1, 'decreasing_or_equal_stop_time_distance'],
      [4, 'forbidden_shape_dist_traveled'],
    ]);
  });
});

describe('trip rows over their stop list', () => {
  const stops = new Map<string, Row>([
    [
      's0',
      { stop_id: 's0', stop_name: 'Downtown', stop_lat: '0', stop_lon: '0' },
    ],
    [
      's1',
      { stop_id: 's1', stop_name: 'Airport', stop_lat: '0', stop_lon: '0.001' },
    ],
  ]);
  const shapes: Record<string, ReturnType<typeof shapeSummary>> = {
    full: shapeSummary(
      Float64Array.from([0, 0, 0.001, 0]),
      Float64Array.from([0, 100])
    ),
    partial: shapeSummary(
      Float64Array.from([0, 0, 0.001, 0]),
      Float64Array.from([0, NaN])
    ),
    far: shapeSummary(
      Float64Array.from([0, 0, 0.002, 0]),
      Float64Array.from([0, 100])
    ),
  };
  const ctx = { stops, shape: (id: string) => shapes[id] ?? null };
  const codes = (trip: Row, rows: Row[]) =>
    tripProblems(trip, summarizeStopList(rows, stops), ctx).map((p) => [
      p.code,
      p.field,
    ]);

  it('reports a trip with one stop', () => {
    expect(codes({ trip_id: 't' }, [{ stop_id: 's0' }])).toEqual([
      ['unusable_trip', 'trip_id'],
    ]);
  });

  it('reports a headsign naming an intermediate stop, not on a loop', () => {
    const rows = [{ stop_id: 's0' }, { stop_id: 's1' }];
    expect(codes({ trip_headsign: 'downtown' }, rows)).toEqual([
      ['trip_headsign_matches_intermediate_stop', 'trip_headsign'],
    ]);
    expect(codes({ trip_headsign: 'Airport' }, rows)).toEqual([]);
    expect(
      codes({ trip_headsign: 'Downtown' }, [...rows, { stop_id: 's0' }])
    ).toEqual([]);
  });

  it('reports stop_times distances on a shape lacking some', () => {
    const rows = [
      { stop_id: 's0', shape_dist_traveled: '0' },
      { stop_id: 's1', shape_dist_traveled: '50' },
    ];
    expect(codes({ shape_id: 'partial' }, rows)).toEqual([
      ['trip_with_shape_dist_traveled_but_no_shape_distances', 'shape_id'],
    ]);
    expect(codes({ shape_id: 'full' }, rows)).toEqual([]);
  });

  it('reports a last distance beyond the shape, by how far the stop is', () => {
    const rows = [
      { stop_id: 's0', shape_dist_traveled: '0' },
      { stop_id: 's1', shape_dist_traveled: '120' },
    ];
    expect(codes({ shape_id: 'full' }, rows)).toEqual([
      ['trip_distance_exceeds_shape_distance_below_threshold', 'shape_id'],
    ]);
    expect(codes({ shape_id: 'far' }, rows)).toEqual([
      ['trip_distance_exceeds_shape_distance', 'shape_id'],
    ]);
  });
});

describe('route types of a block', () => {
  it('reports a block mixing route types, ignoring unknown routes', () => {
    const routeTypes = new Map([
      ['bus', '3'],
      ['bus2', '3'],
      ['tram', '0'],
    ]);
    const trips = [
      ['b1', 'bus'],
      ['b1', 'tram'],
      ['b2', 'bus'],
      ['b2', 'bus2'],
      ['b2', 'nope'],
    ] as const;
    expect([...inconsistentBlocks(trips, routeTypes)]).toEqual([
      ['b1', ['3', '0']],
    ]);
  });
});
