/**
 * A table row finds its own diff entry: entries are keyed like patches, so a
 * row of an all-fields table matches whatever empty or missing columns it
 * carries, rows sharing a key take that key's live entries (`K`, `K#2`) in
 * order and never a removed one, and a table showing a slice lists only the
 * removed rows of that slice.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 */

import { describe, expect, it } from 'vitest';
import type { DiffEntity, DiffKind } from '../src/feed/feed-diff';
import {
  diffRowKey,
  ghostRows,
  matchDiffKeys,
  removedDiffKeys,
} from '../src/utils/diff-table';

function entries(list: [string, DiffKind][]): Map<string, { kind: DiffKind }> {
  return new Map(list.map(([key, kind]) => [key, { kind }]));
}

describe('diffRowKey', () => {
  it('keys a natural-key row by its id', () => {
    expect(diffRowKey('stops', { stop_id: 'S1', stop_name: 'One' })).toBe('S1');
  });

  it('keys a composite-key row like a patch', () => {
    expect(
      diffRowKey('calendar_dates', {
        service_id: 'WK',
        date: '20260101',
        exception_type: '2',
      })
    ).toBe('WK:20260101');
  });

  it('drops empty and missing columns of an all-fields row', () => {
    const key = diffRowKey('transfers', {
      from_stop_id: 'A',
      to_stop_id: 'B',
      transfer_type: 0,
      min_transfer_time: '',
      from_route_id: undefined,
      to_route_id: null,
    });
    expect(key).toBe(
      diffRowKey('transfers', {
        transfer_type: '0',
        to_stop_id: 'B',
        from_stop_id: 'A',
      })
    );
    expect(key).not.toContain('min_transfer_time');
    expect(key).not.toContain('undefined');
  });

  it('falls back to every column for a row missing its key', () => {
    expect(diffRowKey('stops', { stop_name: 'One', zone_id: '' })).toBe(
      'stop_name=One'
    );
  });
});

describe('matchDiffKeys', () => {
  it('gives unchanged rows no entry', () => {
    expect(matchDiffKeys(['A', 'B'], entries([['B', 'changed']]))).toEqual([
      null,
      'B',
    ]);
  });

  it('hands duplicate rows their numbered entries in order', () => {
    const e = entries([
      ['K', 'added'],
      ['K#2', 'changed'],
    ]);
    expect(matchDiffKeys(['K', 'X', 'K', 'K'], e)).toEqual([
      'K',
      null,
      'K#2',
      null,
    ]);
  });

  it('never matches a live row to a removed entry', () => {
    const e = entries([
      ['K', 'removed'],
      ['K#2', 'added'],
    ]);
    expect(matchDiffKeys(['K'], e)).toEqual(['K#2']);
    expect(matchDiffKeys(['R'], entries([['R', 'removed']]))).toEqual([null]);
  });
});

describe('removed rows', () => {
  const removed = (reference: Record<string, string>) =>
    ({ kind: 'removed', reference }) as Pick<DiffEntity, 'kind' | 'reference'>;

  it('lists the keys of removed entries only', () => {
    expect(
      removedDiffKeys(
        entries([
          ['A', 'removed'],
          ['B', 'changed'],
          ['C#2', 'removed'],
        ])
      )
    ).toEqual(['A', 'C#2']);
  });

  it('keeps every removed reference row without a filter', () => {
    const rows = [removed({ stop_id: 'A' }), removed({ stop_id: 'B' })];
    expect(ghostRows(rows)).toEqual([{ stop_id: 'A' }, { stop_id: 'B' }]);
  });

  it('keeps only the rows the host filter allows', () => {
    const rows = [
      removed({ from_stop_id: 'S1', to_stop_id: 'S2' }),
      removed({ from_stop_id: 'S3', to_stop_id: 'S4' }),
    ];
    expect(
      ghostRows(
        rows,
        (ref) => ref.from_stop_id === 'S1' || ref.to_stop_id === 'S1'
      )
    ).toEqual([{ from_stop_id: 'S1', to_stop_id: 'S2' }]);
  });

  it('keeps only rows carrying the table fixed values', () => {
    const rows = [
      removed({ service_id: 'WK', date: '20260101', exception_type: '2' }),
      removed({ service_id: 'WK', date: '20260102', exception_type: '1' }),
      removed({ service_id: 'SA', date: '20260103', exception_type: '2' }),
    ];
    expect(
      ghostRows(rows, undefined, { service_id: 'WK', exception_type: 2 })
    ).toEqual([{ service_id: 'WK', date: '20260101', exception_type: '2' }]);
  });

  it('skips an entity that is not removed', () => {
    expect(
      ghostRows([
        { kind: 'changed', reference: { stop_id: 'A' } } as Pick<
          DiffEntity,
          'kind' | 'reference'
        >,
      ])
    ).toEqual([]);
  });
});
