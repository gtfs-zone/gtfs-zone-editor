/**
 * Every Check issue names its row: a missing_recommended_field or
 * missing_suggested_field groups per file and field, and each instance is
 * labelled and linked from its row.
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
import type { EditorFeed } from '../src/feed/editor-feed';
import {
  feedIssueGroupLabel,
  feedIssueInstances,
  getFeedIssueGroup,
  getFeedIssueGroups,
  groupKey,
  refreshFeedIssuesIfStale,
  setFeedIssueRevalidator,
} from '../src/modules/feed-issues';
import { pageStateHref } from '../src/modules/page-state-manager';
import { suggestedFieldProblems } from '../src/utils/field-rules';

const FEED: Record<string, string> = {
  'agency.txt':
    'agency_id,agency_name,agency_url,agency_timezone\nA1,Agency,https://example.com,Europe/Paris',
  'routes.txt': 'route_id,agency_id,route_short_name,route_type\nR1,A1,1,3',
  'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nS1,One,1,1\nS2,Two,1,1.1',
  'calendar.txt': [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'SV1,1,1,1,1,1,0,0,20260101,20261231',
  ].join('\n'),
  'trips.txt': [
    'route_id,service_id,trip_id,trip_short_name,direction_id,trip_headsign',
    'R1,SV1,T1,101,1,',
    'R1,SV1,T2,,,',
  ].join('\n'),
  'stop_times.txt': [
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence',
    'T1,08:00:00,08:00:00,S1,1',
    'T1,08:05:00,08:05:00,S2,2',
    'T2,09:00:00,09:00:00,S1,1',
    'T2,09:05:00,09:05:00,S2,2',
  ].join('\n'),
  'feed_info.txt': [
    'feed_publisher_name,feed_publisher_url,feed_lang,feed_start_date,feed_end_date,feed_version',
    'Publisher,https://example.com,en,,,',
  ].join('\n'),
};

async function sweep(
  files: Record<string, string>
): Promise<ValidationResults> {
  const bytes = zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, text]) => [name, strToU8(text)])
    )
  );
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(bytes);
      ctrl.close();
    },
  });
  const store = new FeedStore();
  await streamGtfsZip(stream, store.sinkFor);
  store.finish();
  const validator = new FeedValidator();
  for (;;) {
    const step = validator.step(store, 0, {}, 5);
    if (step.done) {
      return step.results;
    }
  }
}

/** A row source over the fixture's rows, stop_times and calendar aside. */
function rowSource(rows: Record<string, Record<string, string>>): EditorFeed {
  const mirrored = new Set(['agency', 'routes', 'stops', 'trips', 'feed_info']);
  return {
    isMirrored: (table: string) => mirrored.has(table),
    byKey: (table: string, key: string) =>
      mirrored.has(table) ? (rows[`${table}:${key}`] ?? null) : null,
  } as unknown as EditorFeed;
}

let pass = 0;

/** Publish `results` with `source` the way a Check pass does. */
async function publish(
  results: ValidationResults,
  source: EditorFeed
): Promise<void> {
  pass += 1;
  const key = `k${pass}`;
  setFeedIssueRevalidator({
    validate: () => Promise.resolve(results),
    source,
    getStalenessKey: () => key,
    getFeedGeneration: () => null,
  });
  await refreshFeedIssuesIfStale();
}

const SOURCE = rowSource({
  'agency:A1': {
    agency_id: 'A1',
    agency_name: 'Agency',
    agency_url: 'https://example.com',
    agency_timezone: 'Europe/Paris',
  },
  'stops:S1': { stop_id: 'S1', stop_name: 'One', stop_lat: '1', stop_lon: '1' },
  'stops:S2': {
    stop_id: 'S2',
    stop_name: 'Two',
    stop_lat: '1',
    stop_lon: '1.1',
  },
  'routes:R1': {
    route_id: 'R1',
    agency_id: 'A1',
    route_short_name: '1',
    route_type: '3',
  },
  'trips:T1': {
    route_id: 'R1',
    service_id: 'SV1',
    trip_id: 'T1',
    trip_short_name: '101',
    direction_id: '1',
    trip_headsign: '',
  },
  'trips:T2': {
    route_id: 'R1',
    service_id: 'SV1',
    trip_id: 'T2',
    trip_short_name: '',
    direction_id: '',
    trip_headsign: '',
  },
  'feed_info:feed_info': {
    feed_publisher_name: 'Publisher',
    feed_publisher_url: 'https://example.com',
    feed_lang: 'en',
    feed_start_date: '',
    feed_end_date: '',
    feed_version: '',
  },
});

describe('missing_recommended_field', () => {
  it('groups trips without trip_headsign in one row', async () => {
    const results = await sweep(FEED);
    await publish(results, SOURCE);

    const groups = getFeedIssueGroups().filter(
      (g) => g.code === 'missing_recommended_field' && g.file === 'trips.txt'
    );
    expect(groups).toHaveLength(1);
    const group = getFeedIssueGroup(
      'trips.txt:missing_recommended_field:trip_headsign'
    );
    expect(group).toBe(groups[0]);
    expect(feedIssueGroupLabel(groups[0]).label).toBe(
      '<code class="gtfs-name">trips.txt</code> rows missing ' +
        '<code class="gtfs-name">trip_headsign</code>'
    );
  });

  it('labels a trip by its short name and id and links its timetable', async () => {
    const results = await sweep(FEED);
    await publish(results, SOURCE);

    const group = getFeedIssueGroup(
      'trips.txt:missing_recommended_field:trip_headsign'
    );
    expect(group).toBeDefined();
    expect(
      feedIssueInstances(group!).map(({ instance }) => [
        instance.label,
        instance.href,
      ])
    ).toEqual([
      [
        '101 (T1)',
        pageStateHref({
          type: 'home',
          modal: {
            type: 'timetable',
            route_id: 'R1',
            service_id: 'SV1',
            direction_id: '1',
            trip_id: 'T1',
          },
        }),
      ],
      [
        'T2',
        pageStateHref({
          type: 'home',
          modal: {
            type: 'timetable',
            route_id: 'R1',
            service_id: 'SV1',
            trip_id: 'T2',
          },
        }),
      ],
    ]);
  });

  it('details a trip by its route and service, with a note', async () => {
    const results = await sweep(FEED);
    await publish(results, SOURCE);

    const group = getFeedIssueGroup(
      'trips.txt:missing_recommended_field:trip_headsign'
    );
    expect(group).toBeDefined();
    expect(
      feedIssueInstances(group!).map(({ instance }) => instance.detail)
    ).toEqual(['1 (R1) - SV1', '1 (R1) - SV1']);
    expect(feedIssueGroupLabel(group!).note).toBe(
      'Trip planners and rider apps show recommended fields, and the GTFS validator flags them when they are empty.'
    );
  });

  it('gives each empty feed_info field its own group', async () => {
    const results = await sweep(FEED);
    await publish(results, SOURCE);

    const keys = getFeedIssueGroups()
      .filter(
        (g) =>
          g.code === 'missing_recommended_field' && g.file === 'feed_info.txt'
      )
      .map(groupKey)
      .sort();
    expect(keys).toEqual([
      'feed_info.txt:missing_recommended_field:feed_end_date',
      'feed_info.txt:missing_recommended_field:feed_start_date',
      'feed_info.txt:missing_recommended_field:feed_version',
    ]);
  });

  it('links each feed_info instance to the home page', async () => {
    const results = await sweep(FEED);
    await publish(results, SOURCE);

    const groups = getFeedIssueGroups().filter(
      (g) =>
        g.code === 'missing_recommended_field' && g.file === 'feed_info.txt'
    );
    expect(groups).toHaveLength(3);
    for (const group of groups) {
      expect(
        feedIssueInstances(group).map(({ instance }) => instance.href)
      ).toEqual([pageStateHref({ type: 'home' })]);
      expect(
        feedIssueInstances(group).map(({ instance }) => instance.detail)
      ).toEqual([undefined]);
    }
  });
});

describe('missing_suggested_field rules', () => {
  it.each([
    ['agency.txt', 'agency_fare_url'],
    ['stops.txt', 'wheelchair_boarding'],
    ['trips.txt', 'wheelchair_accessible'],
    ['trips.txt', 'bikes_allowed'],
    ['routes.txt', 'route_color'],
    ['routes.txt', 'route_text_color'],
  ])('raises %s %s when empty or absent, not when set', (file, field) => {
    const codes = (row: Record<string, string>) =>
      suggestedFieldProblems(file, row)
        .filter((p) => p.field === field)
        .map((p) => [p.level, p.code]);
    expect(codes({})).toEqual([['info', 'missing_suggested_field']]);
    expect(codes({ [field]: ' ' })).toEqual([
      ['info', 'missing_suggested_field'],
    ]);
    expect(codes({ [field]: '1' })).toEqual([]);
  });

  it('leaves the validator-recommended fields out', () => {
    expect(suggestedFieldProblems('trips.txt', {}).map((p) => p.field)).toEqual(
      ['wheelchair_accessible', 'bikes_allowed']
    );
    expect(suggestedFieldProblems('feed_info.txt', {})).toEqual([]);
  });

  it('raises wheelchair_boarding only on stops and stations without a parent', () => {
    const raised = (row: Record<string, string>) =>
      suggestedFieldProblems('stops.txt', row).length > 0;
    expect(raised({ location_type: '' })).toBe(true);
    expect(raised({ location_type: '0' })).toBe(true);
    expect(raised({ location_type: '1' })).toBe(true);
    // A child stop or entrance inherits its parent station's value.
    expect(raised({ location_type: '0', parent_station: 'ST' })).toBe(false);
    expect(raised({ location_type: '2', parent_station: 'ST' })).toBe(false);
    expect(raised({ location_type: '3', parent_station: 'ST' })).toBe(false);
    expect(raised({ location_type: '4', parent_station: 'P' })).toBe(false);
    expect(raised({ location_type: '0', wheelchair_boarding: '0' })).toBe(
      false
    );
  });
});

describe('missing_suggested_field', () => {
  it('groups each file and field in one info row', async () => {
    const results = await sweep(FEED);
    await publish(results, SOURCE);

    const groups = getFeedIssueGroups().filter(
      (g) => g.code === 'missing_suggested_field'
    );
    expect(groups.map(groupKey).sort()).toEqual([
      'agency.txt:missing_suggested_field:agency_fare_url',
      'routes.txt:missing_suggested_field:route_color',
      'routes.txt:missing_suggested_field:route_text_color',
      'stops.txt:missing_suggested_field:wheelchair_boarding',
      'trips.txt:missing_suggested_field:bikes_allowed',
      'trips.txt:missing_suggested_field:wheelchair_accessible',
    ]);
    expect(new Set(groups.map((g) => g.severity))).toEqual(new Set(['info']));
    expect(
      feedIssueGroupLabel(
        getFeedIssueGroup('trips.txt:missing_suggested_field:bikes_allowed')!
      ).label
    ).toBe(
      '<code class="gtfs-name">trips.txt</code> rows missing ' +
        '<code class="gtfs-name">bikes_allowed</code>'
    );
  });

  it('links each instance to its row page', async () => {
    const results = await sweep(FEED);
    await publish(results, SOURCE);

    const hrefs = (key: string) =>
      feedIssueInstances(getFeedIssueGroup(key)!).map(
        ({ instance }) => instance.href
      );
    expect(hrefs('agency.txt:missing_suggested_field:agency_fare_url')).toEqual(
      [pageStateHref({ type: 'agency', agency_id: 'A1' })]
    );
    expect(hrefs('routes.txt:missing_suggested_field:route_color')).toEqual([
      pageStateHref({ type: 'route', route_id: 'R1' }),
    ]);
    expect(
      hrefs('stops.txt:missing_suggested_field:wheelchair_boarding')
    ).toEqual([
      pageStateHref({ type: 'stop', stop_id: 'S1' }),
      pageStateHref({ type: 'stop', stop_id: 'S2' }),
    ]);
    expect(
      hrefs('trips.txt:missing_suggested_field:wheelchair_accessible')
    ).toEqual([
      pageStateHref({
        type: 'home',
        modal: {
          type: 'timetable',
          route_id: 'R1',
          service_id: 'SV1',
          direction_id: '1',
          trip_id: 'T1',
        },
      }),
      pageStateHref({
        type: 'home',
        modal: {
          type: 'timetable',
          route_id: 'R1',
          service_id: 'SV1',
          trip_id: 'T2',
        },
      }),
    ]);
  });

  it('details a trip by its route and service, with a note', async () => {
    const results = await sweep(FEED);
    await publish(results, SOURCE);

    const group = getFeedIssueGroup(
      'trips.txt:missing_suggested_field:bikes_allowed'
    )!;
    expect(
      feedIssueInstances(group).map(({ instance }) => [
        instance.label,
        instance.detail,
      ])
    ).toEqual([
      ['101 (T1)', '1 (R1) - SV1'],
      ['T2', '1 (R1) - SV1'],
    ]);
    expect(feedIssueGroupLabel(group).note).toBe(
      'Optional in GTFS, but trip planners and rider apps use it to show fares, accessibility, bikes on board and route colors.'
    );
  });
});
