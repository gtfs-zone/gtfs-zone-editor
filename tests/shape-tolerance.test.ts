/**
 * Shape tolerance: the slider has one metric set of stops for both unit
 * systems, the default is one of them, and a stored value off the set snaps
 * to the nearest stop (a tie to the smaller), so the tolerance is always a
 * stop. The Units note in docs/architecture.md lands at Verify.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../src/config';
import {
  SIMPLIFY_LEVELS,
  getShapeTolerance,
  nearestShapeTolerance,
  setShapeTolerance,
  shapeToleranceLevel,
} from '../src/utils/shape-tolerance';

describe('SIMPLIFY_LEVELS', () => {
  it('is the metric set of stops', () => {
    expect(SIMPLIFY_LEVELS).toEqual([0.3, 1, 1.5, 3, 8, 25]);
  });

  it('holds the default of 1 m', () => {
    expect(CONFIG.SHAPE_CLEANUP_TOLERANCE_M).toBe(1);
    expect(SIMPLIFY_LEVELS).toContain(CONFIG.SHAPE_CLEANUP_TOLERANCE_M);
  });
});

describe('nearestShapeTolerance', () => {
  it('keeps a stop as it is', () => {
    for (const level of SIMPLIFY_LEVELS) {
      expect(nearestShapeTolerance(level)).toBe(level);
    }
  });

  it('snaps the old feet stops to the nearest metric stop', () => {
    expect(
      [1, 3, 5, 10, 25, 80].map((ft) => nearestShapeTolerance(ft * 0.3048))
    ).toEqual([0.3, 1, 1.5, 3, 8, 25]);
  });

  it('snaps a tie to the smaller stop', () => {
    expect(nearestShapeTolerance(1.25)).toBe(1);
    expect(nearestShapeTolerance(16.5)).toBe(8);
  });

  it('clamps outside the set to the end stops', () => {
    expect(nearestShapeTolerance(0)).toBe(0.3);
    expect(nearestShapeTolerance(-5)).toBe(0.3);
    expect(nearestShapeTolerance(1000)).toBe(25);
  });
});

describe('getShapeTolerance / setShapeTolerance', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('defaults to 1 m', () => {
    expect(getShapeTolerance()).toBe(1);
    expect(shapeToleranceLevel()).toBe(1);
  });

  it('stores and reads back a stop', () => {
    setShapeTolerance(8);
    expect(store.get('shape-simplify-tolerance-m')).toBe('8');
    expect(getShapeTolerance()).toBe(8);
    expect(shapeToleranceLevel()).toBe(4);
  });

  it('throws on a value off the set', () => {
    expect(() => setShapeTolerance(2)).toThrow();
  });

  it('snaps a stored value off the set and logs it', () => {
    store.set('shape-simplify-tolerance-m', String(3 * 0.3048));
    expect(getShapeTolerance()).toBe(1);
    expect(console.log).toHaveBeenCalled();
  });

  it('warns and gives the default on a stored value that is not a number', () => {
    store.set('shape-simplify-tolerance-m', 'far');
    expect(getShapeTolerance()).toBe(1);
    expect(console.warn).toHaveBeenCalled();
    store.set('shape-simplify-tolerance-m', '');
    expect(getShapeTolerance()).toBe(1);
  });
});
