// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The fields a translations.txt row must leave empty: record_id and
 * record_sub_id when it names its text by field_value, and the record
 * fields its table is not keyed by otherwise. Ported from the MobilityData
 * validator's TranslationFieldAndReferenceValidator.
 */

import { t } from '../i18n/messages';
import type { RuleProblem } from './issue-codes';

type Row = Record<string, string | undefined>;

function cell(row: Row, field: string): string {
  return (row[field] ?? '').trim();
}

/**
 * record_id or record_sub_id set where it must be empty. A missing record
 * field is the required-field check's.
 *
 * @param row - translations.txt row
 * @param recordFields - the fields record_id and record_sub_id name in the
 *   row's table (`translationRecordFields`), null for a table without them,
 *   undefined when table_name or field_name is unknown
 */
export function translationUnexpectedValues(
  row: Row,
  recordFields: { id: string; sub?: string } | null | undefined
): RuleProblem[] {
  const out: RuleProblem[] = [];
  const recordId = cell(row, 'record_id');
  const recordSubId = cell(row, 'record_sub_id');
  const push = (
    field: string,
    value: string,
    reason: 'translationRule.withFieldValue' | 'translationRule.notKeyed'
  ) =>
    out.push({
      code: 'translation_unexpected_value',
      field,
      message: t(reason, { field, value, table: cell(row, 'table_name') }),
    });

  if (cell(row, 'field_value') !== '') {
    if (recordId !== '') {
      push('record_id', recordId, 'translationRule.withFieldValue');
    }
    if (recordSubId !== '') {
      push('record_sub_id', recordSubId, 'translationRule.withFieldValue');
    }
    return out;
  }
  if (recordFields === undefined) {
    return out;
  }
  const keys = recordFields ? (recordFields.sub ? 2 : 1) : 0;
  if (recordId !== '' && keys < 1) {
    push('record_id', recordId, 'translationRule.notKeyed');
  } else if (
    (recordId !== '') === keys >= 1 &&
    recordSubId !== '' &&
    keys < 2
  ) {
    push('record_sub_id', recordSubId, 'translationRule.notKeyed');
  }
  return out;
}
