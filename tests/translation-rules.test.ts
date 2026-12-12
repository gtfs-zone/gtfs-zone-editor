// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Translation rules: a translation named by field_value leaves record_id
 * and record_sub_id empty, and one named by record leaves empty the record
 * fields its table is not keyed by, reported as
 * translation_unexpected_value. Cases follow the validator's own tests
 * (TranslationFieldAndReferenceValidatorTest). docs/validation-coverage.md
 * maps each notice.
 * https://gtfs.org/documentation/schedule/reference/#translationstxt
 */

import { describe, expect, it } from 'vitest';
import { translationUnexpectedValues } from '../src/utils/translation-rules';

type Row = Record<string, string>;
type Keys = { id: string; sub?: string } | null | undefined;

function problems(row: Row, keys: Keys): [string, string][] {
  return translationUnexpectedValues(row, keys).map((p) => [p.code, p.field]);
}

const agencyName = {
  table_name: 'agency',
  field_name: 'agency_name',
  language: 'en',
};

describe('translation_unexpected_value', () => {
  it('reports record_id and record_sub_id next to field_value', () => {
    expect(
      problems(
        { ...agencyName, record_id: 'id', field_value: 'Agency Zero' },
        { id: 'agency_id' }
      )
    ).toEqual([['translation_unexpected_value', 'record_id']]);
    expect(
      problems(
        { ...agencyName, record_sub_id: 'sub_id', field_value: 'Agency Zero' },
        { id: 'agency_id' }
      )
    ).toEqual([['translation_unexpected_value', 'record_sub_id']]);
  });

  it('reports a record_id on feed_info, which has no record key', () => {
    expect(
      problems(
        {
          table_name: 'feed_info',
          field_name: 'feed_publisher_name',
          language: 'en',
          record_id: 'feed-id',
        },
        null
      )
    ).toEqual([['translation_unexpected_value', 'record_id']]);
  });

  it('reports a record_sub_id on a table keyed by one field', () => {
    expect(
      problems(
        { ...agencyName, record_id: 'a', record_sub_id: 'x' },
        { id: 'agency_id' }
      )
    ).toEqual([['translation_unexpected_value', 'record_sub_id']]);
  });

  it('accepts record_id and record_sub_id on stop_times', () => {
    expect(
      problems(
        {
          table_name: 'stop_times',
          field_name: 'stop_headsign',
          record_id: 't1',
          record_sub_id: '1',
        },
        { id: 'trip_id', sub: 'stop_sequence' }
      )
    ).toEqual([]);
  });

  it('checks record fields only once the table and field are known', () => {
    expect(
      problems({ ...agencyName, record_id: 'a', record_sub_id: 'x' }, undefined)
    ).toEqual([]);
  });
});
