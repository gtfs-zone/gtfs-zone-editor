/**
 * Rename signatures: equal inputs hash to the same safe integer, and string
 * boundaries count, so "ab" + "c" and "a" + "bc" differ.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import { Hasher } from '../src/feed/diff-hash';

describe('Hasher', () => {
  it('gives equal values for equal inputs', () => {
    const h = () =>
      new Hasher()
        .str('R1')
        .num(3)
        .num(2 ** 40).value;
    expect(h()).toBe(h());
    expect(Number.isSafeInteger(h())).toBe(true);
  });

  it('tells inputs apart', () => {
    expect(new Hasher().str('ab').str('c').value).not.toBe(
      new Hasher().str('a').str('bc').value
    );
    expect(new Hasher().num(1).value).not.toBe(new Hasher().num(2).value);
    expect(new Hasher().num(2 ** 32).value).not.toBe(new Hasher().num(0).value);
  });
});
