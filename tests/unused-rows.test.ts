/**
 * Unused rows: the unused-row cleanups counts a row as used when any spec
 * foreign key names it, except the rows deleted along with it.
 * https://gtfs.org/documentation/schedule/reference/#field-types (Foreign ID)
 */

import { describe, expect, it } from 'vitest';
import { unusedTarget, usageRefs } from '../src/utils/unused-rows';

const refs = (file: string): string[] =>
  usageRefs(unusedTarget(file)!).map((ref) => `${ref.table}.${ref.field}`);

describe('usageRefs', () => {
  it('uses shapes only from trips', () => {
    expect(refs('shapes.txt')).toEqual(['trips.shape_id']);
  });

  it('counts services in calendar_dates as the same entity', () => {
    const service = refs('calendar.txt');
    expect(service).toContain('trips.service_id');
    expect(service).toContain('timeframes.service_id');
    expect(service).not.toContain('calendar_dates.service_id');
  });

  it('deletes route_networks with a route rather than keeping it', () => {
    const route = refs('routes.txt');
    expect(route).toContain('trips.route_id');
    expect(route).not.toContain('route_networks.route_id');
  });

  it('keeps a parent station and a stop with stop_times', () => {
    const stop = refs('stops.txt');
    expect(stop).toContain('stops.parent_station');
    expect(stop).toContain('stop_times.stop_id');
  });

  it('reads no geojson file as a table', () => {
    for (const file of ['shapes.txt', 'calendar.txt', 'stops.txt']) {
      expect(refs(file).some((ref) => ref.startsWith('locations'))).toBe(false);
    }
  });
});
