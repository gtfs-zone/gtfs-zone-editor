// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The rules shapes.txt puts on each shape's points: shape_dist_traveled
 * never decreases, two points at one distance are one point, and a shape
 * has more than one point. Ported from the MobilityData validator's
 * ShapeIncreasingDistanceValidator and SingleShapePointValidator.
 */

import { metres } from 'gtfs-zone-web-common/gtfs/store/along-shape';
import { t } from '../i18n/messages';
import type { RowProblem } from './trip-rules';

type Row = Record<string, string | undefined>;

/** Points at one distance closer than this are a warning, not an error. */
export const EQUAL_DISTANCE_THRESHOLD_M = 1.11;

function cell(row: Row, field: string): string {
  return (row[field] ?? '').trim();
}

function pointOf(row: Row): [number, number] {
  return [
    parseFloat(cell(row, 'shape_pt_lon')),
    parseFloat(cell(row, 'shape_pt_lat')),
  ];
}

/**
 * The problems of one shape's points, each on the later point of the pair.
 *
 * @param rows - the shape's points, in shape_pt_sequence order
 */
export function shapePointProblems(rows: Row[]): RowProblem[] {
  const out: RowProblem[] = [];
  if (rows.length === 1) {
    out.push({
      k: 0,
      level: 'warning',
      code: 'single_shape_point',
      field: 'shape_id',
      value: cell(rows[0], 'shape_id'),
      message: t('shapeRule.singlePoint'),
    });
  }
  for (let k = 1; k < rows.length; k++) {
    const prevValue = cell(rows[k - 1], 'shape_dist_traveled');
    const value = cell(rows[k], 'shape_dist_traveled');
    if (prevValue === '' || value === '') {
      continue;
    }
    const prev = Number(prevValue);
    const dist = Number(value);
    if (prev > dist) {
      out.push({
        k,
        level: 'error',
        code: 'decreasing_shape_distance',
        field: 'shape_dist_traveled',
        value,
        message: t('shapeRule.decreasing', {
          dist: value,
          prev: prevValue,
        }),
      });
      continue;
    }
    if (prev !== dist) {
      continue;
    }
    const a = pointOf(rows[k - 1]);
    const b = pointOf(rows[k]);
    if (a[0] === b[0] && a[1] === b[1]) {
      out.push({
        k,
        level: 'warning',
        code: 'equal_shape_distance_same_coordinates',
        field: 'shape_dist_traveled',
        value,
        message: t('shapeRule.equalSameCoordinates'),
      });
      continue;
    }
    const m = metres(a, b);
    if (m >= EQUAL_DISTANCE_THRESHOLD_M) {
      out.push({
        k,
        level: 'error',
        code: 'equal_shape_distance_diff_coordinates',
        field: 'shape_dist_traveled',
        value,
        message: t('shapeRule.equalDiffCoordinates', {
          dist: value,
          metres: m.toFixed(2),
        }),
      });
    } else if (m > 0) {
      out.push({
        k,
        level: 'warning',
        code: 'equal_shape_distance_diff_coordinates_distance_below_threshold',
        field: 'shape_dist_traveled',
        value,
        message: t('shapeRule.equalDiffCoordinates', {
          dist: value,
          metres: m.toFixed(2),
        }),
      });
    }
  }
  return out;
}

/** What the trip rules read from a shape. */
export interface ShapeSummary {
  /** Whether every point has a shape_dist_traveled. */
  allDistances: boolean;
  /** The largest shape_dist_traveled (0 where empty) and its first point. */
  maxDist: number;
  maxPoint: [number, number];
}

/**
 * Summarize a shape for the trip rules; null when it has no points.
 *
 * @param coords - [lon, lat, ...] of its points, in order
 * @param dists - shape_dist_traveled of its points, NaN where empty
 */
export function shapeSummary(
  coords: Float64Array,
  dists: Float64Array
): ShapeSummary | null {
  if (dists.length === 0) {
    return null;
  }
  let allDistances = true;
  let max = 0;
  for (let i = 0; i < dists.length; i++) {
    const d = Number.isNaN(dists[i]) ? 0 : dists[i];
    if (Number.isNaN(dists[i])) {
      allDistances = false;
    }
    if (d > (Number.isNaN(dists[max]) ? 0 : dists[max])) {
      max = i;
    }
  }
  return {
    allDistances,
    maxDist: Number.isNaN(dists[max]) ? 0 : dists[max],
    maxPoint: [coords[2 * max], coords[2 * max + 1]],
  };
}
