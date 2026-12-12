// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0

/**
 * Flex rules: locations.geojson is a FeatureCollection of Features with
 * every required member and a valid Polygon or MultiPolygon (closed rings,
 * no self-intersection, holes inside the shell, as JTS judges it); a trip
 * serving a zone has both records, no overlapping zones in overlapping
 * windows, and a booking rule for pickup_type or drop_off_type 2; a
 * route with a windowed trip has no continuous stopping; a booking rule's
 * prior notice ranges are ordered. Each is reported under the validator
 * notice for the rule. Cases follow the validator's own tests
 * (GeoJsonFileLoaderTest, GeoJsonGeometryValidatorTest,
 * OverlappingPickupDropOffZoneValidatorTest, StopTimesRecordValidatorTest,
 * PickupBookingRuleIdValidatorTest, ContinuousPickupDropOffValidatorTest,
 * BookingRulesEntityValidatorTest). docs/validation-coverage.md maps each
 * notice.
 * https://gtfs.org/documentation/schedule/reference/#locationsgeojson
 */

import { describe, expect, it } from 'vitest';
import {
  type FlexTripContext,
  flexTripProblems,
  geoJsonRootProblems,
  priorNoticeDayRangeProblem,
  priorNoticeDurationProblem,
  routeContinuousField,
  zoneFeatureProblems,
} from '../src/utils/flex-rules';
import { areasOverlap, zoneArea } from '../src/utils/zone-geometry';

type Ring = number[][];

const square = (x: number, y: number, size: number): Ring => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];

function feature(geometry: unknown, extra: Record<string, unknown> = {}) {
  return { id: 'z1', type: 'Feature', properties: {}, geometry, ...extra };
}

function codes(problems: { code: string; field: string }[]): string[][] {
  return problems.map((p) => [p.code, p.field]);
}

describe('geoJsonRootProblems', () => {
  it('accepts a FeatureCollection', () => {
    expect(
      geoJsonRootProblems({ type: 'FeatureCollection', features: [] })
    ).toEqual([]);
  });

  it('reports a missing or wrong type and unknown members', () => {
    expect(codes(geoJsonRootProblems({ features: [] }))).toEqual([
      ['missing_required_element', 'type'],
    ]);
    expect(
      codes(geoJsonRootProblems({ type: 'Feature', features: [], bbox: [] }))
    ).toEqual([
      ['unsupported_geo_json_type', 'type'],
      ['geo_json_unknown_element', 'bbox'],
    ]);
  });
});

describe('zoneFeatureProblems', () => {
  it('accepts a valid polygon feature', () => {
    expect(
      zoneFeatureProblems(
        feature({ type: 'Polygon', coordinates: [square(0, 0, 1)] })
      )
    ).toEqual([]);
  });

  it('reports missing members, a wrong type and unknown members', () => {
    expect(codes(zoneFeatureProblems({ type: 'Point', extra: 1 }))).toEqual([
      ['missing_required_element', 'id'],
      ['unsupported_feature_type', 'type'],
      ['missing_required_element', 'properties'],
      ['missing_required_element', 'geometry'],
      ['geo_json_unknown_element', 'extra'],
    ]);
    expect(
      codes(zoneFeatureProblems(feature({ type: 'Polygon', crs: 'x' })))
    ).toEqual([
      ['missing_required_element', 'geometry.coordinates'],
      ['geo_json_unknown_element', 'geometry.crs'],
    ]);
    expect(codes(zoneFeatureProblems(feature({ coordinates: [] })))).toEqual([
      ['missing_required_element', 'geometry.type'],
    ]);
  });

  it('reports an invalid polygon and two identical polygons', () => {
    const open = feature({
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [0, 1],
          [0, 0],
        ],
      ],
    });
    expect(codes(zoneFeatureProblems(open))).toEqual([
      ['invalid_geometry', 'geometry'],
    ]);
    const twice = feature({
      type: 'MultiPolygon',
      coordinates: [[square(0, 0, 1)], [square(0, 0, 1)]],
    });
    expect(codes(zoneFeatureProblems(twice))).toEqual([
      ['invalid_geometry', 'geometry'],
    ]);
  });

  it('leaves another geometry type to unsupported_geometry_type', () => {
    expect(
      zoneFeatureProblems(feature({ type: 'Point', coordinates: [0, 0] }))
    ).toEqual([]);
  });
});

describe('zoneArea', () => {
  const error = (coordinates: unknown, type = 'Polygon') => {
    const result = zoneArea({ type, coordinates });
    return 'error' in result ? result.error : null;
  };

  it('accepts a polygon with a hole and a multipolygon of apart squares', () => {
    expect(error([square(0, 0, 4), square(1, 1, 1)])).toBe(null);
    expect(error([[square(0, 0, 1)], [square(5, 5, 1)]], 'MultiPolygon')).toBe(
      null
    );
  });

  it('reports open and short rings', () => {
    expect(
      error([
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      ])
    ).toMatch(/closed linestring/);
    expect(
      error([
        [
          [0, 0],
          [0, 1],
          [0, 0],
        ],
      ])
    ).toMatch(/Invalid number of points/);
  });

  it('reports a bowtie, a spike and a ring touching itself', () => {
    const bowtie = [
      [0, 0],
      [2, 2],
      [2, 0],
      [0, 2],
      [0, 0],
    ];
    expect(error([bowtie])).toBe('Ring Self-intersection');
    const spike = [
      [0, 0],
      [2, 0],
      [2, 2],
      [2, 3],
      [2, 1],
      [0, 2],
      [0, 0],
    ];
    expect(error([spike])).toBe('Ring Self-intersection');
    const touching = [
      [0, 0],
      [4, 0],
      [2, 2],
      [3, 4],
      [1, 4],
      [2, 2],
      [0, 0],
    ];
    expect(error([touching])).toBe('Ring Self-intersection');
  });

  it('reports holes crossing, outside or nested', () => {
    expect(error([square(0, 0, 4), square(3, 3, 2)])).toBe('Self-intersection');
    expect(error([square(0, 0, 4), square(10, 10, 1)])).toBe(
      'Hole lies outside shell'
    );
    expect(error([square(0, 0, 10), square(1, 1, 6), square(2, 2, 1)])).toBe(
      'Holes are nested'
    );
  });

  it('reports overlapping and nested multipolygon shells', () => {
    expect(error([[square(0, 0, 4)], [square(2, 2, 4)]], 'MultiPolygon')).toBe(
      'Self-intersection'
    );
    expect(error([[square(0, 0, 4)], [square(1, 1, 1)]], 'MultiPolygon')).toBe(
      'Nested shells'
    );
  });
});

describe('areasOverlap', () => {
  const area = (ring: Ring) => {
    const result = zoneArea({ type: 'Polygon', coordinates: [ring] });
    if (!('area' in result)) {
      throw new Error(result.error);
    }
    return result.area;
  };

  it('is true for partly overlapping zones only', () => {
    expect(areasOverlap(area(square(0, 0, 4)), area(square(2, 2, 4)))).toBe(
      true
    );
    expect(areasOverlap(area(square(0, 0, 2)), area(square(5, 5, 2)))).toBe(
      false
    );
    expect(areasOverlap(area(square(0, 0, 2)), area(square(2, 0, 2)))).toBe(
      false
    );
    expect(areasOverlap(area(square(0, 0, 4)), area(square(1, 1, 1)))).toBe(
      false
    );
    expect(areasOverlap(area(square(0, 0, 4)), area(square(0, 0, 4)))).toBe(
      false
    );
    expect(areasOverlap(area(square(0, 0, 4)), area(square(0, 0, 2)))).toBe(
      false
    );
    expect(areasOverlap(area(square(0, 0, 4)), area(square(0, 1, 6)))).toBe(
      true
    );
  });
});

describe('flexTripProblems', () => {
  const ctx = (
    overlapping: string[][] = [],
    hasBookingRules = false
  ): FlexTripContext => ({
    hasBookingRules,
    zonesOverlap: (a, b) =>
      overlapping.some(
        ([x, y]) => (x === a && y === b) || (x === b && y === a)
      ),
  });
  const zone = (
    location_id: string,
    start: string,
    end: string,
    extra: Record<string, string> = {}
  ) => ({
    location_id,
    start_pickup_drop_off_window: start,
    end_pickup_drop_off_window: end,
    pickup_type: '1',
    drop_off_type: '2',
    ...extra,
  });

  it('reports a lone pickup and drop-off record', () => {
    const lone = zone('z1', '08:00:00', '09:00:00', { pickup_type: '2' });
    expect(codes(flexTripProblems([lone], ctx()))).toEqual([
      ['missing_stop_times_record', 'location_id'],
    ]);
    expect(
      flexTripProblems([lone, { ...lone, stop_sequence: '2' }], ctx())
    ).toEqual([]);
  });

  it('reports overlapping zones in overlapping windows', () => {
    const rows = [
      zone('1', '05:00:00', '07:00:00', { stop_sequence: '1' }),
      zone('2', '06:00:00', '08:00:00', { stop_sequence: '2' }),
    ];
    expect(flexTripProblems(rows, ctx([['1', '2']]))).toMatchObject([
      {
        index: 1,
        code: 'overlapping_zone_and_pickup_drop_off_window',
        field: 'location_id',
      },
    ]);
    expect(flexTripProblems(rows, ctx())).toEqual([]);
    const adjacent = [rows[0], zone('2', '07:00:00', '08:00:00')];
    expect(flexTripProblems(adjacent, ctx([['1', '2']]))).toEqual([]);
    const otherTypes = [
      rows[0],
      zone('2', '06:00:00', '08:00:00', {
        pickup_type: '2',
        drop_off_type: '1',
      }),
    ];
    expect(flexTripProblems(otherTypes, ctx([['1', '2']]))).toEqual([]);
  });

  it('warns on a phone pickup or drop-off without a booking rule', () => {
    const rows = [
      zone('z1', '08:00:00', '09:00:00', {
        pickup_type: '2',
        drop_off_type: '1',
      }),
      zone('z1', '08:00:00', '09:00:00', {
        drop_off_booking_rule_id: 'b1',
      }),
    ];
    expect(codes(flexTripProblems(rows, ctx([], true)))).toEqual([
      ['missing_pickup_drop_off_booking_rule_id', 'pickup_booking_rule_id'],
    ]);
    expect(flexTripProblems(rows, ctx([], false))).toEqual([]);
  });
});

describe('routeContinuousField', () => {
  it('names a continuous field of 0, 2 or 3', () => {
    expect(routeContinuousField({ continuous_pickup: '0' })).toBe(
      'continuous_pickup'
    );
    expect(routeContinuousField({ continuous_drop_off: '3' })).toBe(
      'continuous_drop_off'
    );
    expect(routeContinuousField({ continuous_pickup: '1' })).toBe(null);
    expect(routeContinuousField({})).toBe(null);
  });
});

describe('prior notice ranges', () => {
  it('reports a max below the min', () => {
    expect(
      priorNoticeDurationProblem({
        prior_notice_duration_min: '30',
        prior_notice_duration_max: '10',
      })?.code
    ).toBe('invalid_prior_notice_duration_min');
    expect(
      priorNoticeDurationProblem({
        prior_notice_duration_min: '10',
        prior_notice_duration_max: '30',
      })
    ).toBe(null);
  });

  it('reports a last day after the start day', () => {
    expect(
      priorNoticeDayRangeProblem({
        prior_notice_last_day: '3',
        prior_notice_start_day: '2',
      })?.code
    ).toBe('prior_notice_last_day_after_start_day');
    expect(
      priorNoticeDayRangeProblem({
        prior_notice_last_day: '1',
        prior_notice_start_day: '7',
      })
    ).toBe(null);
  });
});
