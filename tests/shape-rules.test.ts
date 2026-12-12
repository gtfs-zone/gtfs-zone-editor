// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Shape rules: shape_dist_traveled never decreases along a shape, two
 * points at one distance are the same point, and a shape has more than one
 * point. Each is reported under the validator notice for the rule. Cases
 * follow the validator's own tests (ShapeIncreasingDistanceValidatorTest,
 * SingleShapePointValidatorTest). docs/validation-coverage.md maps each
 * notice.
 * https://gtfs.org/documentation/schedule/reference/#shapestxt
 */

import { describe, expect, it } from 'vitest';
import { shapePointProblems, shapeSummary } from '../src/utils/shape-rules';

function point(lat: number, lon: number, dist: number | null) {
  return {
    shape_id: 'first shape',
    shape_pt_lat: String(lat),
    shape_pt_lon: String(lon),
    shape_dist_traveled: dist === null ? '' : String(dist),
  };
}

const codes = (rows: Record<string, string>[]) =>
  shapePointProblems(rows).map((p) => [p.k, p.code]);

describe('shape distances', () => {
  it('accepts increasing distances', () => {
    expect(
      codes([point(30, 45, 10), point(31, 42, 45), point(29, 46, 64)])
    ).toEqual([]);
  });

  it('reports a decreasing distance on the later point', () => {
    expect(
      codes([point(30, 45, 10), point(31, 42, 9), point(45, 46, 40)])
    ).toEqual([[1, 'decreasing_shape_distance']]);
  });

  it('reports equal distances far apart, near and at one place', () => {
    expect(
      codes([point(30, 45, 10), point(31, 42, 45), point(29, 46, 45)])
    ).toEqual([[2, 'equal_shape_distance_diff_coordinates']]);
    expect(codes([point(30, 45, 10), point(30, 45.00001, 10)])).toEqual([
      [1, 'equal_shape_distance_diff_coordinates_distance_below_threshold'],
    ]);
    expect(
      codes([point(30, 45, 10), point(31, 42, 45), point(31, 42, 45)])
    ).toEqual([[2, 'equal_shape_distance_same_coordinates']]);
  });

  it('skips pairs without a distance', () => {
    expect(
      codes([point(30, 45, 10), point(31, 42, null), point(31, 42, 45)])
    ).toEqual([]);
  });
});

describe('single shape point', () => {
  it('reports a shape with one point only', () => {
    expect(codes([point(30, 45, null)])).toEqual([[0, 'single_shape_point']]);
    expect(codes([point(30, 45, null), point(31, 45, null)])).toEqual([]);
  });
});

describe('shape summary', () => {
  it('keeps the first farthest point, empty distances as 0', () => {
    const s = shapeSummary(
      Float64Array.from([1, 2, 3, 4, 5, 6]),
      Float64Array.from([NaN, 7, 7])
    );
    expect(s).toEqual({ allDistances: false, maxDist: 7, maxPoint: [3, 4] });
    expect(shapeSummary(new Float64Array(0), new Float64Array(0))).toBeNull();
  });
});
