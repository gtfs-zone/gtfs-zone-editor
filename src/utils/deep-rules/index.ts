/**
 * The deep rules: the validator notices too slow for the idle Check pass
 * (pairwise over stops, across trips, per stop_time geometry). They run only
 * on demand ("Run deeper validation", `src/feed/feed-validate-deep.ts`).
 * Nothing outside that module imports this one, so it can move behind a
 * dynamic import().
 */

import type { DeepFeed, DeepRun, Report } from './deep-feed';
import { shapeStopRule } from './shape-stop-rules';
import { stopDistanceRule } from './stop-distance-rules';
import {
  blockOverlapRule,
  duplicateTripsRule,
  travelSpeedRule,
} from './trip-rules';

export type { DeepFeed, DeepIssue } from './deep-feed';

export interface DeepRule {
  /** Names the rule in progress and logs; also its i18n key `check.deep.rule.<name>`. */
  name:
    | 'stopDistance'
    | 'duplicateTrips'
    | 'blockOverlap'
    | 'travelSpeed'
    | 'shapeStops';
  /** Store tables it reads: an edit to any of them drops its results. */
  reads: string[];
  run(feed: DeepFeed, out: Report): DeepRun;
}

export const DEEP_RULES: DeepRule[] = [
  { name: 'stopDistance', reads: ['stops', 'levels'], run: stopDistanceRule },
  {
    name: 'duplicateTrips',
    reads: ['trips', 'stop_times'],
    run: duplicateTripsRule,
  },
  {
    name: 'blockOverlap',
    reads: ['trips', 'stop_times', 'calendar', 'calendar_dates'],
    run: blockOverlapRule,
  },
  {
    name: 'travelSpeed',
    reads: ['routes', 'trips', 'stop_times', 'stops'],
    run: travelSpeedRule,
  },
  {
    name: 'shapeStops',
    reads: ['stops', 'routes', 'trips', 'stop_times', 'shapes'],
    run: (feed, out) => shapeStopRule(feed, out),
  },
];

/** Severity of each deep notice: the validator's. */
export const DEEP_SEVERITY: Record<string, 'error' | 'warning'> = {
  stops_too_close: 'warning',
  stations_too_close: 'warning',
  stop_too_close_to_non_parent_station: 'warning',
  duplicate_trips: 'warning',
  block_trips_with_overlapping_stop_times: 'error',
  fast_travel_between_consecutive_stops: 'warning',
  fast_travel_between_far_stops: 'warning',
  stop_too_far_from_shape: 'warning',
  stop_too_far_from_shape_using_user_distance: 'warning',
  stop_has_too_many_matches_for_shape: 'warning',
  stops_match_shape_out_of_order: 'warning',
};
