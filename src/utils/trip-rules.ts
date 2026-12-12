// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The rules a trip's stop_times put on its times, distances and headsign,
 * and the route types of a block. Ported from the MobilityData validator's
 * TripUsabilityValidator, MissingTripEdgeValidator,
 * StopTimeArrivalAndDepartureTimeValidator, TimepointTimeValidator,
 * TooManyConsecutiveStopTimesWithSameTimeValidator,
 * StopTimeIncreasingDistanceValidator,
 * StopTimesShapeDistTraveledPresenceValidator, TripHeadsignValidator,
 * TripWithShapeDistTraveledButNoShapeDistancesValidator,
 * TripAndShapeDistanceValidator and InconsistentRouteTypeForBlockIdValidator.
 *
 * Rules over the times take one trip's times plus `StopListFlags`, the
 * columns its stop list shares with the other trips of its pattern. Rules
 * over the rest take the stop list once (`stopListProblems`,
 * `summarizeStopList`) and the trip row per trip (`tripProblems`).
 */

import { clockSeconds } from 'gtfs-zone-web-common/gtfs/store/columns';
import { metres } from 'gtfs-zone-web-common/gtfs/store/along-shape';
import { t } from '../i18n/messages';
import type { RuleProblem } from './issue-codes';
import type { ShapeSummary } from './shape-rules';

type Row = Record<string, string | undefined>;

export type ProblemLevel = 'error' | 'warning' | 'info';

/** A broken rule with the validator's severity. */
export interface LeveledProblem extends RuleProblem {
  level: ProblemLevel;
}

/** A problem on one row of a stop list or shape, by its offset. */
export interface RowProblem extends LeveledProblem {
  k: number;
  value: string;
}

/** More consecutive stop_times than this at one time is reported. */
export const MAX_CONSECUTIVE_SAME_TIME = 5;

/** Last stop more than this from the shape's farthest point is an error. */
export const TRIP_SHAPE_DISTANCE_THRESHOLD_M = 11.1;

function cell(row: Row, field: string): string {
  return (row[field] ?? '').trim();
}

/** What the time rules read from a stop list besides the times. */
export interface StopListFlags {
  /** timepoint of each row; null when stop_times.txt has no timepoint column. */
  timepoint: string[] | null;
  /** Rows with a pickup/drop-off window. */
  windowed: boolean[];
}

/**
 * The flags of a stop list's rows.
 *
 * @param rows - the stop list's rows, in stop_sequence order
 * @param hasTimepointColumn - whether stop_times.txt has a timepoint column
 */
export function stopListFlags(
  rows: Row[],
  hasTimepointColumn: boolean
): StopListFlags {
  return {
    timepoint: hasTimepointColumn
      ? rows.map((r) => cell(r, 'timepoint'))
      : null,
    windowed: rows.map(
      (r) =>
        cell(r, 'start_pickup_drop_off_window') !== '' ||
        cell(r, 'end_pickup_drop_off_window') !== ''
    ),
  };
}

/**
 * The time rules of one trip: only one of arrival_time / departure_time,
 * an arrival before the previous departure, a timepoint without times, a
 * time without a timepoint value, a first or last stop without times, and
 * too many consecutive stop_times at one time.
 *
 * @param arr - arrival_time of each row, in stop_sequence order
 * @param dep - departure_time of each row
 * @param flags - the stop list's flags
 */
export function tripTimeProblems(
  arr: string[],
  dep: string[],
  flags: StopListFlags
): RowProblem[] {
  const out: RowProblem[] = [];
  const n = arr.length;
  let prevDep = NaN;
  let prevDepValue = '';
  for (let k = 0; k < n; k++) {
    const a = arr[k].trim();
    const d = dep[k].trim();
    const hasArr = a !== '';
    const hasDep = d !== '';
    if (hasArr !== hasDep) {
      const present = hasArr ? 'arrival_time' : 'departure_time';
      const missing = hasArr ? 'departure_time' : 'arrival_time';
      out.push({
        k,
        level: 'error',
        code: 'stop_time_with_only_arrival_or_departure_time',
        field: present,
        value: hasArr ? a : d,
        message: t('tripRule.onlyArrivalOrDeparture', {
          present,
          missing,
        }),
      });
    }
    if (hasArr && !Number.isNaN(prevDep)) {
      const arrival = clockSeconds(a);
      if (arrival < prevDep) {
        out.push({
          k,
          level: 'error',
          code: 'stop_time_with_arrival_before_previous_departure_time',
          field: 'arrival_time',
          value: a,
          message: t('tripRule.arrivalBeforePreviousDeparture', {
            arrival: a,
            departure: prevDepValue,
          }),
        });
      }
    }
    if (hasDep) {
      prevDep = clockSeconds(d);
      prevDepValue = d;
    }
    const timepoint = flags.timepoint?.[k];
    if (timepoint === '1') {
      for (const [field, has] of [
        ['arrival_time', hasArr],
        ['departure_time', hasDep],
      ] as const) {
        if (!has) {
          out.push({
            k,
            level: 'error',
            code: 'stop_time_timepoint_without_times',
            field,
            value: '',
            message: t('tripRule.timepointWithoutTimes', { field }),
          });
        }
      }
    }
    if (timepoint === '' && (hasArr || hasDep)) {
      out.push({
        k,
        level: 'warning',
        code: 'missing_timepoint_value',
        field: 'timepoint',
        value: '',
        message: t('tripRule.missingTimepointValue'),
      });
    }
  }
  const edges = n === 1 ? [0] : n > 1 ? [0, n - 1] : [];
  for (const k of edges) {
    if (flags.windowed[k]) {
      continue;
    }
    for (const [field, value] of [
      ['arrival_time', arr[k]],
      ['departure_time', dep[k]],
    ] as const) {
      if (value.trim() === '') {
        out.push({
          k,
          level: 'error',
          code: 'missing_trip_edge',
          field,
          value: '',
          message: t('tripRule.missingTripEdge', { field }),
        });
      }
    }
  }
  out.push(...sameTimeRuns(arr, dep));
  return out;
}

/**
 * Runs of more than `MAX_CONSECUTIVE_SAME_TIME` stop_times at one fully
 * specified time, rows without times inside a run counting toward it. Each
 * run is reported on its first row.
 */
function sameTimeRuns(arr: string[], dep: string[]): RowProblem[] {
  const out: RowProblem[] = [];
  let prevDep = NaN;
  let prevDepValue = '';
  let potential = 0;
  let confirmed = 0;
  let runStart = 0;
  const flush = () => {
    if (!Number.isNaN(prevDep) && confirmed > MAX_CONSECUTIVE_SAME_TIME) {
      out.push({
        k: runStart,
        level: 'info',
        code: 'too_many_consecutive_stop_times_with_same_time',
        field: 'arrival_time',
        value: arr[runStart].trim(),
        message: t('tripRule.sameTimeRun', {
          count: confirmed,
          time: prevDepValue,
        }),
      });
    }
  };
  for (let k = 0; k < arr.length; k++) {
    const a = arr[k].trim();
    const d = dep[k].trim();
    const arrival = clockSeconds(a);
    const departure = clockSeconds(d);
    if (Number.isNaN(arrival) || Number.isNaN(departure)) {
      potential++;
      continue;
    }
    if (prevDep === arrival && arrival === departure) {
      potential++;
      confirmed = potential;
    } else {
      flush();
      potential = 1;
      confirmed = 1;
      runStart = k;
    }
    prevDep = departure;
    prevDepValue = d;
  }
  flush();
  return out;
}

/**
 * The rules of a stop list that hold for every trip using it: a
 * shape_dist_traveled not above the previous stop's, and one on a row
 * without stop_id.
 *
 * @param rows - the stop list's rows, in stop_sequence order
 */
export function stopListProblems(rows: Row[]): RowProblem[] {
  const out: RowProblem[] = [];
  let prev: { dist: number; value: string } | null = null;
  rows.forEach((row, k) => {
    const value = cell(row, 'shape_dist_traveled');
    if (cell(row, 'stop_id') === '') {
      if (
        value !== '' &&
        (cell(row, 'location_group_id') !== '' ||
          cell(row, 'location_id') !== '')
      ) {
        out.push({
          k,
          level: 'error',
          code: 'forbidden_shape_dist_traveled',
          field: 'shape_dist_traveled',
          value,
          message: t('tripRule.forbiddenDistance'),
        });
      }
      return;
    }
    const dist = value === '' ? NaN : Number(value);
    if (prev && !Number.isNaN(dist) && prev.dist >= dist) {
      out.push({
        k,
        level: 'error',
        code: 'decreasing_or_equal_stop_time_distance',
        field: 'shape_dist_traveled',
        value,
        message: t('tripRule.decreasingDistance', {
          dist: value,
          prev: prev.value,
        }),
      });
    }
    // A row without a distance still becomes the previous row.
    prev = { dist, value };
  });
  return out;
}

/** What the per-trip rules read from a stop list, worked out once. */
export interface StopListSummary {
  length: number;
  /** Whether any row has a shape_dist_traveled. */
  hasDistances: boolean;
  /** The last row's stop_id and shape_dist_traveled (0 when empty). */
  lastStopId: string;
  lastDist: number;
  /**
   * Lower-cased stop_name of every stop but the last, to the first stop_id
   * carrying it. Empty for a circular trip or fewer than two stops.
   */
  intermediateNames: Map<string, string>;
}

/**
 * Summarize a stop list for `tripProblems`.
 *
 * @param rows - the stop list's rows, in stop_sequence order
 * @param stops - stops.txt rows by stop_id
 */
export function summarizeStopList(
  rows: Row[],
  stops: ReadonlyMap<string, Row>
): StopListSummary {
  const n = rows.length;
  const last = n > 0 ? rows[n - 1] : {};
  const lastValue = cell(last, 'shape_dist_traveled');
  const lastStopId = cell(last, 'stop_id');
  const intermediateNames = new Map<string, string>();
  if (n >= 2 && lastStopId !== cell(rows[0], 'stop_id')) {
    for (let k = 0; k < n - 1; k++) {
      const stopId = cell(rows[k], 'stop_id');
      const name = cell(stops.get(stopId) ?? {}, 'stop_name').toLowerCase();
      if (name !== '' && !intermediateNames.has(name)) {
        intermediateNames.set(name, stopId);
      }
    }
  }
  return {
    length: n,
    hasDistances: rows.some((r) => cell(r, 'shape_dist_traveled') !== ''),
    lastStopId,
    lastDist: lastValue === '' ? 0 : Number(lastValue),
    intermediateNames,
  };
}

/** What `tripProblems` reads besides the trip and its stop list. */
export interface TripContext {
  stops: ReadonlyMap<string, Row>;
  /** The shape's summary, or null when it has no points. */
  shape: (shapeId: string) => ShapeSummary | null;
}

/**
 * The rules of one trip row over its stop list: one stop only, a headsign
 * naming an intermediate stop, distances on the stop_times but not on every
 * shape point, and a last distance beyond the shape's.
 *
 * @param trip - the trips.txt row
 * @param list - its stop list's summary
 * @param ctx - stops and shapes
 */
export function tripProblems(
  trip: Row,
  list: StopListSummary,
  ctx: TripContext
): LeveledProblem[] {
  const out: LeveledProblem[] = [];
  if (list.length === 1) {
    out.push({
      level: 'warning',
      code: 'unusable_trip',
      field: 'trip_id',
      message: t('tripRule.unusable'),
    });
  }
  const shapeId = cell(trip, 'shape_id');
  // Both shape rules need distances on the stop_times; skip the shape read otherwise.
  const shape =
    shapeId === '' || !list.hasDistances ? null : ctx.shape(shapeId);
  if (shape && list.length > 0) {
    const stop = ctx.stops.get(list.lastStopId);
    if (stop && shape.maxDist !== 0 && list.lastDist > shape.maxDist) {
      const m = metres(shape.maxPoint, [
        parseFloat(cell(stop, 'stop_lon')),
        parseFloat(cell(stop, 'stop_lat')),
      ]);
      const below = m <= TRIP_SHAPE_DISTANCE_THRESHOLD_M;
      out.push({
        level: below ? 'warning' : 'error',
        code: below
          ? 'trip_distance_exceeds_shape_distance_below_threshold'
          : 'trip_distance_exceeds_shape_distance',
        field: 'shape_id',
        message: t('tripRule.distanceExceedsShape', {
          dist: list.lastDist,
          shape: shapeId,
          max: shape.maxDist,
          metres: Number.isNaN(m) ? '?' : m.toFixed(1),
        }),
      });
    }
  }
  const headsign = cell(trip, 'trip_headsign');
  const stopId =
    headsign === ''
      ? undefined
      : list.intermediateNames.get(headsign.toLowerCase());
  if (stopId !== undefined) {
    out.push({
      level: 'info',
      code: 'trip_headsign_matches_intermediate_stop',
      field: 'trip_headsign',
      message: t('tripRule.headsignMatchesStop', {
        headsign,
        stop: stopId,
      }),
    });
  }
  if (shape && list.hasDistances && !shape.allDistances) {
    out.push({
      level: 'info',
      code: 'trip_with_shape_dist_traveled_but_no_shape_distances',
      field: 'shape_id',
      message: t('tripRule.distancesNoShapeDistances', {
        shape: shapeId,
      }),
    });
  }
  return out;
}

/**
 * Blocks whose trips run on routes of more than one route_type, with the
 * route_types found. Trips on unknown routes are left out.
 *
 * @param trips - block_id and route_id of each trip with a block_id
 * @param routeTypes - route_type by route_id
 */
export function inconsistentBlocks(
  trips: Iterable<readonly [string, string]>,
  routeTypes: ReadonlyMap<string, string>
): Map<string, string[]> {
  const types = new Map<string, Set<string>>();
  for (const [block, route] of trips) {
    const type = routeTypes.get(route);
    if (block === '' || type === undefined) {
      continue;
    }
    const set = types.get(block);
    if (set) {
      set.add(type);
    } else {
      types.set(block, new Set([type]));
    }
  }
  const out = new Map<string, string[]>();
  for (const [block, set] of types) {
    if (set.size > 1) {
      out.set(block, [...set]);
    }
  }
  return out;
}

/** The block_id problem of a trip in an inconsistent block. */
export function blockRouteTypeProblem(
  block: string,
  types: string[]
): LeveledProblem {
  return {
    level: 'warning',
    code: 'inconsistent_route_type_for_block_id',
    field: 'block_id',
    message: t('tripRule.blockRouteTypes', {
      block,
      types: types.join(', '),
    }),
  };
}
