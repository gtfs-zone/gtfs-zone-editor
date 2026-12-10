// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Route rules: route names, description, color contrast, duplicate names,
 * route and stop URLs and ferry bike allowance follow the validator's best
 * practices, reported under the validator notice for each rule. Cases
 * follow the validator's own tests (RouteNameValidatorTest,
 * RouteColorContrastValidatorTest, DuplicateRouteNameValidatorTest,
 * UrlConsistencyValidatorTest, BikesAllowanceValidatorTest).
 * docs/validation-coverage.md maps each notice.
 * https://gtfs.org/documentation/schedule/reference/#routestxt
 */

import { describe, expect, it } from 'vitest';
import {
  bikeAllowanceProblem,
  duplicateRouteNameProblems,
  ferryRouteIds,
  routeColorContrastProblem,
  routeNameProblems,
  routeUrlProblems,
  stopUrlProblems,
  urlIndex,
} from '../src/utils/route-rules';

type Row = Record<string, string>;

const names = (short: string, long: string, desc = ''): string[] =>
  routeNameProblems({
    route_id: 'r1',
    route_short_name: short,
    route_long_name: long,
    route_desc: desc,
  }).map((p) => p.code);

describe('route names', () => {
  it('reports a short name over 12 characters', () => {
    expect(names('THISISMYSHORTNAME', '')).toEqual([
      'route_short_name_too_long',
    ]);
    expect(names('SH', '')).toEqual([]);
  });

  it('reports a long name starting with the short name and a separator', () => {
    for (const long of [
      'L1 Long Name',
      'L1-Long Name',
      'L1- Long Name',
      'L1 - Long Name',
      'L1)Long Name',
      'L1) Long Name',
      'L1 ) Long Name',
      'L1(Long Name)',
      'L1 (Long Name)',
      'L1( Long Name)',
    ]) {
      expect(names('L1', long)).toEqual([
        'route_long_name_contains_short_name',
      ]);
    }
    expect(names('S', 'S')).toEqual(['route_long_name_contains_short_name']);
    expect(names('SA', 'Sa')).toEqual(['route_long_name_contains_short_name']);
  });

  it('accepts a long name that only begins with the same letters', () => {
    expect(names('BAN', 'Bankford')).toEqual([]);
    expect(names('S', 'Long')).toEqual([]);
  });

  it('reports a description equal to a name, short name first', () => {
    expect(names('DuplicATE', '', 'duplicate')).toEqual([
      'same_name_and_description_for_route',
    ]);
    expect(names('', 'duplicate', 'DuplicATE')).toEqual([
      'same_name_and_description_for_route',
    ]);
    expect(names('short name', 'long name', 'desc')).toEqual([]);
    const both = routeNameProblems({
      route_short_name: 'duplicate',
      route_long_name: 'duplicate',
      route_desc: 'duplicate',
    });
    expect(both.map((p) => p.code)).toEqual([
      'route_long_name_contains_short_name',
      'same_name_and_description_for_route',
    ]);
    expect(both[1].message).toContain('route_short_name');
  });
});

describe('route color contrast', () => {
  it('reports colors whose lumas are close', () => {
    expect(
      routeColorContrastProblem({
        route_color: '4a4444',
        route_text_color: '3d3838',
      })?.code
    ).toBe('route_color_contrast');
  });

  it('accepts contrasting colors and leaves defaults alone', () => {
    expect(
      routeColorContrastProblem({
        route_color: 'ffffff',
        route_text_color: '000000',
      })
    ).toBeNull();
    expect(routeColorContrastProblem({ route_color: 'ffffff' })).toBeNull();
  });
});

describe('duplicate route names', () => {
  const route = (id: string, short: string, long: string, type = '0'): Row => ({
    route_id: id,
    agency_id: 'agency1',
    route_short_name: short,
    route_long_name: long,
    route_type: type,
  });

  it('reports each later route repeating names, type and agency', () => {
    expect(
      duplicateRouteNameProblems([
        route('route1', 'L1', 'Dulwich Hill'),
        route('route2', 'L1', 'Dulwich Hill'),
        route('route3', 'L1', 'Dulwich Hill'),
        route('route4', '', 'Dulwich Hill'),
        route('route5', '', 'Dulwich Hill'),
      ]).map((p) => [p.index, p.code, p.field])
    ).toEqual([
      [1, 'duplicate_route_name', 'route_short_name'],
      [2, 'duplicate_route_name', 'route_short_name'],
      [4, 'duplicate_route_name', 'route_long_name'],
    ]);
  });

  it('accepts different names or route types', () => {
    expect(
      duplicateRouteNameProblems([
        route('route1', 'L1', 'North Line'),
        route('route2', 'L2', 'North Line'),
        route('route3', 'L1', 'North Line', '3'),
      ])
    ).toEqual([]);
  });
});

describe('URL consistency', () => {
  const agencies = urlIndex(
    [
      { agency_name: 'first', agency_url: 'www.mobilitydata.org' },
      { agency_name: 'other', agency_url: 'www.anotherurl.com' },
      { agency_name: 'another', agency_url: 'www.MobilityData.org' },
      { agency_name: 'none' },
    ],
    'agency_url',
    'agency_name'
  );

  it('reports a route_url per agency sharing it, ignoring case', () => {
    expect(
      routeUrlProblems({ route_url: 'www.mobilitydata.org' }, agencies).map(
        (p) => p.code
      )
    ).toEqual(['same_route_and_agency_url', 'same_route_and_agency_url']);
    expect(routeUrlProblems({ route_url: '' }, agencies)).toEqual([]);
  });

  it('reports a stop_url shared with an agency or a route', () => {
    const routes = urlIndex(
      [{ route_id: 'r1', route_url: 'www.anotherurl.com' }],
      'route_url',
      'route_id'
    );
    expect(
      stopUrlProblems('www.anotherurl.com', agencies, routes).map((p) => p.code)
    ).toEqual(['same_stop_and_agency_url', 'same_stop_and_route_url']);
    expect(stopUrlProblems('stop url value', agencies, routes)).toEqual([]);
  });
});

describe('ferry bike allowance', () => {
  const ferries = ferryRouteIds([
    { route_id: 'ferry', route_type: '4' },
    { route_id: 'bus', route_type: '3' },
  ]);

  it('reports a ferry trip without a known bikes_allowed', () => {
    for (const value of ['', '0', '3']) {
      expect(bikeAllowanceProblem('ferry', value, ferries)?.code).toBe(
        'missing_bike_allowance'
      );
    }
  });

  it('accepts 1 and 2, and trips on other routes', () => {
    expect(bikeAllowanceProblem('ferry', '1', ferries)).toBeNull();
    expect(bikeAllowanceProblem('ferry', '2', ferries)).toBeNull();
    expect(bikeAllowanceProblem('bus', '', ferries)).toBeNull();
  });
});
