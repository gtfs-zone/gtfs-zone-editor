/**
 * Duplicate sets: the DUPLICATE_SHAPE and DUPLICATE_SERVICE cleanups merge
 * only shapes with the same points and distances, and only services that run
 * on the same dates, into the first id of each set.
 * https://gtfs.org/documentation/schedule/reference/#shapestxt
 * https://gtfs.org/documentation/schedule/reference/#calendartxt
 */

import { describe, expect, it } from 'vitest';
import {
  duplicateSets,
  hashNumbers,
  sameShape,
  serviceSignature,
  splitEqual,
} from '../src/utils/duplicate-sets';

const point = (seq: number, lat: string, lon: string, dist = '') => ({
  shape_pt_sequence: String(seq),
  shape_pt_lat: lat,
  shape_pt_lon: lon,
  shape_dist_traveled: dist,
});

const weekdays = {
  monday: '1',
  tuesday: '1',
  wednesday: '1',
  thursday: '1',
  friday: '1',
  saturday: '0',
  sunday: '0',
  start_date: '20260101',
  end_date: '20261231',
};

describe('duplicateSets', () => {
  it('keeps the first id in sort order and drops single ids', () => {
    expect(duplicateSets([['b', 'a', 'c'], ['z']])).toEqual([
      { keep: 'a', members: ['b', 'c'] },
    ]);
  });
});

describe('shapes', () => {
  it('matches points in sequence order, not row order', () => {
    const a = [point(1, '1', '2'), point(2, '3', '4')];
    const b = [point(2, '3.0', '4'), point(1, '1', '2.00')];
    expect(sameShape(a, b)).toBe(true);
  });

  it('tells apart shapes with other distances or points', () => {
    const a = [point(1, '1', '2', '0'), point(2, '3', '4', '10')];
    expect(sameShape(a, [point(1, '1', '2'), point(2, '3', '4')])).toBe(false);
    expect(
      sameShape(a, [point(1, '1', '2', '0'), point(2, '3', '5', '10')])
    ).toBe(false);
  });

  it('splits a hash bucket into exactly equal runs', () => {
    const arrays: Record<string, Float64Array[]> = {
      a: [Float64Array.of(1, 2), Float64Array.of(NaN)],
      b: [Float64Array.of(1, 2), Float64Array.of(NaN)],
      c: [Float64Array.of(1, 3), Float64Array.of(NaN)],
    };
    expect(splitEqual(['a', 'b', 'c'], (id) => arrays[id])).toEqual([
      ['a', 'b'],
      ['c'],
    ]);
    expect(hashNumbers(...arrays.a)).toBe(hashNumbers(...arrays.b));
  });
});

describe('serviceSignature', () => {
  it('ignores calendar_dates order', () => {
    const d1 = { date: '20260704', exception_type: '2' };
    const d2 = { date: '20261225', exception_type: '2' };
    expect(serviceSignature(weekdays, [d1, d2])).toBe(
      serviceSignature(weekdays, [d2, d1])
    );
  });

  it('tells apart other days, ranges, exceptions and a missing calendar', () => {
    const base = serviceSignature(weekdays, []);
    expect(serviceSignature({ ...weekdays, saturday: '1' }, [])).not.toBe(base);
    expect(
      serviceSignature({ ...weekdays, end_date: '20261130' }, [])
    ).not.toBe(base);
    expect(
      serviceSignature(weekdays, [{ date: '20260704', exception_type: '2' }])
    ).not.toBe(base);
    expect(serviceSignature(null, [])).not.toBe(base);
  });
});
