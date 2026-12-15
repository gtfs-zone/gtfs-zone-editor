/**
 * A trip named in the URL hash opens the timetable it runs in, or the named
 * timetable with a warning when the feed has no such trip, and lands centred in the timetable's visible area
 * right of the frozen label column, never scrolled past either end.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#state-model
 */

import { describe, expect, it } from 'vitest';
import {
  contentLeft,
  resolveTripTarget,
  tripColumnScrollLeft,
} from '../src/utils/timetable-trip';
import { timetableModalState } from '../src/types/page-state';

// Frozen column 200, viewport 1000: the visible trip area is 800 wide.
const base = {
  columnWidth: 100,
  frozenWidth: 200,
  viewportWidth: 1000,
  maxScrollLeft: 5000,
};

describe('contentLeft', () => {
  const at = {
    elementRectLeft: 500,
    containerRectLeft: 100,
    containerClientLeft: 0,
    containerScrollLeft: 0,
    scale: 1,
  };

  it('is the rect distance when nothing is scrolled', () => {
    expect(contentLeft(at)).toBe(400);
  });

  it('adds the current scroll and drops the border', () => {
    expect(
      contentLeft({ ...at, containerScrollLeft: 300, containerClientLeft: 2 })
    ).toBe(698);
  });

  it('undoes a transform scale', () => {
    expect(contentLeft({ ...at, scale: 0.8 })).toBe(500);
  });
});

describe('tripColumnScrollLeft', () => {
  it('centres the column right of the frozen column', () => {
    // Column centre 2050 sits at 200 + 400 = 600 in the viewport.
    expect(tripColumnScrollLeft({ ...base, columnLeft: 2000 })).toBe(1450);
  });

  it('clamps at the start', () => {
    expect(tripColumnScrollLeft({ ...base, columnLeft: 300 })).toBe(0);
  });

  it('clamps at the end', () => {
    expect(
      tripColumnScrollLeft({ ...base, columnLeft: 5800, maxScrollLeft: 5000 })
    ).toBe(5000);
  });

  it('aligns a column wider than the visible area just past the frozen column', () => {
    expect(
      tripColumnScrollLeft({ ...base, columnLeft: 2000, columnWidth: 900 })
    ).toBe(1800);
  });

  it('stays at 0 when nothing scrolls', () => {
    expect(
      tripColumnScrollLeft({ ...base, columnLeft: 400, maxScrollLeft: 0 })
    ).toBe(0);
  });
});

describe('resolveTripTarget', () => {
  const trip = { route_id: 'R1', service_id: 'WK', direction_id: '1' };

  it('leaves a state without a trip alone', () => {
    const modal = timetableModalState('R1', 'WK');
    expect(resolveTripTarget(modal, null)).toEqual({ state: modal });
  });

  it('opens without the trip and warns when the trip is missing', () => {
    expect(
      resolveTripTarget(timetableModalState('R1', 'WK', '0', 'T9'), null)
    ).toEqual({
      state: timetableModalState('R1', 'WK', '0'),
      warning: { key: 'tt.tripNotFound', params: { trip: 'T9' } },
    });
  });

  it('focuses a trip that matches the state', () => {
    const modal = timetableModalState('R1', 'WK', '1', 'T1');
    expect(resolveTripTarget(modal, trip)).toEqual({ state: modal });
  });

  it("takes the trip's direction when the state has none", () => {
    expect(
      resolveTripTarget(timetableModalState('R1', 'WK', undefined, 'T1'), trip)
    ).toEqual({ state: timetableModalState('R1', 'WK', '1', 'T1') });
  });

  it('leaves the direction out for a trip with an empty direction_id', () => {
    expect(
      resolveTripTarget(timetableModalState('R1', 'WK', undefined, 'T1'), {
        ...trip,
        direction_id: '',
      })
    ).toEqual({ state: timetableModalState('R1', 'WK', undefined, 'T1') });
  });

  it("opens the trip's own route and warns", () => {
    expect(
      resolveTripTarget(timetableModalState('R2', 'WK', '1', 'T1'), trip)
    ).toEqual({
      state: timetableModalState('R1', 'WK', '1', 'T1'),
      warning: { key: 'tt.tripNotInRoute', params: { trip: 'T1' } },
    });
  });

  it("opens the trip's own service and warns", () => {
    expect(
      resolveTripTarget(timetableModalState('R1', 'SA', undefined, 'T1'), trip)
    ).toEqual({
      state: timetableModalState('R1', 'WK', '1', 'T1'),
      warning: { key: 'tt.tripNotInRoute', params: { trip: 'T1' } },
    });
  });

  it("opens the trip's own direction and warns", () => {
    expect(
      resolveTripTarget(timetableModalState('R1', 'WK', '0', 'T1'), trip)
    ).toEqual({
      state: timetableModalState('R1', 'WK', '1', 'T1'),
      warning: { key: 'tt.tripNotInRoute', params: { trip: 'T1' } },
    });
  });
});
