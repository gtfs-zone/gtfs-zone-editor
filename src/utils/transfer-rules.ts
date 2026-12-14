// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The rules transfers.txt puts on the stops and trips it names: a transfer
 * stop is a stop, platform or station, a named trip runs on the named
 * route, and it calls at the named stop (or at a stop of the named
 * station). Ported from the MobilityData validator's
 * TransfersStopTypeValidator and TransfersTripReferenceValidator.
 */

import { t } from '../i18n/messages';
import { withText } from './issue-text';
import type { RuleProblem } from './issue-codes';
import { greatCircleM, locationTypeOf, ownLatLon } from './stop-rules';

type Row = Record<string, string | undefined>;

const DIRECTIONS = ['from', 'to'] as const;

function cell(row: Row, field: string): string {
  return (row[field] ?? '').trim();
}

/** What the transfer rules read from stops.txt and trips.txt. */
export interface TransferContext {
  stops: ReadonlyMap<string, Row>;
  /** stop_ids of each station's children. */
  children: ReadonlyMap<string, string[]>;
  /** route_id of each trip. */
  tripRoutes: ReadonlyMap<string, string>;
  /** stop_ids a trip's stop_times name. */
  tripStopIds: (tripId: string) => string[];
}

/**
 * Index stops.txt for `transferProblems`.
 *
 * @param stops - stops.txt rows
 */
export function transferStops(
  stops: Row[]
): Pick<TransferContext, 'stops' | 'children'> {
  const byId = new Map<string, Row>();
  const children = new Map<string, string[]>();
  for (const stop of stops) {
    const id = cell(stop, 'stop_id');
    if (id !== '' && !byId.has(id)) {
      byId.set(id, stop);
    }
    const parent = cell(stop, 'parent_station');
    if (parent !== '') {
      const list = children.get(parent);
      if (list) {
        list.push(id);
      } else {
        children.set(parent, [id]);
      }
    }
  }
  return { stops: byId, children };
}

/**
 * Problems of one transfers.txt row, from side then to side. Missing stops
 * and trips are the foreign key check's to report.
 */
export function transferProblems(
  transfer: Row,
  ctx: TransferContext
): RuleProblem[] {
  const out: RuleProblem[] = [];
  for (const side of DIRECTIONS) {
    const stopField = `${side}_stop_id`;
    const routeField = `${side}_route_id`;
    const tripField = `${side}_trip_id`;
    const stopId = cell(transfer, stopField);
    const stop = ctx.stops.get(stopId);
    const type = stop ? locationTypeOf(stop) : '';
    if (stop && type !== '0' && type !== '1') {
      out.push({
        code: 'transfer_with_invalid_stop_location_type',
        field: stopField,
        message: t('transferRule.stopType', {
          field: stopField,
          stop: stopId,
          type,
        }),
      });
    }

    const tripId = cell(transfer, tripField);
    const tripRoute = ctx.tripRoutes.get(tripId);
    if (tripId === '' || tripRoute === undefined) {
      continue;
    }
    const routeId = cell(transfer, routeField);
    if (routeId !== '' && routeId !== tripRoute) {
      out.push({
        code: 'transfer_with_invalid_trip_and_route',
        field: routeField,
        message: t('transferRule.tripAndRoute', {
          tripField,
          trip: tripId,
          expected: tripRoute,
          routeField,
          route: routeId,
        }),
      });
    }
    if (!stop) {
      continue;
    }
    // A station stands for its child stops; other types call at nothing
    const ids = new Set(
      type === '0' ? [stopId] : type === '1' ? ctx.children.get(stopId) : []
    );
    if (!ctx.tripStopIds(tripId).some((id) => ids.has(id))) {
      out.push({
        code: 'transfer_with_invalid_trip_and_stop',
        field: stopField,
        message: t('transferRule.tripAndStop', {
          tripField,
          trip: tripId,
          stopField,
          stop: stopId,
        }),
      });
    }
  }
  return out;
}

// Ported from TransferDistanceValidator, TransferWalkingSpeedValidator,
// TransfersInSeatTransferTypeValidator and
// InconsistentRouteTypeForInSeatTransferValidator.

/** A transfer between stops further apart than this is too large (warning). */
export const TRANSFER_TOO_FAR_M = 10_000;
/** A transfer between stops further apart than this is long (info). */
export const TRANSFER_FAR_M = 2_000;
/** The walking speed min_transfer_time must allow, in metres per second. */
export const TRANSFER_WALK_MPS = 2;

/**
 * A stop's coordinates, or its parent's, up to three levels up; null when
 * none has usable coordinates.
 */
function stopOrParentLatLon(
  stops: ReadonlyMap<string, Row>,
  stopId: string
): [number, number] | null {
  let id = stopId;
  for (let depth = 0; depth < 3; depth++) {
    const stop = stops.get(id);
    if (!stop) {
      return null;
    }
    const own = ownLatLon(stop);
    if (own) {
      return own;
    }
    id = cell(stop, 'parent_station');
    if (id === '') {
      return null;
    }
  }
  return null;
}

/** Metres between a transfer's two stops, or null without coordinates. */
function transferDistanceM(
  transfer: Row,
  stops: ReadonlyMap<string, Row>
): number | null {
  const fromId = cell(transfer, 'from_stop_id');
  const toId = cell(transfer, 'to_stop_id');
  if (fromId === '' || toId === '') {
    return null;
  }
  const from = stopOrParentLatLon(stops, fromId);
  const to = stopOrParentLatLon(stops, toId);
  return from && to ? greatCircleM(from[0], from[1], to[0], to[1]) : null;
}

/**
 * Warnings on one transfers.txt row: stops more than `TRANSFER_TOO_FAR_M`
 * apart, an in-seat transfer (type 4 or 5) at a stop that is not the from
 * trip's last or the to trip's first, and an in-seat transfer (type 4)
 * between routes of different route_type. Missing stops, trips and routes
 * are the foreign key check's to report, and a trip that does not call at
 * the stop is `transfer_with_invalid_trip_and_stop`'s.
 *
 * @param routeTypes - route_type of each route
 */
export function transferWarnings(
  transfer: Row,
  ctx: TransferContext,
  routeTypes: ReadonlyMap<string, string>
): RuleProblem[] {
  const out: RuleProblem[] = [];
  const distance = transferDistanceM(transfer, ctx.stops);
  if (distance !== null && distance > TRANSFER_TOO_FAR_M) {
    out.push({
      code: 'transfer_distance_too_large',
      field: 'to_stop_id',
      ...withText({
        key: 'transferRule.distance',
        params: {
          from: cell(transfer, 'from_stop_id'),
          to: cell(transfer, 'to_stop_id'),
          distance_m: distance,
        },
      }),
    });
  }
  const type = cell(transfer, 'transfer_type');
  if (type !== '4' && type !== '5') {
    return out;
  }
  for (const side of DIRECTIONS) {
    const stopField = `${side}_stop_id`;
    const tripField = `${side}_trip_id`;
    const stopId = cell(transfer, stopField);
    const tripId = cell(transfer, tripField);
    if (tripId === '' || !ctx.stops.has(stopId)) {
      continue;
    }
    const tripStops = ctx.tripStopIds(tripId);
    if (!tripStops.includes(stopId)) {
      continue;
    }
    const end =
      side === 'from' ? tripStops[tripStops.length - 1] : tripStops[0];
    if (end !== stopId) {
      out.push({
        code: 'transfer_with_suspicious_mid_trip_in_seat',
        field: stopField,
        message: t(
          side === 'from'
            ? 'transferRule.midTripFrom'
            : 'transferRule.midTripTo',
          { tripField, trip: tripId, stopField, stop: stopId }
        ),
      });
    }
  }
  if (type === '4') {
    const fromRoute = cell(transfer, 'from_route_id');
    const toRoute = cell(transfer, 'to_route_id');
    const fromType = routeTypes.get(fromRoute);
    const toType = routeTypes.get(toRoute);
    if (fromType !== undefined && toType !== undefined && fromType !== toType) {
      out.push({
        code: 'inconsistent_route_type_for_in_seat_transfer',
        field: 'to_route_id',
        message: t('transferRule.inSeatRouteType', {
          fromRoute,
          fromType,
          toRoute,
          toType,
        }),
      });
    }
  }
  return out;
}

/**
 * Infos on one transfers.txt row: stops between `TRANSFER_FAR_M` and
 * `TRANSFER_TOO_FAR_M` apart, and a min_transfer_time too short to walk
 * between them at `TRANSFER_WALK_MPS`.
 */
export function transferInfos(
  transfer: Row,
  stops: ReadonlyMap<string, Row>
): RuleProblem[] {
  const out: RuleProblem[] = [];
  const distance = transferDistanceM(transfer, stops);
  if (distance === null) {
    return out;
  }
  if (distance > TRANSFER_FAR_M && distance <= TRANSFER_TOO_FAR_M) {
    out.push({
      code: 'transfer_distance_above_2_km',
      field: 'to_stop_id',
      ...withText({
        key: 'transferRule.distance',
        params: {
          from: cell(transfer, 'from_stop_id'),
          to: cell(transfer, 'to_stop_id'),
          distance_m: distance,
        },
      }),
    });
  }
  const timeText = cell(transfer, 'min_transfer_time');
  const time = Number(timeText);
  if (
    timeText !== '' &&
    Number.isInteger(time) &&
    time >= 0 &&
    distance / TRANSFER_WALK_MPS > time
  ) {
    out.push({
      code: 'transfer_walking_speed_too_fast',
      field: 'min_transfer_time',
      ...withText({
        key: 'transferRule.walkingSpeed',
        params: { time, distance_m: distance, speed_mps: TRANSFER_WALK_MPS },
      }),
    });
  }
  return out;
}
