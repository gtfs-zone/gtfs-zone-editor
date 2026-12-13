/**
 * Diff cells: formatting-only differences are flagged, none hidden. A cell
 * that differs only in formatting (number, time, colour, absent column vs
 * `""`) is "formatting", never "equal"; ids and text never normalize.
 * https://github.com/gtfs-zone/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import {
  canonFor,
  CellComparer,
  entityOf,
  presentColumns,
  type RenameMaps,
} from '../src/feed/diff-cells';

const noRenames = (): RenameMaps => ({
  agency_id: new Map(),
  route_id: new Map(),
  stop_id: new Map(),
  service_id: new Map(),
  shape_id: new Map(),
  trip_id: new Map(),
});

/** Compare one cell of `table.col`, the column present on both sides. */
function cell(table: string, col: string, a: string, b: string) {
  const present = new Set([col]);
  return new CellComparer(table, [col], noRenames(), present, present).cell(
    0,
    a,
    b
  );
}

describe('CellComparer', () => {
  it('flags formatting-only differences', () => {
    expect(cell('stops', 'stop_lat', '1.0', '1')).toBe('formatting');
    expect(cell('stop_times', 'arrival_time', '8:00:00', '08:00:00')).toBe(
      'formatting'
    );
    expect(cell('routes', 'route_color', 'ff0000', 'FF0000')).toBe(
      'formatting'
    );
    expect(cell('routes', 'route_type', '03', '3')).toBe('formatting');
  });

  it('treats an absent column vs "" as formatting', () => {
    const cols = ['wheelchair_boarding'];
    const comparer = new CellComparer(
      'stops',
      cols,
      noRenames(),
      new Set(),
      presentColumns([
        { wheelchair_boarding: '' },
        { wheelchair_boarding: '1' },
      ])
    );
    expect(comparer.cell(0, undefined, '')).toBe('formatting');
    expect(comparer.cell(0, '', '')).toBe('formatting');
    expect(comparer.cell(0, undefined, '1')).toBe('changed');
  });

  it('treats a column absent on both sides as equal', () => {
    const comparer = new CellComparer(
      'stops',
      ['zone_id'],
      noRenames(),
      new Set(),
      new Set()
    );
    expect(comparer.cell(0, undefined, '')).toBe('equal');
    expect(comparer.cell(0, '', '')).toBe('equal');
  });

  it('treats enum 0 vs "" as a change', () => {
    expect(cell('stops', 'location_type', '0', '')).toBe('changed');
  });

  it('never normalizes ids or text', () => {
    expect(cell('stops', 'stop_id', '007', '7')).toBe('changed');
    expect(cell('stops', 'stop_name', 'Main St', 'main st')).toBe('changed');
  });

  it('reports equal cells as equal', () => {
    expect(cell('stops', 'stop_name', 'Main St', 'Main St')).toBe('equal');
  });

  it('applies renames to id columns', () => {
    const maps = noRenames();
    maps.stop_id.set('A', 'B');
    const present = new Set(['parent_station']);
    const comparer = new CellComparer(
      'stops',
      ['parent_station'],
      maps,
      present,
      present
    );
    expect(comparer.cell(0, 'A', 'B')).toBe('renamed');
    expect(comparer.mapped(0, 'A')).toBe('B');
  });
});

describe('entityOf', () => {
  it('names the entity an id or foreign key column refers to', () => {
    expect(entityOf('trips', 'route_id')).toBe('route_id');
    expect(entityOf('stops', 'parent_station')).toBe('stop_id');
    expect(entityOf('stops', 'stop_name')).toBeNull();
  });
});

describe('presentColumns', () => {
  it('drops columns empty in every row', () => {
    expect(
      presentColumns([
        { a: '', b: '1' },
        { a: '', b: '' },
      ])
    ).toEqual(new Set(['b']));
  });
});

describe('canonFor', () => {
  it('maps formatting variants to one form', () => {
    expect(canonFor('stops', 'stop_lat')?.('1.50')).toBe('1.5');
    expect(canonFor('stop_times', 'arrival_time')?.('8:00:00')).toBe('28800');
    expect(canonFor('routes', 'route_color')?.('FF0000')).toBe('ff0000');
    expect(canonFor('stops', 'stop_id')).toBeNull();
  });
});
