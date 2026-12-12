// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Field rules: every spec field is checked for presence, format and bounds
 * from its spec type, ranges, coordinates and currency amounts are checked
 * per row, and primary keys are unique, each reported under the validator
 * notice for the rule. Cases follow the validator's own tests (RowParserTest,
 * DefaultFieldValidatorTest, GtfsTimeTest, GtfsDateTest, GtfsColorTest,
 * GtfsShapeLatLonValidatorTest, CurrencyAmountSchemaTest, MixedCaseSchemaTest,
 * GtfsFrequencyEndRangeValidatorTest, MissingFeedInfoValidatorTest,
 * MissingShapesFileValidatorTest).
 * docs/validation-coverage.md maps each notice.
 * https://gtfs.org/documentation/schedule/reference/#field-types
 */

import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { streamGtfsZip } from 'gtfs-zone-web-common/gtfs/store/csv-stream';
import { FeedStore } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import {
  FeedValidator,
  type ValidationResults,
} from '../src/feed/feed-validate';
import {
  KeyTracker,
  fieldProblems,
  fileRules,
  headerProblems,
  isGtfsDate,
  isMixedCase,
  parseGtfsTime,
} from '../src/utils/field-rules';

type Row = Record<string, string>;

function problems(file: string, row: Row): [string, string][] {
  return fieldProblems(fileRules(file)!, row).map((p) => [p.code, p.field]);
}

describe('value parsers', () => {
  it('reads times as the validator does', () => {
    expect(parseGtfsTime('12:20:30')).toBe(44430);
    expect(parseGtfsTime('2:34:12')).toBe(9252);
    expect(parseGtfsTime('101:34:12')).toBe(365652);
    for (const bad of ['0', 'qwerty', '1234:00:12', 'prefix4:00:12suffix']) {
      expect(parseGtfsTime(bad)).toBeNull();
    }
    expect(parseGtfsTime('08:60:00')).toBeNull();
  });

  it('reads dates as real calendar days', () => {
    expect(isGtfsDate('20200901')).toBe(true);
    expect(isGtfsDate('20240229')).toBe(true);
    for (const bad of ['0', 'qwerty', '20219999', '20230229']) {
      expect(isGtfsDate(bad)).toBe(false);
    }
  });
});

describe('field presence and formats', () => {
  it('reports an empty required field, not a missing column', () => {
    expect(problems('agency.txt', { agency_name: '' })).toEqual([
      ['missing_required_field', 'agency_name'],
    ]);
  });

  it('accepts an empty value where the enum has one', () => {
    expect(
      problems('fare_attributes.txt', {
        fare_id: 'F',
        price: '1.5',
        currency_type: 'USD',
        payment_method: '0',
        transfers: '',
      })
    ).toEqual([]);
  });

  it('only needs the column of a required-column field', () => {
    expect(problems('transfers.txt', { transfer_type: '' })).toEqual([]);
  });

  it('reports invalid urls, emails, colors, dates and times', () => {
    expect(
      problems('agency.txt', {
        agency_name: 'A',
        agency_url: 'not a url',
        agency_timezone: 'Europe/Paris',
        agency_email: 'nobody',
      })
    ).toEqual([
      ['invalid_url', 'agency_url'],
      ['invalid_email', 'agency_email'],
    ]);
    expect(
      problems('routes.txt', {
        route_id: 'R',
        route_type: '3',
        route_color: 'green',
      })
    ).toEqual([['invalid_color', 'route_color']]);
    expect(
      problems('feed_info.txt', {
        feed_publisher_name: 'P',
        feed_publisher_url: 'https://example.com',
        feed_lang: 'en',
        feed_start_date: '20219999',
        feed_end_date: '20241231',
        feed_version: '1',
      })
    ).toEqual([['invalid_date', 'feed_start_date']]);
    expect(
      problems('timeframes.txt', {
        timeframe_group_id: 'TF',
        service_id: 'S',
        start_time: 'midnight',
      })
    ).toEqual([['invalid_time', 'start_time']]);
  });

  it('reports the replacement character', () => {
    expect(
      problems('levels.txt', {
        level_id: 'L',
        level_index: '0',
        level_name: 'B\uFFFDhn',
      })
    ).toEqual([['invalid_character', 'level_name']]);
  });

  it('reports invalid integers and floats, then bounds', () => {
    expect(
      problems('pathways.txt', {
        pathway_id: 'P',
        from_stop_id: 'A',
        to_stop_id: 'B',
        pathway_mode: '1',
        is_bidirectional: '0',
        length: 'long',
        traversal_time: '1.5',
        stair_count: '0',
        min_width: '0',
      })
    ).toEqual([
      ['invalid_float', 'length'],
      ['invalid_integer', 'traversal_time'],
      ['number_out_of_range', 'stair_count'],
      ['number_out_of_range', 'min_width'],
    ]);
  });

  it('reports latitudes and longitudes out of range', () => {
    expect(
      problems('shapes.txt', {
        shape_id: 'S',
        shape_pt_lat: '95',
        shape_pt_lon: '200',
        shape_pt_sequence: '-1',
      })
    ).toEqual([
      ['number_out_of_range', 'shape_pt_lat'],
      ['number_out_of_range', 'shape_pt_lon'],
      ['number_out_of_range', 'shape_pt_sequence'],
      ['point_near_pole', 'shape_pt_lat'],
    ]);
  });
});

describe('field warnings', () => {
  it('reports unknown enum values and non-ASCII ids', () => {
    expect(
      problems('stops.txt', {
        stop_id: 'Gare-Saint-Lazare',
        location_type: '9',
      })
    ).toEqual([['unexpected_enum_value', 'location_type']]);
    expect(problems('stops.txt', { stop_id: 'Привет!' })).toEqual([
      ['non_ascii_or_non_printable_char', 'stop_id'],
    ]);
  });

  it('reports empty recommended fields, the column missing or not', () => {
    expect(
      problems('trips.txt', { route_id: 'R', service_id: 'S', trip_id: 'T' })
    ).toEqual([['missing_recommended_field', 'trip_headsign']]);
  });

  it('follows the validator on mixed case', () => {
    for (const valid of [
      'Mixed-Case',
      'Mixed_Case',
      'Mixed Case',
      '22222',
      'A1',
      'ZA112',
      '301',
      'RTE 30',
      '급 행 12',
      '급행12',
      '東西線',
      '101B',
      'A14C',
      'A14c',
      'A14-C',
      'A14_C',
      'A14 C',
      'Route 1',
      'Route 1 Boulevard',
      'ZA12',
      'Avenue des Champs-Élysées',
      'UPPERCASE',
      'ROUTE 22',
      'ROUTE 1',
      'route 1 Boulevard',
      'Sentences are ok with one mixed case word',
      'MixedCaseButSingleWord',
    ]) {
      expect(isMixedCase(valid), valid).toBe(true);
    }
    for (const invalid of [
      'lowercase',
      'snake_case',
      'kebab-case',
      'UPPER-CASE',
      'lower case space',
      '34broadst',
    ]) {
      expect(isMixedCase(invalid), invalid).toBe(false);
    }
    expect(
      problems('levels.txt', {
        level_id: 'L',
        level_index: '0',
        level_name: 'lowercase',
      })
    ).toEqual([['mixed_case_recommended_field', 'level_name']]);
  });
});

describe('row rules', () => {
  const shape = { shape_id: 'S', shape_pt_sequence: '1' };

  it('reports points near the origin and the poles', () => {
    expect(
      problems('shapes.txt', {
        ...shape,
        shape_pt_lat: '45',
        shape_pt_lon: '45',
      })
    ).toEqual([]);
    expect(
      problems('shapes.txt', {
        ...shape,
        shape_pt_lat: '0',
        shape_pt_lon: '0.1',
      })
    ).toEqual([['point_near_origin', 'shape_pt_lat']]);
    expect(
      problems('shapes.txt', {
        ...shape,
        shape_pt_lat: '-90',
        shape_pt_lon: '0',
      })
    ).toEqual([['point_near_pole', 'shape_pt_lat']]);
  });

  it('reports currency amounts with the wrong decimal places', () => {
    const product = { fare_product_id: 'P' };
    expect(
      problems('fare_products.txt', {
        ...product,
        amount: '1.50',
        currency: 'USD',
      })
    ).toEqual([]);
    expect(
      problems('fare_products.txt', {
        ...product,
        amount: '1.5',
        currency: 'USD',
      })
    ).toEqual([['invalid_currency_amount', 'amount']]);
    expect(
      problems('fare_products.txt', {
        ...product,
        amount: '5',
        currency: 'ISK',
      })
    ).toEqual([]);
    expect(
      problems('fare_products.txt', {
        ...product,
        amount: '5.0',
        currency: 'ISK',
      })
    ).toEqual([['invalid_currency_amount', 'amount']]);
  });

  it('reports ranges out of order, and equal where not allowed', () => {
    const calendar = {
      service_id: 'S',
      monday: '1',
      tuesday: '1',
      wednesday: '1',
      thursday: '1',
      friday: '1',
      saturday: '0',
      sunday: '0',
    };
    expect(
      problems('calendar.txt', {
        ...calendar,
        start_date: '20240101',
        end_date: '20240101',
      })
    ).toEqual([]);
    expect(
      problems('calendar.txt', {
        ...calendar,
        start_date: '20240102',
        end_date: '20240101',
      })
    ).toEqual([['start_and_end_range_out_of_order', 'end_date']]);
    const timeframe = { timeframe_group_id: 'TF', service_id: 'S' };
    expect(
      problems('timeframes.txt', {
        ...timeframe,
        start_time: '08:00:00',
        end_time: '08:00:00',
      })
    ).toEqual([['start_and_end_range_equal', 'end_time']]);
    expect(
      problems('stop_times.txt', {
        trip_id: 'T',
        stop_sequence: '1',
        arrival_time: '08:01:00',
        departure_time: '08:00:00',
      })
    ).toEqual([['start_and_end_range_out_of_order', 'departure_time']]);
  });
});

describe('headers and keys', () => {
  it('reports a file with no header and missing required columns', () => {
    const rules = fileRules('levels.txt')!;
    expect(headerProblems(rules, []).map((p) => p.code)).toEqual([
      'empty_file',
    ]);
    expect(
      headerProblems(rules, ['level_id', 'level_name']).map((p) => [
        p.code,
        p.field,
      ])
    ).toEqual([['missing_required_column', 'level_index']]);
    expect(
      headerProblems(rules, ['level_id', 'level_index', 'level_color']).map(
        (p) => [p.level, p.code, p.field]
      )
    ).toEqual([['info', 'unknown_column', 'level_color']]);
  });

  it('reports repeated primary keys on the later row', () => {
    const keys = new KeyTracker(fileRules('calendar_dates.txt')!);
    const row = { service_id: 'S', date: '20240101', exception_type: '1' };
    expect(keys.check(row, 1)).toBeNull();
    expect(keys.check({ ...row, date: '20240102' }, 2)).toBeNull();
    expect(keys.check({ ...row, exception_type: '2' }, 3)?.code).toBe(
      'duplicate_key'
    );
    expect(keys.check({ ...row, service_id: '' }, 4)).toBeNull();
  });
});

/** The bytes of `files` as a stream, the way a download arrives. */
function streamOf(files: Record<string, string>): ReadableStream<Uint8Array> {
  const bytes = zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, text]) => [name, strToU8(text)])
    )
  );
  return new ReadableStream({
    start(ctrl) {
      ctrl.enqueue(bytes);
      ctrl.close();
    },
  });
}

async function sweep(
  files: Record<string, string>
): Promise<ValidationResults> {
  const store = new FeedStore();
  await streamGtfsZip(streamOf(files), store.sinkFor);
  store.finish();
  const validator = new FeedValidator();
  for (;;) {
    const step = validator.step(store, 0, {}, 5);
    if (step.done) {
      return step.results;
    }
  }
}

const FEED: Record<string, string> = {
  'agency.txt':
    'agency_id,agency_name,agency_url,agency_timezone\nA,Agency,https://example.com,Europe/Paris',
  'routes.txt': 'route_id,agency_id,route_short_name,route_type\nR,A,1,3',
  'stops.txt':
    'stop_id,stop_name,stop_lat,stop_lon\nS1,One,45,5\nS2,Two,45.1,5.1',
  'trips.txt': 'route_id,service_id,trip_id\nR,SV,T',
  'stop_times.txt': [
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence',
    'T,08:00:00,08:00:00,S1,1',
    'T,08:10:00,08:05:00,S2,1',
  ].join('\n'),
  'calendar_dates.txt': 'service_id,date,exception_type\nSV,20240101,1',
};

describe('the Check sweep', () => {
  it('reports file-level notices and stop_times keys and ranges', async () => {
    const results = await sweep({
      ...FEED,
      'translations.txt':
        'table_name,field_name,language,translation,record_id\nstops,stop_name,fr,Un,S1',
      'levels.txt': '',
    });
    const codes = results.errors.map((m) => `${m.code} ${m.file}`);
    expect(codes).toContain('missing_required_file feed_info.txt');
    expect(codes).toContain('empty_file levels.txt');
    expect(codes).toContain('duplicate_key stop_times.txt');
    expect(codes).toContain('start_and_end_range_out_of_order stop_times.txt');
    const warnings = results.warnings.map((m) => `${m.code} ${m.entity?.file}`);
    expect(warnings).toContain('missing_recommended_file shapes.txt');
    expect(warnings).not.toContain('missing_recommended_file feed_info.txt');
  });

  it('recommends feed_info.txt without translations, and one row of it', async () => {
    const info =
      'feed_publisher_name,feed_publisher_url,feed_lang,feed_start_date,feed_end_date,feed_version';
    const one = 'Pub,https://example.com,en,20240101,20241231,1';
    let results = await sweep(FEED);
    let warnings = results.warnings.map((m) => `${m.code} ${m.entity?.file}`);
    expect(warnings).toContain('missing_recommended_file feed_info.txt');
    results = await sweep({
      ...FEED,
      'feed_info.txt': [info, one, one].join('\n'),
    });
    warnings = results.warnings.map((m) => `${m.code} ${m.entity?.file}`);
    expect(warnings).not.toContain('missing_recommended_file feed_info.txt');
    expect(
      warnings.filter((w) => w.startsWith('more_than_one_entity'))
    ).toEqual(['more_than_one_entity feed_info.txt']);
  });

  it('does not recommend shapes.txt for a zone-only flex feed', async () => {
    const results = await sweep({
      ...FEED,
      'stop_times.txt': [
        'trip_id,stop_id,location_id,stop_sequence,start_pickup_drop_off_window,end_pickup_drop_off_window,pickup_type,drop_off_type',
        'T,,Z,1,08:00:00,09:00:00,2,1',
      ].join('\n'),
    });
    const warnings = results.warnings.map((m) => `${m.code} ${m.entity?.file}`);
    expect(warnings).not.toContain('missing_recommended_file shapes.txt');
  });
});
