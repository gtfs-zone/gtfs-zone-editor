/**
 * Members added and removed in the cells that list several values (ADR 0001):
 * a list column collapsing rows (a fare product's media) and a join column
 * naming members from another table (a network's routes). Pure, so the
 * table and its hosts only feed rows in.
 */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type { DiffCounts, DiffKind } from '../feed/feed-diff';
import { t } from '../i18n/messages';
import { diffDot } from './diff-field';

type Row = Record<string, unknown>;

/** How one listed member differs; null when it does not. */
export type MemberDiff = 'added' | 'removed' | null;

function str(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

/**
 * The removed reference rows a group of live rows takes in: those matching a
 * group on every field in `shared`, so their list values show struck in that
 * group's cells instead of as a ghost row. Each row goes to the first group
 * it matches; the rest stay ghosts.
 */
export function absorbRemovedRows(
  groups: Row[][],
  removed: Record<string, string>[],
  shared: string[]
): { absorbed: Record<string, string>[][]; ghosts: Record<string, string>[] } {
  const sig = (row: Row) => JSON.stringify(shared.map((f) => str(row[f])));
  const groupBySig = new Map<string, number>();
  groups.forEach((rows, i) => {
    const s = sig(rows[0]);
    if (!groupBySig.has(s)) {
      groupBySig.set(s, i);
    }
  });
  const absorbed: Record<string, string>[][] = groups.map(() => []);
  const ghosts: Record<string, string>[] = [];
  for (const ref of removed) {
    const i = groupBySig.get(sig(ref));
    if (i === undefined) {
      ghosts.push(ref);
    } else {
      absorbed[i].push(ref);
    }
  }
  return { absorbed, ghosts };
}

/**
 * The members a list cell shows: its live values in order, each added when
 * every row holding it was added, then the reference values no live row holds
 * any more, removed. A group whose rows were all added marks nothing: its
 * row says so (only an added entity's title shows it, not every field).
 */
export function listMemberDiffs(
  live: Array<{ value: string; kind: DiffKind | null }>,
  referenceValues: string[]
): Array<{ value: string; diff: MemberDiff }> {
  const allAdded = live.length > 0 && live.every((m) => m.kind === 'added');
  const order: string[] = [];
  const added = new Map<string, boolean>();
  for (const { value, kind } of live) {
    if (!added.has(value)) {
      order.push(value);
      added.set(value, kind === 'added');
    } else if (kind !== 'added') {
      added.set(value, false);
    }
  }
  const out = order.map((value) => ({
    value,
    diff: (!allAdded && added.get(value) ? 'added' : null) as MemberDiff,
  }));
  const seen = new Set(order);
  for (const value of referenceValues) {
    if (!seen.has(value)) {
      seen.add(value);
      out.push({ value, diff: 'removed' });
    }
  }
  return out;
}

/** A join row and, when it differs, its diff entity. */
export interface JoinRowDiff {
  row: Row;
  entity: { kind: DiffKind; reference: Row | null } | null;
}

/**
 * Which (group, member) pairs of a join table were added, and which members
 * each group lost. A changed row that moved to another group (a route moved
 * to another network) counts as added in the new one and removed from the
 * old one; a pair still present live is never removed.
 */
export function joinMemberChanges(
  live: JoinRowDiff[],
  removedRefs: Row[],
  groupField: string,
  memberField: string
): { added: Set<string>; removed: Map<string, string[]> } {
  const pair = (row: Row) =>
    JSON.stringify([str(row[groupField]), str(row[memberField])]);
  const livePairs = new Set(live.map(({ row }) => pair(row)));
  const added = new Set<string>();
  const refs: Row[] = [...removedRefs];
  for (const { row, entity } of live) {
    if (!entity) {
      continue;
    }
    if (entity.kind === 'added') {
      added.add(pair(row));
    } else if (entity.reference && pair(entity.reference) !== pair(row)) {
      added.add(pair(row));
      refs.push(entity.reference);
    }
  }
  const removed = new Map<string, string[]>();
  const seen = new Set<string>();
  for (const ref of refs) {
    const p = pair(ref);
    if (livePairs.has(p) || seen.has(p)) {
      continue;
    }
    seen.add(p);
    const group = str(ref[groupField]);
    const list = removed.get(group) ?? [];
    list.push(str(ref[memberField]));
    removed.set(group, list);
  }
  return { added, removed };
}

/** The key `joinMemberChanges` gives a pair in `added`. */
export function joinPairKey(group: string, member: string): string {
  return JSON.stringify([group, member]);
}

/**
 * A sidebar tab's counts across the tables its pane shows: added, changed and
 * removed entries in the state's colour, or a dot when only columns differ.
 * Empty when nothing differs.
 */
export function diffTabCountsHtml(counts: Array<DiffCounts | null>): string {
  const present = counts.filter((c): c is DiffCounts => c !== null);
  const parts: string[] = [];
  for (const [kind, sign, color] of [
    ['added', '+', 'text-success'],
    ['changed', '~', 'text-warning'],
    ['removed', '-', 'text-error'],
  ] as const) {
    const n = present.reduce((sum, c) => sum + c[kind], 0);
    if (n > 0) {
      const title = escapeHtml(t(`diff.${kind}`, { count: n }));
      parts.push(
        `<span class="${color}" title="${title}" aria-label="${title}">${sign}${n}</span>`
      );
    }
  }
  if (parts.length === 0) {
    if (present.some((c) => c.addedColumns.length > 0)) {
      parts.push(diffDot('columnAdded', false));
    }
    if (present.some((c) => c.removedColumns.length > 0)) {
      parts.push(diffDot('columnRemoved', false));
    }
  }
  return parts.length === 0
    ? ''
    : `<span class="flex shrink-0 items-center gap-1 text-xs" data-diff-tab>${parts.join('')}</span>`;
}
