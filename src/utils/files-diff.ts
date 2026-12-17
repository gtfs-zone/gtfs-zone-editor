/**
 * The Files modal's diff pieces (ADR 0001): which summary row a listed file
 * reads, the state its dot shows, and which files exist in the reference
 * only. Pure, so they can be tested alone.
 */

import type { DiffCounts } from '../feed/feed-diff';
import { diffFileName } from './diff-changes';
import { specStoreName } from './spec-field-edit';
import type { DiffDotState } from './diff-field';

/**
 * The summary key of a file in the Files list, or null when it does not
 * differ. Non-table files sit under their file name, tables under their store
 * name (`stops.txt` under `stops`).
 */
export function fileDiffKey(
  summary: Readonly<Record<string, DiffCounts>>,
  fileName: string
): string | null {
  if (summary[fileName]) {
    return fileName;
  }
  const store = specStoreName(fileName);
  return summary[store] ? store : null;
}

/**
 * The state a file's dot shows: added or removed when every entry is, else
 * changed; formatting only when every entry is a formatting-only change.
 */
export function fileDiffDot(counts: DiffCounts): {
  state: DiffDotState;
  formatting: boolean;
} {
  const total = counts.added + counts.removed + counts.changed;
  const columns = counts.addedColumns.length + counts.removedColumns.length;
  if (total > 0 && columns === 0 && counts.added === total) {
    return { state: 'added', formatting: false };
  }
  if (total > 0 && columns === 0 && counts.removed === total) {
    return { state: 'removed', formatting: false };
  }
  return {
    state: 'changed',
    formatting:
      columns === 0 &&
      total > 0 &&
      counts.formatting === counts.changed &&
      counts.changed === total,
  };
}

/**
 * Files the summary lists that `listed` leaves out, sorted: those whose
 * every row or whose bytes exist in the reference only.
 */
export function referenceOnlyFiles(
  summary: Readonly<Record<string, DiffCounts>>,
  listed: ReadonlySet<string>
): string[] {
  return Object.keys(summary)
    .map(diffFileName)
    .filter((file) => !listed.has(file))
    .sort();
}
