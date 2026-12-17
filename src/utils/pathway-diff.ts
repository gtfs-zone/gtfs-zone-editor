/**
 * The stop page's removed pathways (ADR 0001: nothing hidden): which removed
 * pathways started or ended at a stop in the reference, and the row each is
 * listed with.
 */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { pageStateHref } from '../modules/page-state-manager';
import { t } from '../i18n/messages';
import { diffDot } from './diff-field';
import { getStopDisplay, renderOptionLabel } from './entity-display';
import { pathwayModeLabel } from './pathway-modes';

export interface RemovedPathway {
  key: string;
  reference: Record<string, string>;
}

/**
 * Removed pathways whose reference row left from (`to`: listed with the
 * stop's outgoing pathways) or arrived at (`from`) `stop_id`.
 */
export function removedPathwaysAt(
  removed: ReadonlyArray<{
    key: string;
    row: Readonly<Record<string, unknown>>;
  }>,
  stop_id: string,
  direction: 'to' | 'from'
): RemovedPathway[] {
  const end = direction === 'to' ? 'from_stop_id' : 'to_stop_id';
  return removed.flatMap(({ key, row }) =>
    String(row[end] ?? '') === stop_id
      ? [{ key, reference: row as Record<string, string> }]
      : []
  );
}

/**
 * A removed pathway, struck, linking to its read-only page. It is not a
 * pathway reference row, so a click never opens a live pathway; the page's
 * click handler follows the link through the page state, keeping `diff=1`.
 * `otherStop` is the live row of the far end, when it still exists.
 */
export function renderRemovedPathwayRow(
  pathway: RemovedPathway,
  direction: 'to' | 'from',
  otherStop: Readonly<Record<string, unknown>> | undefined
): string {
  const otherStopId =
    direction === 'to'
      ? pathway.reference.to_stop_id
      : pathway.reference.from_stop_id;
  const stop = otherStop
    ? renderOptionLabel(getStopDisplay(otherStop as Record<string, string>))
    : String(otherStopId ?? '');
  const mode = pathwayModeLabel(Number(pathway.reference.pathway_mode) || 0);
  const text = t(direction === 'to' ? 'ref.pathwayTo' : 'ref.pathwayFrom', {
    mode,
    stop,
  });
  const href = pageStateHref({
    type: 'removed',
    table: 'pathways',
    key: pathway.key,
  });
  const label = `<span class="flex-1 min-w-0 truncate line-through opacity-60">${escapeHtml(text)}</span>`;
  return `<a class="flex items-center gap-3 p-3 rounded-lg hover:bg-base-200" href="${escapeHtml(href)}" data-diff-removed="${escapeHtml(pathway.key)}">${diffDot('removed', false)}${label}</a>`;
}
