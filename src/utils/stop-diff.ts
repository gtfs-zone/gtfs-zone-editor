/**
 * The stop page's diff pieces that do not read the cache: which removed
 * stops were children of a stop, and the row a removed one is listed with.
 */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { pageStateHref } from '../modules/page-state-manager';
import { diffEntryPage } from './diff-changes';
import { diffDot } from './diff-field';
import { getStopDisplay, renderCardLabel } from './entity-display';

export interface RemovedStop {
  key: string;
  reference: Record<string, string>;
}

/** Removed stops whose reference row had `parentId` as `parent_station`. */
export function removedChildStops(
  removed: ReadonlyArray<{
    key: string;
    row: Readonly<Record<string, unknown>>;
  }>,
  parentId: string
): RemovedStop[] {
  return removed.flatMap(({ key, row }) =>
    String(row.parent_station ?? '') === parentId
      ? [{ key, reference: row as Record<string, string> }]
      : []
  );
}

/**
 * A removed stop, struck, linking to its read-only page. It is not a stop
 * reference row, so a click never opens a live stop; the page's click
 * handler follows the link through the page state, keeping `diff=1`.
 */
export function renderRemovedStopRow(stop: RemovedStop): string {
  const page = diffEntryPage('stops', { kind: 'removed', key: stop.key }, null);
  const label = `<span class="flex-1 min-w-0 line-through opacity-60">${renderCardLabel(getStopDisplay(stop.reference))}</span>`;
  const body = `${diffDot('removed', false)}${label}`;
  const rowClass = 'flex items-center gap-3 p-3 rounded-lg';
  return page
    ? `<li><a class="${rowClass} hover:bg-base-200" href="${escapeHtml(pageStateHref(page))}" data-diff-removed="${escapeHtml(stop.key)}">${body}</a></li>`
    : `<li><div class="${rowClass}" data-diff-removed="${escapeHtml(stop.key)}">${body}</div></li>`;
}
