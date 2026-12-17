/**
 * The Changes list groups the diff by file and links each entry to the page
 * that edits it: store tables show as their file names, a file is listed only
 * when something in it differs, a removed entity opens its read-only page, and a
 * trip-bound entry opens its trip's timetable. A `locations.geojson` feature
 * opens its zone page.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import type { DiffCounts } from '../src/feed/feed-diff';
import {
  diffEntryLabel,
  diffEntryPage,
  diffEntryTripId,
  diffFileName,
  diffFileRows,
} from '../src/utils/diff-changes';

function counts(partial: Partial<DiffCounts>): DiffCounts {
  return {
    added: 0,
    removed: 0,
    changed: 0,
    formatting: 0,
    renamed: 0,
    addedColumns: [],
    removedColumns: [],
    ...partial,
  };
}

describe('diffFileRows', () => {
  it('names store tables as files', () => {
    expect(diffFileName('stops')).toBe('stops.txt');
  });

  it('lists differing files, most entries first, then by name', () => {
    const rows = diffFileRows({
      stops: counts({ added: 1, changed: 1 }),
      routes: counts({ removed: 2 }),
      agency: counts({ changed: 2 }),
      calendar: counts({}),
      trips: counts({ addedColumns: ['wheelchair_accessible'] }),
    });
    expect(rows.map((r) => [r.file, r.total])).toEqual([
      ['agency.txt', 2],
      ['routes.txt', 2],
      ['stops.txt', 2],
      ['trips.txt', 0],
    ]);
  });
});

describe('diffEntryPage', () => {
  const changed = (key: string) => ({ kind: 'changed' as const, key });

  it('opens entity pages by the key', () => {
    expect(diffEntryPage('stops', changed('S1'), null)).toEqual({
      type: 'stop',
      stop_id: 'S1',
    });
    expect(diffEntryPage('routes', changed('R1'), null)).toEqual({
      type: 'route',
      route_id: 'R1',
    });
    expect(
      diffEntryPage('calendar_dates', changed('WK:20260101'), null)
    ).toEqual({ type: 'service', service_id: 'WK' });
    expect(diffEntryPage('shapes', changed('sh:1'), null)).toEqual({
      type: 'shape',
      shape_id: 'sh:1',
    });
    expect(diffEntryPage('agency', changed(''), null)).toEqual({
      type: 'agency',
      agency_id: '',
    });
  });

  it('opens removed entities on their read-only page', () => {
    expect(
      diffEntryPage('stops', { kind: 'removed', key: 'S1' }, null)
    ).toEqual({ type: 'removed', table: 'stops', key: 'S1' });
    // Not through the trip's timetable: the trip is gone from live.
    expect(
      diffEntryPage('stop_times', { kind: 'removed', key: 'T1' }, null)
    ).toEqual({ type: 'removed', table: 'stop_times', key: 'T1' });
    // Composite keys stay whole; the page reads them back from the diff.
    expect(
      diffEntryPage(
        'calendar_dates',
        { kind: 'removed', key: 'WK:20260101' },
        null
      )
    ).toEqual({ type: 'removed', table: 'calendar_dates', key: 'WK:20260101' });
    expect(
      diffEntryPage('fare_rules', { kind: 'removed', key: 'route_id=R1' }, null)
    ).toEqual({ type: 'removed', table: 'fare_rules', key: 'route_id=R1' });
    expect(diffEntryTripId('stop_times', { kind: 'removed', key: 'T1' })).toBe(
      null
    );
  });

  it('opens a trip-bound entry in its trip timetable', () => {
    const trip = {
      trip_id: 'T1',
      route_id: 'R1',
      service_id: 'WK',
      direction_id: '0',
    };
    expect(diffEntryTripId('stop_times', changed('T1'))).toBe('T1');
    expect(diffEntryTripId('frequencies', changed('T1:06:00:00'))).toBe('T1');
    expect(diffEntryTripId('stops', changed('S1'))).toBe(null);
    expect(diffEntryPage('stop_times', changed('T1'), trip)).toEqual({
      type: 'home',
      modal: {
        type: 'timetable',
        route_id: 'R1',
        service_id: 'WK',
        direction_id: '0',
        trip_id: 'T1',
      },
    });
    expect(diffEntryPage('trips', changed('T1'), null)).toBe(null);
  });

  it('opens a zone feature on its zone page', () => {
    expect(diffEntryPage('locations.geojson', changed('Z1'), null)).toEqual({
      type: 'zone',
      location_id: 'Z1',
    });
    expect(
      diffEntryPage('locations.geojson', { kind: 'removed', key: 'Z1' }, null)
    ).toEqual({ type: 'removed', table: 'locations.geojson', key: 'Z1' });
  });

  it('opens files with no page in their modal or in Files', () => {
    expect(diffEntryPage('fare_products', changed('P1'), null)).toEqual({
      type: 'home',
      modal: { type: 'fares', table: 'fare_products.txt' },
    });
    expect(diffEntryPage('transfers', changed('a:b'), null)).toEqual({
      type: 'home',
      modal: { type: 'transfers' },
    });
    expect(diffEntryPage('feed_info', changed('feed_info'), null)).toEqual({
      type: 'home',
    });
    expect(diffEntryPage('booking_rules', changed('B1'), null)).toEqual({
      type: 'home',
      modal: { type: 'files', table: 'booking_rules.txt' },
    });
  });

  it('opens a whole file in Files, even removed', () => {
    for (const kind of ['added', 'changed', 'removed'] as const) {
      expect(diffEntryPage('notes.md', { kind, key: '' }, null)).toEqual({
        type: 'home',
        modal: { type: 'files', table: 'notes.md' },
      });
    }
  });
});

describe('diffEntryLabel', () => {
  it('names a whole-file entry by its file', () => {
    expect(diffEntryLabel('notes.md', '')).toBe('notes.md');
    expect(diffEntryLabel('locations.geojson', 'z1')).toBe('z1');
    expect(diffEntryLabel('stops', 'S1')).toBe('S1');
  });
});
