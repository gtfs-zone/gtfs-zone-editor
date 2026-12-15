/**
 * Navigation follows trip deletes: deleting the trip the timetable modal
 * focuses drops it from the page state, so the URL hash no longer names a
 * trip the feed does not have, and the modal keeps its timetable.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#state-model
 */

import { describe, expect, it } from 'vitest';
import type { PageState } from '../src/types/page-state';
import { dropTripInState } from '../src/utils/timetable-trip';

const withTrip: PageState = {
  type: 'route',
  route_id: 'R1',
  modal: {
    type: 'timetable',
    route_id: 'R1',
    service_id: 'WK',
    direction_id: '0',
    trip_id: 'T42',
  },
};

describe('dropTripInState', () => {
  it('drops the deleted trip and keeps the timetable and page', () => {
    expect(dropTripInState(withTrip, 'T42')).toEqual({
      type: 'route',
      route_id: 'R1',
      modal: {
        type: 'timetable',
        route_id: 'R1',
        service_id: 'WK',
        direction_id: '0',
      },
    });
  });

  it('returns null when another trip was deleted', () => {
    expect(dropTripInState(withTrip, 'T7')).toBeNull();
  });

  it('returns null when the modal names no trip', () => {
    const state: PageState = {
      type: 'home',
      modal: { type: 'timetable', route_id: 'R1', service_id: 'WK' },
    };
    expect(dropTripInState(state, 'T42')).toBeNull();
  });

  it('returns null when no timetable modal is open', () => {
    const state: PageState = {
      type: 'route',
      route_id: 'R1',
      modal: { type: 'check' },
    };
    expect(dropTripInState(state, 'T42')).toBeNull();
  });
});
