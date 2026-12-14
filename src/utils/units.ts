/**
 * The metric / imperial display setting, kept in localStorage, and the
 * distance, length and speed formatters that follow it. Values are always
 * metres or km/h; imperial is display only, with the metric value in brackets.
 */

import { getLocale, type Locale } from 'gtfs-zone-web-common/i18n/index';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';

export type Units = 'metric' | 'imperial';

const STORAGE_KEY = 'units';
const DEFAULT_UNITS: Units = 'metric';

const METRES_PER_FOOT = 0.3048;
const METRES_PER_MILE = 1609.344;
const KMH_PER_MPH = 1.609344;
/** Feet from here up are shown in miles. */
const FEET_TO_MILES = 1000;

/** The stored units, or metric when none (or no valid one) is stored. */
export function getUnits(): Units {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    console.warn('[Units] could not read the units:', error);
  }
  if (stored === null) {
    return DEFAULT_UNITS;
  }
  if (stored !== 'metric' && stored !== 'imperial') {
    console.warn(`[Units] stored units ${stored} are unknown, using metric`);
    return DEFAULT_UNITS;
  }
  return stored;
}

/** Store the units. */
export function setUnits(units: Units): void {
  localStorage.setItem(STORAGE_KEY, units);
  console.log(`[Units] units set to ${units}`);
}

function unit(
  value: number,
  name: string,
  digits: Intl.NumberFormatOptions,
  locale: Locale
): string {
  return formatNumber(value, { style: 'unit', unit: name, ...digits }, locale);
}

/** km or mi: two decimals under 1, one from there. */
function largeUnit(value: number, name: string, locale: Locale): string {
  return unit(
    value,
    name,
    { maximumFractionDigits: Math.abs(value) < 1 ? 2 : 1 },
    locale
  );
}

/** m under 1000 (one decimal under 10 m), km from there. */
function metricDistance(metres: number, locale: Locale): string {
  const abs = Math.abs(metres);
  if (abs < 999.5) {
    return unit(
      metres,
      'meter',
      { maximumFractionDigits: abs < 9.95 ? 1 : 0 },
      locale
    );
  }
  return largeUnit(metres / 1000, 'kilometer', locale);
}

/**
 * A distance. Metric: m under 1000 (one decimal under 10 m), km from there.
 * Imperial: ft under 1000 ft with three significant digits (1 m reads
 * 3.28 ft), mi from there, then the metric value in brackets.
 */
export function formatDistance(
  metres: number,
  units: Units,
  locale: Locale = getLocale()
): string {
  const metric = metricDistance(metres, locale);
  if (units === 'metric') {
    return metric;
  }
  const feet = metres / METRES_PER_FOOT;
  const imperial =
    Math.abs(feet) < FEET_TO_MILES - 0.5
      ? unit(feet, 'foot', { maximumSignificantDigits: 3 }, locale)
      : largeUnit(metres / METRES_PER_MILE, 'mile', locale);
  return `${imperial} (${metric})`;
}

/**
 * A shape or route length, always in km or mi: two decimals under 1, one
 * from there. Imperial adds the km value in brackets.
 */
export function formatLength(
  metres: number,
  units: Units,
  locale: Locale = getLocale()
): string {
  const metric = largeUnit(metres / 1000, 'kilometer', locale);
  if (units === 'metric') {
    return metric;
  }
  const imperial = largeUnit(metres / METRES_PER_MILE, 'mile', locale);
  return `${imperial} (${metric})`;
}

/** A speed in whole km/h, or whole mph with the km/h value in brackets. */
export function formatSpeed(
  kmh: number,
  units: Units,
  locale: Locale = getLocale()
): string {
  const whole = { maximumFractionDigits: 0 };
  const metric = unit(kmh, 'kilometer-per-hour', whole, locale);
  if (units === 'metric') {
    return metric;
  }
  const imperial = unit(kmh / KMH_PER_MPH, 'mile-per-hour', whole, locale);
  return `${imperial} (${metric})`;
}
