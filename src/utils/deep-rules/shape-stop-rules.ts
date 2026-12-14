// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Stops against the shape their trip follows: a stop too far from it, a stop
 * with too many places it could match, and stops that match it out of order.
 * Ported from the MobilityData validator's ShapeToStopMatchingValidator; the
 * matching itself is in `shape-matching.ts`.
 */

import { t } from '../../i18n/messages';
import type { IssueCode } from '../issue-codes';
import { type IssueText, withText } from '../issue-text';
import {
  type DeepFeed,
  type DeepRun,
  type Report,
  type Row,
  cell,
  formatCoord,
  numberCell,
  stopTimeId,
  stopsById,
} from './deep-feed';
import { toLatLon } from './geo';
import {
  type Problem,
  ShapePoints,
  StopToShapeMatcher,
  stopPointsFromStopTimes,
  stopPointsHaveUserDistance,
} from './shape-matching';

function report(
  problem: Problem,
  userDistance: boolean,
  shapeId: string,
  tripId: string,
  out: Report
): void {
  const stopId = cell(problem.stopTime, 'stop_id');
  const at = toLatLon(problem.match.location);
  const match = formatCoord(at.lat, at.lon);
  let code: IssueCode;
  let message: string;
  let text: IssueText | undefined;
  if (problem.type === 'stop_too_far_from_shape') {
    code = userDistance
      ? 'stop_too_far_from_shape_using_user_distance'
      : 'stop_too_far_from_shape';
    ({ message, text } = withText({
      key: userDistance
        ? 'deepRule.stopTooFarFromShapeUserDistance'
        : 'deepRule.stopTooFarFromShape',
      params: {
        stop: stopId,
        shape: shapeId,
        trip: tripId,
        distance_m: problem.match.geoDistanceToShape,
        match,
      },
    }));
  } else if (problem.type === 'stops_match_out_of_order') {
    code = 'stops_match_shape_out_of_order';
    message = t('deepRule.stopsOutOfOrder', {
      stop: stopId,
      prev: cell(problem.prevStopTime ?? {}, 'stop_id'),
      shape: shapeId,
      trip: tripId,
      match,
    });
  } else {
    code = 'stop_has_too_many_matches_for_shape';
    message = t('deepRule.stopTooManyMatches', {
      stop: stopId,
      shape: shapeId,
      trip: tripId,
      count: problem.matchCount,
      match,
    });
  }
  out({
    code,
    file: 'stop_times.txt',
    id: stopTimeId(problem.stopTime),
    field: 'stop_id',
    value: stopId,
    message,
    ...(text && { text }),
  });
}

/**
 * stop_too_far_from_shape, stop_too_far_from_shape_using_user_distance,
 * stop_has_too_many_matches_for_shape and stops_match_shape_out_of_order,
 * on the stop_times row. Trips of a shape with the same stops and
 * shape_dist_traveled are matched once, and a stop too far from a shape is
 * reported once per shape.
 */
export function* shapeStopRule(
  feed: DeepFeed,
  out: Report,
  matcher = new StopToShapeMatcher()
): DeepRun {
  if (feed.stops.length === 0 || feed.trips.length === 0) {
    return;
  }
  const shapeIds = feed.shapeIds();
  if (shapeIds.length === 0) {
    return;
  }
  const stops = stopsById(feed.stops);
  const routeTypes = new Map<string, string>();
  for (const route of feed.routes) {
    const id = cell(route, 'route_id');
    if (!routeTypes.has(id)) {
      routeTypes.set(id, cell(route, 'route_type'));
    }
  }
  const tripsByShape = new Map<string, Row[]>();
  for (const trip of feed.trips) {
    const shapeId = cell(trip, 'shape_id');
    const list = tripsByShape.get(shapeId);
    if (list) {
      list.push(trip);
    } else {
      tripsByShape.set(shapeId, [trip]);
    }
  }

  for (let s = 0; s < shapeIds.length; s++) {
    if (s > 0 && s % 20 === 0) {
      yield s / shapeIds.length;
    }
    const shapeId = shapeIds[s];
    const trips = tripsByShape.get(shapeId);
    if (!trips) {
      continue;
    }
    const shape = ShapePoints.fromRows(feed.shapeRows(shapeId));
    const processed = new Set<string>();
    const reportedStops = new Set<string>();
    for (const trip of trips) {
      const tripId = cell(trip, 'trip_id');
      const stopTimes = tripId === '' ? [] : feed.stopTimes(tripId);
      const key = stopTimes
        .map(
          (st) =>
            `${cell(st, 'stop_id')}\0${numberCell(st, 'shape_dist_traveled')}`
        )
        .join('\0');
      if (processed.has(key)) {
        continue;
      }
      processed.add(key);
      const routeType = routeTypes.get(cell(trip, 'route_id'));
      if (routeType === undefined) {
        continue;
      }
      const stopPoints = stopPointsFromStopTimes(
        stopTimes,
        stops,
        routeType === '2'
      );
      const send = (problems: Problem[], userDistance: boolean): void => {
        for (const problem of problems) {
          const stopId = cell(problem.stopTime, 'stop_id');
          if (stopId === '') {
            continue;
          }
          if (problem.type === 'stop_too_far_from_shape') {
            if (reportedStops.has(stopId)) {
              continue;
            }
            reportedStops.add(stopId);
          }
          report(problem, userDistance, shapeId, tripId, out);
        }
      };
      send(matcher.matchUsingGeoDistance(stopPoints, shape).problems, false);
      if (stopPointsHaveUserDistance(stopPoints) && shape.hasUserDistance()) {
        send(matcher.matchUsingUserDistance(stopPoints, shape).problems, true);
      }
    }
  }
}
