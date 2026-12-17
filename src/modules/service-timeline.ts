/**
 * Shared services timeline: one row per service, one column per week, shaded
 * where the service runs, with exception ticks on individual days.
 *
 * Extracted from `calendar-modal.ts` so the home, route and stop pages can
 * render the same view. The modal remains a caller like any other.
 */

import type { EditorFeed } from '../feed/editor-feed';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { formatDaysOfWeek } from '../utils/entity-references';
import {
  formatGtfsDateRange,
  formatGtfsDateWithWeekday,
  parseGtfsDate,
  toGtfsDate as formatGTFS,
  todayGtfsDate,
} from '../utils/gtfs-date';
import {
  renderPencilIcon,
  renderTriangleIcon,
} from 'gtfs-zone-web-common/ui/modal-utils';
import { t } from '../i18n/messages';
import { formatDate, weekdayName } from 'gtfs-zone-web-common/i18n/fmt';
import type { DiffEntity, DiffKind } from '../feed/feed-diff';
import { diffRowKey, matchDiffKeys } from '../utils/diff-table';
import { diffDot } from '../utils/diff-field';
import { diffEntries, entityDiff, loadDiff, pageDiffOn } from './page-diff';

export interface ServiceData {
  calendar: Record<string, unknown> | null;
  exceptions: Record<string, unknown>[];
  color: string;
  label: string;
  /** How the service differs from the reference, in diff mode. */
  diff?: ServiceDiff;
}

/** A live service that differs from the reference (ADR 0001). */
export interface ServiceDiff {
  kind: Exclude<DiffKind, 'removed'>;
  formatting: boolean;
  renamedFrom?: string;
  /** Days live runs on and the reference does not, sorted. */
  runs: string[];
  /** Days the reference runs on and live does not, sorted. */
  stopped: string[];
}

export type ServiceDataMap = Map<string, ServiceData>;

/** Per-row button that opens the service itself rather than the timetable. */
const SERVICE_EDIT_BTN = 'timeline-service-edit-btn';

export interface ServiceTimelineOptions {
  /** Fixed route context: every row carries it, so a click can land on a
   * specific timetable rather than the service page. */
  route_id?: string;
  /** service_id -> trip count. When present, rows gain a trip count column. */
  tripCounts?: Map<string, number>;
  /** Week axis to draw, instead of the span of `data` (see `timelineSpan`). */
  span?: TimelineSpan;
  /** Rows in the map's own order rather than `sortServiceEntries`. */
  keepOrder?: boolean;
  /** The table is the page's `.scroll-rows` region, with a pinned header. */
  scrollRows?: boolean;
  /** service_id -> HTML shown after the service's name in place of its own
   * diff dot, so a row never carries two. */
  labelMarks?: ReadonlyMap<string, string>;
}

/** First and last day on a timeline's week axis, as epoch ms. */
export interface TimelineSpan {
  minTs: number;
  maxTs: number;
}

const PALETTE: string[] = [
  '#4e79a7',
  '#f28e2b',
  '#e15759',
  '#76b7b2',
  '#59a14f',
  '#edc948',
  '#b07aa1',
  '#ff9da7',
  '#9c755f',
  '#bab0ac',
];

export function getServiceColor(index: number): string {
  return PALETTE[index % PALETTE.length];
}

/**
 * Timeline arithmetic below is all `.getTime()` on the result, so an Invalid
 * Date for a malformed feed value propagates as NaN rather than needing a null
 * check at every site.
 */
function parseGTFSDate(s: string): Date {
  return parseGtfsDate(s) ?? new Date(NaN);
}

function getDayOfWeek(gtfsDate: string): number {
  return parseGTFSDate(gtfsDate).getUTCDay();
}

const WEEKDAY_KEYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

/**
 * A calendar row runs on some day: a weekday is set and the range is not
 * inverted. A row that never runs contributes no dates to bounds or spans.
 */
export function calendarRuns(
  calendar: Record<string, unknown> | null
): calendar is Record<string, unknown> {
  return (
    calendar !== null &&
    WEEKDAY_KEYS.some((k) => Number(calendar[k]) === 1) &&
    String(calendar.start_date) <= String(calendar.end_date)
  );
}

export function isServiceActive(
  calendar: Record<string, unknown> | null,
  exceptions: Record<string, unknown>[],
  gtfsDate: string
): boolean {
  for (const ex of exceptions) {
    if (String(ex.date) === gtfsDate) {
      if (Number(ex.exception_type) === 2) {
        return false;
      }
      if (Number(ex.exception_type) === 1) {
        return true;
      }
    }
  }
  if (!calendar) {
    return false;
  }
  if (String(calendar.start_date) > gtfsDate) {
    return false;
  }
  if (String(calendar.end_date) < gtfsDate) {
    return false;
  }
  const dow = getDayOfWeek(gtfsDate);
  return Number(calendar[WEEKDAY_KEYS[dow]]) === 1;
}

const GTFS_DATE = /^\d{8}$/;

/**
 * Every day a service runs on: its calendar's weekdays within its range, plus
 * added exceptions, minus removed ones (as `isServiceActive` reads them).
 */
export function serviceRunDays(
  calendar: Record<string, unknown> | null,
  exceptions: Record<string, unknown>[]
): Set<string> {
  const days = new Set<string>();
  const start = String(calendar?.start_date ?? '');
  const end = String(calendar?.end_date ?? '');
  if (calendar && GTFS_DATE.test(start) && GTFS_DATE.test(end)) {
    const on = WEEKDAY_KEYS.map((k) => Number(calendar[k]) === 1);
    const last = parseGTFSDate(end).getTime();
    for (let ts = parseGTFSDate(start).getTime(); ts <= last; ts += 86400000) {
      if (on[new Date(ts).getUTCDay()]) {
        days.add(formatGTFS(new Date(ts)));
      }
    }
  }
  // The first exception of a date wins, as in isServiceActive.
  const seen = new Set<string>();
  for (const ex of exceptions) {
    const date = String(ex.date);
    if (seen.has(date)) {
      continue;
    }
    seen.add(date);
    if (Number(ex.exception_type) === 1) {
      days.add(date);
    } else if (Number(ex.exception_type) === 2) {
      days.delete(date);
    }
  }
  return days;
}

/** Days `live` runs on that `reference` does not, and the other way round. */
export function serviceDayChanges(
  reference: Pick<ServiceData, 'calendar' | 'exceptions'>,
  live: Pick<ServiceData, 'calendar' | 'exceptions'>
): { runs: string[]; stopped: string[] } {
  const before = serviceRunDays(reference.calendar, reference.exceptions);
  const now = serviceRunDays(live.calendar, live.exceptions);
  return {
    runs: [...now].filter((d) => !before.has(d)).sort(),
    stopped: [...before].filter((d) => !now.has(d)).sort(),
  };
}

/**
 * The service_id a calendar_dates entry key names: keys are
 * `service_id:date`, with `#n` on a duplicate. A renamed service with no
 * calendar row has one entry keyed by its bare service_id, which this cannot
 * tell apart, so callers check the loaded rows.
 */
export function calendarDateKeyService(key: string): string {
  const base = key.replace(/#\d+$/, '');
  const at = base.lastIndexOf(':');
  return at < 0 ? base : base.slice(0, at);
}

function rowEntity(table: string, key: string): DiffEntity | null {
  const entity = entityDiff(table, key);
  return entity && 'reference' in entity ? entity : null;
}

/**
 * Set `diff` on each service of `data` (or of `only`) that differs from the
 * reference: its calendar row or any of its calendar_dates. Its reference
 * side is the live rows with the differing ones swapped for their reference
 * rows. Does nothing while diff mode is off.
 */
export async function loadServiceDiffs(
  data: ServiceDataMap,
  only?: Iterable<string>
): Promise<void> {
  if (!pageDiffOn()) {
    return;
  }
  const [calendarEntries, dateEntries] = await Promise.all([
    diffEntries('calendar'),
    diffEntries('calendar_dates'),
  ]);
  if (!calendarEntries && !dateEntries) {
    return;
  }
  const dateKeysOf = new Map<string, string[]>();
  for (const key of dateEntries?.keys() ?? []) {
    for (const sid of new Set([calendarDateKeyService(key), key])) {
      const list = dateKeysOf.get(sid) ?? [];
      dateKeysOf.set(sid, list);
      list.push(key);
    }
  }
  const ids = (only ? [...new Set(only)] : [...data.keys()]).filter((sid) =>
    data.has(sid)
  );
  await Promise.all([
    loadDiff(
      'calendar',
      ids.filter((sid) => calendarEntries?.has(sid))
    ),
    loadDiff(
      'calendar_dates',
      ids.filter((sid) => dateEntries?.has(sid))
    ),
  ]);
  // Rows of a renamed service that are gone from live keep their old id.
  const renamedFrom = (sid: string): string | undefined =>
    rowEntity('calendar', sid)?.renamedFrom ??
    rowEntity('calendar_dates', sid)?.renamedFrom;
  const keysOf = (sid: string): string[] => {
    const from = renamedFrom(sid);
    return [
      ...(dateKeysOf.get(sid) ?? []),
      ...(from === undefined ? [] : (dateKeysOf.get(from) ?? [])),
    ];
  };
  const changed = ids.filter(
    (sid) => calendarEntries?.has(sid) || keysOf(sid).length > 0
  );
  await loadDiff('calendar_dates', changed.flatMap(keysOf));

  for (const sid of changed) {
    const sd = data.get(sid)!;
    const calendar = rowEntity('calendar', sid);
    const from = renamedFrom(sid);
    const ownIds = new Set([sid, from]);
    const dates = keysOf(sid).flatMap((key) => {
      const entity = rowEntity('calendar_dates', key);
      const row = entity?.live ?? entity?.reference;
      return entity && ownIds.has(row?.service_id) ? [entity] : [];
    });
    if (!calendar && dates.length === 0) {
      continue;
    }
    const liveKeys = dateEntries
      ? matchDiffKeys(
          sd.exceptions.map((row) => diffRowKey('calendar_dates', row)),
          dateEntries
        )
      : sd.exceptions.map(() => null);
    const reference = {
      calendar: calendar ? calendar.reference : sd.calendar,
      exceptions: [
        ...sd.exceptions.filter((_, i) => liveKeys[i] === null),
        // A renamed service's own entry carries only its service_id.
        ...dates.flatMap((e) =>
          e.reference?.date !== undefined ? [e.reference] : []
        ),
      ],
    };
    const involved = calendar ? [calendar, ...dates] : dates;
    sd.diff = {
      kind:
        calendar?.kind === 'added' ||
        (reference.calendar === null && reference.exceptions.length === 0)
          ? 'added'
          : 'changed',
      formatting: involved.every((e) => e.kind === 'changed' && e.formatting),
      renamedFrom: from,
      ...serviceDayChanges(reference, sd),
    };
  }
  console.log(
    `[ServiceTimeline] ${changed.length} of ${ids.length} service(s) differ from the reference`
  );
}

/**
 * The first and last day the reference's differing calendar rows and
 * calendar_dates entries name, so an axis drawn from live data can widen to
 * days a service no longer runs on. Null while diff mode is off or when
 * neither table differs.
 */
export async function referenceDayBounds(): Promise<{
  first: string;
  last: string;
} | null> {
  if (!pageDiffOn()) {
    return null;
  }
  const [calendarEntries, dateEntries] = await Promise.all([
    diffEntries('calendar'),
    diffEntries('calendar_dates'),
  ]);
  const days: string[] = [];
  for (const key of dateEntries?.keys() ?? []) {
    const date = key.replace(/#\d+$/, '').split(':').pop() ?? '';
    if (GTFS_DATE.test(date)) {
      days.push(date);
    }
  }
  const calendarKeys = [...(calendarEntries ?? [])]
    .filter(([, e]) => e.kind !== 'added')
    .map(([key]) => key);
  await loadDiff('calendar', calendarKeys);
  for (const key of calendarKeys) {
    const ref = rowEntity('calendar', key)?.reference ?? null;
    if (calendarRuns(ref)) {
      days.push(String(ref.start_date), String(ref.end_date));
    }
  }
  if (days.length === 0) {
    return null;
  }
  days.sort();
  return { first: days[0], last: days[days.length - 1] };
}

/**
 * Every service with its calendar row, colored by its place among all the
 * feed's service ids. Exceptions are read for `only` when given (the
 * services a page shows), else for every service.
 */
export async function loadServiceData(
  feed: EditorFeed,
  only?: Iterable<string>
): Promise<ServiceDataMap> {
  const wanted = only ? [...new Set(only)] : null;
  const [exceptionIds, calendarDatesRows] = await Promise.all([
    feed.distinct('calendar_dates', 'service_id'),
    feed.where(
      'calendar_dates',
      wanted ? [{ col: 'service_id', in: wanted }] : []
    ),
  ]);

  const exceptionsByService = new Map<string, Record<string, unknown>[]>();
  for (const row of calendarDatesRows) {
    const sid = row.service_id;
    if (!exceptionsByService.has(sid)) {
      exceptionsByService.set(sid, []);
    }
    exceptionsByService.get(sid)!.push(row);
  }

  const calendarByService = new Map<string, Record<string, unknown>>();
  for (const row of feed.table('calendar')) {
    calendarByService.set(row.service_id, row);
  }

  const allServiceIds = new Set<string>([
    ...calendarByService.keys(),
    ...exceptionIds,
  ]);

  const sortedIds = [...allServiceIds].sort();
  const result: ServiceDataMap = new Map();

  sortedIds.forEach((sid, i) => {
    result.set(sid, {
      calendar: calendarByService.get(sid) ?? null,
      exceptions: exceptionsByService.get(sid) ?? [],
      color: getServiceColor(i),
      label: sid,
    });
  });
  await loadServiceDiffs(result, wanted ?? undefined);

  return result;
}

/**
 * Trip count per service, optionally scoped to a single route. Counted in
 * the worker; a route reads only its own trips.
 */
export async function loadTripCounts(
  feed: EditorFeed,
  route_id?: string
): Promise<Map<string, number>> {
  if (route_id === undefined) {
    return new Map(Object.entries(await feed.countBy('trips', 'service_id')));
  }
  return countTripsByService(await feed.find('trips', 'route_id', route_id));
}

/** Trip count per service over an already-loaded set of trips. */
export function countTripsByService(
  trips: readonly Record<string, unknown>[],
  route_id?: string
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const trip of trips) {
    if (route_id !== undefined && String(trip.route_id) !== route_id) {
      continue;
    }
    const sid = String(trip.service_id);
    counts.set(sid, (counts.get(sid) ?? 0) + 1);
  }
  return counts;
}

/** Row color for a service no calendar row defines. */
const UNDEFINED_SERVICE_COLOR = '#9ca3af';

/**
 * Scope a loaded map to a set of services. Colors stay as assigned by
 * `loadServiceData`, so a service keeps the same color on every page.
 *
 * A requested service that no calendar defines still gets a row: trips can
 * point at a service_id that does not exist, and dropping it would hide the
 * timetable entirely instead of surfacing the broken reference.
 */
export function filterServiceDataMap(
  data: ServiceDataMap,
  service_ids: Iterable<string>
): ServiceDataMap {
  const result: ServiceDataMap = new Map();
  for (const sid of [...new Set(service_ids)].sort()) {
    result.set(
      sid,
      data.get(sid) ?? {
        calendar: null,
        exceptions: [],
        color: UNDEFINED_SERVICE_COLOR,
        label: sid,
      }
    );
  }
  return result;
}

/** Sorts after every real date, so a service with no dates lands last. */
export const NO_DATE = '99999999';

/**
 * First and last date a service runs: the calendar range, when the calendar
 * runs at all, widened by any added exception. Removed exceptions (type 2)
 * never extend the range. A service that never runs gets `NO_DATE` for both.
 */
export function serviceDateBounds(sd: ServiceData): {
  first: string;
  last: string;
} {
  const runs = calendarRuns(sd.calendar);
  let first = runs ? String(sd.calendar!.start_date) : NO_DATE;
  let last = runs ? String(sd.calendar!.end_date) : '';
  for (const ex of sd.exceptions) {
    if (Number(ex.exception_type) !== 1) {
      continue;
    }
    const date = String(ex.date);
    if (date < first) {
      first = date;
    }
    if (date > last) {
      last = date;
    }
  }
  return { first, last: last === '' ? NO_DATE : last };
}

/**
 * Row order: first service date, then last service date, then trip count
 * (busiest first), then service_id. Trip counts only participate when the
 * caller supplied them.
 */
export function sortServiceEntries(
  data: ServiceDataMap,
  tripCounts?: Map<string, number>
): Array<[string, ServiceData]> {
  const bounds = new Map<string, { first: string; last: string }>();
  for (const [sid, sd] of data) {
    bounds.set(sid, serviceDateBounds(sd));
  }
  return [...data.entries()].sort(([aId], [bId]) => {
    const a = bounds.get(aId)!;
    const b = bounds.get(bId)!;
    if (a.first !== b.first) {
      return a.first < b.first ? -1 : 1;
    }
    if (a.last !== b.last) {
      return a.last < b.last ? -1 : 1;
    }
    if (tripCounts) {
      const diff = (tripCounts.get(bId) ?? 0) - (tripCounts.get(aId) ?? 0);
      if (diff !== 0) {
        return diff;
      }
    }
    return aId < bId ? -1 : aId > bId ? 1 : 0;
  });
}

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Vertical "now" marker for a week cell. Drawn as a background gradient at
 * today's position rather than a border, which could only ever land on a cell
 * boundary. Background-image sits over the cell's shading color.
 *
 * @param pct horizontal position of the line within the cell, 0-100.
 */
function todayLineStyle(pct: number): string {
  return `background-image:${todayLineImage(pct)}`;
}

function todayLineImage(pct: number): string {
  const c = 'color-mix(in srgb, var(--color-base-content) 35%, transparent)';
  return `linear-gradient(to right, transparent calc(${pct}% - 0.5px), ${c} calc(${pct}% - 0.5px), ${c} calc(${pct}% + 0.5px), transparent calc(${pct}% + 0.5px))`;
}

/**
 * A strip along a week cell's bottom edge, one seventh per day: success where
 * the service now runs and the reference did not, error where it no longer
 * runs. Drawn as a background so it stays inside the table layout.
 */
function dayStripImage(marks: Array<'runs' | 'stopped' | null>): string {
  const stops = marks.map((mark, day) => {
    const color =
      mark === 'runs'
        ? 'var(--color-success)'
        : mark === 'stopped'
          ? 'var(--color-error)'
          : 'transparent';
    const from = ((day / 7) * 100).toFixed(2);
    const to = (((day + 1) / 7) * 100).toFixed(2);
    return `${color} ${from}% ${to}%`;
  });
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

const THREE_YEARS_MS = 3 * 365.25 * 24 * 60 * 60 * 1000;

// One narrow weekday name per dot, Sunday first.
const WEEKDAY_INITIALS = [0, 1, 2, 3, 4, 5, 6]
  .map((day) => weekdayName(day, 'narrow'))
  .join('');

// Sun-Sat order for weekday dot display (matches WEEKDAY_KEYS)
const WEEKDAY_DOT_KEYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

function renderWeekdayDots(calendar: Record<string, unknown> | null): string {
  const dots = WEEKDAY_DOT_KEYS.map((k) =>
    calendar && Number(calendar[k]) === 1 ? '●' : '○'
  ).join('');
  return `<span class="font-mono tracking-tight text-base-content/70">${dots}</span>`;
}

/**
 * Wrap content in the app's portaled tooltip trigger (see
 * `src/utils/tooltip-position.ts`). `text` is plain text; the portal renders
 * the attribute as HTML, so it is escaped here.
 */
function renderTooltipTrigger(
  text: string,
  content: string,
  className = ''
): string {
  return `<span class="field-tooltip-trigger ${className}" tabindex="0" data-tooltip-content="${escapeHtml(text)}">${content}</span>`;
}

function getDaysTooltip(calendar: Record<string, unknown> | null): string {
  if (!calendar) {
    return t('ref.noRegularDays');
  }
  return formatDaysOfWeek(calendar);
}

/**
 * The span of every date `data`'s services run on (see `serviceDateBounds`),
 * or null when none runs. Services that never run do not size the axis.
 */
export function timelineSpan(data: ServiceDataMap): TimelineSpan | null {
  let minTs = Infinity;
  let maxTs = -Infinity;
  let neverRun = 0;
  for (const [, sd] of data) {
    let { first, last } = serviceDateBounds(sd);
    // Days a service no longer runs on still need a column to be marked in.
    const stopped = sd.diff?.stopped ?? [];
    if (stopped.length > 0) {
      first = stopped[0] < first ? stopped[0] : first;
      last =
        last === NO_DATE || stopped[stopped.length - 1] > last
          ? stopped[stopped.length - 1]
          : last;
    }
    const s = parseGTFSDate(first).getTime();
    const e = parseGTFSDate(last).getTime();
    if (first === NO_DATE || !isFinite(s) || !isFinite(e)) {
      neverRun++;
      continue;
    }
    if (s < minTs) {
      minTs = s;
    }
    if (e > maxTs) {
      maxTs = e;
    }
  }
  if (neverRun > 0) {
    console.log(
      `[ServiceTimeline] ${neverRun} service(s) never run, left out of the timeline span`
    );
  }

  if (!isFinite(minTs) || !isFinite(maxTs)) {
    return null;
  }
  return { minTs, maxTs };
}

/** The week axis a timeline's rows are drawn against. */
export interface TimelineFrame {
  /** Sunday of each week column, as GTFS dates. */
  weeks: string[];
  /** The span's first day, which the first column may start before. */
  startTs: number;
  /** Column holding today, or -1 when today is off the axis. */
  todayWeekIndex: number;
  /** Today's day within that week, 0 for Sunday. */
  todayDayIndex: number;
  labelColPx: number;
  /** The axis was cut at three years. */
  truncated: boolean;
}

/** Placeholder for a timeline with no services, or none with any date. */
export function renderNoTimeline(reason: 'noData' | 'noDates'): string {
  const text =
    reason === 'noData' ? t('timeline.noData') : t('timeline.noDates');
  return `<div class="flex items-center justify-center h-32 text-base-content/50 text-sm">${text}</div>`;
}

/**
 * The week axis over `span`, with the label column sized for `ids`: every id
 * the timeline will show, so rows appended later fit the same column.
 */
export function timelineFrame(
  span: TimelineSpan,
  ids: Iterable<string>
): TimelineFrame {
  const { minTs, maxTs } = span;

  // Snap minDate back to the nearest Sunday
  const dow = new Date(minTs).getUTCDay();
  const minDate = new Date(minTs - dow * 86400000);

  let maxDate = new Date(maxTs);
  let truncated = false;
  if (maxTs - minDate.getTime() > THREE_YEARS_MS) {
    maxDate = new Date(minDate.getTime() + THREE_YEARS_MS);
    truncated = true;
  }

  // Build weeks array (Sunday-start)
  const weeks: string[] = [];
  let cur = minDate.getTime();
  const maxTime = maxDate.getTime();
  while (cur <= maxTime) {
    weeks.push(formatGTFS(new Date(cur)));
    cur += 7 * 86400000;
  }

  // Week index containing today, or -1 when today falls outside the timeline.
  const today = todayGtfsDate();
  const todayWeekIndex = weeks.findIndex((weekStart) => {
    const weekEnd = formatGTFS(
      new Date(parseGTFSDate(weekStart).getTime() + 6 * 86400000)
    );
    return today >= weekStart && today <= weekEnd;
  });
  const todayDayIndex =
    todayWeekIndex === -1
      ? -1
      : Math.round(
          (parseGTFSDate(today).getTime() -
            parseGTFSDate(weeks[todayWeekIndex]).getTime()) /
            86400000
        );

  let maxIdLen = 0;
  for (const id of ids) {
    maxIdLen = Math.max(maxIdLen, id.length);
  }
  const labelColPx = Math.min(300, Math.max(80, maxIdLen * 7 + 32));

  return {
    weeks,
    startTs: minTs,
    todayWeekIndex,
    todayDayIndex,
    labelColPx,
    truncated,
  };
}

/** Timeline rows for `entries`, in the order given, against `frame`. */
export function renderServiceTimelineRows(
  frame: TimelineFrame,
  entries: Array<[string, ServiceData]>,
  options: ServiceTimelineOptions = {}
): string {
  const { weeks, todayWeekIndex, todayDayIndex, labelColPx } = frame;
  const routeAttr = options.route_id
    ? ` data-route-id="${escapeHtml(options.route_id)}"`
    : '';

  return entries
    .map(([sid, sd]) => {
      const calStart = sd.calendar ? String(sd.calendar.start_date) : null;
      const calEnd = sd.calendar ? String(sd.calendar.end_date) : null;
      const runs = calendarRuns(sd.calendar);

      const excByDate = new Map<string, number>();
      for (const ex of sd.exceptions) {
        excByDate.set(String(ex.date), Number(ex.exception_type));
      }
      const dayDiff = new Map<string, 'runs' | 'stopped'>();
      for (const date of sd.diff?.runs ?? []) {
        dayDiff.set(date, 'runs');
      }
      for (const date of sd.diff?.stopped ?? []) {
        dayDiff.set(date, 'stopped');
      }

      const cells = weeks
        .map((weekStart, weekIndex) => {
          const weekStartTs = parseGTFSDate(weekStart).getTime();
          const weekEndTs = weekStartTs + 6 * 86400000;
          const weekEnd = formatGTFS(new Date(weekEndTs));

          const isActive =
            calStart !== null &&
            calEnd !== null &&
            runs &&
            calStart <= weekEnd &&
            calEnd >= weekStart;

          // Tooltips are the portaled `.field-tooltip-trigger` ones, not
          // DaisyUI's CSS tooltip: `.tooltip` sets `display:inline-block`,
          // which would pull every week cell out of the table layout. A tick
          // carries its own trigger, and the portal resolves the innermost
          // trigger under the pointer, so hovering a tick shows the exception
          // date while the rest of the highlighted span shows the service dates.
          const ticks: string[] = [];
          const marks: Array<'runs' | 'stopped' | null> = [];
          const diffTips: string[] = [];
          for (let day = 0; day < 7; day++) {
            const dateStr = formatGTFS(new Date(weekStartTs + day * 86400000));
            const mark = dayDiff.get(dateStr) ?? null;
            marks.push(mark);
            if (mark) {
              diffTips.push(
                t(
                  mark === 'runs'
                    ? 'diff.serviceDates.runsOn'
                    : 'diff.serviceDates.stoppedOn',
                  { date: formatGtfsDateWithWeekday(dateStr) }
                )
              );
            }
            const excType = excByDate.get(dateStr);
            if (excType === 1) {
              ticks.push(
                renderTooltipTrigger(
                  t('timeline.addedOn', {
                    date: formatGtfsDateWithWeekday(dateStr),
                  }),
                  renderTriangleIcon('h-2.5 w-2.5 -rotate-90'),
                  'inline-flex text-success'
                )
              );
            } else if (excType === 2) {
              ticks.push(
                renderTooltipTrigger(
                  t('timeline.removedOn', {
                    date: formatGtfsDateWithWeekday(dateStr),
                  }),
                  renderTriangleIcon('h-2.5 w-2.5 rotate-90'),
                  'inline-flex text-error'
                )
              );
            }
          }

          // Every highlighted cell carries the same service date range, so the
          // whole span reads as one tooltip. A week is not a meaningful unit
          // here (a service can start or end mid-week), so cells outside the
          // range say nothing at all.
          const tips = [
            ...(isActive ? [formatGtfsDateRange(calStart!, calEnd!)] : []),
            ...diffTips,
          ];
          // The portal renders the content as HTML: each line is escaped,
          // then the whole attribute.
          const tipAttr =
            tips.length > 0
              ? ` data-tooltip-content="${escapeHtml(tips.map((tip) => escapeHtml(tip)).join('<br>'))}"`
              : '';
          const triggerClass = tips.length > 0 ? ' field-tooltip-trigger' : '';

          const styles: string[] = [];
          if (isActive) {
            styles.push(`background-color:${hexToRgba(sd.color, 0.2)}`);
          }
          const images: Array<{ image: string; size: string; at: string }> = [];
          if (diffTips.length > 0) {
            images.push({
              image: dayStripImage(marks),
              size: '100% 3px',
              at: 'bottom',
            });
          }
          if (weekIndex === todayWeekIndex) {
            images.push({
              image: todayLineImage(((todayDayIndex + 0.5) / 7) * 100),
              size: '100% 100%',
              at: 'center',
            });
          }
          if (images.length > 0) {
            styles.push(
              `background-image:${images.map((i) => i.image).join(',')}`,
              `background-size:${images.map((i) => i.size).join(',')}`,
              `background-position:${images.map((i) => i.at).join(',')}`,
              'background-repeat:no-repeat'
            );
          }
          return `<td class="w-5 min-w-5 h-7 border-r border-base-300/20 text-center align-middle leading-none${triggerClass}" style="${styles.join(';')}"${tipAttr}>${ticks.join('')}</td>`;
        })
        .join('');

      const labelCell = `<td class="sticky left-0 z-10 bg-base-200 px-2 py-1 border-b border-base-300/30" style="width:${labelColPx}px;min-width:${labelColPx}px;max-width:${labelColPx}px">
        <span class="inline-flex items-center gap-1 overflow-hidden max-w-full">
          <span class="w-2 h-2 rounded-full flex-shrink-0" style="background-color:${escapeHtml(sd.color)}"></span>
          <span class="truncate field-tooltip-trigger" tabindex="0" data-tooltip-content="${escapeHtml(sid)}">${escapeHtml(sid)}</span>
          ${options.labelMarks?.get(sid) ?? (sd.diff ? diffDot(sd.diff.kind, sd.diff.formatting) : '')}
        </span>
      </td>`;

      const dotCell = `<td class="w-14 min-w-14 px-1 py-1 border-b border-base-300/30 text-xs">${renderTooltipTrigger(getDaysTooltip(sd.calendar), renderWeekdayDots(sd.calendar))}</td>`;

      // A service with no trips is worth seeing, so an absent entry renders 0
      // rather than a blank.
      const tripCell = options.tripCounts
        ? (() => {
            const n = options.tripCounts!.get(sid) ?? 0;
            const dim = n === 0 ? ' opacity-40' : '';
            return `<td class="w-12 min-w-12 px-1 py-1 border-b border-base-300/30 text-right"><span class="font-mono tabular-nums text-base-content/70${dim}">${n}</span></td>`;
          })()
        : '';

      // Only active where the row itself goes somewhere else: without a route
      // context the row already opens the service page.
      const editCell = options.route_id
        ? `<td class="w-8 min-w-8 px-1 py-1 border-b border-base-300/30 text-center">
          <button type="button" class="btn btn-ghost btn-xs px-1 field-tooltip-trigger ${SERVICE_EDIT_BTN}" data-service-id="${escapeHtml(sid)}" data-tooltip-content="${escapeHtml(t('timeline.editService', { id: sid }))}">${renderPencilIcon('h-3 w-3')}</button>
        </td>`
        : `<td class="w-8 min-w-8 px-1 py-1 border-b border-base-300/30 text-center">
          <button type="button" class="btn btn-ghost btn-xs px-1" disabled title="${t('timeline.clickRow')}">${renderPencilIcon('h-3 w-3')}</button>
        </td>`;

      return `<tr class="timeline-row cursor-pointer hover:bg-base-300/20" data-service-id="${escapeHtml(sid)}"${routeAttr}>${labelCell}${dotCell}${tripCell}${editCell}${cells}</tr>`;
    })
    .join('');
}

/**
 * The timeline's table with its month header and an empty `tbody`
 * (`[data-timeline-rows]`) that `renderServiceTimelineRows` fills.
 */
export function renderServiceTimelineFrame(
  frame: TimelineFrame,
  options: ServiceTimelineOptions = {},
  rowsHtml = ''
): string {
  const { weeks, todayWeekIndex, todayDayIndex, labelColPx } = frame;

  // Group weeks into month header spans. A column is labeled by its first day
  // on the span, so a span starting mid-week is not labeled by the month before.
  const monthSpans: Array<{ label: string; colspan: number }> = [];
  for (const week of weeks) {
    const d = new Date(Math.max(parseGTFSDate(week).getTime(), frame.startTs));
    const label = formatDate(d, {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    if (
      monthSpans.length === 0 ||
      monthSpans[monthSpans.length - 1].label !== label
    ) {
      monthSpans.push({ label, colspan: 1 });
    } else {
      monthSpans[monthSpans.length - 1].colspan++;
    }
  }

  // The month header carries the marker too, so the line reads as continuous
  // from the top of the table.
  let spanStartWeek = 0;
  const headerHtml = monthSpans
    .map(({ label, colspan }) => {
      const start = spanStartWeek;
      spanStartWeek += colspan;
      const inSpan =
        todayWeekIndex >= start && todayWeekIndex < start + colspan;
      const style = inSpan
        ? todayLineStyle(
            ((todayWeekIndex - start + (todayDayIndex + 0.5) / 7) / colspan) *
              100
          )
        : '';
      return `<th colspan="${colspan}" class="px-1 py-0.5 text-center text-base-content/60 font-medium border-b border-base-300 whitespace-nowrap" style="${style}">${label}</th>`;
    })
    .join('');

  const warningHtml = frame.truncated
    ? `<div class="text-xs text-warning mb-2">${t('timeline.truncated')}</div>`
    : '';

  const hintHtml = options.route_id
    ? `<div class="text-xs opacity-70 mb-2">${t('timeline.hint')}</div>`
    : '';

  const editHeader = `<th class="w-8 min-w-8 border-b border-base-300"></th>`;

  const tripHeader = options.tripCounts
    ? `<th class="w-12 min-w-12 px-1 py-0.5 border-b border-base-300 text-right whitespace-nowrap"><span class="text-base-content/50 text-xs font-medium">${t('timeline.trips')}</span></th>`
    : '';

  // Pages redraw on a diff change only when they hold a slot.
  return `
    <div data-diff-slot>
      ${hintHtml}
      ${warningHtml}
      <div class="${options.scrollRows ? 'scroll-rows' : 'overflow-x-auto'}">
        <table class="text-xs border-collapse">
          <thead class="${options.scrollRows ? 'sticky top-0 z-20 bg-base-100' : ''}">
            <tr>
              <th class="sticky left-0 z-10 bg-base-200 border-b border-base-300" style="width:${labelColPx}px;min-width:${labelColPx}px"></th>
              <th class="w-14 min-w-14 px-1 py-0.5 border-b border-base-300 text-center whitespace-nowrap"><span class="font-mono tracking-tight text-base-content/50 text-xs">${WEEKDAY_INITIALS}</span></th>
              ${tripHeader}
              ${editHeader}
              ${headerHtml}
            </tr>
          </thead>
          <tbody data-timeline-rows>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;
}

export function renderServiceTimeline(
  data: ServiceDataMap,
  options: ServiceTimelineOptions = {}
): string {
  if (data.size === 0) {
    return renderNoTimeline('noData');
  }
  const span = options.span ?? timelineSpan(data);
  if (!span) {
    return renderNoTimeline('noDates');
  }
  const frame = timelineFrame(span, data.keys());
  const entries = options.keepOrder
    ? [...data.entries()]
    : sortServiceEntries(data, options.tripCounts);
  return renderServiceTimelineFrame(
    frame,
    options,
    renderServiceTimelineRows(frame, entries, options)
  );
}

/** `root` itself when it matches, then its matching descendants. */
function selfAndBelow(root: ParentNode, selector: string): HTMLElement[] {
  const below = [...root.querySelectorAll<HTMLElement>(selector)];
  return root instanceof HTMLElement && root.matches(selector)
    ? [root, ...below]
    : below;
}

/**
 * Wire row clicks. `root` may be an appended row itself. `route_id` is only
 * passed when the timeline was rendered with a route context.
 *
 * The per-row edit button calls back without a `route_id`, which is the same
 * shape as a row on a timeline that has no route context, so a caller only
 * needs the one branch: route present means the timetable, absent means the
 * service itself.
 */
export function attachServiceTimelineListeners(
  root: ParentNode,
  onRowClick: (service_id: string, route_id?: string) => void
): void {
  selfAndBelow(root, '.timeline-row').forEach((row) => {
    row.addEventListener('click', () => {
      const sid = row.dataset.serviceId;
      if (sid) {
        onRowClick(sid, row.dataset.routeId);
      }
    });
  });

  selfAndBelow(root, `.${SERVICE_EDIT_BTN}`).forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const sid = btn.dataset.serviceId;
      if (sid) {
        onRowClick(sid);
      }
    });
  });
}
