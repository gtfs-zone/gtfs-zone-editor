/**
 * Agency rules: several agencies share one timezone and one language and
 * are each named by agency_id, reported under the validator notice for
 * each rule. Cases follow the validator's own tests
 * (AgencyConsistencyValidatorTest, RouteAgencyIdValidatorTest,
 * FareAttributeAgencyIdValidatorTest). docs/validation-coverage.md maps
 * each notice.
 * https://gtfs.org/documentation/schedule/reference/#agencytxt
 */

import { describe, expect, it } from 'vitest';
import {
  agencyConsistencyProblems,
  agencyIdProblem,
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
