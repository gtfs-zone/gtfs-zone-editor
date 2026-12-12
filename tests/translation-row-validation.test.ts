/**
 * A translation row is rejected with a message when its translation does not
 * fit the type of the field it translates, so a URL field takes only URLs.
 * https://gtfs.org/documentation/schedule/reference/#translationstxt
 */

import { describe, expect, it } from 'vitest';
import { validateTranslationRow } from '../src/modules/translation-matrix';

const agencyUrl = {
  table_name: 'agency',
  field_name: 'agency_url',
  language: 'fr',
  field_value: 'https://example.com',
};

describe('validateTranslationRow', () => {
  it('rejects a translation that is not a URL for a URL field', () => {
    const error = validateTranslationRow({ ...agencyUrl, translation: 'nope' });
    expect(error).toMatch(/agency_url/);
  });

  it('accepts a URL for a URL field', () => {
    expect(
      validateTranslationRow({
        ...agencyUrl,
        translation: 'https://example.fr',
      })
    ).toBeNull();
  });

  it('accepts free text for a text field', () => {
    expect(
      validateTranslationRow({
        table_name: 'agency',
        field_name: 'agency_name',
        language: 'fr',
        field_value: 'Agency',
        translation: 'Agence',
      })
    ).toBeNull();
  });

  it('checks feed_info translations too', () => {
    const error = validateTranslationRow({
      table_name: 'feed_info',
      field_name: 'feed_publisher_url',
      language: 'fr',
      translation: 'nope',
    });
    expect(error).toMatch(/feed_publisher_url/);
  });
});
