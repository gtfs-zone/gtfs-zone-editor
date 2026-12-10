// SPDX-FileCopyrightText: 2021 Google LLC
// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Pathway rules: exit gates run one way, a pathway ends at a platform,
 * entrance, node or boarding area that is not reached from the street, and
 * every location of a station with pathways connects to an entrance and an
 * exit, reported under the validator notice for each rule. Cases follow the
 * validator's own tests (BidirectionalExitGateValidatorTest,
 * PathwayEndpointTypeValidatorTest, PathwayStopAccessValidatorTest,
 * PathwayReachableLocationValidatorTest). docs/validation-coverage.md maps
 * each notice.
 * https://gtfs.org/documentation/schedule/reference/#pathwaystxt
 */

import { describe, expect, it } from 'vitest';
import {
  bidirectionalExitGateProblem,
  pathwayEndpointProblems,
  pathwayStops,
  unreachableLocations,
} from '../src/utils/pathway-rules';

type Row = Record<string, string>;

const pathway = (from: number, to: number, bidirectional = '0'): Row => ({
  pathway_id: `pathway${from * 1000 + to}`,
  from_stop_id: `stop${from}`,
  to_stop_id: `stop${to}`,
  pathway_mode: '1',
  is_bidirectional: bidirectional,
});

const location = (row: number, type: string, parent?: number): Row => ({
  stop_id: `stop${row}`,
  location_type: type,
  ...(parent === undefined ? {} : { parent_station: `stop${parent}` }),
});

describe('bidirectionalExitGateProblem', () => {
  it('reports a bidirectional exit gate only', () => {
    const gate = (is_bidirectional: string) => ({
      pathway_mode: '7',
      is_bidirectional,
    });
    expect(bidirectionalExitGateProblem(gate('1'))?.code).toBe(
      'bidirectional_exit_gate'
    );
    expect(bidirectionalExitGateProblem(gate('0'))).toBeNull();
    expect(
      bidirectionalExitGateProblem({ pathway_mode: '1', is_bidirectional: '1' })
    ).toBeNull();
  });
});

describe('pathwayEndpointProblems', () => {
  const problems = (stops: Row[], p = pathway(2, 3)) =>
    pathwayEndpointProblems(p, pathwayStops(stops)).map((x) => [
      x.code,
      x.field,
    ]);

  it('accepts platforms, entrances, generic nodes and boarding areas', () => {
    for (const type of ['0', '2', '3', '4']) {
      expect(problems([location(2, type), location(3, type)])).toEqual([]);
    }
  });

  it('reports a station at either end', () => {
    expect(problems([location(2, '1'), location(3, '1')])).toEqual([
      ['pathway_to_wrong_location_type', 'from_stop_id'],
      ['pathway_to_wrong_location_type', 'to_stop_id'],
    ]);
  });

  it('reports a platform with boarding areas at either end', () => {
    expect(
      problems([
        location(2, '0'),
        location(3, '0'),
        location(22, '4', 2),
        location(33, '4', 3),
      ])
    ).toEqual([
      ['pathway_to_platform_with_boarding_areas', 'from_stop_id'],
      ['pathway_to_platform_with_boarding_areas', 'to_stop_id'],
    ]);
  });

  it('reports a stop with stop_access=1, once per stop', () => {
    const access = (row: number, stop_access: string) => ({
      stop_id: `stop${row}`,
      stop_access,
    });
    expect(problems([access(2, '0'), access(3, '1')])).toEqual([
      ['pathway_to_stop_with_access_outside_of_station_pathways', 'to_stop_id'],
    ]);
    expect(problems([access(2, '0'), access(3, '0')])).toEqual([]);
    expect(problems([access(2, '1')], pathway(2, 2))).toEqual([
      [
        'pathway_to_stop_with_access_outside_of_station_pathways',
        'from_stop_id',
      ],
    ]);
  });

  it('leaves a missing endpoint to the foreign key check', () => {
    expect(problems([])).toEqual([]);
  });
});

describe('unreachableLocations', () => {
  const unreachable = (stops: Row[], pathways: Row[]) =>
    unreachableLocations(pathwayStops(stops), stops, pathways).map((u) => [
      u.stopId,
      u.fromEntrance,
      u.toExit,
    ]);

  it('reports platforms and generic nodes no entrance or exit connects', () => {
    for (const type of ['0', '3']) {
      const stops = [
        location(10, '1'),
        location(11, type, 10),
        location(12, type, 10),
        location(13, type, 10),
        location(14, '2', 10),
      ];
      expect(unreachable(stops, [pathway(11, 14), pathway(14, 12)])).toEqual([
        ['stop11', false, true],
        ['stop12', true, false],
        ['stop13', false, false],
      ]);
    }
  });

  it('accepts a platform reached both ways', () => {
    const stops = [
      location(10, '1'),
      location(11, '0', 10),
      location(12, '2', 10),
    ];
    expect(unreachable(stops, [pathway(11, 12), pathway(12, 11)])).toEqual([]);
    expect(unreachable(stops, [pathway(11, 12, '1')])).toEqual([]);
    expect(unreachable(stops, [pathway(11, 12)])).toEqual([
      ['stop11', false, true],
    ]);
  });

  it('checks boarding areas in place of their platform', () => {
    const stops = [
      location(10, '1'),
      location(11, '0', 10),
      location(12, '4', 11),
      location(13, '4', 11),
      location(14, '2', 10),
    ];
    expect(
      unreachable(stops, [pathway(12, 14, '1'), pathway(13, 14, '1')])
    ).toEqual([]);
    expect(unreachable(stops, [pathway(12, 14, '1')])).toEqual([
      ['stop13', false, false],
    ]);
  });

  it('skips stations without pathways', () => {
    const stops = [location(10, '1'), location(11, '0', 10)];
    expect(unreachable(stops, [])).toEqual([]);
  });
});
