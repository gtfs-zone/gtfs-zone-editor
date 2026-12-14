// SPDX-FileCopyrightText: 2020-2021 Google LLC
// SPDX-FileCopyrightText: 2021 MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The rules stops.txt puts on a location's place in its station: which
 * location types need or forbid a parent_station, which type that parent must
 * be, where stop_access may appear, and which locations stop_times and
 * elevator pathways may name. Ported from the MobilityData validator's
 * LocationTypeSingleEntityValidator, ParentStationValidator,
 * StopAccessValidator, MissingLevelIdValidator and
 * LocationHasStopTimesValidator.
 */

import { t } from '../i18n/messages';
import { withText } from './issue-text';
import type { IssueCode, RuleProblem } from './issue-codes';

type StopRow = Record<string, string | undefined>;

function cell(row: StopRow, field: string): string {
  return (row[field] ?? '').trim();
}

/** location_type with empty read as 0 (stop or platform). */
export function locationTypeOf(row: StopRow): string {
  return cell(row, 'location_type') || '0';
}

/** The location type a parent must have, or null when the type takes none. */
function expectedParentType(locationType: string): string | null {
  if (locationType === '0' || locationType === '2' || locationType === '3') {
    return '1';
  }
  return locationType === '4' ? '0' : null;
}

/**
 * Parent-station and stop_access problems of one location.
 *
 * @param row - The stops.txt row
 * @param parent - The row its parent_station names, if that row exists
 */
export function stopHierarchyProblems(
  row: StopRow,
  parent: StopRow | undefined
): RuleProblem[] {
  const out: RuleProblem[] = [];
  const problem = (code: IssueCode, field: string, message: string) =>
    out.push({ code, field, message });
  const type = locationTypeOf(row);
  const parentId = cell(row, 'parent_station');

  if (parentId !== '' && type === '1') {
    problem(
      'station_with_parent_station',
      'parent_station',
      t('stopRule.stationWithParent', { parent: parentId })
    );
  } else if (
    parentId === '' &&
    (type === '2' || type === '3' || type === '4')
  ) {
    problem(
      'location_without_parent_station',
      'parent_station',
      t('stopRule.parentRequired', { type })
    );
  }

  const expected = expectedParentType(type);
  if (parent && expected !== null) {
    const parentType = locationTypeOf(parent);
    if (parentType !== expected) {
      problem(
        'wrong_parent_location_type',
        'parent_station',
        t('stopRule.wrongParentType', {
          type,
          parent: parentId,
          parentType,
          expected,
        })
      );
    }
  }

  if (cell(row, 'stop_access') !== '') {
    if (type !== '0') {
      problem(
        'stop_access_specified_for_incorrect_location',
        'stop_access',
        t('stopRule.accessIncorrectLocation', { type })
      );
    } else if (parentId === '') {
      problem(
        'stop_access_specified_for_stop_with_no_parent_station',
        'stop_access',
        t('stopRule.accessNoParent')
      );
    }
  }
  return out;
}

/** A location other than a stop or platform that stop_times names. */
export function unexpectedStopTimeProblem(
  row: StopRow,
  stopTimeStopIds: ReadonlySet<string>
): RuleProblem | null {
  const type = locationTypeOf(row);
  if (type === '0' || !stopTimeStopIds.has(cell(row, 'stop_id'))) {
    return null;
  }
  return {
    code: 'location_with_unexpected_stop_time',
    field: 'location_type',
    message: t('stopRule.unexpectedStopTime', { type }),
  };
}

/**
 * Stop ids an elevator pathway (pathway_mode=5) names at either end.
 *
 * @param pathways - pathways.txt rows
 */
export function elevatorEndpoints(pathways: StopRow[]): Set<string> {
  const out = new Set<string>();
  for (const pathway of pathways) {
    if (cell(pathway, 'pathway_mode') === '5') {
      out.add(cell(pathway, 'from_stop_id'));
      out.add(cell(pathway, 'to_stop_id'));
    }
  }
  return out;
}

/** An elevator endpoint without a level_id. */
export function missingLevelProblem(
  row: StopRow,
  elevatorStopIds: ReadonlySet<string>
): RuleProblem | null {
  if (
    cell(row, 'level_id') !== '' ||
    !elevatorStopIds.has(cell(row, 'stop_id'))
  ) {
    return null;
  }
  return {
    code: 'missing_level_id',
    field: 'level_id',
    message: t('stopRule.missingLevel'),
  };
}

// Ported from StopNameValidator, LocationTypeSingleEntityValidator,
// ParentStationValidator, ParentStationDistanceValidator and
// StopZoneIdValidator.

const EARTH_RADIUS_M = 6_371_010;
const RAD = Math.PI / 180;

/** Great-circle metres between two points (haversine). */
export function greatCircleM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const a =
    Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 +
    Math.cos(lat1 * RAD) *
      Math.cos(lat2 * RAD) *
      Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** A row's own stop_lat / stop_lon, or null when either is not a coordinate. */
export function ownLatLon(row: StopRow): [number, number] | null {
  const latText = cell(row, 'stop_lat');
  const lonText = cell(row, 'stop_lon');
  if (latText === '' || lonText === '') {
    return null;
  }
  const lat = Number(latText);
  const lon = Number(lonText);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  ) {
    return null;
  }
  return [lat, lon];
}

/** Coordinates within 1 degree of (0, 0) or 1 degree of a pole. */
function nearOriginOrPole([lat, lon]: [number, number]): boolean {
  return (Math.abs(lat) <= 1 && Math.abs(lon) <= 1) || Math.abs(lat) >= 89;
}

/** A child stop further than this from its station is far (info). */
export const CHILD_FAR_M = 1_000;
/** A child stop further than this from its station is too far (warning). */
export const CHILD_TOO_FAR_M = 10_000;

/**
 * Warnings on one location: a stop_desc that repeats stop_name, and a stop
 * more than `CHILD_TOO_FAR_M` from its parent station.
 *
 * @param row - The stops.txt row
 * @param parent - The row its parent_station names, if that row exists
 */
export function stopWarnings(
  row: StopRow,
  parent: StopRow | undefined
): RuleProblem[] {
  const out: RuleProblem[] = [];
  const name = cell(row, 'stop_name');
  const desc = cell(row, 'stop_desc');
  if (name !== '' && desc !== '' && name.toLowerCase() === desc.toLowerCase()) {
    out.push({
      code: 'same_name_and_description_for_stop',
      field: 'stop_desc',
      message: t('stopRule.sameNameAndDescription', { desc }),
    });
  }
  const distance = parentDistanceM(row, parent);
  if (distance !== null && distance > CHILD_TOO_FAR_M) {
    out.push({
      code: 'child_stop_too_far_from_parent_station',
      field: 'parent_station',
      ...withText({
        key: 'stopRule.childTooFar',
        params: {
          distance_m: distance,
          parent: cell(row, 'parent_station'),
          limit_m: CHILD_TOO_FAR_M,
        },
      }),
    });
  }
  return out;
}

/**
 * Metres from a stop (location_type 0) to its parent station, or null when
 * either has no usable coordinates or sits near (0, 0) or a pole.
 */
function parentDistanceM(
  row: StopRow,
  parent: StopRow | undefined
): number | null {
  if (
    !parent ||
    locationTypeOf(row) !== '0' ||
    locationTypeOf(parent) !== '1'
  ) {
    return null;
  }
  const own = ownLatLon(row);
  const station = ownLatLon(parent);
  if (!own || !station || nearOriginOrPole(own) || nearOriginOrPole(station)) {
    return null;
  }
  return greatCircleM(own[0], own[1], station[0], station[1]);
}

/**
 * Infos on one location: a platform (platform_code set) with no parent
 * station, a stop_timezone its parent does not carry, a stop between
 * `CHILD_FAR_M` and `CHILD_TOO_FAR_M` from its station, and a stop with no
 * zone_id that a zone-fared route serves.
 *
 * @param row - The stops.txt row
 * @param parent - The row its parent_station names, if that row exists
 * @param zoneFaredStops - stop_ids served by a route `zoneFaredRoutes` lists
 */
export function stopInfos(
  row: StopRow,
  parent: StopRow | undefined,
  zoneFaredStops: ReadonlySet<string>
): RuleProblem[] {
  const out: RuleProblem[] = [];
  const type = locationTypeOf(row);
  const parentId = cell(row, 'parent_station');
  const platformCode = cell(row, 'platform_code');
  if (type === '0' && parentId === '' && platformCode !== '') {
    out.push({
      code: 'platform_without_parent_station',
      field: 'parent_station',
      message: t('stopRule.platformWithoutParent', { code: platformCode }),
    });
  }
  const timezone = cell(row, 'stop_timezone');
  if (
    type !== '1' &&
    parent &&
    timezone !== '' &&
    cell(parent, 'stop_timezone') === ''
  ) {
    out.push({
      code: 'parent_station_missing_timezone',
      field: 'stop_timezone',
      message: t('stopRule.parentMissingTimezone', {
        timezone,
        parent: parentId,
      }),
    });
  }
  const distance = parentDistanceM(row, parent);
  if (
    distance !== null &&
    distance > CHILD_FAR_M &&
    distance <= CHILD_TOO_FAR_M
  ) {
    out.push({
      code: 'child_stop_far_from_parent_station',
      field: 'parent_station',
      ...withText({
        key: 'stopRule.childFar',
        params: {
          distance_m: distance,
          parent: parentId,
          limit_m: CHILD_FAR_M,
        },
      }),
    });
  }
  if (
    type === '0' &&
    cell(row, 'zone_id') === '' &&
    zoneFaredStops.has(cell(row, 'stop_id'))
  ) {
    out.push({
      code: 'stop_without_zone_id',
      field: 'zone_id',
      message: t('stopRule.withoutZone'),
    });
  }
  return out;
}

/**
 * Routes fare_rules.txt prices by zone: a route_id on a row that also sets
 * origin_id, destination_id or contains_id.
 *
 * @param fareRules - fare_rules.txt rows
 */
export function zoneFaredRoutes(fareRules: StopRow[]): Set<string> {
  const out = new Set<string>();
  for (const rule of fareRules) {
    const route = cell(rule, 'route_id');
    if (
      route !== '' &&
      (cell(rule, 'origin_id') !== '' ||
        cell(rule, 'destination_id') !== '' ||
        cell(rule, 'contains_id') !== '')
    ) {
      out.add(route);
    }
  }
  return out;
}
