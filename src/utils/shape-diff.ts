/**
 * What a shape's diff entity says in numbers: its rows added, removed and
 * changed, and the point count and length on each side (ADR 0001).
 */

import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { metres } from 'gtfs-zone-web-common/gtfs/store/along-shape';
import type { DiffRowCounts } from '../feed/diff-groups';
import type { DiffGroupEntity } from '../feed/feed-diff';

/** A shapes.txt row; `Shapes` and the store's `Row` both fit. */
type ShapePoint = Record<string, unknown>;

/** Sum of the haversine distances between consecutive points, in metres. */
export function shapeLength(rows: readonly ShapePoint[]): number {
  let total = 0;
  for (let i = 1; i < rows.length; i++) {
    total += metres(
      [Number(rows[i - 1].shape_pt_lon), Number(rows[i - 1].shape_pt_lat)],
      [Number(rows[i].shape_pt_lon), Number(rows[i].shape_pt_lat)]
    );
  }
  return total;
}

export interface ShapeDiffStats {
  rows: DiffRowCounts;
  referencePoints: number;
  livePoints: number;
  /** Metres. */
  referenceLength: number;
  /** Metres. */
  liveLength: number;
}

/**
 * Counts and lengths of both sides. The entity's pairs are already in
 * sequence order, so each side's rows read off them in drawing order.
 */
export function shapeDiffStats(entity: DiffGroupEntity): ShapeDiffStats {
  const reference: Row[] = [];
  const live: Row[] = [];
  for (const pair of entity.pairs) {
    if (pair.reference) {
      reference.push(pair.reference);
    }
    if (pair.live) {
      live.push(pair.live);
    }
  }
  return {
    rows: entity.rows,
    referencePoints: reference.length,
    livePoints: live.length,
    referenceLength: shapeLength(reference),
    liveLength: shapeLength(live),
  };
}
