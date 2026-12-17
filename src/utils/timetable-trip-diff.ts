/**
 * How the timetable shows the diff of its trips (ADR 0001): a tint and a dot
 * on each added or changed trip column, and the trips the reference ran in
 * the shown timetable that live no longer has, listed under the grid. Cells
 * read their own `stop_times` diff.
 */

import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { DiffEntry } from '../feed/feed-diff';
import { t } from '../i18n/messages';
import { pageStateHref } from '../modules/page-state-manager';
import { diffEntryPage } from './diff-changes';
import { diffDot } from './diff-field';

/** The timetable a removed trip has to have run in to be listed under it. */
export interface ShownTimetable {
  /** The shown route_id, and its reference id when it was renamed. */
  routeIds: readonly string[];
  /** The shown service_id, and its reference id when it was renamed. */
  serviceIds: readonly string[];
  /** `''` for a feed that leaves direction_id out. */
  direction_id: string;
}

export interface RemovedTrip {
  key: string;
  row: Row;
}

/**
 * The removed trips that ran in `shown`, by trip_id. A trip with no
 * direction_id runs in the `''` direction, as the grid has it.
 */
export function removedTripsOf(
  removed: readonly RemovedTrip[],
  shown: ShownTimetable
): RemovedTrip[] {
  return removed
    .filter(
      ({ row }) =>
        shown.routeIds.includes(row.route_id ?? '') &&
        shown.serviceIds.includes(row.service_id ?? '') &&
        (row.direction_id ?? '') === shown.direction_id
    )
    .sort((a, b) => (a.row.trip_id ?? '').localeCompare(b.row.trip_id ?? ''));
}

// Whole class names, so Tailwind finds them in the source.
const COLUMN_TINT = {
  added: 'bg-success/10',
  changed: 'bg-warning/10',
} as const;

/** The background of an added or changed trip column's cells. */
export function tripColumnTint(entry: Pick<DiffEntry, 'kind'> | null): string {
  if (entry?.kind === 'added' || entry?.kind === 'changed') {
    return COLUMN_TINT[entry.kind];
  }
  return '';
}

/** What names a removed trip beside its id: headsign, else short name. */
function tripLabel(row: Row): string {
  return row.trip_headsign || row.trip_short_name || '';
}

/**
 * The list under the grid of trips removed from the shown timetable, each
 * linking to its read-only page; empty when there are none. The timetable's
 * click handler follows the link through the page state, keeping `diff=1`.
 */
export function renderRemovedTrips(trips: readonly RemovedTrip[]): string {
  if (trips.length === 0) {
    return '';
  }
  const items = trips
    .map(({ key, row }) => {
      const label = tripLabel(row);
      const body = `${diffDot('removed', false)}<code class="text-error">${escapeHtml(row.trip_id ?? '')}</code>${label ? `<span class="truncate opacity-70">${escapeHtml(label)}</span>` : ''}`;
      const page = diffEntryPage('trips', { kind: 'removed', key }, null);
      return page
        ? `<li><a class="flex items-center gap-1 rounded hover:bg-base-200" href="${escapeHtml(pageStateHref(page))}" data-removed-trip="${escapeHtml(key)}">${body}</a></li>`
        : `<li class="flex items-center gap-1" data-removed-trip="${escapeHtml(key)}">${body}</li>`;
    })
    .join('');
  return `
    <section class="shrink-0 max-h-32 overflow-y-auto border-t border-base-300 px-2 py-1 text-xs" data-diff-removed-trips>
      <h3 class="font-semibold text-error">${escapeHtml(t('tt.diffRemovedTrips', { count: formatNumber(trips.length) }))}</h3>
      <ul class="flex flex-wrap gap-x-4 gap-y-0.5">${items}</ul>
    </section>
  `;
}
