// SPDX-FileCopyrightText: 2020-2021 Google LLC
// SPDX-FileCopyrightText: 2021 MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Stop rules: a location's parent_station, stop_access, stop_times use and
 * elevator level_id follow the stops.txt conditions, reported under the
 * validator notice for each rule. Cases follow the validator's own tests
 * (LocationTypeSingleEntityValidatorTest, ParentStationValidatorTest,
 * StopAccessValidatorTest, MissingLevelIdValidatorTest,
 * LocationHasStopTimesValidatorTest). docs/validation-coverage.md maps each
 * notice.
 * https://gtfs.org/documentation/schedule/reference/#stopstxt
 */

import { describe, expect, it } from 'vitest';
import {
  elevatorEndpoints,
  missingLevelProblem,
  stopHierarchyProblems,
  unexpectedStopTimeProblem,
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
