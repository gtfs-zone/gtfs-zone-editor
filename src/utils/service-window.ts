/**
 * The service window: the earliest and latest date any service may run, from
 * calendar ranges (rows that run on at least one weekday) and calendar_dates
 * additions (exception_type 1). Removals never widen it. Dates that are not
 * GTFS dates are skipped. GTFS dates compare as strings.
 */

import { parseGtfsDate } from './gtfs-date';

type Row = Record<string, string | undefined>;

export interface ServiceWindow {
  start?: string;
  end?: string;
}

const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

function widen(window: ServiceWindow, start: string, end: string): void {
  if (window.start === undefined || start < window.start) {
    window.start = start;
  }
  if (window.end === undefined || end > window.end) {
    window.end = end;
  }
}

/** Widens `window` by one calendar or calendar_dates row. */
export function widenServiceWindow(
  window: ServiceWindow,
  table: 'calendar' | 'calendar_dates',
  row: Row
): void {
  if (table === 'calendar_dates') {
    const date = (row.date ?? '').trim();
    if ((row.exception_type ?? '').trim() === '1' && parseGtfsDate(date)) {
      widen(window, date, date);
    }
    return;
  }
  const start = (row.start_date ?? '').trim();
  const end = (row.end_date ?? '').trim();
  if (
    parseGtfsDate(start) &&
    parseGtfsDate(end) &&
    start <= end &&
    WEEKDAYS.some((day) => (row[day] ?? '').trim() === '1')
  ) {
    widen(window, start, end);
  }
}

/** The window over whole tables. */
export function serviceWindow(
  calendar: Iterable<Row>,
  calendarDates: Iterable<Row>
): ServiceWindow {
  const window: ServiceWindow = {};
  for (const row of calendar) {
    widenServiceWindow(window, 'calendar', row);
  }
  for (const row of calendarDates) {
    widenServiceWindow(window, 'calendar_dates', row);
  }
  return window;
}
