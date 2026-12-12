// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Agency rules: several agencies share one timezone and one language and
 * are each named by agency_id, feed_lang matches agency_lang, feed_info
 * gives a contact and both dates or neither, and an attribution has a
 * role, reported under the validator notice for each rule. Cases follow
 * the validator's own tests (AgencyConsistencyValidatorTest,
 * RouteAgencyIdValidatorTest, FareAttributeAgencyIdValidatorTest,
 * MatchingFeedAndAgencyLangValidatorTest, FeedContactValidatorTest,
 * FeedServiceDateValidatorTest, AttributionWithoutRoleValidatorTest).
 * docs/validation-coverage.md maps each notice.
 * https://gtfs.org/documentation/schedule/reference/#agencytxt
 */

import { describe, expect, it } from 'vitest';
import {
  agencyConsistencyProblems,
  agencyIdProblem,
  attributionProblem,
  feedInfoProblems,
  feedLangProblems,
} from '../src/utils/agency-rules';

type Row = Record<string, string>;

const agency = (tz: string, lang = ''): Row => ({
  agency_id: 'a',
  agency_name: 'agency name',
  agency_timezone: tz,
  agency_lang: lang,
});

describe('agency consistency', () => {
  it('reports a second agency in another timezone', () => {
    expect(
      agencyConsistencyProblems([
        agency('America/Bogota', 'en-CA'),
        agency('America/Montreal', 'en-CA'),
      ]).map((p) => [p.index, p.code, p.field])
    ).toEqual([[1, 'inconsistent_agency_timezone', 'agency_timezone']]);
  });

  it('accepts agencies sharing a timezone and a language', () => {
    expect(
      agencyConsistencyProblems([
        agency('America/Montreal', 'en-CA'),
        agency('America/Montreal', 'EN-ca'),
        agency('America/Montreal'),
      ])
    ).toEqual([]);
  });

  it('reports a second agency in another language', () => {
    expect(
      agencyConsistencyProblems([
        agency('America/Montreal', 'en-CA'),
        agency('America/Montreal', 'fr-FR'),
      ]).map((p) => [p.index, p.code])
    ).toEqual([[1, 'inconsistent_agency_lang']]);
  });

  it('leaves a single agency alone', () => {
    expect(agencyConsistencyProblems([agency('America/Bogota')])).toEqual([]);
  });
});

describe('agency_id in routes.txt and fare_attributes.txt', () => {
  it('requires agency_id with several agencies', () => {
    expect(agencyIdProblem({ route_id: 'r1' }, 2)?.code).toBe(
      'missing_required_agency_id'
    );
    expect(agencyIdProblem({ route_id: 'r1', agency_id: 'a' }, 2)).toBeNull();
  });

  it('leaves it to the recommended-field check with one agency', () => {
    expect(agencyIdProblem({ fare_id: 'f1' }, 1)).toBeNull();
  });
});

describe('feed_info.feed_lang against agency_lang', () => {
  const agencies: Row[] = [
    { agency_id: 'agencyCa', agency_lang: 'fr-CA' },
    { agency_id: 'agencyFr', agency_lang: 'fr-FR' },
    { agency_id: 'agencyNone' },
  ];

  it('reports an agency in another language than the feed', () => {
    expect(
      feedLangProblems({ feed_lang: 'fr-FR' }, agencies).map((p) => [
        p.index,
        p.code,
        p.field,
      ])
    ).toEqual([[0, 'feed_info_lang_and_agency_lang_mismatch', 'agency_lang']]);
  });

  it('accepts any agency_lang in a multilingual feed', () => {
    expect(feedLangProblems({ feed_lang: 'mul' }, agencies)).toEqual([]);
  });

  it('needs feed_info and its feed_lang', () => {
    expect(feedLangProblems(undefined, agencies)).toEqual([]);
    expect(feedLangProblems({ feed_lang: '' }, agencies)).toEqual([]);
  });
});

describe('feed_info contact and dates', () => {
  const codes = (row: Row) =>
    feedInfoProblems(row).map((p) => [p.code, p.field]);

  it('reports a feed_info without contact', () => {
    expect(codes({ feed_contact_email: ' ' })).toEqual([
      ['missing_feed_contact_email_and_url', 'feed_contact_email'],
    ]);
    expect(codes({ feed_contact_url: 'https://example.org' })).toEqual([]);
  });

  it('reports the missing one of two dates', () => {
    const contact = { feed_contact_email: 'a@example.org' };
    expect(codes({ ...contact, feed_start_date: '20210101' })).toEqual([
      ['missing_feed_info_date', 'feed_end_date'],
    ]);
    expect(codes({ ...contact, feed_end_date: '20210101' })).toEqual([
      ['missing_feed_info_date', 'feed_start_date'],
    ]);
    expect(
      codes({
        ...contact,
        feed_start_date: '20210101',
        feed_end_date: '20211231',
      })
    ).toEqual([]);
  });
});

describe('attribution roles', () => {
  const columns = [
    'attribution_id',
    'is_producer',
    'is_operator',
    'is_authority',
  ];

  it('reports an attribution without a role, with or without an id', () => {
    expect(
      attributionProblem({ attribution_id: 'attr-1' }, columns)?.code
    ).toBe('attribution_without_role');
    expect(
      attributionProblem({ attribution_id: '', is_producer: '0' }, columns)
        ?.code
    ).toBe('attribution_without_role');
  });

  it('accepts any one role', () => {
    for (const field of ['is_producer', 'is_operator', 'is_authority']) {
      expect(attributionProblem({ [field]: '1' }, columns)).toBeNull();
    }
  });

  it('skips a file without role columns', () => {
    expect(
      attributionProblem({ attribution_id: 'a' }, ['attribution_id'])
    ).toBeNull();
  });
});
