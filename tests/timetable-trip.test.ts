/**
 * A trip named in the URL hash lands centred in the timetable's visible area
 * right of the frozen label column, never scrolled past either end.
 * https://github.com/gtfs-zone/gtfs-zone-editor/blob/main/docs/architecture.md#state-model
 */

import { describe, expect, it } from 'vitest';
import { tripColumnScrollLeft } from '../src/utils/timetable-trip';

// Frozen column 200, viewport 1000: the visible trip area is 800 wide.
const base = {
  columnWidth: 100,
  frozenWidth: 200,
  viewportWidth: 1000,
  maxScrollLeft: 5000,
};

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
