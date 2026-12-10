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
import type { RuleProblem } from './issue-codes';
import { locationTypeOf } from './stop-rules';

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
