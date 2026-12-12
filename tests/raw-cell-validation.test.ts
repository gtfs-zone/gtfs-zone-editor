/**
 * A raw file table edit is rejected with a message when the value does not
 * fit its field's type or clears a required field. Only the edited column is
 * checked, columns the spec does not define pass, and a recommended field
 * left empty does not block.
 * https://gtfs.org/documentation/schedule/reference/#field-types
 */

import { describe, expect, it } from 'vitest';
import { rawCellError } from '../src/utils/spec-field-edit';

describe('rawCellError', () => {
  it('rejects a non-URL for a URL field, naming the field', () => {
    expect(rawCellError('agency.txt', 'agency_url', 'nope')).toMatch(
      /agency_url/
    );
  });

  it('rejects a non-number for a latitude', () => {
    expect(rawCellError('stops.txt', 'stop_lat', 'abc')).toMatch(/stop_lat/);
  });

  it('rejects clearing a required field', () => {
    expect(rawCellError('routes.txt', 'route_type', '')).toMatch(/route_type/);
  });

  it('accepts valid values', () => {
    expect(
      rawCellError('agency.txt', 'agency_url', 'https://example.com')
    ).toBeNull();
    expect(rawCellError('stops.txt', 'stop_lat', '45.5')).toBeNull();
    expect(rawCellError('agency.txt', 'agency_name', 'Agency')).toBeNull();
  });

  it('does not block an empty recommended field', () => {
    expect(rawCellError('trips.txt', 'trip_headsign', '')).toBeNull();
  });

  it('passes columns the spec does not define', () => {
    expect(rawCellError('stops.txt', 'my_extension', 'anything')).toBeNull();
    expect(rawCellError('custom.txt', 'col', 'anything')).toBeNull();
  });
});
