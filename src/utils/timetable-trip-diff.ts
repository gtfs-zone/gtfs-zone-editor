/**
 * How the timetable shows the diff of its trips (ADR 0001): a tint and a dot
 * on each added or changed trip column, and the trips the reference ran in
 * the shown timetable that live no longer has, listed under the grid. Cells
 * read their own `stop_times` diff.
 */

import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { DiffEntity, DiffEntry } from '../feed/feed-diff';
import { t } from '../i18n/messages';
import { diffDot } from './diff-field';

/** The timetable a removed trip has to have run in to be listed under it. */
export interface ShownTimetable {
  /** The shown route_id, and its reference id when it was renamed. */
  routeIds: readonly string[];
  service_id: string;
  /** `''` for a feed that leaves direction_id out. */
  direction_id: string;
}

/**
 * The reference rows of the removed trips that ran in `shown`, by trip_id.
 * A trip with no direction_id runs in the `''` direction, as the grid has it.
 */
export function removedTripsOf(
  removed: readonly DiffEntity[],
  shown: ShownTimetable
): Row[] {
  return removed
    .flatMap((entity) =>
      entity.kind === 'removed' && entity.reference ? [entity.reference] : []
    )
    .filter(
      (row) =>
        shown.routeIds.includes(row.route_id ?? '') &&
        row.service_id === shown.service_id &&
        (row.direction_id ?? '') === shown.direction_id
    )
    .sort((a, b) => (a.trip_id ?? '').localeCompare(b.trip_id ?? ''));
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
 * The list under the grid of trips removed from the shown timetable; empty
 * when there are none.
 */
export function renderRemovedTrips(rows: readonly Row[]): string {
  if (rows.length === 0) {
    return '';
  }
  const items = rows
    .map((row) => {
      const label = tripLabel(row);
      return `<li class="flex items-center gap-1" data-removed-trip="${escapeHtml(row.trip_id ?? '')}">${diffDot('removed', false)}<code class="text-error">${escapeHtml(row.trip_id ?? '')}</code>${label ? `<span class="truncate opacity-70">${escapeHtml(label)}</span>` : ''}</li>`;
    })
    .join('');
  return `
    <section class="shrink-0 max-h-32 overflow-y-auto border-t border-base-300 px-2 py-1 text-xs" data-diff-removed-trips>
      <h3 class="font-semibold text-error">${escapeHtml(t('tt.diffRemovedTrips', { count: formatNumber(rows.length) }))}</h3>
      <ul class="flex flex-wrap gap-x-4 gap-y-0.5">${items}</ul>
    </section>
  `;
}
