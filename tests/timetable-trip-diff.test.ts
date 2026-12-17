/**
 * The timetable hides no trip difference: added and changed trip columns are
 * tinted in their state's colour, and every trip the reference ran in the
 * shown route (by its live or reference id), service and direction that live
 * no longer has is listed under the grid, escaped, and only those.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import type { DiffEntity } from '../src/feed/feed-diff';
import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import {
  removedTripsOf,
  renderRemovedTrips,
  tripColumnTint,
} from '../src/utils/timetable-trip-diff';

function removed(reference: Row): DiffEntity {
  return {
    key: reference.trip_id ?? '',
    kind: 'removed',
    changed: [],
    formatting: false,
    reference,
    live: null,
  };
}

const SHOWN = { routeIds: ['R1'], service_id: 'WK', direction_id: '0' };

describe('removedTripsOf', () => {
  it('keeps only trips of the shown route, service and direction, by id', () => {
    const rows = removedTripsOf(
      [
        removed({
          trip_id: 'T2',
          route_id: 'R1',
          service_id: 'WK',
          direction_id: '0',
        }),
        removed({
          trip_id: 'T1',
          route_id: 'R1',
          service_id: 'WK',
          direction_id: '0',
        }),
        removed({
          trip_id: 'T3',
          route_id: 'R2',
          service_id: 'WK',
          direction_id: '0',
        }),
        removed({
          trip_id: 'T4',
          route_id: 'R1',
          service_id: 'SA',
          direction_id: '0',
        }),
        removed({
          trip_id: 'T5',
          route_id: 'R1',
          service_id: 'WK',
          direction_id: '1',
        }),
      ],
      SHOWN
    );
    expect(rows.map((r) => r.trip_id)).toEqual(['T1', 'T2']);
  });

  it('puts a trip with no direction_id in the empty direction', () => {
    const entity = removed({ trip_id: 'T1', route_id: 'R1', service_id: 'WK' });
    expect(
      removedTripsOf([entity], { ...SHOWN, direction_id: '' })
    ).toHaveLength(1);
    expect(removedTripsOf([entity], SHOWN)).toHaveLength(0);
  });

  it("matches a renamed route's reference id", () => {
    const entity = removed({
      trip_id: 'T1',
      route_id: 'OLD',
      service_id: 'WK',
      direction_id: '0',
    });
    expect(
      removedTripsOf([entity], { ...SHOWN, routeIds: ['R1', 'OLD'] })
    ).toHaveLength(1);
  });

  it('ignores entities that are not removed', () => {
    const entity: DiffEntity = {
      ...removed({
        trip_id: 'T1',
        route_id: 'R1',
        service_id: 'WK',
        direction_id: '0',
      }),
      kind: 'changed',
    };
    expect(removedTripsOf([entity], SHOWN)).toEqual([]);
  });
});

describe('tripColumnTint', () => {
  it('tints added and changed columns only', () => {
    expect(tripColumnTint({ kind: 'added' })).toContain('bg-success');
    expect(tripColumnTint({ kind: 'changed' })).toContain('bg-warning');
    expect(tripColumnTint({ kind: 'removed' })).toBe('');
    expect(tripColumnTint(null)).toBe('');
  });
});

describe('renderRemovedTrips', () => {
  it('renders nothing when no trip was removed', () => {
    expect(renderRemovedTrips([])).toBe('');
  });

  it('lists each trip with its headsign, escaped', () => {
    const html = renderRemovedTrips([
      { trip_id: 'T<1>', trip_headsign: 'North & South' },
      { trip_id: 'T2' },
    ]);
    expect(html).toContain('T&lt;1&gt;');
    expect(html).toContain('North &amp; South');
    expect(html.match(/data-removed-trip=/g)).toHaveLength(2);
    expect(html).toContain('status-error');
  });
});
