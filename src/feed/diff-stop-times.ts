/**
 * stop_times diff, per trip (runs in the feed worker).
 *
 * Trips pair by trip_id or its rename, rows by stop_sequence (see
 * `diff-groups.ts`). A trip unedited on both sides whose pattern and encoded
 * times are equal is unchanged without reading a row: patterns hold no
 * trip_id, and raw-equal cells are equal whatever the rename maps. Every other trip is read with
 * `stopTimesForTrip`, so edits are seen, and compared cell by cell.
 */

import {
  TIME_EMPTY,
  TIME_VERBATIM,
  type PatternReader,
} from 'gtfs-zone-web-common/gtfs/store/pattern-reader';
import { CellComparer, presentColumns } from './diff-cells';
import type { RenameMaps } from './diff-renames';
import {
  GroupComparer,
  columnsOf,
  emptyResult,
  oneSided,
  oneSidedColumns,
  pairEntry,
  type GroupComparison,
  type GroupIds,
  type GroupResult,
} from './diff-groups';
import type { ReferenceStore } from './feed-reference';

const TABLE = 'stop_times';
/** `PatternReader.patternKey` separators. */
const CELL_SEP = '\x1f';
const ROW_SEP = '\x1e';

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

  /** True when trips `a` and `b` are unedited and equal. */
  equal(a: string, b: string): boolean {
    const t = this.pa.tripIndex(a);
    const u = this.pb.tripIndex(b);
    if (t < 0 || u < 0 || this.pa.isEdited(t) || this.pb.isEdited(u)) {
      return false;
    }
    return (
      this.samePattern(this.pa.tripPattern(t), this.pb.tripPattern(u)) &&
      sameTimes(this.pa, t, this.pb, u)
    );
  }
}

/** Adds the columns of pattern `k`, trip_id included, to `into`. */
function patternColumns(p: PatternReader, k: number, into: Set<string>): void {
  into.add('trip_id');
  // The key holds each row's non-empty cells as `name=value`.
  for (const line of p.patternKey(k).split(ROW_SEP)) {
    for (const cell of line.split(CELL_SEP)) {
      if (cell !== '') {
        into.add(cell.slice(0, cell.indexOf('=')));
      }
    }
  }
}

/**
 * Per trip of `ids`, the columns with a value in any of its stop_times
 * rows. An unedited trip reads its pattern and encoded times, not rows;
 * trips alike there share one set, so do not change it.
 */
export function* tripColumns(
  s: ReferenceStore,
  ids: Iterable<string>
): Iterable<[string, Set<string>]> {
  if (!s.hasTable(TABLE)) {
    for (const id of ids) {
      yield [id, new Set()];
    }
    return;
  }
  const p = s.patternReader();
  /** Per pattern and which times it has, its columns. */
  const byPattern = new Map<number, Set<string>>();
  for (const id of ids) {
    const t = p ? p.tripIndex(id) : -1;
    if (!p || t < 0 || p.isEdited(t)) {
      yield [id, presentColumns(s.stopTimesForTrip(id))];
      continue;
    }
    const k = p.tripPattern(t);
    if (p.patternLength(k) === 0) {
      yield [id, new Set()];
      continue;
    }
    let arr = false;
    let dep = false;
    if (p.hasTimes) {
      const x = p.encodedTimes(t);
      arr = x.arr.some((v) => v !== TIME_EMPTY);
      dep = x.dep.some((v) => v !== TIME_EMPTY);
    }
    const at = k * 4 + (arr ? 2 : 0) + (dep ? 1 : 0);
    let cols = byPattern.get(at);
    if (!cols) {
      cols = new Set();
      patternColumns(p, k, cols);
      if (arr) {
        cols.add('arrival_time');
      }
      if (dep) {
        cols.add('departure_time');
      }
      byPattern.set(at, cols);
    }
    yield [id, cols];
  }
}

/** Columns with a value in any stop_times row of `s`. */
export function presentStopTimeColumns(s: ReferenceStore): Set<string> {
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
      patternColumns(p, k, present);
    }
  }
  for (const id of s.editedTripIds()) {
    for (const col of presentColumns(s.stopTimesForTrip(id))) {
      present.add(col);
    }
  }
  return present;
}

export function tripsOf(s: ReferenceStore): string[] {
  return s.hasTable(TABLE) ? s.tripsWithStopTimes() : [];
}

/** Diff every trip's stop_times of the reference against `live`. */
export function diffStopTimes(
  ref: ReferenceStore,
  live: ReferenceStore,
  maps: RenameMaps
): GroupResult {
  const out = emptyResult();
  const tripsA = tripsOf(ref);
  const tripsB = tripsOf(live);
  if (tripsA.length === 0 && tripsB.length === 0) {
    return out;
  }
  const cols = columnsOf(ref, live, TABLE);
  out.refPresent = presentStopTimeColumns(ref);
  // stop_times on one side only is all added or removed trips: no column list.
  if (tripsA.length > 0 && tripsB.length > 0) {
    oneSidedColumns(out, cols, out.refPresent, presentStopTimeColumns(live));
  }
  const cmp = new GroupComparer(
    new CellComparer(TABLE, cols, maps),
    'stop_sequence'
  );
  const pa = tripsA.length > 0 ? ref.patternReader() : null;
  const pb = tripsB.length > 0 ? live.patternReader() : null;
  const fast = pa && pb ? new FastPath(pa, pb) : null;
  const inB = new Set(tripsB);
  const paired = new Set<string>();
  let repeats = 0;
  for (const a of tripsA) {
    const b = maps.trip_id.get(a) ?? a;
    if (!inB.has(b)) {
      out.entries.set(a, oneSided('removed', ref.tripStops(a).length));
      continue;
    }
    paired.add(b);
    if (fast?.equal(a, b)) {
      continue;
    }
    const c = cmp.compare(ref.stopTimesForTrip(a), live.stopTimesForTrip(b));
    repeats += c.repeats;
    const entry = pairEntry(c, a === b ? null : a, null);
    if (entry) {
      out.entries.set(b, entry);
    }
  }
  for (const b of tripsB) {
    if (!paired.has(b)) {
      out.entries.set(b, oneSided('added', live.tripStops(b).length));
    }
  }
  if (repeats > 0) {
    console.warn(
      `[FeedDiff] stop_times: ${repeats} row(s) repeat a stop_sequence of their trip; they show as added or removed`
    );
  }
  return out;
}

/** Trip `ids` compared row by row, read from both stores now. */
export function stopTimesTrip(
  ref: ReferenceStore,
  live: ReferenceStore,
  ids: GroupIds,
  maps: RenameMaps
): GroupComparison {
  const cmp = new CellComparer(TABLE, columnsOf(ref, live, TABLE), maps);
  const a = ref.hasTable(TABLE) ? ref.stopTimesForTrip(ids.ref) : [];
  const b = live.hasTable(TABLE) ? live.stopTimesForTrip(ids.live) : [];
  return new GroupComparer(cmp, 'stop_sequence').compare(a, b);
}
