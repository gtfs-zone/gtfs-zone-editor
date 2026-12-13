/** Pending cell edits of the raw file table, split into what a save takes. */

type CSVRow = Record<string, string | number | boolean>;

export interface PendingCell {
  rowIndex: number;
  col: string;
  value: string;
  /** Set on blur/Enter; a cell still being typed in stays false. */
  committed: boolean;
}

export interface PendingSplit<P extends PendingCell> {
  taken: Map<string, P>;
  kept: Map<string, P>;
  /** Stored row and row to store, per row with a taken cell. */
  rows: Map<number, { before: CSVRow; after: CSVRow }>;
  /** Snapshot for rows with kept cells: the row as stored once the save lands. */
  keptBefore: Map<number, CSVRow>;
}

/**
 * Take the committed cells (or all with `all`). Each row to store is its
 * snapshot plus the taken cells only, so a kept cell's half-typed value is
 * never written and its value at focus stays in its snapshot.
 */
export function splitPendingCells<P extends PendingCell>(
  pending: Map<string, P>,
  beforeRows: Map<number, CSVRow>,
  all: boolean
): PendingSplit<P> {
  const taken = new Map<string, P>();
  const kept = new Map<string, P>();
  for (const [key, cell] of pending) {
    (all || cell.committed ? taken : kept).set(key, cell);
  }

  const rows = new Map<number, { before: CSVRow; after: CSVRow }>();
  for (const cell of taken.values()) {
    const before = beforeRows.get(cell.rowIndex);
    if (!before) {
      throw new Error(`no snapshot for pending row ${cell.rowIndex}`);
    }
    let row = rows.get(cell.rowIndex);
    if (!row) {
      row = { before, after: { ...before } };
      rows.set(cell.rowIndex, row);
    }
    row.after[cell.col] = cell.value;
  }

  const keptBefore = new Map<number, CSVRow>();
  for (const cell of kept.values()) {
    const before =
      rows.get(cell.rowIndex)?.after ?? beforeRows.get(cell.rowIndex);
    if (!before) {
      throw new Error(`no snapshot for pending row ${cell.rowIndex}`);
    }
    keptBefore.set(cell.rowIndex, { ...before });
  }

  return { taken, kept, rows, keptBefore };
}
