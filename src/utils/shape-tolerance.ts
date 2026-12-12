/**
 * The shape simplify tolerance setting: the stops both sliders offer, and the
 * stop the "shapes with redundant points" cleanup and the Shapes modal start
 * from, kept in localStorage.
 */

import { CONFIG } from '../config';

const FT = 0.3048;

/**
 * Slider stops in metres of allowed deviation, defined in feet. No dropped
 * point ends up further than this from the simplified line.
 */
export const SIMPLIFY_LEVELS = [1, 3, 5, 10, 25, 80].map((ft) => ft * FT);

const STORAGE_KEY = 'shape-simplify-tolerance-m';

/** The stored tolerance, or the default when none (or no valid one) is stored. */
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
  if (!SIMPLIFY_LEVELS.includes(value)) {
    console.warn(
      `[ShapeTolerance] stored tolerance ${stored} is not a slider stop, using the default`
    );
    return CONFIG.SHAPE_CLEANUP_TOLERANCE_M;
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
