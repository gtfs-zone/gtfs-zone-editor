/**
 * Merges the duplicate sets the duplicate_shape, duplicate_service and
 * duplicate_stop cleanups found, as one patch: every row naming a merged id
 * names the kept one instead, then the merged ids' own rows (a shape's points,
 * a service's calendar and calendar_dates rows, a stop's row) and
 * translations are deleted. Each member is read again and merged only if it
 * still matches the kept row.
 */

import type { ValidationEntity } from '../modules/gtfs-validator';
import type { EditorFeed, FeedRow } from '../feed/editor-feed';
import { deleteOp, insertOp, updateOp } from '../feed/patch-build';
import type { SingleGTFSPatch } from '../types/patch';
import { t } from '../i18n/messages';
import { CONFIG } from '../config';
import { sameShape, sameStop, serviceSignature } from './duplicate-sets';
import { generateCompositeKeyFromRecord } from './gtfs-primary-keys';
import { fieldIsPartOfKey } from './rename-entity';
import { unusedTarget, usageRefs } from './unused-rows';

export interface MergeResult {
  /** Ids merged into another and deleted. */
  merged: number;
  /** Rows elsewhere rewritten to the kept id. */
  repointed: number;
  /** Members that changed since the check, or whose kept row is gone. */
  stale: number;
}

/** A merged id's own rows, by table. */
type OwnRows = { table: string; row: FeedRow }[];

async function ownRows(
  feed: EditorFeed,
  table: string,
  id: string
): Promise<OwnRows> {
  if (table === 'shapes') {
    const points = (await feed.read('shapeRows', id)) as FeedRow[];
    return points.map((row) => ({ table, row }));
  }
  if (table === 'stops') {
    const [stop] = await feed.byKeys('stops', [id]);
    return stop ? [{ table, row: stop }] : [];
  }
  const [calendar] = await feed.byKeys('calendar', [id]);
  const dates = await feed.where('calendar_dates', [
    { col: 'service_id', eq: id },
  ]);
  return [
    ...(calendar ? [{ table: 'calendar', row: calendar }] : []),
    ...dates.map((row) => ({ table: 'calendar_dates', row })),
  ];
}

/** Whether two ids' own rows describe the same shape, dates or stop. */
function sameRows(table: string, a: OwnRows, b: OwnRows): boolean {
  if (a.length === 0 || b.length === 0) {
    return false;
  }
  if (table === 'shapes') {
    return sameShape(
      a.map((r) => r.row),
      b.map((r) => r.row)
    );
  }
  if (table === 'stops') {
    return sameStop(a[0].row, b[0].row, CONFIG.DUPLICATE_STOP_RADIUS_M);
  }
  const signature = (rows: OwnRows) =>
    serviceSignature(
      rows.find((r) => r.table === 'calendar')?.row,
      rows.filter((r) => r.table === 'calendar_dates').map((r) => r.row)
    );
  return signature(a) === signature(b);
}

export async function mergeDuplicates(
  entities: ValidationEntity[],
  feed: EditorFeed
): Promise<MergeResult> {
  const result: MergeResult = { merged: 0, repointed: 0, stale: 0 };
  const file = entities[0]?.file ?? '';
  const target = unusedTarget(file);
  if (
    !target ||
    (target.table !== 'shapes' &&
      target.table !== 'calendar' &&
      target.table !== 'stops')
  ) {
    throw new Error(`[MergeDuplicates] cannot merge ${file}`);
  }
  const { table } = target;

  // Merged id to kept id, and the merged ids' own rows.
  const keepOf = new Map<string, string>();
  const deletes: SingleGTFSPatch[] = [];
  for (const entity of entities) {
    const members = entity.cleanup?.members;
    if (!members) {
      throw new Error(`[MergeDuplicates] ${file} ${entity.id} has no members`);
    }
    const kept = await ownRows(feed, table, entity.id);
    for (const id of members) {
      const rows = await ownRows(feed, table, id);
      if (!sameRows(table, kept, rows)) {
        result.stale += 1;
        continue;
      }
      keepOf.set(id, entity.id);
      deletes.push(...rows.map((r) => deleteOp(r.table, r.row)));
      result.merged += 1;
    }
  }

  if (keepOf.size === 0) {
    console.log('[MergeDuplicates] nothing to merge');
    return result;
  }
  const merged = [...keepOf.keys()];

  // Rows naming a merged id. A row whose key holds the field is deleted and
  // re-inserted under the kept id, or only deleted when that key is taken.
  const rekeyDeletes: SingleGTFSPatch[] = [];
  const inserts: SingleGTFSPatch[] = [];
  const updates: SingleGTFSPatch[] = [];
  const inserted = new Set<string>();
  for (const ref of usageRefs(target)) {
    const rows = await feed.where(ref.table, [{ col: ref.field, in: merged }]);
    if (rows.length === 0) {
      continue;
    }
    const rekeys = fieldIsPartOfKey(ref.table, ref.field);
    for (const row of rows) {
      // A merged stop that names another merged stop (parent_station) is
      // deleted, not repointed.
      if (ref.table === table && keepOf.has(row[target.field] ?? '')) {
        continue;
      }
      const after = { ...row, [ref.field]: keepOf.get(row[ref.field] ?? '')! };
      result.repointed += 1;
      if (!rekeys) {
        const op = updateOp(ref.table, row, after);
        if (op) {
          updates.push(op);
        }
        continue;
      }
      rekeyDeletes.push(deleteOp(ref.table, row));
      const key = generateCompositeKeyFromRecord(ref.table, after);
      const [taken] = await feed.byKeys(ref.table, [key]);
      if (!taken && !inserted.has(`${ref.table}\u0000${key}`)) {
        inserted.add(`${ref.table}\u0000${key}`);
        inserts.push(insertOp(ref.table, after));
      }
    }
  }

  const wanted = new Set(merged);
  const translations = (
    await feed.where('translations', [{ col: 'table_name', eq: table }])
  ).filter((row) => wanted.has(row.record_id ?? ''));

  console.log(
    `[MergeDuplicates] merging ${result.merged} ${file} ids: ${deletes.length} own rows deleted, ${result.repointed} rows repointed, ${translations.length} translations deleted`
  );
  await feed.apply(
    [
      ...rekeyDeletes,
      ...translations.map((row) => deleteOp('translations', row)),
      ...deletes,
      ...inserts,
      ...updates,
    ],
    t('fix.mergeLabel', { count: result.merged, file })
  );
  return result;
}

/** The one-line notification text for a finished run. */
export function describeMerge(result: MergeResult): string {
  const parts = [
    t('fix.merged', { count: result.merged }),
    t('fix.repointed', { count: result.repointed }),
  ];
  if (result.stale > 0) {
    parts.push(t('fix.skippedChanged', { count: result.stale }));
  }
  return parts.join('; ');
}
