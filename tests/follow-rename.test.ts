/**
 * Navigation follows renames: when a patch renames a row's id, the page state
 * and the timetable modal on top of it are rewritten to the new id, so the URL
 * hash keeps naming the same object.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#state-model
 */

import { describe, expect, it } from 'vitest';
import type { PageState } from '../src/types/page-state';
import { followRenameInState } from '../src/utils/follow-rename';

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

describe('followRenameInState', () => {
  it('follows a trip rename into the timetable modal', () => {
    expect(followRenameInState(withTrip, 'trip_id', 'T42', 'T43')).toEqual({
      ...withTrip,
      modal: { ...withTrip.modal, trip_id: 'T43' },
    });
  });

  it('follows a route rename into the page and the modal', () => {
    expect(followRenameInState(withTrip, 'route_id', 'R1', 'R2')).toEqual({
      type: 'route',
      route_id: 'R2',
      modal: { ...withTrip.modal, route_id: 'R2' },
    });
  });

  it('follows a service rename into the modal', () => {
    expect(followRenameInState(withTrip, 'service_id', 'WK', 'WD')).toEqual({
      ...withTrip,
      modal: { ...withTrip.modal, service_id: 'WD' },
    });
  });

  it('returns null for a trip rename that names another trip', () => {
    expect(followRenameInState(withTrip, 'trip_id', 'T7', 'T8')).toBeNull();
  });

  it('returns null for a trip rename when the modal has no trip', () => {
    const state: PageState = {
      type: 'home',
      modal: { type: 'timetable', route_id: 'R1', service_id: 'WK' },
    };
    expect(followRenameInState(state, 'trip_id', 'T42', 'T43')).toBeNull();
  });

  it('returns null for an unrelated rename', () => {
    expect(followRenameInState(withTrip, 'stop_id', 'T42', 'T43')).toBeNull();
  });
});
