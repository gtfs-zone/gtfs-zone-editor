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
import { transferProblems, transferStops } from '../src/utils/transfer-rules';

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
