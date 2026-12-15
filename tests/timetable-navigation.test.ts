/**
 * A hash change while the timetable modal is open rebuilds it only when the
 * route, service or direction changes; a change of trip alone focuses the
 * new trip in the timetable already shown.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#state-model
 */

import { describe, expect, it } from 'vitest';
import { timetableNavigation } from '../src/utils/timetable-trip';
import { timetableModalState } from '../src/types/page-state';

const shown = { route_id: 'R1', service_id: 'WK', direction_id: '0' };

describe('timetableNavigation', () => {
  it('focuses a new trip in the same timetable', () => {
    expect(
      timetableNavigation(shown, timetableModalState('R1', 'WK', '0', 'T42'))
    ).toEqual({ kind: 'focus', trip_id: 'T42' });
  });

  it('does nothing when the same timetable names no trip', () => {
    expect(
      timetableNavigation(shown, timetableModalState('R1', 'WK', '0'))
    ).toEqual({ kind: 'none' });
  });

  it.each([
    ['route', timetableModalState('R2', 'WK', '0', 'T42')],
    ['service', timetableModalState('R1', 'SA', '0', 'T42')],
    ['direction', timetableModalState('R1', 'WK', '1', 'T42')],
    ['missing direction', timetableModalState('R1', 'WK', undefined, 'T42')],
  ])('rebuilds on a different %s', (_label, next) => {
    expect(timetableNavigation(shown, next)).toEqual({ kind: 'rebuild' });
  });

  it('rebuilds when no timetable is shown', () => {
    expect(
      timetableNavigation(null, timetableModalState('R1', 'WK', '0', 'T42'))
    ).toEqual({ kind: 'rebuild' });
  });
});
