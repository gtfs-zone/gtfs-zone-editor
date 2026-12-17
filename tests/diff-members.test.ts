/**
 * Cells listing several members show what the diff added and removed (ADR
 * 0001, nothing hidden): a removed row whose group is still live shows as a
 * struck member there and not twice, a group added whole marks no member, a
 * member moved to another group is added there and removed from the old one,
 * and a pane's tab sums the counts of every table it shows.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 */

import { describe, expect, it } from 'vitest';
import type { DiffCounts } from '../src/feed/feed-diff';
import {
  absorbRemovedRows,
  diffTabCountsHtml,
  joinMemberChanges,
  joinPairKey,
  listMemberDiffs,
} from '../src/utils/diff-members';

describe('absorbRemovedRows', () => {
  const groups = [
    [
      { id: 'P1', media: 'card' },
      { id: 'P1', media: 'app' },
    ],
    [{ id: 'P2', media: 'card' }],
  ];

  it('takes a removed row into the group sharing its other fields', () => {
    const { absorbed, ghosts } = absorbRemovedRows(
      groups,
      [{ id: 'P1', media: 'cash' }],
      ['id']
    );
    expect(absorbed).toEqual([[{ id: 'P1', media: 'cash' }], []]);
    expect(ghosts).toEqual([]);
  });

  it('leaves a removed row with no live group as a ghost', () => {
    const { absorbed, ghosts } = absorbRemovedRows(
      groups,
      [{ id: 'P3', media: 'card' }],
      ['id']
    );
    expect(absorbed).toEqual([[], []]);
    expect(ghosts).toEqual([{ id: 'P3', media: 'card' }]);
  });
});

describe('listMemberDiffs', () => {
  it('marks values only added rows hold, then removed reference values', () => {
    expect(
      listMemberDiffs(
        [
          { value: 'card', kind: null },
          { value: 'app', kind: 'added' },
          { value: 'card', kind: 'added' },
        ],
        ['cash', 'card']
      )
    ).toEqual([
      { value: 'card', diff: null },
      { value: 'app', diff: 'added' },
      { value: 'cash', diff: 'removed' },
    ]);
  });

  it('marks nothing added when the whole group was added', () => {
    expect(
      listMemberDiffs(
        [
          { value: 'card', kind: 'added' },
          { value: 'app', kind: 'added' },
        ],
        []
      )
    ).toEqual([
      { value: 'card', diff: null },
      { value: 'app', diff: null },
    ]);
  });
});

describe('joinMemberChanges', () => {
  it('counts a moved member as added to the new group and removed from the old', () => {
    const { added, removed } = joinMemberChanges(
      [
        {
          row: { network_id: 'N2', route_id: 'R1' },
          entity: {
            kind: 'changed',
            reference: { network_id: 'N1', route_id: 'R1' },
          },
        },
        {
          row: { network_id: 'N1', route_id: 'R2' },
          entity: { kind: 'added', reference: null },
        },
        { row: { network_id: 'N1', route_id: 'R3' }, entity: null },
      ],
      [{ network_id: 'N1', route_id: 'R4' }],
      'network_id',
      'route_id'
    );
    expect([...added].sort()).toEqual(
      [joinPairKey('N1', 'R2'), joinPairKey('N2', 'R1')].sort()
    );
    expect(Object.fromEntries(removed)).toEqual({ N1: ['R4', 'R1'] });
  });

  it('never removes a pair still present live', () => {
    const { removed } = joinMemberChanges(
      [{ row: { area_id: 'A', stop_id: 'S' }, entity: null }],
      [{ area_id: 'A', stop_id: 'S' }],
      'area_id',
      'stop_id'
    );
    expect(removed.size).toBe(0);
  });
});

describe('diffTabCountsHtml', () => {
  const counts = (partial: Partial<DiffCounts>): DiffCounts => ({
    added: 0,
    removed: 0,
    changed: 0,
    formatting: 0,
    renamed: 0,
    addedColumns: [],
    removedColumns: [],
    ...partial,
  });

  it('sums the tables a pane shows', () => {
    const html = diffTabCountsHtml([
      counts({ added: 1, removed: 2 }),
      counts({ added: 3 }),
      null,
    ]);
    expect(html).toContain('>+4<');
    expect(html).toContain('>-2<');
    expect(html).not.toContain('~');
  });

  it('shows a dot when only columns differ, and nothing when nothing does', () => {
    expect(diffTabCountsHtml([counts({ addedColumns: ['x'] })])).toContain(
      'data-diff-dot="columnAdded"'
    );
    expect(diffTabCountsHtml([counts({}), null])).toBe('');
  });
});
