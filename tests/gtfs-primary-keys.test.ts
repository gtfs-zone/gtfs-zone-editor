/**
 * Row keys: patches address rows by these strings, so the same row must
 * always produce the same key.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#patch-system
 */

import { describe, expect, it } from 'vitest';
import { generateCompositeKeyFromRecord } from '../src/utils/gtfs-primary-keys';

describe('generateCompositeKeyFromRecord', () => {
  it('keys a natural-key table by its id', () => {
    expect(
      generateCompositeKeyFromRecord('stops', { stop_id: 'S1', stop_name: 'A' })
    ).toBe('S1');
  });

  it('keys an agency without agency_id as the empty string', () => {
    expect(generateCompositeKeyFromRecord('agency', { agency_name: 'A' })).toBe(
      ''
    );
    expect(
      generateCompositeKeyFromRecord('agency', {
        agency_id: '',
        agency_name: 'A',
      })
    ).toBe('');
  });

  it('throws on a missing natural key', () => {
    expect(() =>
      generateCompositeKeyFromRecord('stops', { stop_name: 'A' })
    ).toThrow();
  });

  it('joins composite key fields in spec order', () => {
    const row = { stop_sequence: '3', trip_id: 'T1', stop_id: 'S1' };
    expect(generateCompositeKeyFromRecord('stop_times', row)).toBe('T1:3');
  });

  it('keys all-fields tables independently of field order', () => {
    const a = { area_id: 'A1', stop_id: 'S1' };
    const b = { stop_id: 'S1', area_id: 'A1' };
    expect(generateCompositeKeyFromRecord('stop_areas', a)).toBe(
      'area_id=A1&stop_id=S1'
    );
    expect(generateCompositeKeyFromRecord('stop_areas', b)).toBe(
      'area_id=A1&stop_id=S1'
    );
  });

  it('keys a single-row table by its name', () => {
    expect(
      generateCompositeKeyFromRecord('feed_info', { feed_lang: 'en' })
    ).toBe('feed_info');
  });

  it('throws on an unknown table', () => {
    expect(() => generateCompositeKeyFromRecord('nope', {})).toThrow(
      'Unknown GTFS table'
    );
  });
});
