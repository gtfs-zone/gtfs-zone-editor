/**
 * Issue text: the feed worker stays metric, so a rule sends its message as a
 * key with raw metres and m/s, and Check formats them in the current units.
 * The Units note in docs/architecture.md lands at Verify.
 * https://github.com/gtfs-zone/gtfs-zone-editor/blob/main/docs/architecture.md
 */

import { describe, expect, it } from 'vitest';
import { issueText } from '../src/utils/issue-text';
import { stopWarnings } from '../src/utils/stop-rules';
import { transferInfos, transferStops } from '../src/utils/transfer-rules';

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
