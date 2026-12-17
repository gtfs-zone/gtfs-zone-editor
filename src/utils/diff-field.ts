/**
 * The pieces every element shows its diff with (ADR 0001): a dot in the
 * state's colour, the old value struck under the new one, and a badge for a
 * page title. Pure HTML; what goes in them comes from `modules/page-diff`.
 */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { tooltipContentAttr } from 'gtfs-zone-web-common/ui/field-label';
import type { DiffEntry, DiffKind } from '../feed/feed-diff';
import { t } from '../i18n/messages';

/** A row's state, or a column with values on one side only. */
export type DiffDotState = DiffKind | 'columnAdded' | 'columnRemoved';

// Whole class names, so Tailwind finds them in the source.
const DOT_CLASS: Record<DiffDotState, { solid: string; hollow: string }> = {
  added: { solid: 'status-success', hollow: 'border-success' },
  columnAdded: { solid: 'status-success', hollow: 'border-success' },
  changed: { solid: 'status-warning', hollow: 'border-warning' },
  removed: { solid: 'status-error', hollow: 'border-error' },
  columnRemoved: { solid: 'status-error', hollow: 'border-error' },
};

function dotTitle(state: DiffDotState, formatting: boolean): string {
  if (formatting) {
    return t('diff.fieldFormatting');
  }
  switch (state) {
    case 'added':
      return t('diff.fieldAdded');
    case 'columnAdded':
      return t('diff.fieldColumnAdded');
    case 'changed':
      return t('diff.fieldChanged');
    case 'removed':
      return t('diff.fieldRemoved');
    case 'columnRemoved':
      return t('diff.fieldColumnRemoved');
  }
}

/**
 * A dot in the state's colour, with its meaning as tooltip. A formatting-only
 * change is hollow, so it reads apart from a real one at a glance.
 */
export function diffDot(state: DiffDotState, formatting: boolean): string {
  const title = dotTitle(state, formatting);
  const shape = formatting
    ? `inline-block size-2 shrink-0 rounded-full border ${DOT_CLASS[state].hollow}`
    : `status ${DOT_CLASS[state].solid} shrink-0`;
  return `<span class="${shape} field-tooltip-trigger" role="img" data-diff-dot="${state}" aria-label="${escapeHtml(title)}" ${tooltipContentAttr(escapeHtml(title))}></span>`;
}

/**
 * The reference value, struck, for under a field's value. `prefix` is plain
 * text before it (a rename's "renamed from"); `now` is the live value after
 * it, for formatting-only changes, whose display formats would look alike.
 */
export function diffOldValueHtml(
  text: string,
  options: { prefix?: string; now?: string } = {}
): string {
  const prefix = options.prefix ? `${escapeHtml(options.prefix)} ` : '';
  const now =
    options.now === undefined ? '' : ` &rarr; ${valueHtml(options.now)}`;
  return `<div class="px-1 text-xs break-all" data-diff-old title="${escapeHtml(t('diff.fieldOldValue'))}">${prefix}<span class="line-through opacity-60">${valueHtml(text)}</span>${now}</div>`;
}

function valueHtml(text: string): string {
  return text === ''
    ? `<span class="italic">${escapeHtml(t('diff.fieldWasEmpty'))}</span>`
    : escapeHtml(text);
}

/** The badge beside a page title saying how the entity differs. */
export function diffBadge(
  entity: Pick<DiffEntry, 'kind' | 'formatting' | 'renamedFrom'>
): string {
  let text: string;
  let color: string;
  if (entity.kind === 'added') {
    text = t('diff.badgeAdded');
    color = 'badge-success';
  } else if (entity.kind === 'removed') {
    text = t('diff.badgeRemoved');
    color = 'badge-error';
  } else if (entity.renamedFrom !== undefined) {
    text = t('diff.badgeRenamed', { id: entity.renamedFrom });
    color = 'badge-warning';
  } else if (entity.formatting) {
    text = t('diff.badgeFormatting');
    color = 'badge-warning badge-outline';
  } else {
    text = t('diff.badgeChanged');
    color = 'badge-warning';
  }
  return `<span class="badge badge-sm ${color}" data-diff-badge="${entity.kind}">${escapeHtml(text)}</span>`;
}
