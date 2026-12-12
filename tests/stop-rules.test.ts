// SPDX-FileCopyrightText: 2020-2021 Google LLC
// SPDX-FileCopyrightText: 2021 MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Stop rules: a location's parent_station, stop_access, stop_times use and
 * elevator level_id follow the stops.txt conditions, and its description,
 * distance to its station, timezone and fare zone draw the validator's
 * warnings and infos, each under the validator notice for the rule. Cases
 * follow the validator's own tests (LocationTypeSingleEntityValidatorTest,
 * ParentStationValidatorTest, StopAccessValidatorTest,
 * MissingLevelIdValidatorTest, LocationHasStopTimesValidatorTest,
 * StopNameValidatorTest, ParentStationDistanceValidatorTest,
 * StopZoneIdValidatorTest). docs/validation-coverage.md maps each notice.
 * https://gtfs.org/documentation/schedule/reference/#stopstxt
 */

import { describe, expect, it } from 'vitest';
import {
  elevatorEndpoints,
  missingLevelProblem,
  stopHierarchyProblems,
  stopInfos,
  stopWarnings,
  unexpectedStopTimeProblem,
  zoneFaredRoutes,
} from '../src/utils/stop-rules';

const stop = (fields: Record<string, string>) => ({
  stop_id: 's0',
  stop_name: 'Stop 0',
  ...fields,
});

const codes = (
  row: Record<string, string>,
  parent?: Record<string, string>
): string[] => stopHierarchyProblems(row, parent).map((p) => p.code);

describe('stopHierarchyProblems: parent_station presence', () => {
  it('reports a station with a parent_station', () => {
    expect(codes(stop({ location_type: '1' }))).toEqual([]);
    expect(
      codes(stop({ location_type: '1', parent_station: 'parent' }))
    ).toEqual(['station_with_parent_station']);
  });

  it('reports an entrance, node or boarding area without one', () => {
    for (const location_type of ['2', '3', '4']) {
      expect(codes(stop({ location_type, parent_station: 'parent' }))).toEqual(
        []
      );
      expect(codes(stop({ location_type }))).toEqual([
        'location_without_parent_station',
      ]);
    }
  });

  it('accepts a stop without a parent_station', () => {
    expect(codes(stop({}))).toEqual([]);
    expect(codes(stop({ location_type: '0', platform_code: '1' }))).toEqual([]);
  });
});

describe('stopHierarchyProblems: parent location_type', () => {
  const pair = (child: string, parent: string) =>
    codes(
      stop({ location_type: child, parent_station: 'parent' }),
      stop({ stop_id: 'parent', location_type: parent })
    );

  it('wants a station above a stop, entrance or node', () => {
    for (const child of ['0', '2', '3']) {
      expect(pair(child, '1')).toEqual([]);
      expect(pair(child, child === '0' ? '2' : '0')).toEqual([
        'wrong_parent_location_type',
      ]);
    }
  });

  it('wants a stop above a boarding area', () => {
    expect(pair('4', '0')).toEqual([]);
    expect(pair('4', '1')).toEqual(['wrong_parent_location_type']);
  });

  it('reads an empty location_type as a stop', () => {
    expect(pair('', '1')).toEqual([]);
    expect(pair('4', '')).toEqual([]);
  });

  it('skips a parent_station that names no row', () => {
    for (const child of ['0', '2', '3', '4']) {
      expect(
        codes(stop({ location_type: child, parent_station: 'missing' }))
      ).toEqual([]);
    }
  });
});

describe('stopHierarchyProblems: stop_access', () => {
  it('forbids it on a stop without a parent_station', () => {
    expect(codes(stop({ location_type: '0', stop_access: '0' }))).toEqual([
      'stop_access_specified_for_stop_with_no_parent_station',
    ]);
  });

  it('forbids it on a location that is not a stop', () => {
    expect(codes(stop({ location_type: '1', stop_access: '0' }))).toEqual([
      'stop_access_specified_for_incorrect_location',
    ]);
  });

  it('accepts it on a stop with a parent_station, and its absence', () => {
    expect(codes(stop({ parent_station: 'parent', stop_access: '1' }))).toEqual(
      []
    );
    expect(codes(stop({ location_type: '0' }))).toEqual([]);
    expect(codes(stop({ location_type: '1' }))).toEqual([]);
  });

  it('blames stop_access, not parent_station', () => {
    const [problem] = stopHierarchyProblems(
      stop({ stop_access: '0' }),
      undefined
    );
    expect(problem.field).toBe('stop_access');
  });
});

describe('unexpectedStopTimeProblem', () => {
  const used = new Set(['s0']);

  it('reports a station or entrance that stop_times names', () => {
    for (const location_type of ['1', '2']) {
      expect(
        unexpectedStopTimeProblem(stop({ location_type }), used)?.code
      ).toBe('location_with_unexpected_stop_time');
      expect(
        unexpectedStopTimeProblem(stop({ location_type }), new Set())
      ).toBeNull();
    }
  });

  it('accepts a stop with stop times', () => {
    expect(unexpectedStopTimeProblem(stop({}), used)).toBeNull();
  });
});

describe('missingLevelProblem', () => {
  const pathway = (pathway_mode: string) => ({
    pathway_id: 'p0',
    from_stop_id: 's0',
    to_stop_id: 's1',
    pathway_mode,
  });

  it('wants a level_id on both ends of an elevator', () => {
    const ends = elevatorEndpoints([pathway('5')]);
    expect(missingLevelProblem(stop({}), ends)?.code).toBe('missing_level_id');
    expect(missingLevelProblem(stop({ stop_id: 's1' }), ends)?.code).toBe(
      'missing_level_id'
    );
    expect(missingLevelProblem(stop({ level_id: 'l0' }), ends)).toBeNull();
  });

  it('ignores every other pathway_mode', () => {
    for (const mode of ['1', '2', '3', '4', '6', '7']) {
      expect(
        missingLevelProblem(stop({}), elevatorEndpoints([pathway(mode)]))
      ).toBeNull();
    }
  });
});

// Cases from StopNameValidatorTest, LocationTypeSingleEntityValidatorTest,
// ParentStationValidatorTest, ParentStationDistanceValidatorTest and
// StopZoneIdValidatorTest.

const warningCodes = (
  row: Record<string, string>,
  parent?: Record<string, string>
): string[] => stopWarnings(row, parent).map((p) => p.code);

const infoCodes = (
  row: Record<string, string>,
  parent?: Record<string, string>,
  zoneFared: string[] = []
): string[] => stopInfos(row, parent, new Set(zoneFared)).map((p) => p.code);

describe('stopWarnings: same name and description', () => {
  it('reports a stop_desc equal to stop_name, case ignored', () => {
    expect(
      warningCodes(stop({ stop_name: 'Main St', stop_desc: 'main st' }))
    ).toEqual(['same_name_and_description_for_stop']);
  });

  it('accepts a different or missing stop_desc', () => {
    expect(
      warningCodes(stop({ stop_name: 'Main St', stop_desc: 'North side' }))
    ).toEqual([]);
    expect(warningCodes(stop({ stop_name: 'Main St' }))).toEqual([]);
  });
});

describe('parent station distance', () => {
  const BASE_LAT = 45.5017;
  const BASE_LON = -73.5673;
  const station = {
    stop_id: 'station1',
    location_type: '1',
    stop_lat: String(BASE_LAT),
    stop_lon: String(BASE_LON),
  };
  const child = (lat: number) =>
    stop({
      location_type: '0',
      parent_station: 'station1',
      stop_lat: String(lat),
      stop_lon: String(BASE_LON),
    });

  it('accepts a child stop within 1 km', () => {
    expect(warningCodes(child(BASE_LAT + 0.005), station)).toEqual([]);
    expect(infoCodes(child(BASE_LAT + 0.005), station)).toEqual([]);
  });

  it('reports a child stop between 1 and 10 km as an info', () => {
    expect(warningCodes(child(BASE_LAT + 0.02), station)).toEqual([]);
    expect(infoCodes(child(BASE_LAT + 0.02), station)).toEqual([
      'child_stop_far_from_parent_station',
    ]);
  });

  it('reports a child stop over 10 km as a warning only', () => {
    expect(warningCodes(child(BASE_LAT + 0.12), station)).toEqual([
      'child_stop_too_far_from_parent_station',
    ]);
    expect(infoCodes(child(BASE_LAT + 0.12), station)).toEqual([]);
  });

  it('skips stops near (0, 0) or a pole, and non-stop children', () => {
    const origin = { ...station, stop_lat: '0.5', stop_lon: '0.5' };
    const near = stop({
      parent_station: 'station1',
      stop_lat: '0.9',
      stop_lon: '0.9',
    });
    expect(warningCodes(near, origin)).toEqual([]);
    expect(infoCodes(near, origin)).toEqual([]);
    const entrance = { ...child(BASE_LAT + 0.12), location_type: '2' };
    expect(warningCodes(entrance, station)).toEqual([]);
  });
});

describe('stopInfos: platform without parent station', () => {
  it('reports a stop with platform_code and no parent_station', () => {
    expect(infoCodes(stop({ platform_code: '1' }))).toEqual([
      'platform_without_parent_station',
    ]);
  });

  it('accepts a platform with a parent, and a plain stop', () => {
    expect(
      infoCodes(stop({ platform_code: '1', parent_station: 'st' }), {
        stop_id: 'st',
        location_type: '1',
      })
    ).toEqual([]);
    expect(infoCodes(stop({}))).toEqual([]);
  });
});

describe('stopInfos: parent station timezone', () => {
  const station = { stop_id: 'st', location_type: '1' };

  it('reports a stop_timezone the parent does not carry', () => {
    expect(
      infoCodes(
        stop({ parent_station: 'st', stop_timezone: 'America/Toronto' }),
        station
      )
    ).toEqual(['parent_station_missing_timezone']);
  });

  it('accepts a parent with a stop_timezone, or a child without one', () => {
    expect(
      infoCodes(
        stop({ parent_station: 'st', stop_timezone: 'America/Toronto' }),
        { ...station, stop_timezone: 'America/Montreal' }
      )
    ).toEqual([]);
    expect(infoCodes(stop({ parent_station: 'st' }), station)).toEqual([]);
  });
});

describe('stopInfos: stop without zone_id', () => {
  it('reports a stop with no zone_id on a zone-fared route', () => {
    expect(infoCodes(stop({}), undefined, ['s0'])).toEqual([
      'stop_without_zone_id',
    ]);
  });

  it('accepts a stop with a zone_id, or off zone-fared routes', () => {
    expect(infoCodes(stop({ zone_id: 'z1' }), undefined, ['s0'])).toEqual([]);
    expect(infoCodes(stop({}))).toEqual([]);
  });

  it('lists routes fare_rules prices by zone', () => {
    expect([
      ...zoneFaredRoutes([
        { fare_id: 'f1', route_id: 'r1', origin_id: 'z1' },
        { fare_id: 'f2', route_id: 'r2' },
        { fare_id: 'f3', contains_id: 'z2' },
      ]),
    ]).toEqual(['r1']);
  });
});
