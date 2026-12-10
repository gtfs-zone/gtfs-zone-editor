// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The rules agency.txt, feed_info.txt and attributions.txt put on each
 * other and on the rows naming an agency: several agencies share one
 * timezone and one language, each is named by agency_id in routes.txt and
 * fare_attributes.txt, feed_lang matches agency_lang, feed_info gives a
 * contact and both dates or neither, and an attribution has a role. Ported
 * from the MobilityData validator's AgencyConsistencyValidator,
 * RouteAgencyIdValidator, FareAttributeAgencyIdValidator,
 * MatchingFeedAndAgencyLangValidator, FeedContactValidator,
 * FeedServiceDateValidator and AttributionWithoutRoleValidator.
 */

import { t } from '../i18n/messages';
import type { RuleProblem } from './issue-codes';

type Row = Record<string, string | undefined>;

/** A problem of one row of a list, by its index in the list. */
export interface RowProblem extends RuleProblem {
  index: number;
}

function cell(row: Row, field: string): string {
  return (row[field] ?? '').trim();
}

/** Language tags compare case-insensitively. */
function sameLang(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * Agencies whose timezone or language differs from the first agency's
 * (the first one giving a language, for agency_lang). Only checked with
 * several agencies; a missing timezone is the required-field check's.
 *
 * @param agencies - agency.txt rows
 */
export function agencyConsistencyProblems(agencies: Row[]): RowProblem[] {
  const out: RowProblem[] = [];
  if (agencies.length < 2) {
    return out;
  }
  const timezone = cell(agencies[0], 'agency_timezone');
  let lang = '';
  agencies.forEach((agency, index) => {
    const tz = cell(agency, 'agency_timezone');
    if (index > 0 && timezone !== '' && tz !== '' && tz !== timezone) {
      out.push({
        index,
        code: 'inconsistent_agency_timezone',
        field: 'agency_timezone',
        message: t('agencyRule.timezone', { actual: tz, expected: timezone }),
      });
    }
    const agencyLang = cell(agency, 'agency_lang');
    if (agencyLang === '') {
      return;
    }
    if (lang === '') {
      lang = agencyLang;
    } else if (!sameLang(agencyLang, lang)) {
      out.push({
        index,
        code: 'inconsistent_agency_lang',
        field: 'agency_lang',
        message: t('agencyRule.lang', { actual: agencyLang, expected: lang }),
      });
    }
  });
  return out;
}

/**
 * A routes.txt or fare_attributes.txt row without agency_id in a feed with
 * several agencies.
 *
 * @param row - routes.txt or fare_attributes.txt row
 * @param agencyCount - number of agency.txt rows
 */
export function agencyIdProblem(
  row: Row,
  agencyCount: number
): RuleProblem | null {
  if (agencyCount < 2 || cell(row, 'agency_id') !== '') {
    return null;
  }
  return {
    code: 'missing_required_agency_id',
    field: 'agency_id',
    message: t('agencyRule.missingAgencyId', { count: agencyCount }),
  };
}
