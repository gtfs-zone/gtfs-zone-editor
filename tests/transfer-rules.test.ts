// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Transfer rules: a transfer stop is a stop, platform or station, a named
 * trip runs on the named route and calls at the named stop (or a stop of
 * the named station), reported under the validator notice for each rule.
 * Cases follow the validator's own tests (TransfersStopTypeValidatorTest,
 * TransfersTripReferenceValidatorTest). docs/validation-coverage.md maps
 * each notice.
 * https://gtfs.org/documentation/schedule/reference/#transferstxt
 */

import { describe, expect, it } from 'vitest';
import {
  transferInfos,
  transferProblems,
  transferStops,
  transferWarnings,
} from '../src/utils/transfer-rules';

type Row = Record<string, string>;

function problems(
  transfer: Row,
  stops: Row[],
  trips: Record<string, string> = {},
  stopTimes: Record<string, string[]> = {}
): [string, string][] {
  return transferProblems(transfer, {
    ...transferStops(stops),
    tripRoutes: new Map(Object.entries(trips)),
    tripStopIds: (tripId) => stopTimes[tripId] ?? [],
  }).map((p) => [p.code, p.field]);
}

describe('transfer stop location type', () => {
  it('accepts a transfer between a stop and a station', () => {
    const stops: Row[] = [
      { stop_id: 's0', location_type: '0' },
      { stop_id: 's1', location_type: '1' },
    ];
    expect(problems({ from_stop_id: 's0', to_stop_id: 's1' }, stops)).toEqual(
      []
    );
  });

  it('reports an entrance and a generic node', () => {
    const stops: Row[] = [
      { stop_id: 's0', location_type: '2' },
      { stop_id: 's1', location_type: '3' },
    ];
    expect(problems({ from_stop_id: 's0', to_stop_id: 's1' }, stops)).toEqual([
      ['transfer_with_invalid_stop_location_type', 'from_stop_id'],
      ['transfer_with_invalid_stop_location_type', 'to_stop_id'],
    ]);
  });

  it('leaves a missing stop to the foreign key check', () => {
    expect(problems({ from_stop_id: 'nope', to_stop_id: 'x' }, [])).toEqual([]);
  });
});

describe('transfer trip references', () => {
  const trips = { t0: 'r0', t1: 'r1' };

  it('accepts matching routes and stops, a station standing for its stops', () => {
    const stops: Row[] = [
      { stop_id: 's0' },
      { stop_id: 's1_stop', parent_station: 's1_station' },
      { stop_id: 's1_station', location_type: '1' },
    ];
    const transfer = {
      from_stop_id: 's0',
      from_route_id: 'r0',
      from_trip_id: 't0',
      to_stop_id: 's1_station',
      to_route_id: 'r1',
      to_trip_id: 't1',
    };
    expect(
      problems(transfer, stops, trips, { t0: ['s0'], t1: ['s1_stop'] })
    ).toEqual([]);
  });

  it('reports a trip on another route and a trip not calling at the stop', () => {
    const stops = [{ stop_id: 's0' }, { stop_id: 's1' }, { stop_id: 's2' }];
    const transfer = {
      from_stop_id: 's0',
      from_route_id: 'DNE',
      from_trip_id: 't0',
      to_stop_id: 's2',
      to_route_id: 'r1',
      to_trip_id: 't1',
    };
    expect(
      problems(transfer, stops, trips, { t0: ['s0'], t1: ['s1'] })
    ).toEqual([
      ['transfer_with_invalid_trip_and_route', 'from_route_id'],
      ['transfer_with_invalid_trip_and_stop', 'to_stop_id'],
    ]);
  });

  it('leaves a missing trip to the foreign key check', () => {
    const transfer = {
      from_stop_id: 's0',
      from_route_id: 'r9',
      from_trip_id: 'nope',
    };
    expect(problems(transfer, [{ stop_id: 's0' }], trips)).toEqual([]);
  });
});

// Cases from TransferDistanceValidatorTest, TransferWalkingSpeedValidatorTest,
// TransfersInSeatTransferTypeValidatorTest and
// InconsistentRouteTypeForInSeatTransferValidatorTest.

const at = (
  stop_id: string,
  lat: number | null,
  lon: number | null,
  parent = ''
) => ({
  stop_id,
  ...(lat === null ? {} : { stop_lat: String(lat) }),
  ...(lon === null ? {} : { stop_lon: String(lon) }),
  ...(parent ? { parent_station: parent } : {}),
});

function leveled(
  transfer: Row,
  stops: Row[],
  stopTimes: Record<string, string[]> = {},
  routeTypes: Record<string, string> = {}
): { warnings: string[]; infos: string[] } {
  const ctx = {
    ...transferStops(stops),
    tripRoutes: new Map<string, string>(),
    tripStopIds: (tripId: string) => stopTimes[tripId] ?? [],
  };
  return {
    warnings: transferWarnings(
      transfer,
      ctx,
      new Map(Object.entries(routeTypes))
    ).map((p) => p.code),
    infos: transferInfos(transfer, ctx.stops).map((p) => p.code),
  };
}

describe('transfer distance', () => {
  const pair = (lon: number) => [at('s0', 0, 0), at('s1', 0, lon)];
  const transfer = { from_stop_id: 's0', to_stop_id: 's1' };

  it('reports stops over 10 km apart as a warning', () => {
    expect(leveled(transfer, pair(0.1))).toEqual({
      warnings: ['transfer_distance_too_large'],
      infos: [],
    });
  });

  it('reports stops 2 to 10 km apart as an info', () => {
    expect(leveled(transfer, pair(0.02))).toEqual({
      warnings: [],
      infos: ['transfer_distance_above_2_km'],
    });
  });

  it('accepts stops under 2 km apart, and skips stops without coordinates', () => {
    expect(leveled(transfer, pair(0.01))).toEqual({ warnings: [], infos: [] });
    expect(leveled(transfer, [at('s0', null, null), at('s1', 0, 0.1)])).toEqual(
      {
        warnings: [],
        infos: [],
      }
    );
  });
});

describe('transfer walking speed', () => {
  const basic = [at('A', 0, 0), at('B', 0, 0.001)];
  const infos = (time: string | null, from = 'A', to = 'B', stops = basic) =>
    leveled(
      {
        from_stop_id: from,
        to_stop_id: to,
        ...(time === null ? {} : { min_transfer_time: time }),
      },
      stops
    ).infos;

  it('reports a min_transfer_time shorter than a 2 m/s walk', () => {
    expect(infos('30')).toEqual(['transfer_walking_speed_too_fast']);
    expect(infos('55')).toEqual(['transfer_walking_speed_too_fast']);
    expect(infos('0')).toEqual(['transfer_walking_speed_too_fast']);
  });

  it('accepts enough time, and zero distance at zero time', () => {
    expect(infos('56')).toEqual([]);
    expect(infos('60')).toEqual([]);
    expect(infos('0', 'A', 'A')).toEqual([]);
  });

  it('skips missing or negative times, and missing or unknown stops', () => {
    expect(infos(null)).toEqual([]);
    expect(infos('-1')).toEqual([]);
    expect(infos('0', '', 'B')).toEqual([]);
    expect(infos('0', 'UNKNOWN', 'B')).toEqual([]);
  });

  it('falls back to parent and grandparent coordinates', () => {
    const stops = [
      ...basic,
      at('childA', null, null, 'A'),
      at('childB', null, null, 'B'),
      at('parent', null, null, 'A'),
      at('child', null, null, 'parent'),
    ];
    expect(infos('30', 'childA', 'childB', stops)).toEqual([
      'transfer_walking_speed_too_fast',
    ]);
    expect(infos('30', 'child', 'B', stops)).toEqual([
      'transfer_walking_speed_too_fast',
    ]);
  });

  it('prefers own coordinates and stops on parent cycles', () => {
    expect(
      infos('0', 'child', 'B', [...basic, at('child', 0, 0.001, 'A')])
    ).toEqual([]);
    expect(
      infos('0', 'childA', 'B', [
        at('childA', null, null, 'childB'),
        at('childB', null, null, 'childA'),
        at('B', 0, 0.001),
      ])
    ).toEqual([]);
  });

  it('skips out-of-range coordinates', () => {
    for (const [lat, lon] of [
      [91, 0],
      [-91, 0],
      [0, 181],
      [0, -181],
    ]) {
      expect(
        infos('0', 'A', 'B', [at('A', lat, lon), at('B', 0, 0.001)])
      ).toEqual([]);
    }
  });
});

describe('in-seat transfers', () => {
  const stops = [
    { stop_id: 's0', location_type: '0' },
    { stop_id: 's1', location_type: '0' },
  ];
  const transfer = (type: string) => ({
    from_stop_id: 's0',
    to_stop_id: 's1',
    from_trip_id: 't0',
    to_trip_id: 't1',
    transfer_type: type,
  });

  it('reports a transfer mid-trip on both sides', () => {
    const stopTimes = { t0: ['s0', 's?'], t1: ['s?', 's1'] };
    expect(leveled(transfer('4'), stops, stopTimes).warnings).toEqual([
      'transfer_with_suspicious_mid_trip_in_seat',
      'transfer_with_suspicious_mid_trip_in_seat',
    ]);
  });

  it('accepts the from trip ending and the to trip starting at the stop', () => {
    const stopTimes = { t0: ['s?', 's0'], t1: ['s1', 's?'] };
    expect(leveled(transfer('5'), stops, stopTimes).warnings).toEqual([]);
  });

  it('skips other transfer types and trips not calling at the stop', () => {
    expect(
      leveled(transfer('1'), stops, { t0: ['s0', 's?'], t1: ['s?', 's1'] })
        .warnings
    ).toEqual([]);
    expect(leveled(transfer('4'), stops, { t0: ['s?'] }).warnings).toEqual([]);
  });

  it('reports an in-seat transfer between route types', () => {
    const routes = (type: string, from: string, to: string) =>
      leveled(
        { from_route_id: 'r0', to_route_id: 'r1', transfer_type: type },
        stops,
        {},
        { r0: from, r1: to }
      ).warnings;
    expect(routes('4', '3', '2')).toEqual([
      'inconsistent_route_type_for_in_seat_transfer',
    ]);
    expect(routes('4', '3', '3')).toEqual([]);
    expect(routes('1', '3', '2')).toEqual([]);
  });
});
