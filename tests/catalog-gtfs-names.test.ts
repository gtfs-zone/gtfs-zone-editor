/**
 * Every GTFS file and column name in a catalog string sits inside backticks,
 * so `t.html()` renders it in the shared `.gtfs-name` style, and each
 * translation backticks the same names as English. Names are the spec's file
 * names, its snake_case table names and its snake_case field names; one-word fields (`amount`, `length`)
 * read as ordinary words and are left to review.
 * AGENTS.md (Copy); gtfs-zone-web-common AGENTS.md (UI, GTFS names)
 */

import { describe, expect, it } from 'vitest';
import { catalogNameProblems } from 'gtfs-zone-web-common/i18n/index';
import { gtfsSpec } from 'gtfs-zone-web-common/gtfs/spec/gtfs-spec';
import { en } from '../src/i18n/catalog.en';
import { fr } from '../src/i18n/catalog.fr';
import { de } from '../src/i18n/catalog.de';

const specNames = new Set<string>();
for (const file of gtfsSpec.files) {
  specNames.add(file.filename);
  const table = file.filename.replace(/\.\w+$/, '');
  if (table.includes('_')) {
    specNames.add(table);
  }
  for (const field of file.fields ?? []) {
    if (field.name.includes('_')) {
      specNames.add(field.name);
    }
  }
}

/** Spec names in a message's prose: outside backticks and placeholders. */
function bareNames(message: string): string[] {
  const prose = message
    .split('`')
    .filter((_, i) => i % 2 === 0)
    .join(' ')
    .replace(/\{\w+\}/g, ' ');
  return [...prose.matchAll(/[a-z][a-z0-9_]*(?:\.txt|\.geojson)?/g)]
    .map((match) => match[0])
    .filter((word) => specNames.has(word));
}

describe('catalog GTFS names', () => {
  it('backticks every spec file and snake_case field name', () => {
    const problems: string[] = [];
    for (const [locale, catalog] of Object.entries({ en, fr, de })) {
      for (const [key, message] of Object.entries(catalog)) {
        const names = bareNames(message ?? '');
        if (names.length > 0) {
          problems.push(`${locale} ${key}: ${names.join(', ')}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('balances backticks and names the same in every locale', () => {
    expect(catalogNameProblems(en, { fr, de })).toEqual([]);
  });
});
