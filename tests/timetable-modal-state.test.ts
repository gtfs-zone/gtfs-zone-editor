/**
 * The timetable modal carries a trip only when one is named: retargeting it
 * from the selector bar (route, service or direction, no trip) drops
 * `modal_trip` from the URL hash.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#state-model
 */

import { describe, expect, it } from 'vitest';
import { timetableModalState } from '../src/types/page-state';

describe('timetableModalState', () => {
  it('carries a named trip', () => {
    expect(timetableModalState('R1', 'WK', '0', 'T42')).toEqual({
      type: 'timetable',
      route_id: 'R1',
      service_id: 'WK',
      direction_id: '0',
      trip_id: 'T42',
    });
  });

  it('drops the trip on a retarget without one', () => {
    const retargeted = timetableModalState('R1', 'WK', '1');
    expect(retargeted).toEqual({
      type: 'timetable',
      route_id: 'R1',
      service_id: 'WK',
      direction_id: '1',
    });
    expect('trip_id' in retargeted).toBe(false);
  });

  it('leaves out an empty direction or trip', () => {
    expect(timetableModalState('R1', 'WK', '', '')).toEqual({
      type: 'timetable',
      route_id: 'R1',
      service_id: 'WK',
    });
  });

  it('keeps a trip with no direction', () => {
    expect(timetableModalState('R1', 'WK', undefined, 'T42')).toEqual({
      type: 'timetable',
      route_id: 'R1',
      service_id: 'WK',
      trip_id: 'T42',
    });
  });
});
