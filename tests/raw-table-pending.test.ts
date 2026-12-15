/**
 * A raw file table save takes only cells committed on blur/Enter, so each
 * committed cell is one patch and a cell still being typed in keeps its
 * pending value and its value at focus.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#patch-system
 */

import { describe, expect, it } from 'vitest';
import {
  splitPendingCells,
  type PendingCell,
} from '../src/utils/raw-table-pending';

const cell = (
  rowIndex: number,
  col: string,
  value: string,
  committed: boolean
): [string, PendingCell] => [
  `${rowIndex}-${col}`,
  { rowIndex, col, value, committed },
];

describe('splitPendingCells', () => {
  it('leaves a cell being typed in pending with its focus snapshot', () => {
    const pending = new Map([
      cell(0, 'stop_name', 'Y', true),
      cell(1, 'stop_name', 'X half', false),
    ]);
    const before = new Map([
      [0, { stop_id: 'a', stop_name: 'y0' }],
      [1, { stop_id: 'b', stop_name: 'x0' }],
    ]);

    const split = splitPendingCells(pending, before, false);

    expect([...split.taken.keys()]).toEqual(['0-stop_name']);
    expect([...split.kept.keys()]).toEqual(['1-stop_name']);
    expect([...split.rows.keys()]).toEqual([0]);
    expect(split.rows.get(0)?.after).toEqual({ stop_id: 'a', stop_name: 'Y' });
    expect(split.keptBefore.get(1)).toEqual({ stop_id: 'b', stop_name: 'x0' });
  });

  it('keeps a same-row half-typed value out of the stored row', () => {
    const pending = new Map([
      cell(0, 'stop_name', 'Y', true),
      cell(0, 'stop_code', 'X half', false),
    ]);
    const before = new Map([
      [0, { stop_id: 'a', stop_name: 'y0', stop_code: 'x0' }],
    ]);

    const split = splitPendingCells(pending, before, false);

    expect(split.rows.get(0)).toEqual({
      before: { stop_id: 'a', stop_name: 'y0', stop_code: 'x0' },
      after: { stop_id: 'a', stop_name: 'Y', stop_code: 'x0' },
    });
    // The kept cell's snapshot is the row as stored, with its value at focus
    expect(split.keptBefore.get(0)).toEqual({
      stop_id: 'a',
      stop_name: 'Y',
      stop_code: 'x0',
    });
  });

  it('takes uncommitted cells too when saving all', () => {
    const pending = new Map([cell(0, 'stop_name', 'X half', false)]);
    const before = new Map([[0, { stop_id: 'a', stop_name: 'x0' }]]);

    const split = splitPendingCells(pending, before, true);

    expect(split.kept.size).toBe(0);
    expect(split.rows.get(0)?.after.stop_name).toBe('X half');
  });

  it('throws when a pending row has no snapshot', () => {
    const pending = new Map([cell(0, 'stop_name', 'Y', true)]);
    expect(() => splitPendingCells(pending, new Map(), false)).toThrow();
  });
});
