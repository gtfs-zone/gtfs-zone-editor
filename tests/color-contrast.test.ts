/**
 * Route text contrast: the ROUTE_TEXT_CONTRAST cleanup flags pairs below the
 * threshold and proposes a text color that clears it on any fill.
 * https://gtfs.org/documentation/schedule/reference/#routestxt
 */

import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  legibleTextColor,
} from '../src/utils/color-contrast';
import { CONFIG } from '../src/config';

describe('contrastRatio', () => {
  it('is 21 for black on white, in either order', () => {
    expect(contrastRatio('000000', 'FFFFFF')).toBeCloseTo(21);
    expect(contrastRatio('ffffff', '000000')).toBeCloseTo(21);
  });

  it('is 1 for a color on itself', () => {
    expect(contrastRatio('3366CC', '3366CC')).toBe(1);
  });
});

describe('legibleTextColor', () => {
  it('picks black on yellow and white on navy', () => {
    expect(legibleTextColor('FFD700')).toBe('000000');
    expect(legibleTextColor('001F5B')).toBe('FFFFFF');
  });

  it('always clears the cleanup threshold', () => {
    for (let n = 0; n <= 0xffffff; n += 0x0f0f0f) {
      const fill = n.toString(16).padStart(6, '0');
      expect(
        contrastRatio(fill, legibleTextColor(fill))
      ).toBeGreaterThanOrEqual(CONFIG.ROUTE_TEXT_MIN_CONTRAST);
    }
  });
});
