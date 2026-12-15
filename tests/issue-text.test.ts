/**
 * Issue text: the feed worker stays metric, so a rule sends its message as a
 * key with raw metres and m/s, and Check formats them in the current units.
 * The HTML form keeps backticked names as `.gtfs-name` code and escapes params.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#units
 */

import { describe, expect, it } from 'vitest';
import { issueText, issueTextHtml } from '../src/utils/issue-text';
import { stopWarnings } from '../src/utils/stop-rules';
import { transferInfos, transferStops } from '../src/utils/transfer-rules';
import type {
  DeepFeed,
  DeepIssue,
  DeepRun,
  Row,
} from '../src/utils/deep-rules/deep-feed';
import { stopDistanceRule } from '../src/utils/deep-rules/stop-distance-rules';
import { travelSpeedRule } from '../src/utils/deep-rules/trip-rules';

describe('rule problems carry key and raw values', () => {
  it('sends a child stop distance in metres', () => {
    const station = {
      stop_id: 'station1',
      location_type: '1',
      stop_lat: '45.5',
      stop_lon: '-73.5',
    };
    const child = {
      stop_id: 'child1',
      location_type: '0',
      parent_station: 'station1',
      stop_lat: '45.62',
      stop_lon: '-73.5',
    };
    const [problem] = stopWarnings(child, station);
    expect(problem.text?.key).toBe('stopRule.childTooFar');
    expect(problem.text?.params.parent).toBe('station1');
    expect(problem.text?.params.limit_m).toBe(10_000);
    expect(problem.text?.params.distance_m).toBeCloseTo(13_343, -1);
    expect(problem.message).toBe(
      "this stop is 13.3 km from its parent_station 'station1', more than 10 km"
    );
  });

  it('sends a transfer walk in metres and m/s', () => {
    const { stops } = transferStops([
      { stop_id: 'A', stop_lat: '0', stop_lon: '0' },
      { stop_id: 'B', stop_lat: '0', stop_lon: '0.001' },
    ]);
    const [problem] = transferInfos(
      { from_stop_id: 'A', to_stop_id: 'B', min_transfer_time: '30' },
      stops
    );
    expect(problem.text?.key).toBe('transferRule.walkingSpeed');
    expect(problem.text?.params.speed_mps).toBe(2);
    expect(problem.text?.params.distance_m).toBeCloseTo(111.2, 1);
  });
});

function deepIssues(
  rule: (feed: DeepFeed, out: (i: DeepIssue) => void) => DeepRun,
  tables: { stops: Row[]; routes?: Row[]; trips?: Row[]; stopTimes?: Row[] }
): DeepIssue[] {
  const feed: DeepFeed = {
    stops: tables.stops,
    levels: [],
    routes: tables.routes ?? [],
    trips: tables.trips ?? [],
    calendar: [],
    calendarDates: [],
    stopTimes: (tripId) =>
      (tables.stopTimes ?? []).filter((r) => r.trip_id === tripId),
    shapeIds: () => [],
    shapeRows: () => [],
  };
  const out: DeepIssue[] = [];
  const run = rule(feed, (i) => out.push(i));
  while (!run.next().done) {
    // Drain.
  }
  return out;
}

describe('deep issues carry key and raw values', () => {
  it('sends a stop distance and its limit in metres', () => {
    const [issue] = deepIssues(stopDistanceRule, {
      stops: [
        {
          stop_id: 'A',
          location_type: '0',
          stop_lat: '45.5',
          stop_lon: '-73.5',
        },
        {
          stop_id: 'B',
          location_type: '0',
          stop_lat: '45.50001',
          stop_lon: '-73.5',
        },
      ],
    });
    expect(issue.text?.key).toBe('deepRule.stopsTooClose');
    expect(issue.text?.params.limit_m).toBe(2);
    expect(issue.text?.params.distance_m).toBeCloseTo(1.11, 2);
    expect(issue.message).toBe(
      "stop 'B' is 1.1 m from stop 'A', less than 2 m"
    );
  });

  it('sends a fast travel speed in m/s and its distance in metres', () => {
    const [issue] = deepIssues(travelSpeedRule, {
      stops: [
        { stop_id: 's0', stop_lat: '47.457962', stop_lon: '8.555991' },
        { stop_id: 's1', stop_lat: '47.414149', stop_lon: '8.540938' },
      ],
      routes: [{ route_id: 'r', route_type: '3' }],
      trips: [{ trip_id: 't', route_id: 'r' }],
      stopTimes: [
        {
          trip_id: 't',
          stop_id: 's0',
          stop_sequence: '0',
          arrival_time: '08:00:00',
          departure_time: '08:00:00',
        },
        {
          trip_id: 't',
          stop_id: 's1',
          stop_sequence: '1',
          arrival_time: '08:01:40',
          departure_time: '08:01:40',
        },
      ],
    });
    expect(issue.text?.key).toBe('deepRule.fastTravel');
    const speed = issue.text?.params.speed_mps as number;
    const distance = issue.text?.params.distance_m as number;
    expect(speed).toBeCloseTo(distance / 100, 6);
    expect(issueText(issue.text!, 'imperial')).toMatch(
      / mph \(\d+ km\/h\) over [\d.]+ mi \([\d.]+ km\) /
    );
  });
});

describe('issueText', () => {
  const text = {
    key: 'transferRule.walkingSpeed',
    params: { time: 30, distance_m: 111.2, speed_mps: 2 },
  } as const;

  it('formats metres and m/s in metric', () => {
    expect(issueText(text, 'metric')).toBe(
      'min_transfer_time=30 s is too short to walk 111 m at 7 km/h'
    );
  });

  it('formats metres and m/s in imperial, metric in brackets', () => {
    expect(issueText(text, 'imperial')).toBe(
      'min_transfer_time=30 s is too short to walk 365 ft (111 m) at 4 mph (7 km/h)'
    );
  });

  it('throws on a unit param that is not a number', () => {
    expect(() =>
      issueText(
        { key: 'stopRule.childFar', params: { distance_m: 'far' } },
        'metric'
      )
    ).toThrow('distance_m');
  });
});

describe('issueTextHtml', () => {
  it('styles backticked names and formats units', () => {
    expect(
      issueTextHtml(
        {
          key: 'transferRule.walkingSpeed',
          params: { time: 30, distance_m: 111.2, speed_mps: 2 },
        },
        'imperial'
      )
    ).toBe(
      '<code class="gtfs-name">min_transfer_time</code>=30 s is too short to walk 365 ft (111 m) at 4 mph (7 km/h)'
    );
  });

  it('escapes params', () => {
    const html = issueTextHtml(
      {
        key: 'stopRule.childFar',
        params: { distance_m: 600, parent: '<b>&', limit_m: 500 },
      },
      'metric'
    );
    expect(html).toContain('<code class="gtfs-name">parent_station</code>');
    expect(html).toContain('&lt;b&gt;&amp;');
    expect(html).not.toContain('<b>');
  });
});
