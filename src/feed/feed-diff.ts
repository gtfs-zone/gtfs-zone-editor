/**
 * Full diff of the reference store against the live store, per table, for
 * diff mode (runs in the feed worker).
 *
 * Rows pair by patch key (`keyOf`). Rows left over pair again on the key's
 * canonical values, so `8:00:00` and `08:00:00` keys pair as a formatting
 * change. Tables without a usable key (all fields, no spec key, duplicate or
 * missing keys) pair as multisets of whole rows, then of canonical rows.
 * Single-row tables pair by position.
 *
 * Entries are keyed by key string, never by row id: live row ids change on
 * every fold. Multiset-matched entries keep their live row, since their key
 * may name several rows. Unchanged rows are not stored. stop_times are
 * diffed per trip in `diff-stop-times.ts` and shapes per shape in
 * `diff-shapes.ts`: one entry per trip_id or shape_id with row counts.
 *
 * A column with values on one side only is reported once per table (added
 * or removed column). A missing value reads as `""`, so only the rows with
 * a value there differ. A column empty in every row counts as absent.
 */

import { getGTFSPrimaryKey } from 'gtfs-zone-web-common/gtfs/spec/primary-keys';
import type { IdRow, Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { CellComparer, canonFor, presentColumns } from './diff-cells';
import type { RenameMaps } from './diff-cells';
import type {
  DiffGroupRow,
  DiffRowCounts,
  GroupComparison,
  GroupResult,
} from './diff-groups';
import { diffShapes, shapeGroup } from './diff-shapes';
import { diffStopTimes, stopTimesTrip } from './diff-stop-times';
import type { ReferenceStore } from './feed-reference';
import { keyOf, rowByKey } from './patch-apply';

export type DiffKind = 'added' | 'removed' | 'changed';

export interface DiffEntry {
  kind: DiffKind;
  /** Columns whose values differ (empty for added and removed). */
  changed: string[];
  /** Every differing column is formatting only. */
  formatting: boolean;
  /**
   * Rows added, removed and changed, for stop_times (one entry per trip) and
   * shapes (one entry per shape).
   */
  rows?: DiffRowCounts;
}

export interface DiffCounts {
  added: number;
  removed: number;
  changed: number;
  /** How many of `changed` are formatting only. */
  formatting: number;
  /** Columns with values in live only. */
  addedColumns: string[];
  /** Columns with values in the reference only. */
  removedColumns: string[];
}

export interface DiffEntity extends DiffEntry {
  key: string;
  reference: Row | null;
  live: Row | null;
}

/**
 * One differing trip or shape: every row of both sides, by stop_sequence or
 * shape_pt_sequence.
 */
export interface DiffGroupEntity extends DiffEntry {
  key: string;
  rows: DiffRowCounts;
  pairs: DiffGroupRow[];
}

interface Located {
  entry: DiffEntry;
  /** Reference row id, -1 for added rows. The reference never folds. */
  refId: number;
  /** Live row key, null for removed rows. */
  liveKey: string | null;
  /** The matched live row, kept for multiset-matched tables only. */
  liveRow?: Row;
}

/** How each grouped table is diffed whole and per group. */
const GROUP_DIFFS: Record<
  string,
  {
    all: (a: ReferenceStore, b: ReferenceStore, m: RenameMaps) => GroupResult;
    one: (
      a: ReferenceStore,
      b: ReferenceStore,
      id: string,
      m: RenameMaps
    ) => GroupComparison;
  }
> = {
  stop_times: { all: diffStopTimes, one: stopTimesTrip },
  shapes: { all: diffShapes, one: shapeGroup },
};

/** No renames yet: each entity's map is empty. */
function noRenames(): RenameMaps {
  return {
    agency_id: new Map(),
    route_id: new Map(),
    stop_id: new Map(),
    service_id: new Map(),
    shape_id: new Map(),
    trip_id: new Map(),
  };
}

/** The all-fields key form, for rows whose spec key is missing. */
function allFieldsKey(row: Row): string {
  return Object.keys(row)
    .filter((k) => row[k] !== '')
    .sort()
    .map((k) => `${k}=${row[k]}`)
    .join('&');
}

function safeKey(table: string, row: Row): string | null {
  try {
    return keyOf(table, row);
  } catch {
    return null;
  }
}

/** Rows grouped by `keyFn`, in row order. */
function groupBy(
  rows: IdRow[],
  keyFn: (row: Row) => string
): Map<string, IdRow[]> {
  const out = new Map<string, IdRow[]>();
  for (const r of rows) {
    const k = keyFn(r.row);
    const list = out.get(k);
    if (list) {
      list.push(r);
    } else {
      out.set(k, [r]);
    }
  }
  return out;
}

/** True when every row has a key and no two rows share one. */
function uniqueKeys(table: string, rows: IdRow[]): boolean {
  const seen = new Set<string>();
  for (const { row } of rows) {
    const k = safeKey(table, row);
    if (k === null || seen.has(k)) {
      return false;
    }
    seen.add(k);
  }
  return true;
}

class TableDiff {
  readonly entries = new Map<string, Located>();
  readonly addedColumns: string[] = [];
  readonly removedColumns: string[] = [];
  private cmp: CellComparer;
  /** Keep live rows in entries (set for multiset matching). */
  keepRows = false;

  constructor(
    readonly table: string,
    readonly cols: string[],
    refRows: IdRow[],
    liveRows: IdRow[]
  ) {
    this.cmp = new CellComparer(table, cols, noRenames());
    // A table on one side only is all added or removed rows: no column list.
    if (refRows.length > 0 && liveRows.length > 0) {
      const presentA = presentColumns(refRows.map((r) => r.row));
      const presentB = presentColumns(liveRows.map((r) => r.row));
      for (const col of cols) {
        if (presentB.has(col) && !presentA.has(col)) {
          this.addedColumns.push(col);
        } else if (presentA.has(col) && !presentB.has(col)) {
          this.removedColumns.push(col);
        }
      }
    }
  }

  /** `key`, or `key#n` when an entry already holds it. */
  private unique(key: string): string {
    if (!this.entries.has(key)) {
      return key;
    }
    let n = 2;
    while (this.entries.has(`${key}#${n}`)) {
      n++;
    }
    return `${key}#${n}`;
  }

  private entryKey(row: Row): string {
    return safeKey(this.table, row) ?? allFieldsKey(row);
  }

  removed(r: IdRow): void {
    this.entries.set(this.unique(this.entryKey(r.row)), {
      entry: { kind: 'removed', changed: [], formatting: false },
      refId: r.id,
      liveKey: null,
    });
  }

  added(r: IdRow): void {
    const liveKey = this.entryKey(r.row);
    this.entries.set(this.unique(liveKey), {
      entry: { kind: 'added', changed: [], formatting: false },
      refId: -1,
      liveKey,
      ...(this.keepRows && { liveRow: r.row }),
    });
  }

  /** Compare a pair; store it when any column differs. */
  pair(a: IdRow, b: IdRow): void {
    const changed: string[] = [];
    let real = false;
    this.cols.forEach((col, i) => {
      const kind = this.cmp.cell(i, a.row[col], b.row[col]);
      if (kind === 'equal') {
        return;
      }
      changed.push(col);
      // Renames are reported as plain changes for now.
      if (kind !== 'formatting') {
        real = true;
      }
    });
    if (changed.length === 0) {
      return;
    }
    const liveKey = this.entryKey(b.row);
    this.entries.set(this.unique(liveKey), {
      entry: { kind: 'changed', changed, formatting: !real },
      refId: a.id,
      liveKey,
      ...(this.keepRows && { liveRow: b.row }),
    });
  }

  /** Canonical form of `fields`, so formatting-only variants group alike. */
  canonical(fields: string[]): (row: Row) => string {
    const canon = fields.map((f) => canonFor(this.table, f));
    return (row) =>
      JSON.stringify(
        fields.map((f, i) => {
          const v = row[f] ?? '';
          const c = canon[i];
          return c ? c(v) : v;
        })
      );
  }
}

/**
 * Pair `rows` with `pool` on `keyFn`, first come first served. Returns the
 * rows left unpaired; paired pool rows are taken out of `pool`.
 */
function matchOn(
  rows: IdRow[],
  pool: Map<string, IdRow[]>,
  keyFn: (row: Row) => string,
  onPair: (a: IdRow, b: IdRow) => void
): IdRow[] {
  const left: IdRow[] = [];
  for (const a of rows) {
    const k = keyFn(a.row);
    const hits = pool.get(k);
    const b = hits?.shift();
    if (!b) {
      left.push(a);
      continue;
    }
    if (hits!.length === 0) {
      pool.delete(k);
    }
    onPair(a, b);
  }
  return left;
}

function rest(pool: Map<string, IdRow[]>): IdRow[] {
  return [...pool.values()].flat().sort((x, y) => x.id - y.id);
}

function diffKeyed(d: TableDiff, refRows: IdRow[], liveRows: IdRow[]): void {
  const keyFn = (row: Row): string => keyOf(d.table, row);
  const pool = groupBy(liveRows, keyFn);
  let left = matchOn(refRows, pool, keyFn, (a, b) => d.pair(a, b));
  const fields = getGTFSPrimaryKey(d.table)?.fields ?? [];
  if (fields.some((f) => canonFor(d.table, f))) {
    const canon = d.canonical(fields);
    const canonPool = groupBy(rest(pool), canon);
    left = matchOn(left, canonPool, canon, (a, b) => d.pair(a, b));
    left.forEach((a) => d.removed(a));
    rest(canonPool).forEach((b) => d.added(b));
    return;
  }
  left.forEach((a) => d.removed(a));
  rest(pool).forEach((b) => d.added(b));
}

function diffMultiset(d: TableDiff, refRows: IdRow[], liveRows: IdRow[]): void {
  d.keepRows = true;
  const raw = (row: Row): string =>
    JSON.stringify(d.cols.map((c) => row[c] ?? ''));
  const pool = groupBy(liveRows, raw);
  // Raw-equal rows are unchanged.
  const left = matchOn(refRows, pool, raw, () => {});
  const canon = d.canonical(d.cols);
  const canonPool = groupBy(rest(pool), canon);
  matchOn(left, canonPool, canon, (a, b) => d.pair(a, b)).forEach((a) =>
    d.removed(a)
  );
  rest(canonPool).forEach((b) => d.added(b));
}

function diffByOrder(d: TableDiff, refRows: IdRow[], liveRows: IdRow[]): void {
  const n = Math.min(refRows.length, liveRows.length);
  for (let i = 0; i < n; i++) {
    d.pair(refRows[i], liveRows[i]);
  }
  refRows.slice(n).forEach((a) => d.removed(a));
  liveRows.slice(n).forEach((b) => d.added(b));
}

function readRows(s: ReferenceStore, table: string): IdRow[] {
  return s.hasTable(table) ? s.rows(table) : [];
}

interface TableResult {
  /** Differing rows, in a stable order. */
  entries: Map<string, Located>;
  addedColumns: string[];
  removedColumns: string[];
}

/** True when a table or group result has any difference. */
function differs(r: {
  entries: { size: number };
  addedColumns: string[];
  removedColumns: string[];
}): boolean {
  return (
    r.entries.size > 0 ||
    r.addedColumns.length > 0 ||
    r.removedColumns.length > 0
  );
}

export class FeedDiff {
  /** Table name to its result, for tables with any difference. */
  private tables = new Map<string, TableResult>();
  /** Grouped table name to its entries by group id, when it differs. */
  private groups = new Map<string, GroupResult>();

  constructor(private readonly ref: ReferenceStore) {}

  /** Diff every ordinary table of the reference against `live`. */
  static compute(ref: ReferenceStore, live: ReferenceStore): FeedDiff {
    const t0 = performance.now();
    const diff = new FeedDiff(ref);
    const names = new Set([...ref.tableNames(), ...live.tableNames()]);
    const tables = [...names].filter((t) => !(t in GROUP_DIFFS)).sort();
    for (const table of tables) {
      const result = diffTable(ref, live, table);
      if (differs(result)) {
        diff.tables.set(table, result);
      }
    }
    for (const [table, { all }] of Object.entries(GROUP_DIFFS)) {
      const result = all(ref, live, noRenames());
      if (differs(result)) {
        diff.groups.set(table, result);
      }
    }
    const s = diff.summary();
    const counts = Object.values(s);
    const total = counts.reduce(
      (n, c) => n + c.added + c.removed + c.changed,
      0
    );
    const columns = counts.reduce(
      (n, c) => n + c.addedColumns.length + c.removedColumns.length,
      0
    );
    console.log(
      `[FeedDiff] diffed ${tables.length} table(s), stop_times and shapes in ${Math.round(performance.now() - t0)}ms: ${total} differing row(s), trip(s) or shape(s), ${columns} added or removed column(s)`
    );
    return diff;
  }

  /** Entries of `table` by key, in a stable order. */
  private entriesOf(table: string): [string, DiffEntry][] {
    const group = this.groups.get(table);
    if (group) {
      return [...group.entries];
    }
    return [...(this.tables.get(table)?.entries ?? [])].map(
      ([key, { entry }]) => [key, entry]
    );
  }

  /**
   * Counts per table, for tables with any differing row or column.
   * stop_times counts trips, shapes counts shapes.
   */
  summary(): Record<string, DiffCounts> {
    const out: Record<string, DiffCounts> = {};
    const names = [...this.tables.keys(), ...this.groups.keys()];
    for (const table of names) {
      const { addedColumns, removedColumns } =
        this.groups.get(table) ?? this.tables.get(table)!;
      const c: DiffCounts = {
        added: 0,
        removed: 0,
        changed: 0,
        formatting: 0,
        addedColumns,
        removedColumns,
      };
      for (const [, entry] of this.entriesOf(table)) {
        c[entry.kind]++;
        if (entry.formatting) {
          c.formatting++;
        }
      }
      out[table] = c;
    }
    return out;
  }

  /** Entries of `table` from `offset`, at most `limit`. */
  list(
    table: string,
    offset: number,
    limit: number
  ): (DiffEntry & { key: string })[] {
    return this.entriesOf(table)
      .slice(offset, offset + limit)
      .map(([key, entry]) => ({ key, ...entry }));
  }

  /**
   * One entry with both rows; null when unchanged. The live row is the kept
   * one for multiset-matched tables, else read from `live` now by key.
   * stop_times take a trip_id and shapes a shape_id, and give every row of
   * the group on both sides, compared again from both stores.
   */
  entity(
    live: ReferenceStore,
    table: string,
    key: string
  ): DiffEntity | DiffGroupEntity | null {
    if (table in GROUP_DIFFS) {
      const entry = this.groups.get(table)?.entries.get(key);
      if (!entry) {
        return null;
      }
      const c = GROUP_DIFFS[table].one(this.ref, live, key, noRenames());
      return { key, ...entry, pairs: c.rows };
    }
    const at = this.tables.get(table)?.entries.get(key);
    if (!at) {
      return null;
    }
    return {
      key,
      ...at.entry,
      reference: at.refId < 0 ? null : this.ref.row(table, at.refId),
      live:
        at.liveRow ??
        (at.liveKey === null ? null : rowByKey(live, table, at.liveKey)),
    };
  }
}

function diffTable(
  ref: ReferenceStore,
  live: ReferenceStore,
  table: string
): TableResult {
  const refRows = readRows(ref, table);
  const liveRows = readRows(live, table);
  const colsA = ref.hasTable(table) ? ref.columns(table) : [];
  const colsB = live.hasTable(table) ? live.columns(table) : [];
  const cols = [...colsA, ...colsB.filter((c) => !colsA.includes(c))];
  const d = new TableDiff(table, cols, refRows, liveRows);
  const pk = getGTFSPrimaryKey(table);
  const keyed = pk?.type === 'natural' || pk?.type === 'composite';
  if (pk?.singleRow) {
    diffByOrder(d, refRows, liveRows);
  } else if (
    keyed &&
    uniqueKeys(table, refRows) &&
    uniqueKeys(table, liveRows)
  ) {
    diffKeyed(d, refRows, liveRows);
  } else {
    if (keyed) {
      console.log(
        `[FeedDiff] ${table}: duplicate or missing keys, matching whole rows`
      );
    }
    diffMultiset(d, refRows, liveRows);
  }
  const { entries, addedColumns, removedColumns } = d;
  return { entries, addedColumns, removedColumns };
}
