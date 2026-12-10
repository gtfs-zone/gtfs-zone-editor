// SPDX-FileCopyrightText: 2021 Jarvus Innovations LLC
// SPDX-FileCopyrightText: 2021-2026 MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The rules on when services run and how the feed's dates frame them: a
 * service runs on some weekday, has not ended, has no long pause and does
 * not reach years ahead; feed_info's dates are neither about to expire,
 * nor in the future, nor far beyond the services; and some service runs by
 * today. Dates relative to today take `today` as a `YYYYMMDD` argument.
 * Ported from the MobilityData validator's
 * ServiceHasNoActiveDayOfTheWeekValidator, ExpiredCalendarValidator,
 * FeedExpirationDateValidator, FeedValidTodayValidator,
 * FeedServiceWindowValidator and ServiceSpreadValidator, over the active
 * days ServiceIntervalCache builds.
 */

import { t } from '../i18n/messages';
import { parseGtfsDate, toGtfsDate } from './gtfs-date';
import type { RuleProblem } from './issue-codes';

type Row = Record<string, string | undefined>;

const DAY_MS = 86_400_000;

const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

/** A gap longer than this many days is a big gap in service. */
export const MAX_GAP_DAYS = 13;
/** A service running more than this many days ahead extends far. */
export const MAX_FUTURE_DAYS = 2 * 365;
/** Days feed_info may reach past the services before it is flagged. */
export const FEED_WINDOW_SLACK_DAYS = 14;

function cell(row: Row, field: string): string {
  return (row[field] ?? '').trim();
}

/** Days since 1970-01-01 of a `YYYYMMDD` date; null when not a real date. */
export function dayNumber(date: string): number | null {
  const trimmed = date.trim();
  const parsed = parseGtfsDate(trimmed);
  if (!parsed || toGtfsDate(parsed) !== trimmed) {
    return null;
  }
  return Math.round(parsed.getTime() / DAY_MS);
}

/** The `YYYYMMDD` date of a day number. */
export function dayDate(day: number): string {
  return toGtfsDate(new Date(day * DAY_MS));
}

/** Monday 0 to Sunday 6; day 0 (1970-01-01) was a Thursday. */
function weekdayIndex(day: number): number {
  return (((day + 3) % 7) + 7) % 7;
}

/** An inclusive run of active days. */
export type DayRun = [number, number];

/** Sorted, with overlapping and adjacent runs merged. */
function normalize(runs: DayRun[]): DayRun[] {
  const sorted = [...runs].sort((a, b) => a[0] - b[0]);
  const out: DayRun[] = [];
  for (const [start, end] of sorted) {
    const last = out[out.length - 1];
    if (last && start <= last[1] + 1) {
      last[1] = Math.max(last[1], end);
    } else {
      out.push([start, end]);
    }
  }
  return out;
}

/** `runs` without the days in `removed` (sorted, unique). */
function subtract(runs: DayRun[], removed: number[]): DayRun[] {
  const out: DayRun[] = [];
  let i = 0;
  for (const [runStart, runEnd] of runs) {
    let start = runStart;
    while (i < removed.length && removed[i] < runStart) {
      i++;
    }
    while (i < removed.length && removed[i] <= runEnd) {
      const day = removed[i++];
      if (day > start) {
        out.push([start, day - 1]);
      }
      start = day + 1;
    }
    if (start <= runEnd) {
      out.push([start, runEnd]);
    }
  }
  return out;
}

/** The runs of days a calendar.txt row's weekdays select. */
function patternRuns(start: number, end: number, days: boolean[]): DayRun[] {
  if (days.every(Boolean)) {
    return [[start, end]];
  }
  const out: DayRun[] = [];
  let runStart: number | null = null;
  for (let day = start; day <= end; day++) {
    if (days[weekdayIndex(day)]) {
      runStart ??= day;
    } else if (runStart !== null) {
      out.push([runStart, day - 1]);
      runStart = null;
    }
  }
  if (runStart !== null) {
    out.push([runStart, end]);
  }
  return out;
}

/**
 * The days each service runs, as sorted runs: calendar.txt's weekdays
 * between start_date and end_date, then calendar_dates.txt in file order,
 * the last row for a date deciding it. A calendar row whose dates are not
 * dates or run backwards adds nothing; that is the format checks' to report.
 *
 * @param calendar - calendar.txt rows
 * @param calendarDates - calendar_dates.txt rows, in file order
 */
export function serviceRuns(
  calendar: Row[],
  calendarDates: Row[]
): Map<string, DayRun[]> {
  const runs = new Map<string, DayRun[]>();
  for (const row of calendar) {
    const start = dayNumber(cell(row, 'start_date'));
    const end = dayNumber(cell(row, 'end_date'));
    if (start === null || end === null || start > end) {
      continue;
    }
    const days = WEEKDAYS.map((day) => cell(row, day) === '1');
    const id = cell(row, 'service_id');
    runs.set(id, [
      ...(runs.get(id) ?? []),
      ...(days.some(Boolean) ? patternRuns(start, end, days) : []),
    ]);
  }
  const overrides = new Map<string, Map<number, boolean>>();
  for (const row of calendarDates) {
    const day = dayNumber(cell(row, 'date'));
    const type = cell(row, 'exception_type');
    if (day === null || (type !== '1' && type !== '2')) {
      continue;
    }
    const id = cell(row, 'service_id');
    const dates = overrides.get(id) ?? new Map<number, boolean>();
    dates.set(day, type === '1');
    overrides.set(id, dates);
  }
  const out = new Map<string, DayRun[]>();
  for (const id of new Set([...runs.keys(), ...overrides.keys()])) {
    const dates = overrides.get(id) ?? new Map<number, boolean>();
    const removed = [...dates]
      .filter(([, added]) => !added)
      .map(([day]) => day)
      .sort((a, b) => a - b);
    const added = [...dates]
      .filter(([, isAdded]) => isAdded)
      .map(([day]): DayRun => [day, day]);
    out.set(
      id,
      normalize([...subtract(normalize(runs.get(id) ?? []), removed), ...added])
    );
  }
  return out;
}

/** A calendar.txt row with every weekday 0. */
export function noActiveDayProblem(row: Row): RuleProblem | null {
  if (
    cell(row, 'service_id') === '' ||
    WEEKDAYS.some((day) => cell(row, day) !== '0')
  ) {
    return null;
  }
  return {
    code: 'service_has_no_active_day_of_the_week',
    field: 'service_id',
    message: t('calendarRule.noActiveDay'),
  };
}

/** A service whose last day is before today. */
export interface ExpiredService {
  serviceId: string;
  lastDate: string;
  /** False for a service only calendar_dates.txt defines. */
  inCalendar: boolean;
}

/**
 * Services whose last day is before `today`. A service only
 * calendar_dates.txt defines counts only when calendar.txt has no rows and
 * every service has ended.
 *
 * @param runs - `serviceRuns`
 * @param calendarIds - service_ids of calendar.txt rows
 * @param today - `YYYYMMDD`
 */
export function expiredServices(
  runs: ReadonlyMap<string, DayRun[]>,
  calendarIds: ReadonlySet<string>,
  today: string
): ExpiredService[] {
  const todayDay = dayNumber(today);
  if (todayDay === null) {
    throw new Error(`[CalendarRules] bad today ${today}`);
  }
  const expired: ExpiredService[] = [];
  let allExpired = true;
  for (const [serviceId, serviceRuns] of runs) {
    const last = serviceRuns[serviceRuns.length - 1];
    if (!last) {
      continue;
    }
    if (last[1] < todayDay) {
      expired.push({
        serviceId,
        lastDate: dayDate(last[1]),
        inCalendar: calendarIds.has(serviceId),
      });
    } else {
      allExpired = false;
    }
  }
  return expired.filter(
    (service) => service.inCalendar || (calendarIds.size === 0 && allExpired)
  );
}

/** The message for an expired service. */
export function expiredProblem(
  service: ExpiredService,
  field: string
): RuleProblem {
  return {
    code: 'expired_calendar',
    field,
    message: t('calendarRule.expired', { date: service.lastDate }),
  };
}

/**
 * A feed_info.txt row whose feed_end_date comes before today + 7 days, or
 * else before today + 30 days.
 *
 * @param today - `YYYYMMDD`
 */
export function feedExpirationProblem(
  feedInfo: Row,
  today: string
): RuleProblem | null {
  const end = dayNumber(cell(feedInfo, 'feed_end_date'));
  const todayDay = dayNumber(today);
  if (end === null || todayDay === null) {
    return null;
  }
  for (const [days, code] of [
    [7, 'feed_expiration_date7_days'],
    [30, 'feed_expiration_date30_days'],
  ] as const) {
    if (end < todayDay + days) {
      return {
        code,
        field: 'feed_end_date',
        message: t('calendarRule.feedExpiration', {
          date: cell(feedInfo, 'feed_end_date'),
          days,
          suggested: dayDate(todayDay + days),
        }),
      };
    }
  }
  return null;
}

/**
 * The feed_info.txt row with the earliest feed_start_date, when that date
 * is after `today`.
 *
 * @param feedInfos - feed_info.txt rows
 * @param today - `YYYYMMDD`
 * @returns the row's index and its problem, or null
 */
export function futureFeedProblem(
  feedInfos: Row[],
  today: string
): { index: number; problem: RuleProblem } | null {
  let earliest: { index: number; day: number } | null = null;
  for (let index = 0; index < feedInfos.length; index++) {
    const day = dayNumber(cell(feedInfos[index], 'feed_start_date'));
    if (day !== null && (earliest === null || day < earliest.day)) {
      earliest = { index, day };
    }
  }
  const todayDay = dayNumber(today);
  if (!earliest || todayDay === null || earliest.day <= todayDay) {
    return null;
  }
  return {
    index: earliest.index,
    problem: {
      code: 'future_feed',
      field: 'feed_start_date',
      message: t('calendarRule.futureFeed', {
        date: dayDate(earliest.day),
        today,
      }),
    },
  };
}

/** The first and last day any service that trips use runs. */
export interface TotalWindow {
  start: number;
  end: number;
  /** The service that runs first. */
  firstService: string;
}

/**
 * The window from the first to the last day of the services trips.txt
 * names; null when none runs on any day.
 *
 * @param runs - `serviceRuns`
 * @param tripServiceIds - service_ids trips.txt names
 */
export function totalServiceWindow(
  runs: ReadonlyMap<string, DayRun[]>,
  tripServiceIds: Iterable<string>
): TotalWindow | null {
  let out: TotalWindow | null = null;
  for (const serviceId of tripServiceIds) {
    const serviceRuns = runs.get(serviceId);
    if (!serviceRuns || serviceRuns.length === 0) {
      continue;
    }
    const start = serviceRuns[0][0];
    const end = serviceRuns[serviceRuns.length - 1][1];
    if (!out) {
      out = { start, end, firstService: serviceId };
      continue;
    }
    if (start < out.start) {
      out.start = start;
      out.firstService = serviceId;
    }
    out.end = Math.max(out.end, end);
  }
  return out;
}

/**
 * Every service starts after `today`: reported on the service that runs
 * first.
 *
 * @param today - `YYYYMMDD`
 */
export function futureCalendarProblem(
  window: TotalWindow | null,
  field: string,
  today: string
): RuleProblem | null {
  const todayDay = dayNumber(today);
  if (!window || todayDay === null || window.start <= todayDay) {
    return null;
  }
  return {
    code: 'future_calendar',
    field,
    message: t('calendarRule.futureCalendar', {
      date: dayDate(window.start),
      today,
    }),
  };
}

/**
 * feed_info.txt's first row starts more than `FEED_WINDOW_SLACK_DAYS` before
 * the services trips use, or ends that long after them. Needs both
 * feed_start_date and feed_end_date.
 */
export function feedBeyondWindowProblem(
  feedInfo: Row,
  window: TotalWindow | null
): RuleProblem | null {
  const start = dayNumber(cell(feedInfo, 'feed_start_date'));
  const end = dayNumber(cell(feedInfo, 'feed_end_date'));
  if (!window || start === null || end === null) {
    return null;
  }
  const early = start < window.start - FEED_WINDOW_SLACK_DAYS;
  const late = end > window.end + FEED_WINDOW_SLACK_DAYS;
  if (!early && !late) {
    return null;
  }
  return {
    code: 'feed_valid_beyond_total_service_window',
    field: early ? 'feed_start_date' : 'feed_end_date',
    message: t('calendarRule.feedBeyondWindow', {
      feedStart: dayDate(start),
      feedEnd: dayDate(end),
      start: dayDate(window.start),
      end: dayDate(window.end),
      days: FEED_WINDOW_SLACK_DAYS,
    }),
  };
}

/**
 * Pauses of more than `MAX_GAP_DAYS` in one service's runs, in one problem
 * that lists each: the last day before it and the first day after.
 */
export function bigGapProblem(runs: DayRun[]): RuleProblem | null {
  const gaps: string[] = [];
  for (let i = 1; i < runs.length; i++) {
    const days = runs[i][0] - runs[i - 1][1] - 1;
    if (days > MAX_GAP_DAYS) {
      gaps.push(
        t('calendarRule.gap', {
          from: dayDate(runs[i - 1][1]),
          to: dayDate(runs[i][0]),
          days,
        })
      );
    }
  }
  if (gaps.length === 0) {
    return null;
  }
  return {
    code: 'big_gap_in_service',
    field: 'service_id',
    message: t('calendarRule.bigGap', { gaps: gaps.join('; ') }),
  };
}

/**
 * A service whose last day is more than `MAX_FUTURE_DAYS` after `today`.
 *
 * @param today - `YYYYMMDD`
 */
export function extendsFarProblem(
  runs: DayRun[],
  today: string
): RuleProblem | null {
  const last = runs[runs.length - 1];
  const todayDay = dayNumber(today);
  if (!last || todayDay === null || last[1] - todayDay <= MAX_FUTURE_DAYS) {
    return null;
  }
  return {
    code: 'service_extends_far_in_the_future',
    field: 'end_date',
    message: t('calendarRule.extendsFar', {
      date: dayDate(last[1]),
      days: MAX_FUTURE_DAYS,
    }),
  };
}
