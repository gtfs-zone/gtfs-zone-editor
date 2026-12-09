/**
 * Deletes rows the unused-row cleanups found, as one patch: each row with the
 * rows that only describe it (a shape's points, a service's calendar_dates, a
 * route's route_networks, translations naming the row).
 */

import type { ValidationEntity } from '../modules/gtfs-validator';
import type { EditorFeed, FeedRow } from '../feed/editor-feed';
import { deleteOp } from '../feed/patch-build';
import type { SingleGTFSPatch } from '../types/patch';
import { t } from '../i18n/messages';

export interface UnusedDeleteResult {
  /** Entities deleted. */
  deleted: number;
  /** Rows deleted with them in other files. */
  attached: number;
  /** Entities that no longer exist. */
  missing: number;
}

/** The rows of one entity in its own file and in attached files. */
interface EntityRows {
  own: { table: string; row: FeedRow }[];
  attached: { table: string; row: FeedRow }[];
}

async function rowsOf(
  feed: EditorFeed,
  table: string,
  ids: string[]
): Promise<Map<string, EntityRows>> {
  const out = new Map<string, EntityRows>();
  const entry = (id: string): EntityRows => {
    let rows = out.get(id);
    if (!rows) {
      rows = { own: [], attached: [] };
      out.set(id, rows);
    }
    return rows;
  };

  if (table === 'shapes') {
    for (const id of ids) {
      const points = (await feed.read('shapeRows', id)) as FeedRow[];
      for (const row of points) {
        entry(id).own.push({ table, row });
      }
    }
  } else if (table === 'calendar') {
    const cond = [{ col: 'service_id', in: ids }];
    for (const row of await feed.where('calendar', cond)) {
      entry(row.service_id ?? '').own.push({ table, row });
    }
    for (const row of await feed.where('calendar_dates', cond)) {
      entry(row.service_id ?? '').own.push({ table: 'calendar_dates', row });
    }
  } else {
    const rows = await feed.byKeys(table, ids);
    rows.forEach((row, i) => {
      if (row) {
        entry(ids[i]).own.push({ table, row });
      }
    });
  }

  const found = [...out.keys()];
  if (table === 'routes' && found.length > 0) {
    const links = await feed.where('route_networks', [
      { col: 'route_id', in: found },
    ]);
    for (const row of links) {
      entry(row.route_id ?? '').attached.push({ table: 'route_networks', row });
    }
  }
  if (found.length > 0) {
    const wanted = new Set(found);
    const translations = await feed.where('translations', [
      { col: 'table_name', eq: table },
    ]);
    for (const row of translations) {
      const id = row.record_id ?? '';
      if (wanted.has(id)) {
        entry(id).attached.push({ table: 'translations', row });
      }
    }
  }
  return out;
}

export async function deleteUnusedRows(
  entities: ValidationEntity[],
  feed: EditorFeed
): Promise<UnusedDeleteResult> {
  const result: UnusedDeleteResult = { deleted: 0, attached: 0, missing: 0 };
  const byTable = new Map<string, string[]>();
  for (const entity of entities) {
    const table = entity.file.replace(/\.txt$/, '');
    byTable.set(table, [...(byTable.get(table) ?? []), entity.id]);
  }

  const attachedOps: SingleGTFSPatch[] = [];
  const ownOps: SingleGTFSPatch[] = [];
  for (const [table, ids] of byTable) {
    const wanted = [...new Set(ids)];
    const rows = await rowsOf(feed, table, wanted);
    result.missing += wanted.length - rows.size;
    for (const entity of rows.values()) {
      result.deleted += 1;
      result.attached += entity.attached.length;
      for (const { table: rowTable, row } of entity.attached) {
        attachedOps.push(deleteOp(rowTable, row));
      }
      for (const { table: rowTable, row } of entity.own) {
        ownOps.push(deleteOp(rowTable, row));
      }
    }
  }

  if (result.deleted === 0) {
    console.log('[UnusedDelete] nothing to delete');
    return result;
  }
  console.log(
    `[UnusedDelete] deleting ${result.deleted} unused entities (${ownOps.length} rows, ${attachedOps.length} attached)`
  );
  await feed.apply(
    [...attachedOps, ...ownOps],
    t('fix.deleteUnusedLabel', {
      count: result.deleted,
      file: entities[0].file,
    })
  );
  return result;
}

/** The one-line notification text for a finished run. */
export function describeUnusedDelete(result: UnusedDeleteResult): string {
  const parts = [t('fix.deletedUnused', { count: result.deleted })];
  if (result.attached > 0) {
    parts.push(t('fix.removedAttached', { count: result.attached }));
  }
  if (result.missing > 0) {
    parts.push(t('fix.skippedMissing', { count: result.missing }));
  }
  return parts.join('; ');
}
