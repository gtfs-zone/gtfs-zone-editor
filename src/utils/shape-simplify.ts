/**
 * Shape simplification over shapes.txt rows: the per-shape pass and the bulk
 * run the Check modal's cleanup issue applies to a selection of shapes.
 */

import type { EditorFeed } from '../feed/editor-feed';
import { deleteOp, insertOp } from '../feed/patch-build';
import type { Shapes } from '../types/gtfs-entities';
import { deviationMetres, simplifyIndices } from './simplify-path';
import { t } from '../i18n/messages';
import { getLocale } from 'gtfs-zone-web-common/i18n/index';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';

/**
 * A distance in feet in English and in metres elsewhere. Metres keep one
 * decimal under 10 m, so 2.44 m does not read as the 2 m stop.
 */
export function formatDistance(metres: number): string {
  return getLocale() === 'en'
    ? t('shapes.feet', { n: Math.round(metres * 3.28084) })
    : t('shapes.metres', {
        n: formatNumber(metres, {
          maximumFractionDigits: metres < 10 ? 1 : 0,
        }),
      });
}

/**
 * Drop the points a Douglas-Peucker pass at `toleranceMetres` finds redundant.
 *
 * `rows` must already be in `shape_pt_sequence` order. Endpoints are always
 * kept, survivors are renumbered 1..n, and `shape_dist_traveled` is dropped:
 * the cumulative distances no longer describe the shortened line.
 */
export function simplifyShapeRows(
  rows: Shapes[],
  toleranceMetres: number
): { rows: Shapes[]; deviation: { max: number; mean: number } } {
  const points = rows.map(
    (r) => [Number(r.shape_pt_lon), Number(r.shape_pt_lat)] as [number, number]
  );
  const kept = simplifyIndices(points, toleranceMetres);
  return {
    rows: kept.map((index, i) => {
      const row: Shapes = { ...rows[index], shape_pt_sequence: i + 1 };
      delete row.shape_dist_traveled;
      return row;
    }),
    deviation: deviationMetres(points, kept),
  };
}

export interface ShapeSimplifyResult {
  /** Shapes rewritten. */
  shapes: number;
  /** Points before and after, over the rewritten shapes. */
  from: number;
  to: number;
}

/**
 * Simplify `shapeIds` at `toleranceMetres` as one patch, so one undo restores
 * all of them. Shapes the pass leaves unchanged are skipped.
 */
export async function simplifyShapes(
  shapeIds: string[],
  feed: EditorFeed,
  toleranceMetres: number
): Promise<ShapeSimplifyResult> {
  const deletes: Shapes[] = [];
  const inserts: Shapes[] = [];
  let shapes = 0;
  for (const shapeId of new Set(shapeIds)) {
    const rows = (
      (await feed.read('shapeRows', shapeId)) as unknown as Shapes[]
    ).sort((a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence));
    const simplified = simplifyShapeRows(rows, toleranceMetres).rows;
    if (simplified.length === rows.length) {
      continue;
    }
    shapes++;
    deletes.push(...rows);
    inserts.push(...simplified);
  }
  const result = { shapes, from: deletes.length, to: inserts.length };
  if (shapes === 0) {
    console.log('[ShapeSimplify] every shape already simplified');
    return result;
  }
  // Deletes first: the renumbered points reuse the old keys.
  await feed.apply(
    [
      ...deletes.map((r) => deleteOp('shapes', r)),
      ...inserts.map((r) => insertOp('shapes', r)),
    ],
    t('shapes.labelSimplifyAll', {
      shapes: t('shapes.count', { count: shapes }),
      from: result.from,
      to: result.to,
    })
  );
  console.log(
    `[ShapeSimplify] simplified ${shapes} shapes from ${result.from} to ${result.to} points at ${toleranceMetres}m`
  );
  return result;
}

/** The notification after a run. */
export function describeShapeSimplify(result: ShapeSimplifyResult): string {
  return result.shapes === 0
    ? t('shapes.simplifyAllUnchanged')
    : t('issues.simplified', {
        shapes: t('shapes.count', { count: result.shapes }),
        from: result.from,
        to: result.to,
      });
}
