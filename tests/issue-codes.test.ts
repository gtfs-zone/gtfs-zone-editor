/**
 * Issue codes: a code marked `validator` is a live MobilityData validator
 * notice, and an `editor` code is not, so Check reports line up with the
 * validator's; only a `validator` code links to the validator's rule and
 * carries the validator's severity. Notices and their severities are read
 * from the coverage table.
 * docs/validation-coverage.md
 * https://gtfs-validator.mobilitydata.org/rules.html
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ISSUE_CODES,
  validatorRuleUrl,
  validatorSeverity,
} from '../src/utils/issue-codes';

const doc = readFileSync(
  new URL('../docs/validation-coverage.md', import.meta.url),
  'utf8'
);
const notices = doc.slice(
  doc.indexOf('## Notices'),
  doc.indexOf('### Deprecated')
);
const noticeSeverity = new Map(
  [...notices.matchAll(/^\| \[`([a-z0-9_]+)`\][^|]*\| (\w+) \|/gm)].map(
    (match) => [match[1], match[2]]
  )
);
const liveNotices = new Set(noticeSeverity.keys());

const codes = Object.entries(ISSUE_CODES).map(
  ([code, info]) => [code, info.provenance] as const
);

describe('ISSUE_CODES', () => {
  it('reads the notices from the coverage table', () => {
    expect(liveNotices.size).toBe(196);
  });

  it.each(codes.filter(([, provenance]) => provenance === 'validator'))(
    '%s is a validator notice',
    (code) => {
      expect(liveNotices.has(code)).toBe(true);
    }
  );

  it.each(codes.filter(([, provenance]) => provenance === 'validator'))(
    '%s has the severity of its notice',
    (code) => {
      expect(validatorSeverity(code as keyof typeof ISSUE_CODES)).toBe(
        noticeSeverity.get(code)
      );
    }
  );

  it.each(codes.filter(([, provenance]) => provenance === 'editor'))(
    '%s is not a validator notice',
    (code) => {
      expect(liveNotices.has(code)).toBe(false);
    }
  );

  it('spells every code in lowercase', () => {
    for (const [code] of codes) {
      expect(code).toMatch(/^[a-z0-9_]+$/);
    }
  });

  it('links validator codes to their rule, and only those', () => {
    expect(validatorRuleUrl('missing_required_field')).toBe(
      'https://gtfs-validator.mobilitydata.org/rules.html#missing_required_field-rule'
    );
    expect(validatorRuleUrl('duplicate_stop')).toBeUndefined();
  });

  it('gives editor codes no severity', () => {
    expect(validatorSeverity('new_line_in_value')).toBe('error');
    expect(validatorSeverity('duplicate_stop')).toBeUndefined();
  });
});
