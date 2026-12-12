// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// The transfer_count, fare media and timeframe overlap rules are ported to
// TypeScript from the MobilityData GTFS validator, with changes.

import { t } from '../i18n/messages';
import type { RuleProblem } from './issue-codes';

/**
 * The conditional-presence rules that span two fields of one row.
 *
 * Shared by the fares modal's per-row validation and by the feed validator, so
 * an edit made in the app and a row that arrived in an imported feed are judged
 * by the same rule.
 */

function cell(row: Record<string, unknown>, field: string): string {
  return String(row[field] ?? '').trim();
}

/** Seconds since midnight, or null when the value is not a wall-clock time. */
function localTimeSeconds(value: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(value);
  if (!match) {
    return null;
  }
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

const DAY_SECONDS = 24 * 60 * 60;

export function timeframeProblem(
  row: Record<string, unknown>
): RuleProblem | null {
  const start = cell(row, 'start_time');
  const end = cell(row, 'end_time');
  if ((start === '') !== (end === '')) {
    return {
      code: 'timeframe_only_start_or_end_time_specified',
      field: start === '' ? 'start_time' : 'end_time',
      message: t('rule.bothOrNeither', { a: 'start_time', b: 'end_time' }),
    };
  }
  for (const [field, value] of [
    ['start_time', start],
    ['end_time', end],
  ]) {
    if (value === '') {
      continue;
    }
    const seconds = localTimeSeconds(value);
    if (seconds === null) {
      return {
        code: 'invalid_time',
        field,
        message: t('rule.wallClock', { field }),
      };
    }
    if (seconds > DAY_SECONDS) {
      return {
        code: 'timeframe_start_or_end_time_greater_than_twenty_four_hours',
        field,
        message: t('rule.notAfter24', { field }),
      };
    }
  }
  return null;
}

export function validateTimeframeRow(
  row: Record<string, unknown>
): string | null {
  return timeframeProblem(row)?.message ?? null;
}

export function fareLegJoinRuleProblem(
  row: Record<string, unknown>
): RuleProblem | null {
  const from = cell(row, 'from_stop_id');
  const to = cell(row, 'to_stop_id');
  if ((from === '') !== (to === '')) {
    return {
      code: 'conditional_presence',
      field: from === '' ? 'from_stop_id' : 'to_stop_id',
      message: t('rule.bothOrNeither', { a: 'from_stop_id', b: 'to_stop_id' }),
    };
  }
  return null;
}

export function validateFareLegJoinRuleRow(
  row: Record<string, unknown>
): string | null {
  return fareLegJoinRuleProblem(row)?.message ?? null;
}

export function fareTransferRuleProblem(
  row: Record<string, unknown>
): RuleProblem | null {
  const limit = cell(row, 'duration_limit');
  const type = cell(row, 'duration_limit_type');
  if ((limit === '') !== (type === '')) {
    return {
      code:
        type === ''
          ? 'fare_transfer_rule_duration_limit_without_type'
          : 'fare_transfer_rule_duration_limit_type_without_duration_limit',
      field: type === '' ? 'duration_limit_type' : 'duration_limit',
      message: t('rule.bothOrNeither', {
        a: 'duration_limit',
        b: 'duration_limit_type',
      }),
    };
  }
  return null;
}

/**
 * transfer_count is required when from_leg_group_id equals to_leg_group_id,
 * forbidden otherwise, and must be -1 or at least 1. Ported from the
 * validator's FareTransferRuleTransferCountValidator. A non-integer value is
 * left to the field checks.
 */
export function fareTransferCountProblem(
  row: Record<string, unknown>
): RuleProblem | null {
  const from = cell(row, 'from_leg_group_id');
  const to = cell(row, 'to_leg_group_id');
  const count = cell(row, 'transfer_count');
  const field = 'transfer_count';
  if (from !== '' && from === to) {
    if (count === '') {
      return {
        code: 'fare_transfer_rule_without_transfer_count',
        field,
        message: t('fareRule.transferCountRequired'),
      };
    }
    const value = Number(count);
    if (Number.isInteger(value) && (value < -1 || value === 0)) {
      return {
        code: 'fare_transfer_rule_invalid_transfer_count',
        field,
        message: t('fareRule.transferCountInvalid', { value: count }),
      };
    }
    return null;
  }
  if (count !== '') {
    return {
      code: 'fare_transfer_rule_with_forbidden_transfer_count',
      field,
      message: t('fareRule.transferCountForbidden'),
    };
  }
  return null;
}

/**
 * fare_media rows with the same fare_media_name and fare_media_type as an
 * earlier row, each paired with the index of that first row. Ported from the
 * validator's DuplicateFareMediaValidator.
 */
export function duplicateFareMedia(
  rows: Record<string, unknown>[]
): { index: number; first: number }[] {
  const firstByKey = new Map<string, number>();
  const out: { index: number; first: number }[] = [];
  rows.forEach((row, index) => {
    const key = `${cell(row, 'fare_media_name')}\u0000${cell(row, 'fare_media_type')}`;
    const first = firstByKey.get(key);
    if (first === undefined) {
      firstByKey.set(key, index);
    } else {
      out.push({ index, first });
    }
  });
  return out;
}

/**
 * timeframes rows whose interval starts before the end of the previous one
 * with the same timeframe_group_id and service_id, each paired with the index
 * of that previous row. Empty times count as 00:00:00, as in the validator's
 * TimeframeOverlapValidator; rows with an unreadable time are skipped.
 */
export function timeframeOverlaps(
  rows: Record<string, unknown>[]
): { index: number; previous: number }[] {
  const groups = new Map<
    string,
    { index: number; start: number; end: number }[]
  >();
  rows.forEach((row, index) => {
    const start = cell(row, 'start_time');
    const end = cell(row, 'end_time');
    const startSecs = start === '' ? 0 : localTimeSeconds(start);
    const endSecs = end === '' ? 0 : localTimeSeconds(end);
    if (startSecs === null || endSecs === null) {
      return;
    }
    const key = `${cell(row, 'timeframe_group_id')}\u0000${cell(row, 'service_id')}`;
    const group = groups.get(key) ?? [];
    group.push({ index, start: startSecs, end: endSecs });
    groups.set(key, group);
  });
  const out: { index: number; previous: number }[] = [];
  for (const group of groups.values()) {
    group.sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 1; i < group.length; i++) {
      if (group[i].start < group[i - 1].end) {
        out.push({ index: group[i].index, previous: group[i - 1].index });
      }
    }
  }
  return out;
}

export function validateFareTransferRuleRow(
  row: Record<string, unknown>
): string | null {
  return fareTransferRuleProblem(row)?.message ?? null;
}

/**
 * `from_stop_id` / `to_stop_id` are only optional for the linked-trip transfer
 * types, which identify the connection by trip instead.
 */
export function transferProblem(
  row: Record<string, unknown>
): RuleProblem | null {
  const transferType = cell(row, 'transfer_type');
  const linkedTrips = transferType === '4' || transferType === '5';
  if (linkedTrips) {
    for (const field of ['from_trip_id', 'to_trip_id']) {
      if (cell(row, field) === '') {
        return {
          code: 'conditional_presence',
          field,
          message: t('rule.requiredWhen', {
            field,
            condition: t('cond.transferType', { type: transferType }),
          }),
        };
      }
    }
    return null;
  }
  for (const field of ['from_stop_id', 'to_stop_id']) {
    if (cell(row, field) === '') {
      return {
        code: 'conditional_presence',
        field,
        message: t('rule.requiredWhen', {
          field,
          condition: t('cond.transferTypeStops'),
        }),
      };
    }
  }
  return null;
}

export function validateTransferRow(
  row: Record<string, unknown>
): string | null {
  return transferProblem(row)?.message ?? null;
}
