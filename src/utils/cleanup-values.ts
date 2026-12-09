/**
 * Writes the value a cleanup proposed (`entity.cleanup.after`) into each
 * entity's field, as one patch. A row that is gone, or whose field no longer
 * holds the value the check read, is skipped and counted.
 */

import type { ValidationEntity } from '../modules/gtfs-validator';
import type { EditorFeed, FeedRow } from '../feed/editor-feed';
import { updateOp } from '../feed/patch-build';
import type { SingleGTFSPatch } from '../types/patch';

export interface CleanupValuesResult {
  written: number;
  /** Rows that no longer exist. */
  skippedMissing: number;
  /** Rows whose field changed since the check. */
  skippedStale: number;
}

export async function applyCleanupValues(
  entities: ValidationEntity[],
  feed: EditorFeed,
  label: string
): Promise<CleanupValuesResult> {
  const result: CleanupValuesResult = {
    written: 0,
    skippedMissing: 0,
    skippedStale: 0,
  };
  const ops: SingleGTFSPatch[] = [];
  const byFile = new Map<string, ValidationEntity[]>();
  for (const entity of entities) {
    byFile.set(entity.file, [...(byFile.get(entity.file) ?? []), entity]);
  }
  for (const [file, fileEntities] of byFile) {
    const table = file.replace(/\.txt$/, '');
    const rows = await feed.byKeys(
      table,
      fileEntities.map((entity) => entity.id)
    );
    fileEntities.forEach((entity, i) => {
      const row: FeedRow | null = rows[i];
      const after = entity.cleanup?.after;
      if (after === undefined) {
        throw new Error(
          `[CleanupValues] ${file} ${entity.id} has no proposed value`
        );
      }
      if (!row) {
        result.skippedMissing += 1;
        return;
      }
      if (String(row[entity.field] ?? '') !== entity.value) {
        result.skippedStale += 1;
        return;
      }
      const op = updateOp(table, row, { ...row, [entity.field]: after });
      if (op) {
        ops.push(op);
        result.written += 1;
      }
    });
  }
  if (ops.length === 0) {
    console.log('[CleanupValues] nothing to write');
    return result;
  }
  console.log(`[CleanupValues] writing ${ops.length} values: ${label}`);
  await feed.apply(ops, label);
  return result;
}
