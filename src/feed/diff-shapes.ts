/**
 * shapes diff, per shape (runs in the feed worker).
 *
 * Shapes pair by shape_id, points by shape_pt_sequence (see
 * `diff-groups.ts`). Every shape is read with `shapeRows`, so edits are
 * seen, and compared cell by cell: lat, lon and shape_dist_traveled compare
 * as numbers, with no distance tolerance.
 */

import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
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
  type GroupResult,
} from './diff-groups';
import type { ReferenceStore } from './feed-reference';

const TABLE = 'shapes';
const SEQ = 'shape_pt_sequence';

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
  const addPresent = (present: Set<string>, rows: Row[]): void => {
    for (const col of presentColumns(rows)) {
      present.add(col);
    }
  };
  const inA = new Set(idsA);
  const inB = new Set(idsB);
  let repeats = 0;
  for (const id of idsA) {
    const a = ref.shapeRows(id);
    addPresent(presentA, a);
    if (!inB.has(id)) {
      out.entries.set(id, oneSided('removed', a.length));
      continue;
    }
    const b = live.shapeRows(id);
    addPresent(presentB, b);
    const c = cmp.compare(a, b);
    repeats += c.repeats;
    const entry = pairEntry(c);
    if (entry) {
      out.entries.set(id, entry);
    }
  }
  for (const id of idsB) {
    if (!inA.has(id)) {
      const b = live.shapeRows(id);
      addPresent(presentB, b);
      out.entries.set(id, oneSided('added', b.length));
    }
  }
  // shapes on one side only are all added or removed: no column list.
  if (idsA.length > 0 && idsB.length > 0) {
    oneSidedColumns(out, cols, presentA, presentB);
  }
  if (repeats > 0) {
    console.warn(
      `[FeedDiff] shapes: ${repeats} point(s) repeat a shape_pt_sequence of their shape; they show as added or removed`
    );
  }
  return out;
}

/** Shape `shapeId` compared point by point, read from both stores now. */
export function shapeGroup(
  ref: ReferenceStore,
  live: ReferenceStore,
  shapeId: string,
  maps: RenameMaps
): GroupComparison {
  const cmp = new CellComparer(TABLE, columnsOf(ref, live, TABLE), maps);
  return new GroupComparer(cmp, SEQ).compare(
    rowsOf(ref, shapeId),
    rowsOf(live, shapeId)
  );
}
