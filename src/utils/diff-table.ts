/**
 * How a table's rows find their diff entries (ADR 0001). An entry is keyed
 * like a patch (`keyOf`), or by the all-fields form when a row has no usable
 * key; when two entries share a key the later ones get `#2`, `#3`.
 */

import { keyOf } from '../feed/patch-apply';
import type { DiffEntity, DiffEntry } from '../feed/feed-diff';

type Row = Record<string, string>;

function stringRow(row: Record<string, unknown>): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (v !== undefined && v !== null) {
      out[k] = String(v);
    }
  }
  return out;
}

/** The key a row's diff entry has before any `#n`. */
export function diffRowKey(
  table: string,
  row: Record<string, unknown>
): string {
  const r = stringRow(row);
  try {
    return keyOf(table, r);
  } catch {
    return Object.keys(r)
      .filter((k) => r[k] !== '')
      .sort()
      .map((k) => `${k}=${r[k]}`)
      .join('&');
  }
}

/**
 * The entry key of each row, from its `diffRowKey`; null for an unchanged
 * row. Rows sharing a key take that key's live entries (`K`, `K#2`, ...) in
 * order, skipping removed ones, which have no live row.
 */
export function matchDiffKeys(
  rowKeys: string[],
  entries: ReadonlyMap<string, Pick<DiffEntry, 'kind'>>
): (string | null)[] {
  const taken = new Map<string, number>();
  const live = new Map<string, string[]>();
  const liveOf = (key: string): string[] => {
    let list = live.get(key);
    if (!list) {
      list = [];
      for (let n = 1, k = key; entries.has(k); n++, k = `${key}#${n}`) {
        if (entries.get(k)?.kind !== 'removed') {
          list.push(k);
        }
      }
      live.set(key, list);
    }
    return list;
  };
  return rowKeys.map((key) => {
    const i = taken.get(key) ?? 0;
    taken.set(key, i + 1);
    return liveOf(key)[i] ?? null;
  });
}

/** The keys of the removed entries, in listing order. */
export function removedDiffKeys(
  entries: ReadonlyMap<string, Pick<DiffEntry, 'kind'>>
): string[] {
  return [...entries].filter(([, e]) => e.kind === 'removed').map(([k]) => k);
}

/**
 * The reference rows of removed entities that a table showing a slice should
 * list: those `filter` keeps, and that carry every one of `fixed` (the values
 * all its rows share).
 */
export function ghostRows(
  removed: Pick<DiffEntity, 'kind' | 'reference'>[],
  filter?: (refRow: Record<string, string>) => boolean,
  fixed?: Record<string, unknown>
): Record<string, string>[] {
  const fixedPairs = Object.entries(fixed ?? {});
  return removed.flatMap((entity) => {
    const ref = entity.kind === 'removed' ? entity.reference : null;
    if (
      !ref ||
      fixedPairs.some(([k, v]) => (ref[k] ?? '') !== String(v ?? '')) ||
      (filter && !filter(ref))
    ) {
      return [];
    }
    return [ref];
  });
}
