/**
 * Duplicate sets: the duplicate_shape, duplicate_service and duplicate_stop
 * cleanups merge only shapes with the same points and distances, services
 * that run on the same dates, and same-named stops within the radius of the
 * kept stop, into the first id of each set.
 * https://gtfs.org/documentation/schedule/reference/#shapestxt
 * https://gtfs.org/documentation/schedule/reference/#calendartxt
 * https://gtfs.org/documentation/schedule/reference/#stopstxt
 */

import { describe, expect, it } from 'vitest';
import {
  duplicateSets,
  hashNumbers,
  nearStopSets,
  sameShape,
  sameStop,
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

// 0.00009 degrees of latitude is about 10 m.
const stop = (id: string, name: string, lat: number, extra = {}) => ({
  stop_id: id,
  stop_name: name,
  stop_lat: String(lat),
  stop_lon: '7',
  ...extra,
});

describe('nearStopSets', () => {
  it('groups same-named stops within the radius, ignoring case and spaces', () => {
    const stops = [
      stop('b', 'Main  St', 46.00005),
      stop('a', 'main st', 46),
      stop('c', 'Main St', 46.01),
    ];
    expect(nearStopSets(stops, 10)).toEqual([{ keep: 'a', members: ['b'] }]);
  });

  it('measures every member from the kept stop, without chaining', () => {
    const stops = [
      stop('a', 'X', 46),
      stop('b', 'X', 46.00006),
      stop('c', 'X', 46.00012),
    ];
    expect(nearStopSets(stops, 10)).toEqual([{ keep: 'a', members: ['b'] }]);
  });

  it('keeps apart other names, codes, platforms, parents, types and no-name stops', () => {
    const stops = [
      stop('a', 'X', 46),
      stop('b', 'Y', 46),
      stop('c', 'X', 46, { stop_code: '2' }),
      stop('d', 'X', 46, { platform_code: '1' }),
      stop('e', 'X', 46, { parent_station: 'S' }),
      stop('f', 'X', 46, { location_type: '1' }),
      stop('g', '', 46),
      stop('h', '', 46),
    ];
    expect(nearStopSets(stops, 10)).toEqual([]);
  });

  it('treats an empty location_type as 0 and skips stops without coordinates', () => {
    const stops = [
      stop('a', 'X', 46, { location_type: '0' }),
      stop('b', 'X', 46),
      { stop_id: 'c', stop_name: 'X', stop_lat: '', stop_lon: '' },
    ];
    expect(nearStopSets(stops, 10)).toEqual([{ keep: 'a', members: ['b'] }]);
  });

  it('re-checks a pair by name and distance', () => {
    expect(sameStop(stop('a', 'X', 46), stop('b', 'X', 46.00005), 10)).toBe(
      true
    );
    expect(sameStop(stop('a', 'X', 46), stop('b', 'X', 46.0002), 10)).toBe(
      false
    );
  });
});
