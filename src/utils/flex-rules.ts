// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// The locations.geojson structure, booking rule range and per-trip flex rules
// are ported to TypeScript from the MobilityData GTFS validator, with changes.

import { t } from '../i18n/messages';
import type { IssueCode, RuleProblem } from './issue-codes';
import { TimeFormatter } from './time-formatter';
import { zoneArea } from './zone-geometry';

/**
 * The conditional-presence rules GTFS Flex puts on a row.
 *
 * Shared by the On-Demand editor's per-row validation and by the feed
 * validator, so a row typed in the app and a row that arrived in an imported
 * feed are judged by the same rule.
 *
 * Every check tolerates a partially filled row: `editable-table.ts` calls these
 * mid-edit with `{ ...before, [field]: value }`, so a rule that assumed a
 * complete row would fire while the user is still typing.
 */

function cell(row: Record<string, unknown>, field: string): string {
  return String(row[field] ?? '').trim();
}

/**
 * The three mutually exclusive references, the pickup/drop-off window, and the
 * fields a window restricts.
 */
export function flexStopTimeProblem(
  row: Record<string, unknown>
): RuleProblem | null {
  const problem = (
    code: IssueCode,
    field: string,
    message: string
  ): RuleProblem => ({ code, field, message });
  const stop_id = cell(row, 'stop_id');
  const location_group_id = cell(row, 'location_group_id');
  const location_id = cell(row, 'location_id');

  const named = [
    ['stop_id', stop_id],
    ['location_group_id', location_group_id],
    ['location_id', location_id],
  ].filter(([, value]) => value !== '');

  if (named.length === 0) {
    return problem('conditional_presence', 'stop_id', t('flexRule.oneOf'));
  }
  if (named.length > 1) {
    return problem(
      'forbidden_geography_id',
      named[named.length - 1][0],
      t('flexRule.exclusive', {
        fields: named.map(([field]) => field).join(t('flexRule.and')),
      })
    );
  }

  const start = cell(row, 'start_pickup_drop_off_window');
  const end = cell(row, 'end_pickup_drop_off_window');
  const hasWindow = start !== '' || end !== '';

  if ((start === '') !== (end === '')) {
    return problem(
      'missing_pickup_or_drop_off_window',
      start === ''
        ? 'start_pickup_drop_off_window'
        : 'end_pickup_drop_off_window',
      t('rule.bothOrNeither', {
        a: 'start_pickup_drop_off_window',
        b: 'end_pickup_drop_off_window',
      })
    );
  }
  if (!hasWindow && (location_group_id !== '' || location_id !== '')) {
    return problem(
      'missing_pickup_or_drop_off_window',
      'start_pickup_drop_off_window',
      t('flexRule.windowRequired', {
        field: location_group_id !== '' ? 'location_group_id' : 'location_id',
      })
    );
  }
  if (!hasWindow) {
    return null;
  }

  const arrival = cell(row, 'arrival_time');
  const departure = cell(row, 'departure_time');
  if (arrival !== '' || departure !== '') {
    return problem(
      'forbidden_arrival_or_departure_time',
      arrival !== '' ? 'arrival_time' : 'departure_time',
      t('flexRule.windowForbidden')
    );
  }
  // Compared as seconds: unpadded hours ("9:00:00") misorder as strings.
  const startSecs = TimeFormatter.timeToSeconds(start);
  const endSecs = TimeFormatter.timeToSeconds(end);
  if (startSecs !== null && endSecs !== null && startSecs > endSecs) {
    return problem(
      'invalid_pickup_drop_off_window',
      'end_pickup_drop_off_window',
      t('flexRule.windowOrder')
    );
  }

  // Empty is equivalent to 0 for both, and 0 is forbidden under a window, so an
  // empty value is a violation rather than something to skip.
  const pickup_type = cell(row, 'pickup_type');
  if (pickup_type !== '1' && pickup_type !== '2') {
    return problem(
      'forbidden_pickup_type',
      'pickup_type',
      t('flexRule.pickupType')
    );
  }
  const drop_off_type = cell(row, 'drop_off_type');
  if (drop_off_type !== '1' && drop_off_type !== '2' && drop_off_type !== '3') {
    return problem(
      'forbidden_drop_off_type',
      'drop_off_type',
      t('flexRule.dropOffType')
    );
  }

  for (const field of ['continuous_pickup', 'continuous_drop_off']) {
    const value = cell(row, field);
    if (value !== '' && value !== '1') {
      return problem(
        'forbidden_continuous_pickup_drop_off',
        field,
        t('flexRule.continuous', { field })
      );
    }
  }

  return null;
}

/** The first violation as a message, or null. The commit gate's form. */
export function validateFlexStopTimeRow(
  row: Record<string, unknown>
): string | null {
  return flexStopTimeProblem(row)?.message ?? null;
}

/** Per-field verdict for one stop_times row. `ok` fields are omitted. */
export type FieldPresenceState = 'ok' | 'required' | 'forbidden';

export interface FieldPresence {
  state: FieldPresenceState;
  reason?: string;
}

/**
 * The same conditional-presence rules as `validateFlexStopTimeRow`, but
 * reported per field instead of as the first violation, so the timetable can
 * decorate each sub-row on its own.
 *
 * `validateFlexStopTimeRow` stays the commit gate: this is advisory. Like it,
 * this tolerates a half-typed row, because it is called mid-edit.
 *
 * `position` says whether the row is the trip's first or last stop, which the
 * arrival/departure requirement needs and which cannot be read off the row.
 */
export function stopTimeFieldPresence(
  row: Record<string, unknown>,
  position?: { isFirst?: boolean; isLast?: boolean }
): Map<string, FieldPresence> {
  const result = new Map<string, FieldPresence>();
  const mark = (field: string, state: FieldPresenceState, reason: string) => {
    // First rule to fire wins, matching validateFlexStopTimeRow's ordering.
    if (!result.has(field)) {
      result.set(field, { state, reason });
    }
  };

  const location_group_id = cell(row, 'location_group_id');
  const location_id = cell(row, 'location_id');
  const start = cell(row, 'start_pickup_drop_off_window');
  const end = cell(row, 'end_pickup_drop_off_window');
  const arrival = cell(row, 'arrival_time');
  const departure = cell(row, 'departure_time');
  const hasWindow = start !== '' || end !== '';
  const hasTime = arrival !== '' || departure !== '';

  if (hasWindow) {
    for (const field of ['arrival_time', 'departure_time']) {
      mark(
        field,
        'forbidden',
        t('rule.forbiddenWhen', { field, condition: t('cond.window') })
      );
    }
  } else {
    if (position?.isFirst || position?.isLast) {
      if (arrival === '') {
        mark('arrival_time', 'required', t('flexRule.firstLast'));
      }
    }
    if (cell(row, 'timepoint') === '1') {
      if (arrival === '') {
        mark(
          'arrival_time',
          'required',
          t('rule.requiredWhen', {
            field: 'arrival_time',
            condition: t('cond.timepoint'),
          })
        );
      }
      if (departure === '') {
        mark(
          'departure_time',
          'required',
          t('rule.requiredWhen', {
            field: 'departure_time',
            condition: t('cond.timepoint'),
          })
        );
      }
    }
  }

  for (const [field, value, other] of [
    ['start_pickup_drop_off_window', start, end],
    ['end_pickup_drop_off_window', end, start],
  ] as const) {
    if (hasTime) {
      mark(
        field,
        'forbidden',
        t('rule.forbiddenWhen', { field, condition: t('cond.times') })
      );
      continue;
    }
    if (value !== '') {
      continue;
    }
    if (location_group_id !== '' || location_id !== '') {
      mark(
        field,
        'required',
        t('rule.requiredWhen', {
          field,
          condition: t('cond.defined', {
            field:
              location_group_id !== '' ? 'location_group_id' : 'location_id',
          }),
        })
      );
    } else if (other !== '') {
      mark(
        field,
        'required',
        t('rule.bothOrNeither', {
          a: 'start_pickup_drop_off_window',
          b: 'end_pickup_drop_off_window',
        })
      );
    }
  }

  if (hasWindow) {
    const pickup_type = cell(row, 'pickup_type');
    if (pickup_type === '0' || pickup_type === '3') {
      mark(
        'pickup_type',
        'forbidden',
        t('flexRule.pickupForbidden', { value: pickup_type })
      );
    } else if (pickup_type === '') {
      mark('pickup_type', 'required', t('flexRule.pickupEmpty'));
    }

    const drop_off_type = cell(row, 'drop_off_type');
    if (drop_off_type === '0') {
      mark('drop_off_type', 'forbidden', t('flexRule.dropOffForbidden'));
    } else if (drop_off_type === '') {
      mark('drop_off_type', 'required', t('flexRule.dropOffEmpty'));
    }

    for (const field of ['continuous_pickup', 'continuous_drop_off']) {
      const value = cell(row, field);
      if (value !== '' && value !== '1') {
        mark(
          field,
          'forbidden',
          t('flexRule.continuousForbidden', { field, value })
        );
      }
    }
  }

  return result;
}

/** The notice for a prior-notice field `booking_type` forbids, per type. */
const BOOKING_FORBIDDEN: Record<string, IssueCode> = {
  '0': 'forbidden_real_time_booking_field_value',
  '1': 'forbidden_same_day_booking_field_value',
  '2': 'forbidden_prior_day_booking_field_value',
};

/**
 * The `booking_type` matrix: which prior-notice fields each booking type
 * requires and which it forbids.
 *
 * An empty `booking_type` passes: the field is required, but that is the spec's
 * own required-field check, and firing here would reject every half-typed row.
 */
export function bookingRuleProblem(
  row: Record<string, unknown>
): RuleProblem | null {
  const booking_type = cell(row, 'booking_type');
  if (booking_type === '') {
    return null;
  }
  // A booking_type outside the enum has no notice of its own here.
  const forbiddenCode =
    BOOKING_FORBIDDEN[booking_type] ?? 'conditional_presence';
  const forbidden = (field: string): RuleProblem => ({
    code: forbiddenCode,
    field,
    message: t('booking.forbiddenFor', { field, type: booking_type }),
  });

  const duration_min = cell(row, 'prior_notice_duration_min');
  const duration_max = cell(row, 'prior_notice_duration_max');
  const last_day = cell(row, 'prior_notice_last_day');
  const last_time = cell(row, 'prior_notice_last_time');
  const start_day = cell(row, 'prior_notice_start_day');
  const start_time = cell(row, 'prior_notice_start_time');
  const service_id = cell(row, 'prior_notice_service_id');

  if (booking_type === '1') {
    if (duration_min === '') {
      return {
        code: 'missing_prior_notice_duration_min',
        field: 'prior_notice_duration_min',
        message: t('booking.requiredFor', {
          field: 'prior_notice_duration_min',
          type: '1',
        }),
      };
    }
  } else if (duration_min !== '') {
    return forbidden('prior_notice_duration_min');
  }

  if (duration_max !== '' && booking_type !== '1') {
    return forbidden('prior_notice_duration_max');
  }

  if (booking_type === '2') {
    if (last_day === '') {
      return {
        code: 'missing_prior_notice_last_day',
        field: 'prior_notice_last_day',
        message: t('booking.requiredFor', {
          field: 'prior_notice_last_day',
          type: '2',
        }),
      };
    }
  } else if (last_day !== '') {
    return forbidden('prior_notice_last_day');
  }

  if ((last_day === '') !== (last_time === '')) {
    // A last_time alone is only reachable for a type that forbids last_day.
    return {
      code: last_time === '' ? 'missing_prior_notice_last_time' : forbiddenCode,
      field: 'prior_notice_last_time',
      message: t('rule.bothOrNeither', {
        a: 'prior_notice_last_day',
        b: 'prior_notice_last_time',
      }),
    };
  }

  if (start_day !== '') {
    if (booking_type === '0') {
      return forbidden('prior_notice_start_day');
    }
    if (booking_type === '1' && duration_max !== '') {
      return {
        code: 'forbidden_prior_notice_start_day',
        field: 'prior_notice_start_day',
        message: t('booking.startDayMax'),
      };
    }
  }

  if ((start_day === '') !== (start_time === '')) {
    return {
      code:
        start_time === ''
          ? 'missing_prior_notice_start_time'
          : 'forbidden_prior_notice_start_time',
      field: 'prior_notice_start_time',
      message: t('rule.bothOrNeither', {
        a: 'prior_notice_start_day',
        b: 'prior_notice_start_time',
      }),
    };
  }

  if (service_id !== '' && booking_type !== '2') {
    return {
      code: forbiddenCode,
      field: 'prior_notice_service_id',
      message: t('booking.serviceOnly2', { type: booking_type }),
    };
  }

  return null;
}

/** The first violation as a message, or null. The commit gate's form. */
export function validateBookingRuleRow(
  row: Record<string, unknown>
): string | null {
  return bookingRuleProblem(row)?.message ?? null;
}

/**
 * `location_group_id` shares one ID namespace with `stops.stop_id` and
 * locations.geojson `id`, so a collision across the three files is an error
 * even though each file is internally unique.
 *
 * `taken` is every id already claimed by the other two files.
 */
export function validateLocationGroupId(
  location_group_id: string,
  taken: Map<string, string>
): string | null {
  const owner = taken.get(location_group_id);
  if (!owner) {
    return null;
  }
  return t('ids.groupTaken', { id: location_group_id, owner });
}

function integer(value: string): number | null {
  return /^-?\d+$/.test(value) ? Number(value) : null;
}

/**
 * prior_notice_duration_max must not be less than prior_notice_duration_min.
 * Ported from the validator's BookingRulesEntityValidator.
 */
export function priorNoticeDurationProblem(
  row: Record<string, unknown>
): RuleProblem | null {
  const min = integer(cell(row, 'prior_notice_duration_min'));
  const max = integer(cell(row, 'prior_notice_duration_max'));
  if (min !== null && max !== null && max < min) {
    return {
      code: 'invalid_prior_notice_duration_min',
      field: 'prior_notice_duration_min',
      message: t('booking.durationOrder'),
    };
  }
  return null;
}

/**
 * prior_notice_last_day must not be greater than prior_notice_start_day.
 * Ported from the validator's BookingRulesEntityValidator.
 */
export function priorNoticeDayRangeProblem(
  row: Record<string, unknown>
): RuleProblem | null {
  const last = integer(cell(row, 'prior_notice_last_day'));
  const start = integer(cell(row, 'prior_notice_start_day'));
  if (last !== null && start !== null && last > start) {
    return {
      code: 'prior_notice_last_day_after_start_day',
      field: 'prior_notice_last_day',
      message: t('booking.lastDayAfterStart'),
    };
  }
  return null;
}

/** A locations.geojson problem, on the member it names. */
export interface GeoJsonProblem extends RuleProblem {
  level: 'error' | 'info';
  value: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unknownMembers(
  object: Record<string, unknown>,
  known: string[],
  prefix: string
): GeoJsonProblem[] {
  return Object.keys(object)
    .filter((key) => !known.includes(key))
    .map((key) => ({
      level: 'info',
      code: 'geo_json_unknown_element',
      field: `${prefix}${key}`,
      value: '',
      message: t('geoRule.unknownElement', { element: `${prefix}${key}` }),
    }));
}

function missingElement(field: string): GeoJsonProblem {
  return {
    level: 'error',
    code: 'missing_required_element',
    field,
    value: '',
    message: t('geoRule.missingElement', { element: field }),
  };
}

/**
 * The top level of locations.geojson: a FeatureCollection with only `type`
 * and `features`. Ported from the validator's GeoJsonFileLoader. A root that
 * is not an object is malformed_json's.
 */
export function geoJsonRootProblems(root: unknown): GeoJsonProblem[] {
  if (!isObject(root)) {
    return [];
  }
  const out: GeoJsonProblem[] = [];
  if (!('type' in root)) {
    out.push(missingElement('type'));
  } else if (root.type !== 'FeatureCollection') {
    out.push({
      level: 'error',
      code: 'unsupported_geo_json_type',
      field: 'type',
      value: String(root.type),
      message: t('geoRule.rootType', { type: String(root.type) }),
    });
  }
  out.push(...unknownMembers(root, ['type', 'features'], ''));
  return out;
}

/**
 * One locations.geojson feature: its required members, its type, a valid
 * Polygon or MultiPolygon geometry, and members the spec does not define.
 * Ported from the validator's GeoJsonFileLoader and GeoJsonGeometryValidator.
 * A geometry type other than Polygon or MultiPolygon is
 * unsupported_geometry_type's.
 */
export function zoneFeatureProblems(feature: unknown): GeoJsonProblem[] {
  if (!isObject(feature)) {
    return [];
  }
  const out: GeoJsonProblem[] = [];
  if (String(feature.id ?? '').trim() === '') {
    out.push(missingElement('id'));
  }
  if (!('type' in feature)) {
    out.push(missingElement('type'));
  } else if (feature.type !== 'Feature') {
    out.push({
      level: 'error',
      code: 'unsupported_feature_type',
      field: 'type',
      value: String(feature.type),
      message: t('geoRule.featureType', { type: String(feature.type) }),
    });
  }
  if (!('properties' in feature)) {
    out.push(missingElement('properties'));
  }
  const geometry = feature.geometry;
  if (!isObject(geometry)) {
    out.push(missingElement('geometry'));
  } else if (!('type' in geometry)) {
    out.push(missingElement('geometry.type'));
  } else if (!('coordinates' in geometry)) {
    out.push(missingElement('geometry.coordinates'));
  } else if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') {
    const parsed = zoneArea(geometry);
    if ('error' in parsed) {
      out.push({
        level: 'error',
        code: 'invalid_geometry',
        field: 'geometry',
        value: String(geometry.type),
        message: t('geoRule.invalidGeometry', {
          type: String(geometry.type),
          reason: parsed.error,
        }),
      });
    }
  }
  out.push(
    ...unknownMembers(feature, ['id', 'type', 'properties', 'geometry'], '')
  );
  if (isObject(geometry)) {
    out.push(...unknownMembers(geometry, ['type', 'coordinates'], 'geometry.'));
  }
  return out;
}

/**
 * A routes.txt continuous_pickup or continuous_drop_off that allows
 * continuous stopping (0, 2 or 3), which no trip with a pickup/drop-off
 * window may have; null when both are 1 or empty. Ported from the
 * validator's ContinuousPickupDropOffValidator.
 */
export function routeContinuousField(
  route: Record<string, unknown>
): string | null {
  for (const field of ['continuous_pickup', 'continuous_drop_off']) {
    const value = cell(route, field);
    if (value === '0' || value === '2' || value === '3') {
      return field;
    }
  }
  return null;
}

/** What the per-trip flex rules read beyond the trip's own stop_times. */
export interface FlexTripContext {
  /** Whether the feed has booking_rules.txt. */
  hasBookingRules: boolean;
  /** Whether two locations.geojson zones overlap; false when either is missing or invalid. */
  zonesOverlap: (a: string, b: string) => boolean;
}

/** A problem of one stop_times row of a trip, by its index in the trip. */
export interface FlexRowProblem extends RuleProblem {
  index: number;
  level: 'error' | 'warning';
}

/** pickup_type / drop_off_type with empty as 0, or null outside the enum. */
function stopType(row: Record<string, unknown>, field: string): string | null {
  const value = cell(row, field) || '0';
  return /^[0-3]$/.test(value) ? value : null;
}

/** Window bounds in seconds, or null when either is empty or unreadable. */
function windowSeconds(
  row: Record<string, unknown>
): { start: number; end: number } | null {
  const start = cell(row, 'start_pickup_drop_off_window');
  const end = cell(row, 'end_pickup_drop_off_window');
  if (start === '' || end === '') {
    return null;
  }
  const startSecs = TimeFormatter.timeToSeconds(start);
  const endSecs = TimeFormatter.timeToSeconds(end);
  return startSecs === null || endSecs === null
    ? null
    : { start: startSecs, end: endSecs };
}

/**
 * The rules that read a whole trip's stop_times: a lone pickup-and-drop-off
 * record, two overlapping zones served in overlapping windows with the same
 * pickup_type or drop_off_type, and a missing booking rule. Ported from the
 * validator's StopTimesRecordValidator, OverlappingPickupDropOffZoneValidator
 * and PickupBookingRuleIdValidator. Errors come first, then warnings.
 */
export function flexTripProblems(
  rows: Record<string, unknown>[],
  ctx: FlexTripContext
): FlexRowProblem[] {
  const out: FlexRowProblem[] = [];

  if (
    rows.length === 1 &&
    windowSeconds(rows[0]) !== null &&
    cell(rows[0], 'pickup_type') === '2' &&
    cell(rows[0], 'drop_off_type') === '2'
  ) {
    const field =
      cell(rows[0], 'location_group_id') !== ''
        ? 'location_group_id'
        : 'location_id';
    out.push({
      index: 0,
      level: 'error',
      code: 'missing_stop_times_record',
      field,
      message: t('flexRule.missingRecord', { field }),
    });
  }

  const windows = rows.map(windowSeconds);
  for (let j = 1; j < rows.length; j++) {
    for (let i = 0; i < j; i++) {
      const a = rows[i];
      const b = rows[j];
      const pickupA = stopType(a, 'pickup_type');
      const pickupB = stopType(b, 'pickup_type');
      const dropA = stopType(a, 'drop_off_type');
      const dropB = stopType(b, 'drop_off_type');
      if (!pickupA || !pickupB || !dropA || !dropB) {
        continue;
      }
      if (pickupA !== pickupB && dropA !== dropB) {
        continue;
      }
      const locationA = cell(a, 'location_id');
      const locationB = cell(b, 'location_id');
      if (locationA === '' || locationB === '' || locationA === locationB) {
        continue;
      }
      const wa = windows[i];
      const wb = windows[j];
      if (!wa || !wb || wa.start >= wb.end || wb.start >= wa.end) {
        continue;
      }
      if (ctx.zonesOverlap(locationA, locationB)) {
        out.push({
          index: j,
          level: 'error',
          code: 'overlapping_zone_and_pickup_drop_off_window',
          field: 'location_id',
          message: t('flexRule.zoneOverlap', {
            other: locationA,
            seq: cell(a, 'stop_sequence'),
          }),
        });
      }
    }
  }

  if (ctx.hasBookingRules) {
    rows.forEach((row, index) => {
      for (const [typeField, windowField, ruleField] of [
        [
          'pickup_type',
          'start_pickup_drop_off_window',
          'pickup_booking_rule_id',
        ],
        [
          'drop_off_type',
          'end_pickup_drop_off_window',
          'drop_off_booking_rule_id',
        ],
      ] as const) {
        if (
          cell(row, typeField) === '2' &&
          cell(row, windowField) !== '' &&
          cell(row, ruleField) === ''
        ) {
          out.push({
            index,
            level: 'warning',
            code: 'missing_pickup_drop_off_booking_rule_id',
            field: ruleField,
            message: t('flexRule.bookingRuleMissing', {
              field: ruleField,
              typeField,
            }),
          });
        }
      }
    });
  }
  return out;
}
