/**
 * Units: the metric / imperial setting defaults to metric and falls back to
 * it on an unknown stored value; stored values stay metric and imperial is
 * display only, the exact conversion followed by the metric value in
 * brackets. The Units note in docs/architecture.md lands at Verify.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatDistance,
  formatLength,
  formatSpeed,
  getUnits,
  setUnits,
} from '../src/utils/units';

describe('getUnits / setUnits', () => {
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

  it('defaults to metric', () => {
    expect(getUnits()).toBe('metric');
  });

  it('stores and reads back the units', () => {
    setUnits('imperial');
    expect(store.get('units')).toBe('imperial');
    expect(getUnits()).toBe('imperial');
    setUnits('metric');
    expect(getUnits()).toBe('metric');
  });

  it('warns and gives metric on an unknown stored value', () => {
    store.set('units', 'furlongs');
    expect(getUnits()).toBe('metric');
    expect(console.warn).toHaveBeenCalled();
  });
});

describe('formatDistance', () => {
  const metric = (m: number) => formatDistance(m, 'metric', 'en');
  const imperial = (m: number) => formatDistance(m, 'imperial', 'en');

  it('gives m under 1000, one decimal under 10 m, km from there', () => {
    expect(metric(0.3)).toBe('0.3 m');
    expect(metric(1.5)).toBe('1.5 m');
    expect(metric(25)).toBe('25 m');
    expect(metric(999.4)).toBe('999 m');
    expect(metric(1000)).toBe('1 km');
    expect(metric(1207)).toBe('1.2 km');
  });

  it('labels each slider stop in feet with the metres in brackets', () => {
    expect([0.3, 1, 1.5, 3, 8, 25].map(imperial)).toEqual([
      '0.984 ft (0.3 m)',
      '3.28 ft (1 m)',
      '4.92 ft (1.5 m)',
      '9.84 ft (3 m)',
      '26.2 ft (8 m)',
      '82 ft (25 m)',
    ]);
  });

  it('switches to mi at 1000 ft', () => {
    expect(imperial(300)).toBe('984 ft (300 m)');
    expect(imperial(1000 * 0.3048)).toBe('0.19 mi (305 m)');
    expect(imperial(1207)).toBe('0.75 mi (1.2 km)');
    expect(imperial(16093.44)).toBe('10 mi (16.1 km)');
  });
});

describe('formatLength', () => {
  it('gives km or mi, with km in brackets in imperial', () => {
    expect(formatLength(350, 'metric', 'en')).toBe('0.35 km');
    expect(formatLength(12345, 'metric', 'en')).toBe('12.3 km');
    expect(formatLength(1207, 'imperial', 'en')).toBe('0.75 mi (1.2 km)');
    expect(formatLength(16093.44, 'imperial', 'en')).toBe('10 mi (16.1 km)');
  });
});

describe('formatSpeed', () => {
  it('gives whole km/h, or whole mph with km/h in brackets', () => {
    expect(formatSpeed(150, 'metric', 'en')).toBe('150 km/h');
    expect(formatSpeed(150, 'imperial', 'en')).toBe('93 mph (150 km/h)');
    expect(formatSpeed(1.609344 * 60, 'imperial', 'en')).toBe(
      '60 mph (97 km/h)'
    );
  });
});
