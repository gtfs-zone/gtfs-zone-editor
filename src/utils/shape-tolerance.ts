/**
 * The shape simplify tolerance setting: the stops both sliders offer, and the
 * stop the "shapes with redundant points" cleanup and the Shapes modal start
 * from, kept in localStorage.
 */

import { CONFIG } from '../config';

/**
 * Slider stops in metres of allowed deviation, one set for both unit systems.
 * No dropped point ends up further than this from the simplified line.
 */
export const SIMPLIFY_LEVELS = [0.3, 1, 1.5, 3, 8, 25];

const STORAGE_KEY = 'shape-simplify-tolerance-m';

/** The stop nearest to a tolerance in metres; a tie goes to the smaller stop. */
export function nearestShapeTolerance(metres: number): number {
  let nearest = SIMPLIFY_LEVELS[0];
  for (const level of SIMPLIFY_LEVELS) {
    if (Math.abs(level - metres) < Math.abs(nearest - metres)) {
      nearest = level;
    }
  }
  return nearest;
}

/**
 * The stored tolerance, snapped to the nearest stop when it is off the set,
 * or the default when none (or no number) is stored.
 */
export function getShapeTolerance(): number {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    console.warn('[ShapeTolerance] could not read the tolerance:', error);
  }
  if (stored === null) {
    return CONFIG.SHAPE_CLEANUP_TOLERANCE_M;
  }
  const value = Number(stored);
  if (stored.trim() === '' || !Number.isFinite(value)) {
    console.warn(
      `[ShapeTolerance] stored tolerance ${stored} is not a number, using the default`
    );
    return CONFIG.SHAPE_CLEANUP_TOLERANCE_M;
  }
  if (!SIMPLIFY_LEVELS.includes(value)) {
    const snapped = nearestShapeTolerance(value);
    console.log(
      `[ShapeTolerance] stored tolerance ${stored} m is not a slider stop, snapped to ${snapped} m`
    );
    return snapped;
  }
  return value;
}

/** Store a slider stop as the tolerance. */
export function setShapeTolerance(metres: number): void {
  if (!SIMPLIFY_LEVELS.includes(metres)) {
    throw new Error(`[ShapeTolerance] ${metres} m is not a slider stop`);
  }
  localStorage.setItem(STORAGE_KEY, String(metres));
  console.log(`[ShapeTolerance] tolerance set to ${metres} m`);
}

/** The slider index of the current tolerance. */
export function shapeToleranceLevel(): number {
  return SIMPLIFY_LEVELS.indexOf(getShapeTolerance());
}
