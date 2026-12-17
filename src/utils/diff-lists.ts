/**
 * Diff marks for the lists on the home, agency and route pages (ADR 0001):
 * a dot per row from its diff entry, and the rows the reference has that
 * live lacks, struck, as links to where they can still be seen. Pure HTML and
 * logic; the entries come from `modules/page-diff`.
 */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { DiffEntry, DiffKind } from '../feed/feed-diff';
import { t } from '../i18n/messages';
import { pageStateHref } from '../modules/page-state-manager';
import type { PageState } from '../types/page-state';
import { diffDot } from './diff-field';

/** A row's dot, or nothing when its entry is absent (unchanged). */
export function entryDot(
  entry: Pick<DiffEntry, 'kind' | 'formatting'> | undefined
): string {
  return entry ? diffDot(entry.kind, entry.formatting) : '';
}

/**
 * A list row with its dot on the right, outside the row's own clickable
 * card so its click handler is untouched.
 */
export function withDiffDot(rowHtml: string, dot: string): string {
  if (dot === '') {
    return rowHtml;
  }
  return `<div class="flex items-center gap-2"><div class="min-w-0 flex-1">${rowHtml}</div>${dot}</div>`;
}

export interface RemovedListItem {
  /** Label HTML, already escaped. */
  label: string;
  /** Where it opens; null renders it without a link. */
  page: PageState | null;
}

/**
 * Rows only the reference has, struck under a list. Empty for none. Clicks on
 * its links are routed by `removed-entity-view`, which keeps `diff=1`.
 */
export function renderRemovedList(items: RemovedListItem[]): string {
  if (items.length === 0) {
    return '';
  }
  const rows = items
    .map(({ label, page }) => {
      const body = `<div class="min-w-0 flex-1 line-through opacity-60">${label}</div>${diffDot('removed', false)}`;
      const cls = 'flex items-center gap-3 px-3 py-2 rounded-lg';
      return page === null
        ? `<li><div class="${cls}">${body}</div></li>`
        : `<li><a class="${cls} hover:bg-base-200" href="${escapeHtml(pageStateHref(page))}">${body}</a></li>`;
    })
    .join('');
  return `<div class="mt-3" data-diff-removed-list><div class="text-sm text-error px-3">${escapeHtml(t('diff.removed', { count: items.length }))}</div><ul>${rows}</ul></div>`;
}

export interface ServiceDiffMark {
  kind: DiffKind;
  formatting: boolean;
}

/** What the route page knows about one trip's diff. */
export interface RouteTripDiff {
  /** The trips entry, absent when the trip row itself is unchanged. */
  trip?: Pick<DiffEntry, 'kind' | 'formatting'>;
  /** The stop_times entry of the trip, absent when its times are unchanged. */
  stopTimes?: Pick<DiffEntry, 'kind' | 'formatting'>;
}

/**
 * How each service of a route's timetables differs. A service is added when
 * every live trip of the route in it is added and the reference ran none
 * there, changed when any of its trips was added, changed or removed, or
 * moved in or out. `gone` lists services the reference ran this route on
 * that live no longer does, with how many trips they had.
 *
 * `liveTrips` are the route's live trips, `diffs` their entries by trip_id,
 * `referenceTrips` the reference rows of the route's trips that are removed
 * or moved to another route or service.
 */
export function routeServiceDiff(
  liveTrips: ReadonlyArray<Readonly<Row>>,
  diffs: ReadonlyMap<string, RouteTripDiff>,
  referenceTrips: ReadonlyArray<Readonly<Row>>
): { marks: Map<string, ServiceDiffMark>; gone: Map<string, number> } {
  const live = new Map<string, { trips: number; added: number }>();
  const marks = new Map<string, ServiceDiffMark>();
  const mark = (sid: string, formatting: boolean): void => {
    const prev = marks.get(sid);
    marks.set(sid, {
      kind: 'changed',
      formatting: (prev?.formatting ?? true) && formatting,
    });
  };
  for (const { trip_id = '', service_id = '' } of liveTrips) {
    const counts = live.get(service_id) ?? { trips: 0, added: 0 };
    counts.trips++;
    live.set(service_id, counts);
    const diff = diffs.get(trip_id);
    if (diff?.trip?.kind === 'added') {
      counts.added++;
    }
    for (const entry of [diff?.trip, diff?.stopTimes]) {
      if (entry) {
        mark(service_id, entry.kind === 'changed' && entry.formatting);
      }
    }
  }
  const gone = new Map<string, number>();
  const referenceIn = new Set<string>();
  for (const row of referenceTrips) {
    const sid = row.service_id ?? '';
    referenceIn.add(sid);
    if (live.has(sid)) {
      mark(sid, false);
    } else {
      gone.set(sid, (gone.get(sid) ?? 0) + 1);
    }
  }
  for (const [sid, counts] of live) {
    if (counts.added === counts.trips && !referenceIn.has(sid)) {
      marks.set(sid, { kind: 'added', formatting: false });
    }
  }
  return { marks, gone };
}
