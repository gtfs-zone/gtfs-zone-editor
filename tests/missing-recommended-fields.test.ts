/**
 * Every Check issue names its row: a missing_recommended_field groups per
 * file and field, and each instance is labelled and linked from its row.
 * https://github.com/gtfs-zone/gtfs-zone-editor/blob/main/docs/architecture.md#check-issues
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

/** A row source over the routes, trips and feed_info rows of the fixture. */
function rowSource(rows: Record<string, Record<string, string>>): EditorFeed {
  const mirrored = new Set(['routes', 'trips', 'feed_info']);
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
          },
        }),
      ],
      [
        'T2',
        pageStateHref({
          type: 'home',
          modal: { type: 'timetable', route_id: 'R1', service_id: 'SV1' },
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
