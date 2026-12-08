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
