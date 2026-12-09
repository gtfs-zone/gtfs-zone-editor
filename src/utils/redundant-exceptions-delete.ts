/**
 * Deletes the calendar_dates rows the redundant_exception cleanup found, as
 * one patch. Rows are read and re-checked against the current calendar, so
 * an exception edited since the check is kept.
 */

import type { ValidationEntity } from '../modules/gtfs-validator';
import type { EditorFeed } from '../feed/editor-feed';
import { deleteOp } from '../feed/patch-build';
import type { SingleGTFSPatch } from '../types/patch';
import { t } from '../i18n/messages';
import { isRedundantException } from './redundant-exceptions';

export interface RedundantDeleteResult {
  /** Services with rows deleted. */
  services: number;
  /** calendar_dates rows deleted. */
  exceptions: number;
  /** Services whose calendar row is gone. */
  missing: number;
}

export async function deleteRedundantExceptions(
  entities: ValidationEntity[],
  feed: EditorFeed
): Promise<RedundantDeleteResult> {
  const result: RedundantDeleteResult = {
    services: 0,
    exceptions: 0,
    missing: 0,
  };
  const ids = [...new Set(entities.map((entity) => entity.id))];
  const calendars = await feed.byKeys('calendar', ids);
  const exceptions = await feed.where('calendar_dates', [
    { col: 'service_id', in: ids },
  ]);

  const ops: SingleGTFSPatch[] = [];
  for (const [i, id] of ids.entries()) {
    const calendar = calendars[i];
    if (!calendar) {
      result.missing += 1;
      continue;
    }
    const redundant = exceptions.filter(
      (row) => row.service_id === id && isRedundantException(calendar, row)
    );
    if (redundant.length > 0) {
      result.services += 1;
      result.exceptions += redundant.length;
      ops.push(...redundant.map((row) => deleteOp('calendar_dates', row)));
    }
  }

  if (ops.length === 0) {
    console.log('[RedundantExceptions] nothing to delete');
    return result;
  }
  console.log(
    `[RedundantExceptions] deleting ${ops.length} calendar_dates rows of ${result.services} services`
  );
  await feed.apply(
    ops,
    t('fix.deleteRedundantLabel', {
      exceptions: t('count.exceptions', { count: result.exceptions }),
      services: t('count.services', { count: result.services }),
    })
  );
  return result;
}

/** The one-line notification text for a finished run. */
export function describeRedundantDelete(result: RedundantDeleteResult): string {
  const parts = [
    t('fix.deletedRedundant', {
      exceptions: t('count.exceptions', { count: result.exceptions }),
      services: t('count.services', { count: result.services }),
    }),
  ];
  if (result.missing > 0) {
    parts.push(t('fix.skippedMissing', { count: result.missing }));
  }
  return parts.join('; ');
}
