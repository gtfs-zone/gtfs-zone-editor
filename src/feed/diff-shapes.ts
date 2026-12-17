/**
 * shapes diff, per shape (runs in the feed worker).
 *
 * Shapes pair by shape_id or its rename, points by shape_pt_sequence (see
 * `diff-groups.ts`). A renamed shape is changed even with the same points,
 * since shapes is the table that defines shape_id. Every shape is read with `shapeRows`, so edits are
 * seen, and compared cell by cell: lat, lon and shape_dist_traveled compare
 * as numbers, with no distance tolerance.
 */

import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { CellComparer, presentColumns } from './diff-cells';
import type { RenameMaps } from './diff-renames';
import {
  GroupComparer,
  GroupPresence,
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

const TABLE = 'shapes';
const SEQ = 'shape_pt_sequence';
export const SHAPE_ID = 'shape_id';

export function shapeIdsOf(s: ReferenceStore): string[] {
  return s.hasTable(TABLE) ? s.shapeIds() : [];
}

function rowsOf(s: ReferenceStore, shapeId: string): Row[] {
  return s.hasTable(TABLE) ? s.shapeRows(shapeId) : [];
}

/** Columns with a value in any shapes row of `s`; reads every shape. */
export function presentShapeColumns(s: ReferenceStore): Set<string> {
  const present = new Set<string>();
  for (const id of shapeIdsOf(s)) {
    for (const col of presentColumns(s.shapeRows(id))) {
      present.add(col);
    }
  }
  return present;
}

/** Per shape of `ids`, the columns with a value in any of its points. */
export function* shapeColumns(
  s: ReferenceStore,
  ids: Iterable<string>
): Iterable<[string, Set<string>]> {
  for (const id of ids) {
    yield [id, presentColumns(rowsOf(s, id))];
  }
}

/** Diff every shape of the reference against `live`. */
export function diffShapes(
  ref: ReferenceStore,
  live: ReferenceStore,
  maps: RenameMaps
): GroupResult {
  const out = emptyResult();
  const idsA = shapeIdsOf(ref);
  const idsB = shapeIdsOf(live);
  if (idsA.length === 0 && idsB.length === 0) {
    return out;
  }
  const cols = columnsOf(ref, live, TABLE);
  const cmp = new GroupComparer(new CellComparer(TABLE, cols, maps), SEQ);
  const presentA = new Set<string>();
  const presentB = new Set<string>();
  const perShape = new GroupPresence();
  const addPresent = (present: Set<string>, rows: Row[]): void => {
    for (const col of presentColumns(rows)) {
      present.add(col);
    }
  };
  const addLive = (id: string, rows: Row[]): void => {
    const cols = presentColumns(rows);
    perShape.set(id, cols);
    cols.forEach((col) => presentB.add(col));
  };
  const inB = new Set(idsB);
  const paired = new Set<string>();
  let repeats = 0;
  for (const idA of idsA) {
    const a = ref.shapeRows(idA);
    addPresent(presentA, a);
    const idB = maps.shape_id.get(idA) ?? idA;
    if (!inB.has(idB)) {
      out.entries.set(idA, oneSided('removed', a.length));
      continue;
    }
    paired.add(idB);
    const b = live.shapeRows(idB);
    addLive(idB, b);
    const c = cmp.compare(a, b);
    repeats += c.repeats;
    const entry = pairEntry(c, idA === idB ? null : idA, SHAPE_ID);
    if (entry) {
      out.entries.set(idB, entry);
    }
  }
  for (const idB of idsB) {
    if (!paired.has(idB)) {
      const b = live.shapeRows(idB);
      addLive(idB, b);
      out.entries.set(idB, oneSided('added', b.length));
    }
  }
  // shapes on one side only are all added or removed: no column list.
  if (idsA.length > 0 && idsB.length > 0) {
    oneSidedColumns(out, cols, presentA, presentB);
  }
  out.refPresent = presentA;
  out.live = perShape;
  if (repeats > 0) {
    console.warn(
      `[FeedDiff] shapes: ${repeats} point(s) repeat a shape_pt_sequence of their shape; they show as added or removed`
    );
  }
  return out;
}

/** Shape `ids` compared point by point, read from both stores now. */
export function shapeGroup(
  ref: ReferenceStore,
  live: ReferenceStore,
  ids: GroupIds,
  maps: RenameMaps
): GroupComparison {
  const cmp = new CellComparer(TABLE, columnsOf(ref, live, TABLE), maps);
  return new GroupComparer(cmp, SEQ).compare(
    rowsOf(ref, ids.ref),
    rowsOf(live, ids.live)
  );
}
