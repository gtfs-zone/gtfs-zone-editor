/**
 * calendar_dates rows that only repeat their service's calendar row: an
 * addition (exception_type 1) on a date the calendar already runs, or a
 * removal (exception_type 2) on a date it does not run. Deleting them leaves
 * the dates the service runs unchanged.
 */

import { parseGtfsDate } from './gtfs-date';

type Row = Record<string, string | undefined>;

/** Calendar day columns by `Date.getUTCDay()`. */
const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

/**
 * Whether the calendar row alone runs on `date`, or undefined when the row's
 * range or `date` is not a GTFS date. GTFS dates compare as strings.
 */
export function calendarRunsOn(
  calendar: Row,
  date: string
): boolean | undefined {
  const start = (calendar.start_date ?? '').trim();
  const end = (calendar.end_date ?? '').trim();
  const day = parseGtfsDate(date);
  if (!day || !parseGtfsDate(start) || !parseGtfsDate(end)) {
    return undefined;
  }
  if (date < start || date > end) {
    return false;
  }
  return (calendar[WEEKDAYS[day.getUTCDay()]] ?? '').trim() === '1';
}

/** Whether a calendar_dates row repeats what `calendar` already says. */
export function isRedundantException(calendar: Row, exception: Row): boolean {
  const runs = calendarRunsOn(calendar, (exception.date ?? '').trim());
  if (runs === undefined) {
    return false;
  }
  const type = (exception.exception_type ?? '').trim();
  return (type === '1' && runs) || (type === '2' && !runs);
}
