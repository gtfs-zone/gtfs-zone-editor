/**
 * stop_times diff, per trip (runs in the feed worker).
 *
 * Trips pair by trip_id. Within a pair, rows pair by stop_sequence compared
 * as numbers, so `01` and `1` pair as a formatting change; renumbered
 * sequences do not pair. A trip unedited on both sides whose pattern and
 * encoded times are equal is unchanged without reading a row. Every other
 * trip is read with `stopTimesForTrip`, so edits are seen, and compared
 * cell by cell.
 *
 * A trip is added or removed when only one side has stop_times for it, else
 * changed when any row is added, removed or changed. It is formatting only
 * when no row is added or removed and every changed row is formatting only.
 */

import {
  TIME_EMPTY,
  TIME_VERBATIM,
  type PatternReader,
} from 'gtfs-zone-web-common/gtfs/store/pattern-reader';
import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { CellComparer, canonFor, presentColumns } from './diff-cells';
import type { RenameMaps } from './diff-cells';
import type { ReferenceStore } from './feed-reference';
import type { DiffEntry, DiffKind } from './feed-diff';

const TABLE = 'stop_times';
/** `PatternReader.patternKey` separators. */
const CELL_SEP = '\x1f';
const ROW_SEP = '\x1e';

export interface DiffRowCounts {
  added: number;
  removed: number;
  changed: number;
  /** How many of `changed` are formatting only. */
  formatting: number;
}

/** One differing trip; `changed` is every column changed in any row. */
export interface GroupEntry extends DiffEntry {
  rows: DiffRowCounts;
}

/** One row of a trip on either side. */
export interface DiffGroupRow {
  kind: DiffKind | 'unchanged';
  reference: Row | null;
  live: Row | null;
  /** Columns whose values differ (empty unless changed). */
  changed: string[];
  formatting: boolean;
}

export interface StopTimesResult {
  /** trip_id to its entry, for trips with any difference. */
  entries: Map<string, GroupEntry>;
  addedColumns: string[];
  removedColumns: string[];
}

interface SequencePairs {
  /** Per A row, the index of its B row, or -1. */
  partner: Int32Array;
  /** B rows that have an A partner. */
  usedB: Uint8Array;
  /** Rows on either side whose sequence repeats an earlier one. */
  repeats: number;
}

/**
 * Pair rows by sequence value; only the first row with a value on each side
 * takes part.
 */
function pairBySequence(
  a: readonly string[],
  b: readonly string[]
): SequencePairs {
  const bySeq = new Map<string, number>();
  let repeats = 0;
  b.forEach((seq, k) => {
    if (bySeq.has(seq)) {
      repeats++;
    } else {
      bySeq.set(seq, k);
    }
  });
  const partner = new Int32Array(a.length).fill(-1);
  const usedB = new Uint8Array(b.length);
  const seenA = new Set<string>();
  a.forEach((seq, i) => {
    if (seenA.has(seq)) {
      repeats++;
      return;
    }
    seenA.add(seq);
    const k = bySeq.get(seq);
    if (k !== undefined) {
      partner[i] = k;
      usedB[k] = 1;
    }
  });
  return { partner, usedB, repeats };
}

function zeroCounts(): DiffRowCounts {
  return { added: 0, removed: 0, changed: 0, formatting: 0 };
}

const canonSeq = canonFor(TABLE, 'stop_sequence');

function seqOf(row: Row): string {
  const v = row.stop_sequence ?? '';
  return canonSeq ? canonSeq(v) : v;
}

function seqNumber(row: Row): number {
  const n = Number(row.stop_sequence);
  return row.stop_sequence !== '' && Number.isFinite(n) ? n : Infinity;
}

export interface TripComparison {
  counts: DiffRowCounts;
  /** Columns changed in any row, in column order. */
  changed: string[];
  /** Every row of both sides, by stop_sequence. */
  rows: DiffGroupRow[];
  repeats: number;
}

/** Compare one trip's rows; `a` from the reference, `b` from live. */
function compareTrip(cmp: CellComparer, a: Row[], b: Row[]): TripComparison {
  const counts = zeroCounts();
  const changedCols = new Set<string>();
  const rows: DiffGroupRow[] = [];
  const { partner, usedB, repeats } = pairBySequence(
    a.map(seqOf),
    b.map(seqOf)
  );
  a.forEach((row, i) => {
    const k = partner[i];
    if (k < 0) {
      counts.removed++;
      rows.push({
        kind: 'removed',
        reference: row,
        live: null,
        changed: [],
        formatting: false,
      });
      return;
    }
    const other = b[k];
    const changed: string[] = [];
    let real = false;
    cmp.cols.forEach((col, c) => {
      const kind = cmp.cell(c, row[col], other[col]);
      if (kind === 'equal') {
        return;
      }
      changed.push(col);
      changedCols.add(col);
      // Renames are reported as plain changes for now.
      if (kind !== 'formatting') {
        real = true;
      }
    });
    if (changed.length > 0) {
      counts.changed++;
      if (!real) {
        counts.formatting++;
      }
    }
    rows.push({
      kind: changed.length > 0 ? 'changed' : 'unchanged',
      reference: row,
      live: other,
      changed,
      formatting: changed.length > 0 && !real,
    });
  });
  b.forEach((row, k) => {
    if (!usedB[k]) {
      counts.added++;
      rows.push({
        kind: 'added',
        reference: null,
        live: row,
        changed: [],
        formatting: false,
      });
    }
  });
  // Stable sort: rows with the same sequence keep reference, then live order.
  rows.sort(
    (x, y) =>
      seqNumber(x.live ?? x.reference!) - seqNumber(y.live ?? y.reference!) || 0
  );
  return {
    counts,
    changed: cmp.cols.filter((c) => changedCols.has(c)),
    rows,
    repeats,
  };
}

/** The entry for a compared trip pair, or null when nothing differs. */
function pairEntry(c: TripComparison): GroupEntry | null {
  const { added, removed, changed, formatting } = c.counts;
  if (added + removed + changed === 0) {
    return null;
  }
  return {
    kind: 'changed',
    changed: c.changed,
    formatting: added === 0 && removed === 0 && formatting === changed,
    rows: c.counts,
  };
}

function oneSided(kind: 'added' | 'removed', n: number): GroupEntry {
  return {
    kind,
    changed: [],
    formatting: false,
    rows: { ...zeroCounts(), [kind]: n },
  };
}

/** True when two trips' times are the same encoded values and text. */
function sameTimes(
  pa: PatternReader,
  t: number,
  pb: PatternReader,
  u: number
): boolean {
  if (!pa.hasTimes || !pb.hasTimes) {
    return pa.hasTimes === pb.hasTimes;
  }
  const x = pa.encodedTimes(t);
  const y = pb.encodedTimes(u);
  if (x.arr.length !== y.arr.length) {
    return false;
  }
  for (let k = 0; k < x.arr.length; k++) {
    if (x.arr[k] !== y.arr[k] || x.dep[k] !== y.dep[k]) {
      return false;
    }
    if (
      (x.arr[k] === TIME_VERBATIM &&
        pa.timeText(t, k, 'arr') !== pb.timeText(u, k, 'arr')) ||
      (x.dep[k] === TIME_VERBATIM &&
        pa.timeText(t, k, 'dep') !== pb.timeText(u, k, 'dep'))
    ) {
      return false;
    }
  }
  return true;
}

/** Equality of unedited trips on the loaded patterns, without reading rows. */
class FastPath {
  private hashA = new Map<number, number>();
  private hashB = new Map<number, number>();
  /** `patternA:patternB` to whether their keys are equal. */
  private same = new Map<string, boolean>();

  constructor(
    private pa: PatternReader,
    private pb: PatternReader
  ) {}

  private hash(p: PatternReader, cache: Map<number, number>, k: number) {
    let h = cache.get(k);
    if (h === undefined) {
      h = p.patternHash(k);
      cache.set(k, h);
    }
    return h;
  }

  private samePattern(k: number, m: number): boolean {
    if (
      this.hash(this.pa, this.hashA, k) !== this.hash(this.pb, this.hashB, m)
    ) {
      return false;
    }
    // Equal hashes: confirm on the keys themselves.
    const at = `${k}:${m}`;
    let eq = this.same.get(at);
    if (eq === undefined) {
      eq = this.pa.patternKey(k) === this.pb.patternKey(m);
      this.same.set(at, eq);
    }
    return eq;
  }

  /** True when trip `id` is unedited on both sides and equal there. */
  equal(id: string): boolean {
    const t = this.pa.tripIndex(id);
    const u = this.pb.tripIndex(id);
    if (t < 0 || u < 0 || this.pa.isEdited(t) || this.pb.isEdited(u)) {
      return false;
    }
    return (
      this.samePattern(this.pa.tripPattern(t), this.pb.tripPattern(u)) &&
      sameTimes(this.pa, t, this.pb, u)
    );
  }
}

/** Columns with a value in any stop_times row of `s`. */
function presentStopTimeColumns(s: ReferenceStore): Set<string> {
  const present = new Set<string>();
  const p = s.patternReader();
  if (p) {
    const used = new Uint8Array(p.patternCount);
    let arr = false;
    let dep = false;
    for (let t = 0; t < p.tripCount; t++) {
      if (p.isEdited(t)) {
        continue;
      }
      used[p.tripPattern(t)] = 1;
      if (p.hasTimes && !(arr && dep)) {
        const x = p.encodedTimes(t);
        arr ||= x.arr.some((v) => v !== TIME_EMPTY);
        dep ||= x.dep.some((v) => v !== TIME_EMPTY);
      }
    }
    if (arr) {
      present.add('arrival_time');
    }
    if (dep) {
      present.add('departure_time');
    }
    for (let k = 0; k < p.patternCount; k++) {
      if (!used[k] || p.patternLength(k) === 0) {
        continue;
      }
      present.add('trip_id');
      // The key holds each row's non-empty cells as `name=value`.
      for (const line of p.patternKey(k).split(ROW_SEP)) {
        for (const cell of line.split(CELL_SEP)) {
          if (cell !== '') {
            present.add(cell.slice(0, cell.indexOf('=')));
          }
        }
      }
    }
  }
  for (const id of s.editedTripIds()) {
    for (const col of presentColumns(s.stopTimesForTrip(id))) {
      present.add(col);
    }
  }
  return present;
}

function columnsOf(ref: ReferenceStore, live: ReferenceStore): string[] {
  const colsA = ref.hasTable(TABLE) ? ref.columns(TABLE) : [];
  const colsB = live.hasTable(TABLE) ? live.columns(TABLE) : [];
  return [...colsA, ...colsB.filter((c) => !colsA.includes(c))];
}

function tripsOf(s: ReferenceStore): string[] {
  return s.hasTable(TABLE) ? s.tripsWithStopTimes() : [];
}

/** Diff every trip's stop_times of the reference against `live`. */
export function diffStopTimes(
  ref: ReferenceStore,
  live: ReferenceStore,
  maps: RenameMaps
): StopTimesResult {
  const out: StopTimesResult = {
    entries: new Map(),
    addedColumns: [],
    removedColumns: [],
  };
  const tripsA = tripsOf(ref);
  const tripsB = tripsOf(live);
  if (tripsA.length === 0 && tripsB.length === 0) {
    return out;
  }
  const cols = columnsOf(ref, live);
  // stop_times on one side only is all added or removed trips: no column list.
  if (tripsA.length > 0 && tripsB.length > 0) {
    const presentA = presentStopTimeColumns(ref);
    const presentB = presentStopTimeColumns(live);
    for (const col of cols) {
      if (presentB.has(col) && !presentA.has(col)) {
        out.addedColumns.push(col);
      } else if (presentA.has(col) && !presentB.has(col)) {
        out.removedColumns.push(col);
      }
    }
  }
  const cmp = new CellComparer(TABLE, cols, maps);
  const pa = tripsA.length > 0 ? ref.patternReader() : null;
  const pb = tripsB.length > 0 ? live.patternReader() : null;
  const fast = pa && pb ? new FastPath(pa, pb) : null;
  const inA = new Set(tripsA);
  const inB = new Set(tripsB);
  let repeats = 0;
  for (const id of tripsA) {
    if (!inB.has(id)) {
      out.entries.set(id, oneSided('removed', ref.tripStops(id).length));
      continue;
    }
    if (fast?.equal(id)) {
      continue;
    }
    const c = compareTrip(
      cmp,
      ref.stopTimesForTrip(id),
      live.stopTimesForTrip(id)
    );
    repeats += c.repeats;
    const entry = pairEntry(c);
    if (entry) {
      out.entries.set(id, entry);
    }
  }
  for (const id of tripsB) {
    if (!inA.has(id)) {
      out.entries.set(id, oneSided('added', live.tripStops(id).length));
    }
  }
  if (repeats > 0) {
    console.warn(
      `[FeedDiff] stop_times: ${repeats} row(s) repeat a stop_sequence of their trip; they show as added or removed`
    );
  }
  return out;
}

/** Trip `tripId` compared row by row, read from both stores now. */
export function stopTimesTrip(
  ref: ReferenceStore,
  live: ReferenceStore,
  tripId: string,
  maps: RenameMaps
): TripComparison {
  const cmp = new CellComparer(TABLE, columnsOf(ref, live), maps);
  const a = ref.hasTable(TABLE) ? ref.stopTimesForTrip(tripId) : [];
  const b = live.hasTable(TABLE) ? live.stopTimesForTrip(tripId) : [];
  return compareTrip(cmp, a, b);
}
