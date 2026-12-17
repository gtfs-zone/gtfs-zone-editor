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
 * Reference ids first read through the content rename maps
 * (`findRenames`), so a row pairs with the live row of its renamed id. A
 * cell that differs only by a rename is equal: rows that only follow a
 * rename have no entry. A pair whose own id (`OWN_ID`) was renamed is
 * changed, with `renamedFrom` and that column listed. A renamed service
 * with no calendar row on either side has no row of its own, so it gets
 * one calendar_dates entry keyed by its live service_id.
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
 *
 * `update` follows a patch, undo or redo: it re-diffs only the keys or
 * groups the patch touched, and the column lists of each touched table
 * (for stop_times and shapes, from live columns kept per group).
 * Tables matched other than by unique key are re-diffed whole, as are
 * tables whose key reads a non-empty rename map. A patch touching a table
 * a rename step reads runs that step and every later one again (later
 * signatures read earlier maps); changed maps re-diff all. A patch touching
 * calendar or calendar_dates finds the calendar_dates-only renames again.
 *
 * Non-table files (`diff-files.ts`) sit in the summary and lists under
 * their file name; `fileEntity` gives an entry's both sides. A patch that
 * writes a file re-diffs that file.
 */

import { getGTFSPrimaryKey } from 'gtfs-zone-web-common/gtfs/spec/primary-keys';
import type { IdRow, Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { CellComparer, canonFor, entityOf, presentColumns } from './diff-cells';
import {
  findRenames,
  noRenames,
  RENAME_STEPS,
  type RenameMaps,
  type Renames,
} from './diff-renames';
import {
  columnsOf,
  emptyResult,
  groupEntry,
  groupIds,
  GroupPresence,
  oneSidedColumns,
  type GroupIds,
  type DiffGroupRow,
  type DiffRowCounts,
  type GroupComparison,
  type GroupResult,
} from './diff-groups';
import {
  diffShapes,
  presentShapeColumns,
  SHAPE_ID,
  shapeColumns,
  shapeGroup,
  shapeIdsOf,
} from './diff-shapes';
import {
  diffStopTimes,
  presentStopTimeColumns,
  stopTimesTrip,
  tripColumns,
  tripsOf,
} from './diff-stop-times';
import { diffGeometry, type DiffGeometry } from './diff-geometry';
import { FileDiff, isDiffFile, type DiffFileEntity } from './diff-files';
import type { ReferenceStore } from './feed-reference';
import { firstValue, keyOf, rowByKey } from './patch-apply';
import type { TouchedKeys } from './patch-build';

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
  /**
   * Reference key of a row paired with a live row of a renamed id; for
   * stop_times and shapes, the reference trip_id or shape_id.
   */
  renamedFrom?: string;
}

export interface DiffCounts {
  added: number;
  removed: number;
  changed: number;
  /** How many of `changed` are formatting only. */
  formatting: number;
  /** How many of `changed` are renames (`renamedFrom` set). */
  renamed: number;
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
      ids: GroupIds,
      m: RenameMaps
    ) => GroupComparison;
    /** The entity a group id names, whose rename map pairs groups. */
    idKind: 'trip_id' | 'shape_id';
    /** The group id column when the table defines that id, else null. */
    ownCol: string | null;
    /** Group ids of one side. */
    ids: (s: ReferenceStore) => string[];
    /** Columns with a value in any row of one side. */
    present: (s: ReferenceStore) => Set<string>;
    /** Per group of `ids`, the columns with a value in any of its rows. */
    columns: (
      s: ReferenceStore,
      ids: Iterable<string>
    ) => Iterable<[string, Set<string>]>;
  }
> = {
  stop_times: {
    all: diffStopTimes,
    one: stopTimesTrip,
    ids: tripsOf,
    present: presentStopTimeColumns,
    columns: tripColumns,
    idKind: 'trip_id',
    ownCol: null,
  },
  shapes: {
    all: diffShapes,
    one: shapeGroup,
    ids: shapeIdsOf,
    present: presentShapeColumns,
    columns: shapeColumns,
    idKind: 'shape_id',
    ownCol: SHAPE_ID,
  },
};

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
function uniqueKeys(
  table: string,
  rows: IdRow[],
  map: (row: Row) => Row = (row) => row
): boolean {
  const seen = new Set<string>();
  for (const { row } of rows) {
    const k = safeKey(table, map(row));
    if (k === null || seen.has(k)) {
      return false;
    }
    seen.add(k);
  }
  return true;
}

/**
 * The rows of `s` with key `key` (`keyOf` form) in a keyed table. Read
 * through the index on the first key field when the key string tells its
 * value, else by a scan.
 */
function rowsWithKey(s: ReferenceStore, table: string, key: string): IdRow[] {
  if (!s.hasTable(table)) {
    return [];
  }
  const pk = getGTFSPrimaryKey(table)!;
  const first = firstValue(table, key, null);
  // Agency keys normalize an empty agency_id; composite values may hold `:`.
  const exact =
    pk.type === 'natural'
      ? table !== 'agency'
      : key.split(':').length === pk.fields.length;
  const rows =
    exact && first !== null
      ? s.find(table, pk.fields[0], first)
      : s.rows(table);
  return rows.filter(({ row }) => safeKey(table, row) === key);
}

/** The one-sided column lists of a table, from each side's present columns. */
function columnLists(
  cols: string[],
  presentA: Set<string>,
  presentB: Set<string>,
  bothSides: boolean
): { addedColumns: string[]; removedColumns: string[] } {
  const out = { addedColumns: [] as string[], removedColumns: [] as string[] };
  // A table on one side only is all added or removed rows: no column list.
  if (bothSides) {
    oneSidedColumns(out, cols, presentA, presentB);
  }
  return out;
}

/** True when a key field of `table` names an entity with any rename. */
function keyRenamed(table: string, maps: RenameMaps): boolean {
  return (getGTFSPrimaryKey(table)?.fields ?? []).some((f) => {
    const kind = entityOf(table, f);
    return kind !== null && maps[kind].size > 0;
  });
}

function inverse(map: Map<string, string>): Map<string, string> {
  return new Map([...map].map(([from, to]) => [to, from]));
}

function sameMaps(a: RenameMaps, b: RenameMaps): boolean {
  return (Object.keys(a) as (keyof RenameMaps)[]).every(
    (kind) =>
      a[kind].size === b[kind].size &&
      [...a[kind]].every(([from, to]) => b[kind].get(from) === to)
  );
}

/**
 * The id column each table defines. Other tables keyed on one of these ids
 * (`route_networks.route_id`) only point at it, so they follow a rename.
 */
const OWN_ID: Record<string, string> = {
  agency: 'agency_id',
  routes: 'route_id',
  stops: 'stop_id',
  calendar: 'service_id',
  trips: 'trip_id',
};

class TableDiff {
  private cmp: CellComparer;
  /** Columns naming an entity with renames, with that entity's map. */
  private renamedCols: [string, Map<string, string>][];
  /** The id column the table defines, or null. */
  private ownKey: string | null;
  /** Keep live rows in entries (set for multiset matching). */
  keepRows = false;

  constructor(
    readonly table: string,
    readonly cols: string[],
    maps: RenameMaps,
    readonly entries = new Map<string, Located>()
  ) {
    this.cmp = new CellComparer(table, cols, maps);
    this.renamedCols = cols.flatMap((c) => {
      const kind = entityOf(table, c);
      return kind && maps[kind].size > 0
        ? [[c, maps[kind]] as [string, Map<string, string>]]
        : [];
    });
    this.ownKey = OWN_ID[table] ?? null;
  }

  /** A reference row with its ids read through the rename maps. */
  mapRow(row: Row): Row {
    if (this.renamedCols.length === 0) {
      return row;
    }
    const out = { ...row };
    for (const [col, map] of this.renamedCols) {
      const to = map.get(row[col] ?? '');
      if (to !== undefined) {
        out[col] = to;
      }
    }
    return out;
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

  /**
   * Compare a pair; store it when any column differs. A renamed id is
   * equal, except in the table's own key column.
   */
  pair(a: IdRow, b: IdRow): void {
    const changed: string[] = [];
    let real = false;
    let renamed = false;
    for (let i = 0; i < this.cols.length; i++) {
      const col = this.cols[i];
      const kind = this.cmp.cell(i, a.row[col], b.row[col]);
      if (kind === 'equal' || (kind === 'renamed' && col !== this.ownKey)) {
        continue;
      }
      if (kind === 'renamed') {
        renamed = true;
      }
      changed.push(col);
      if (kind !== 'formatting') {
        real = true;
      }
    }
    if (changed.length === 0) {
      return;
    }
    const liveKey = this.entryKey(b.row);
    this.entries.set(this.unique(liveKey), {
      entry: {
        kind: 'changed',
        changed,
        formatting: !real,
        ...(renamed && { renamedFrom: this.entryKey(a.row) }),
      },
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
  let left = matchOn(
    refRows,
    pool,
    (row) => keyFn(d.mapRow(row)),
    (a, b) => d.pair(a, b)
  );
  const fields = getGTFSPrimaryKey(d.table)?.fields ?? [];
  if (fields.some((f) => canonFor(d.table, f))) {
    const canon = d.canonical(fields);
    const canonPool = groupBy(rest(pool), canon);
    left = matchOn(
      left,
      canonPool,
      (row) => canon(d.mapRow(row)),
      (a, b) => d.pair(a, b)
    );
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
  // Raw-equal rows are unchanged; rows equal only once mapped may be renames.
  const left = matchOn(
    refRows,
    pool,
    (row) => raw(d.mapRow(row)),
    (a, b) => {
      if (raw(a.row) !== raw(b.row)) {
        d.pair(a, b);
      }
    }
  );
  const canon = d.canonical(d.cols);
  const canonPool = groupBy(rest(pool), canon);
  matchOn(
    left,
    canonPool,
    (row) => canon(d.mapRow(row)),
    (a, b) => d.pair(a, b)
  ).forEach((a) => d.removed(a));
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

function hasCalendar(s: ReferenceStore, serviceId: string): boolean {
  return (
    s.hasTable('calendar') &&
    s.find('calendar', 'service_id', serviceId).length > 0
  );
}

/** The entry of a renamed service defined in calendar_dates only. */
function serviceRenameEntry(from: string): DiffEntry {
  return {
    kind: 'changed',
    changed: ['service_id'],
    formatting: false,
    renamedFrom: from,
  };
}

function readRows(s: ReferenceStore, table: string): IdRow[] {
  return s.hasTable(table) ? s.rows(table) : [];
}

interface TableResult {
  /** Differing rows, in a stable order. */
  entries: Map<string, Located>;
  addedColumns: string[];
  removedColumns: string[];
  /**
   * Rows paired by unique raw key on both sides, so a key re-diffs on its
   * own.
   */
  byKey: boolean;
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
  /**
   * Renamed services with no calendar row on either side, live service_id
   * to reference service_id, sorted by live id: each is one calendar_dates
   * entry.
   */
  private serviceRenames = new Map<string, string>();
  /** Tables whose last diff paired rows by unique raw key. */
  private byKey = new Set<string>();
  /** Per reference table: columns with a value, and whether it has rows. */
  private refPresent = new Map<
    string,
    { present: Set<string>; rows: boolean }
  >();
  /**
   * Per grouped table, the live side's columns per group, so an update
   * reads only the groups it touched. Kept for one live store: a new store
   * (a fold) builds them again.
   */
  private livePresence = new Map<string, GroupPresence>();
  private presenceStore: ReferenceStore | null = null;

  /** Content renames from the reference to the live store. */
  private renames: Renames = {
    maps: noRenames(),
    before: RENAME_STEPS.map(() => 0),
  };
  /** Live id to reference id, for the group ids' rename maps. */
  private back: Record<'trip_id' | 'shape_id', Map<string, string>> = {
    trip_id: new Map(),
    shape_id: new Map(),
  };

  private files: FileDiff;

  private get maps(): RenameMaps {
    return this.renames.maps;
  }

  constructor(private readonly ref: ReferenceStore) {
    this.files = new FileDiff(ref);
  }

  /** Diff every table of the reference against `live`. */
  static compute(ref: ReferenceStore, live: ReferenceStore): FeedDiff {
    const diff = new FeedDiff(ref);
    diff.full(live, findRenames(ref, live));
    return diff;
  }

  private full(live: ReferenceStore, renames: Renames): void {
    const t0 = performance.now();
    const ref = this.ref;
    const maps = renames.maps;
    this.renames = renames;
    this.back = {
      trip_id: inverse(maps.trip_id),
      shape_id: inverse(maps.shape_id),
    };
    this.tables.clear();
    this.groups.clear();
    this.byKey.clear();
    const names = new Set([...ref.tableNames(), ...live.tableNames()]);
    const tables = [...names].filter((t) => !(t in GROUP_DIFFS)).sort();
    for (const table of tables) {
      this.setTable(table, diffTable(ref, live, table, maps));
    }
    for (const [table, { all }] of Object.entries(GROUP_DIFFS)) {
      this.setGroup(table, all(ref, live, maps), live);
    }
    this.findServiceRenames(live);
    this.files.full(live);
    const s = this.summary();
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
      `[FeedDiff] diffed ${tables.length} table(s), stop_times, shapes and files in ${Math.round(performance.now() - t0)}ms: ${total} differing row(s), trip(s) or shape(s), ${columns} added or removed column(s)`
    );
  }

  private findServiceRenames(live: ReferenceStore): void {
    const pairs = [...this.maps.service_id]
      .filter(
        ([from, to]) => !hasCalendar(this.ref, from) && !hasCalendar(live, to)
      )
      .map(([from, to]) => [to, from] as [string, string])
      .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
    this.serviceRenames = new Map(pairs);
  }

  private setTable(table: string, result: TableResult): void {
    if (result.byKey) {
      this.byKey.add(table);
    } else {
      this.byKey.delete(table);
    }
    if (differs(result)) {
      this.tables.set(table, result);
    } else {
      this.tables.delete(table);
    }
  }

  /** Store a group result; its live columns are kept when read from `live`. */
  private setGroup(
    table: string,
    { live: presence, refPresent, ...result }: GroupResult,
    live?: ReferenceStore
  ): void {
    if (refPresent && !this.refPresent.has(table)) {
      // Every grouped row holds its group id, so no column means no rows.
      this.refPresent.set(table, {
        present: refPresent,
        rows: refPresent.size > 0,
      });
    }
    if (presence && live) {
      if (this.presenceStore !== live) {
        this.livePresence.clear();
        this.presenceStore = live;
      }
      this.livePresence.set(table, presence);
    }
    if (differs(result)) {
      this.groups.set(table, result);
    } else {
      this.groups.delete(table);
    }
  }

  /**
   * Re-diff what `touched` names after `live` changed there: the keys of a
   * table paired by unique key, the groups of stop_times and shapes, and
   * every touched table's column lists. Any other table, or one touched
   * whole, is re-diffed whole. `files` are the non-table files written.
   */
  update(
    live: ReferenceStore,
    touched: TouchedKeys,
    files: Iterable<string> = []
  ): void {
    const t0 = performance.now();
    const written = [...files];
    written.forEach((name) => this.files.update(live, name));
    this.touchPresence(live, touched);
    const step = RENAME_STEPS.findIndex((s) =>
      s.tables.some((t) => touched.has(t))
    );
    if (step >= 0) {
      console.log(
        `[FeedDiff] finding renames again from step ${step} (${RENAME_STEPS[step].kind})`
      );
      const renames = findRenames(this.ref, live, {
        step,
        prior: this.renames,
      });
      if (!sameMaps(renames.maps, this.maps)) {
        console.log('[FeedDiff] rename maps changed, re-diffing everything');
        this.full(live, renames);
        return;
      }
      this.renames = renames;
    }
    for (const [table, keys] of touched) {
      if (table in GROUP_DIFFS) {
        this.updateGroups(live, table, keys);
      } else {
        this.updateTable(live, table, keys);
      }
    }
    if (touched.has('calendar') || touched.has('calendar_dates')) {
      this.findServiceRenames(live);
    }
    const what = [
      ...[...touched].map(([t, k]) => `${t} (${k === 'all' ? 'all' : k.size})`),
      ...written,
    ].join(', ');
    console.log(
      `[FeedDiff] re-diffed ${what} in ${Math.round(performance.now() - t0)}ms`
    );
  }

  private updateTable(
    live: ReferenceStore,
    table: string,
    keys: Set<string> | 'all'
  ): void {
    if (
      keys === 'all' ||
      !this.byKey.has(table) ||
      keyRenamed(table, this.maps)
    ) {
      this.setTable(table, diffTable(this.ref, live, table, this.maps));
      return;
    }
    const pairs: [string, IdRow | undefined, IdRow | undefined][] = [];
    for (const key of keys) {
      const b = rowsWithKey(live, table, key);
      if (b.length > 1) {
        // A duplicate key: the table now pairs as a multiset.
        this.setTable(table, diffTable(this.ref, live, table, this.maps));
        return;
      }
      pairs.push([key, rowsWithKey(this.ref, table, key)[0], b[0]]);
    }
    const cols = columnsOf(this.ref, live, table);
    const entries = this.tables.get(table)?.entries ?? new Map();
    const d = new TableDiff(table, cols, this.maps, entries);
    for (const [key, a, b] of pairs) {
      entries.delete(key);
      if (a && b) {
        d.pair(a, b);
      } else if (a) {
        d.removed(a);
      } else if (b) {
        d.added(b);
      }
    }
    const liveRows = readRows(live, table).map((r) => r.row);
    const ref = this.refColumns(table);
    this.setTable(table, {
      entries,
      ...columnLists(
        cols,
        ref.present,
        presentColumns(liveRows),
        ref.rows && liveRows.length > 0
      ),
      byKey: true,
    });
  }

  private refColumns(table: string): { present: Set<string>; rows: boolean } {
    let at = this.refPresent.get(table);
    if (!at) {
      const rows =
        table in GROUP_DIFFS
          ? null
          : readRows(this.ref, table).map((r) => r.row);
      at = rows
        ? { present: presentColumns(rows), rows: rows.length > 0 }
        : {
            present: GROUP_DIFFS[table].present(this.ref),
            rows: GROUP_DIFFS[table].ids(this.ref).length > 0,
          };
      this.refPresent.set(table, at);
    }
    return at;
  }

  private updateGroups(
    live: ReferenceStore,
    table: string,
    ids: Set<string> | 'all'
  ): void {
    const g = GROUP_DIFFS[table];
    if (ids === 'all') {
      this.setGroup(table, g.all(this.ref, live, this.maps), live);
      return;
    }
    const result = this.groups.get(table) ?? emptyResult();
    for (const id of ids) {
      const at = groupIds(id, this.maps[g.idKind], this.back[g.idKind]);
      result.entries.delete(at.ref);
      result.entries.delete(at.live);
      const keyed = groupEntry(
        g.one(this.ref, live, at, this.maps),
        at,
        g.ownCol
      );
      if (keyed) {
        result.entries.set(...keyed);
      }
    }
    const ref = this.refColumns(table);
    const presence = this.liveColumns(live, table);
    this.setGroup(table, {
      entries: result.entries,
      ...columnLists(
        columnsOf(this.ref, live, table),
        ref.present,
        presence.present(),
        ref.rows && presence.hasRows()
      ),
    });
  }

  /**
   * Read again the live columns of the groups `touched` names, in the
   * grouped tables whose columns are kept; a table touched whole drops its
   * own. Runs before anything else in `update`, so a re-diff that returns
   * early still leaves them current.
   */
  private touchPresence(live: ReferenceStore, touched: TouchedKeys): void {
    if (this.presenceStore !== live) {
      this.livePresence.clear();
      this.presenceStore = live;
      return;
    }
    for (const [table, presence] of this.livePresence) {
      const ids = touched.get(table);
      if (ids === 'all') {
        this.livePresence.delete(table);
      } else if (ids) {
        for (const [id, cols] of GROUP_DIFFS[table].columns(live, ids)) {
          presence.set(id, cols);
        }
      }
    }
  }

  /** The live columns of grouped `table`, built whole on first use. */
  private liveColumns(live: ReferenceStore, table: string): GroupPresence {
    let presence = this.livePresence.get(table);
    if (!presence) {
      const t0 = performance.now();
      const g = GROUP_DIFFS[table];
      presence = new GroupPresence();
      for (const [id, cols] of g.columns(live, g.ids(live))) {
        presence.set(id, cols);
      }
      this.livePresence.set(table, presence);
      console.log(
        `[FeedDiff] ${table}: read live columns per group in ${Math.round(performance.now() - t0)}ms`
      );
    }
    return presence;
  }

  /** Entries of `table` by key, in a stable order. */
  private entriesOf(table: string): [string, DiffEntry][] {
    if (isDiffFile(table)) {
      return this.files.entries(table);
    }
    const group = this.groups.get(table);
    if (group) {
      return [...group.entries];
    }
    const rows: [string, DiffEntry][] = [
      ...(this.tables.get(table)?.entries ?? []),
    ].map(([key, { entry }]) => [key, entry]);
    if (table !== 'calendar_dates') {
      return rows;
    }
    return [
      ...rows,
      ...[...this.serviceRenames].map(([to, from]): [string, DiffEntry] => [
        to,
        serviceRenameEntry(from),
      ]),
    ];
  }

  /**
   * Counts per table, for tables with any differing row or column.
   * stop_times counts trips, shapes counts shapes, a non-table file its
   * whole-file entry and `locations.geojson` its features.
   */
  summary(): Record<string, DiffCounts> {
    const out: Record<string, DiffCounts> = {};
    const names = new Set([
      ...this.tables.keys(),
      ...this.groups.keys(),
      ...this.files.names(),
    ]);
    if (this.serviceRenames.size > 0) {
      names.add('calendar_dates');
    }
    for (const table of names) {
      const { addedColumns, removedColumns } = this.groups.get(table) ??
        this.tables.get(table) ?? { addedColumns: [], removedColumns: [] };
      const c: DiffCounts = {
        added: 0,
        removed: 0,
        changed: 0,
        formatting: 0,
        renamed: 0,
        addedColumns,
        removedColumns,
      };
      for (const [, entry] of this.entriesOf(table)) {
        c[entry.kind]++;
        if (entry.formatting) {
          c.formatting++;
        }
        if (entry.renamedFrom !== undefined) {
          c.renamed++;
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
   * the group on both sides, compared again from both stores. A
   * calendar_dates entry of a renamed service with no calendar row has
   * just its service_id on each side; its date rows are entries of their
   * own when they differ.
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
      const g = GROUP_DIFFS[table];
      const at = groupIds(key, this.maps[g.idKind], this.back[g.idKind]);
      const c = g.one(this.ref, live, at, this.maps);
      return { key, ...entry, pairs: c.rows };
    }
    const at = this.tables.get(table)?.entries.get(key);
    const from =
      table === 'calendar_dates' ? this.serviceRenames.get(key) : undefined;
    if (!at && from !== undefined) {
      return {
        key,
        ...serviceRenameEntry(from),
        reference: { service_id: from },
        live: { service_id: key },
      };
    }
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

  /**
   * One entry of non-table file `name` with both sides (both texts, or both
   * `locations.geojson` features); null when unchanged.
   */
  fileEntity(
    live: ReferenceStore,
    name: string,
    key: string
  ): DiffFileEntity | null {
    return this.files.entity(live, name, key);
  }

  /** The entities of `keys` that differ, in the order asked; unchanged keys are left out. */
  entities(
    live: ReferenceStore,
    table: string,
    keys: string[]
  ): (DiffEntity | DiffGroupEntity)[] {
    return keys.flatMap((key) => this.entity(live, table, key) ?? []);
  }

  /** Map geometry of the stops, shapes and stop lists that differ. */
  geometry(live: ReferenceStore): DiffGeometry {
    const group = (table: 'shapes' | 'stop_times') => {
      const kind = GROUP_DIFFS[table].idKind;
      return [...(this.groups.get(table)?.entries ?? [])].map(
        ([key, entry]) => ({
          key,
          entry,
          ids: groupIds(key, this.maps[kind], this.back[kind]),
        })
      );
    };
    const stops = this.entriesOf('stops').flatMap(([key]) => {
      const e = this.entity(live, 'stops', key) as DiffEntity | null;
      return e ? [{ key, entry: e, reference: e.reference, live: e.live }] : [];
    });
    return diffGeometry(this.ref, live, {
      stops,
      shapes: group('shapes'),
      trips: group('stop_times'),
      stopRenames: this.maps.stop_id,
    });
  }
}

function diffTable(
  ref: ReferenceStore,
  live: ReferenceStore,
  table: string,
  maps: RenameMaps
): TableResult {
  const refRows = readRows(ref, table);
  const liveRows = readRows(live, table);
  const colsA = ref.hasTable(table) ? ref.columns(table) : [];
  const colsB = live.hasTable(table) ? live.columns(table) : [];
  const cols = [...colsA, ...colsB.filter((c) => !colsA.includes(c))];
  const d = new TableDiff(table, cols, maps);
  const pk = getGTFSPrimaryKey(table);
  const keyed = pk?.type === 'natural' || pk?.type === 'composite';
  let byKey = false;
  if (pk?.singleRow) {
    diffByOrder(d, refRows, liveRows);
  } else if (
    keyed &&
    uniqueKeys(table, refRows, (row) => d.mapRow(row)) &&
    uniqueKeys(table, liveRows)
  ) {
    diffKeyed(d, refRows, liveRows);
    // Keys paired again on canonical values need the whole table.
    byKey = !pk.fields.some((f) => canonFor(table, f));
  } else {
    if (keyed) {
      console.log(
        `[FeedDiff] ${table}: duplicate or missing keys, matching whole rows`
      );
    }
    diffMultiset(d, refRows, liveRows);
  }
  return {
    entries: d.entries,
    ...columnLists(
      cols,
      presentColumns(refRows.map((r) => r.row)),
      presentColumns(liveRows.map((r) => r.row)),
      refRows.length > 0 && liveRows.length > 0
    ),
    byKey,
  };
}
