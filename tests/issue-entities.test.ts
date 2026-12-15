/**
 * Every issue the Check pass raises names its row (file, key, field, value);
 * only the codes in FEED_LEVEL_CODES, which have no row, are raised without
 * one. The sweep runs over a feed that breaks a rule in every file. A file-level
 * kind (`oneRow`) lists in one Check row, each file an instance. A trips.txt
 * row links to its timetable focused on the trip (`modal_trip`).
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#check-issues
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
  deriveFeedIssueGroups,
  feedIssueInstances,
  getFeedIssueGroups,
  refreshFeedIssuesIfStale,
  setFeedIssueRevalidator,
  type FeedIssueRowSource,
} from '../src/modules/feed-issues';
import { FEED_LEVEL_CODES } from '../src/utils/issue-codes';

const BROKEN_FEED: Record<string, string> = {
  'agency.txt': [
    'agency_id,agency_name,agency_url,agency_timezone',
    'A1,,not a url,',
    'A1,Agency,https://example.com,Europe/Paris',
    ',Agency,https://example.com,Europe/Paris',
  ].join('\n'),
  'routes.txt': [
    'route_id,agency_id,route_short_name,route_long_name,route_type,network_id',
    'R1,A1,,,,N1',
    'R1,A1,1,,3,',
    ',A1,2,,3,',
  ].join('\n'),
  'networks.txt': 'network_id,network_name\nN1,Network',
  'route_networks.txt': 'network_id,route_id\nN1,R1',
  'stops.txt': [
    'stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station',
    'S1,Stop,95,0,,',
    'S1,Stop,0,200,,',
    ',No id,1,1,,',
    'S2,,,,,',
    'E1,Entrance,1,1,2,',
  ].join('\n'),
  'trips.txt': [
    'route_id,service_id,trip_id',
    ',SV1,T1',
    'R1,,T1',
    'R1,SV1,',
  ].join('\n'),
  'stop_times.txt': [
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence',
    'T1,8:00,08:00:00,S1,x',
    'T1,08:01:00,08:01:00,,2',
    ',08:02:00,08:02:00,S1,3',
  ].join('\n'),
  'calendar.txt': [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    ',1,1,1,1,1,0,0,20260101,20261231',
  ].join('\n'),
  'calendar_dates.txt': [
    'service_id,date,exception_type',
    ',20260105,1',
    'SV1,,1',
    'SV1,20260106,',
  ].join('\n'),
  'shapes.txt': [
    'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
    'SH1,95,0,1',
    'SH1,0,200,2',
    'SH1,0,0,x',
    'SH1,,0,4',
  ].join('\n'),
  'timeframes.txt':
    'timeframe_group_id,start_time,end_time,service_id\nTF,08:00:00,,SV1',
  'transfers.txt': 'from_stop_id,to_stop_id,transfer_type\nS1,,0',
  'booking_rules.txt':
    'booking_rule_id,booking_type,prior_notice_duration_min\nB1,1,',
  'rider_categories.txt': [
    'rider_category_id,rider_category_name,is_default_fare_category',
    'ADULT,Adult,0',
    'CHILD,Child,0',
  ].join('\n'),
  'fare_products.txt': [
    'fare_product_id,fare_product_name,rider_category_id,amount,currency',
    'FP1,Single,ADULT,2.00,EUR',
    'FP1,Single,CHILD,1.00,EUR',
  ].join('\n'),
  'areas.txt': 'area_id,area_name\nAR1,Area',
  'stop_areas.txt': 'area_id,stop_id\nAR1,E1',
};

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

describe('Check issue entities', () => {
  it('raises every row-scoped code with its row', async () => {
    const results = await sweep(BROKEN_FEED);
    const messages = [...results.errors, ...results.warnings, ...results.info];
    const feedLevel = new Set<string>(FEED_LEVEL_CODES);
    const rowless = messages
      .filter((m) => !m.entity && !feedLevel.has(m.code))
      .map((m) => `${m.code}: ${m.message}`);
    expect(rowless).toEqual([]);

    // The fixture reaches the passes that used to raise rowless messages.
    const codes = new Set(messages.map((m) => m.code));
    for (const code of [
      'missing_required_field',
      'duplicate_key',
      'missing_required_agency_id',
      'route_both_short_and_long_name_missing',
      'missing_stop_name',
      'number_out_of_range',
      'stop_without_location',
      'invalid_integer',
      'invalid_time',
      'conditional_presence',
      'timeframe_only_start_or_end_time_specified',
      'missing_prior_notice_duration_min',
      'route_networks_specified_in_more_than_one_file',
      'fare_product_without_default_rider_category',
      'invalid_area_assignment',
    ]) {
      expect(codes, code).toContain(code);
    }
  });

  it('names each route that sets network_id beside route_networks.txt', async () => {
    const results = await sweep(BROKEN_FEED);
    const conflicts = results.errors.filter(
      (m) => m.code === 'route_networks_specified_in_more_than_one_file'
    );
    expect(conflicts.map((m) => m.entity)).toEqual([
      { file: 'routes.txt', id: 'R1', field: 'network_id', value: 'N1' },
    ]);
  });

  it('lists a file-level kind in one row, each file an instance', async () => {
    const results = await sweep({
      'routes.txt': 'route_id,route_short_name,route_type,my_col\nR1,1,3,x',
      'stops.txt':
        'stop_id,stop_name,stop_lat,stop_lon,other_col\nS1,One,1,1,y',
      'stop_times.txt':
        'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,08:00:00,08:00:00,S1,1',
      'calendar.txt':
        'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nSV1,1,1,1,1,1,0,0,20260101,20261231',
    });
    const groups = deriveFeedIssueGroups(results);

    const columns = groups.filter((g) => g.code === 'unknown_column');
    expect(columns).toHaveLength(1);
    expect(
      feedIssueInstances(columns[0]).map(({ instance }) => [
        instance.label,
        instance.detail,
        instance.file,
      ])
    ).toEqual([
      ['stops.txt', [{ name: 'other_col' }], true],
      ['routes.txt', [{ name: 'my_col' }], true],
    ]);

    const files = groups.filter((g) => g.code === 'missing_required_file');
    expect(files).toHaveLength(1);
    expect(
      feedIssueInstances(files[0]).map(({ instance }) => instance.label)
    ).toEqual(['agency.txt', 'trips.txt']);
  });

  it('links a trips.txt row to its timetable, focused on the trip', async () => {
    const trip = {
      route_id: 'R1',
      service_id: 'SV1',
      trip_id: 'T1',
      direction_id: '0',
      trip_headsign: '  Centre',
    };
    const results = await sweep({
      'trips.txt': [
        'route_id,service_id,trip_id,direction_id,trip_headsign',
        Object.values(trip).join(','),
      ].join('\n'),
    });
    // Only the trip row is read back, for its label and href.
    const source = {
      isMirrored: (table: string) => table === 'trips',
      byKey: (table: string, id: string) =>
        table === 'trips' && id === 'T1' ? trip : null,
    } as unknown as FeedIssueRowSource;
    setFeedIssueRevalidator({
      validate: () => Promise.resolve(results),
      source,
      getStalenessKey: () => 'trip-focus',
      getFeedGeneration: () => 1,
    });
    await refreshFeedIssuesIfStale();

    const hrefs = getFeedIssueGroups()
      .flatMap((group) => feedIssueInstances(group))
      .filter(({ entity }) => entity?.file === 'trips.txt')
      .map(({ instance }) => instance.href);
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      const params = new URLSearchParams(String(href).slice(1));
      expect(params.get('modal_trip')).toBe('T1');
      expect(params.get('modal_route')).toBe('R1');
    }
  });
});
