/**
 * WCAG contrast between GTFS colors (six hex digits, no `#`).
 */

const GTFS_COLOR = /^[0-9A-Fa-f]{6}$/;

/** Whether `value` is a GTFS color. */
export function isGtfsHexColor(value: string): boolean {
  return GTFS_COLOR.test(value);
}

/** Relative luminance (WCAG 2) of a GTFS color. */
function luminance(color: string): number {
  const n = parseInt(color, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio of two GTFS colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever contrasts more with `fill`. */
export function legibleTextColor(fill: string): '000000' | 'FFFFFF' {
  return contrastRatio(fill, '000000') >= contrastRatio(fill, 'FFFFFF')
    ? '000000'
    : 'FFFFFF';
}
