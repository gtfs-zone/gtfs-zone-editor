/**
 * Diff mode's pure pieces: its hash param, the summary totals and why a
 * reference did not load. Kept free of the DOM so they can be tested alone.
 */

import type { DiffCounts } from '../feed/feed-diff';
import { MEMORY_MESSAGE, QUOTA_MESSAGE } from '../feed/quota';
import { t } from '../i18n/messages';

/**
 * `diff=1` turns diff mode on. It sits in the feed half of the hash, beside
 * the page params, so every navigation keeps it.
 */
export const DIFF_PARAM = 'diff';

export function diffInParams(params: URLSearchParams): boolean {
  return params.get(DIFF_PARAM) === '1';
}

/** The feed params with `diff=1` set or removed, the others kept. */
export function withDiffParam(
  feedParams: Record<string, string>,
  on: boolean
): Record<string, string> {
  const next = { ...feedParams };
  if (on) {
    next[DIFF_PARAM] = '1';
  } else {
    delete next[DIFF_PARAM];
  }
  return next;
}

export interface DiffTotals {
  added: number;
  removed: number;
  changed: number;
  /** How many of `changed` are formatting only. */
  formatting: number;
  /** Added, removed and changed together: the badge count. */
  total: number;
}

/**
 * The summary's counts over every table. A trip's stop_times count once per
 * trip and a shape's points once per shape, as the summary lists them.
 */
export function diffTotals(summary: Record<string, DiffCounts>): DiffTotals {
  const totals: DiffTotals = {
    added: 0,
    removed: 0,
    changed: 0,
    formatting: 0,
    total: 0,
  };
  for (const counts of Object.values(summary)) {
    totals.added += counts.added;
    totals.removed += counts.removed;
    totals.changed += counts.changed;
    totals.formatting += counts.formatting;
  }
  totals.total = totals.added + totals.removed + totals.changed;
  return totals;
}

export type DiffLoadReason = 'quota' | 'memory' | 'other';

/** Why the reference did not load, and what to tell the user. */
export function diffLoadError(err: unknown): {
  reason: DiffLoadReason;
  message: string;
} {
  if (err instanceof RangeError) {
    return { reason: 'memory', message: t('diff.outOfMemory') };
  }
  const text = err instanceof Error ? err.message : String(err);
  if (text.includes(QUOTA_MESSAGE)) {
    return { reason: 'quota', message: t('parse.quotaFull') };
  }
  if (text.includes(MEMORY_MESSAGE)) {
    return { reason: 'memory', message: t('diff.outOfMemory') };
  }
  return { reason: 'other', message: t('diff.loadFailed', { message: text }) };
}
