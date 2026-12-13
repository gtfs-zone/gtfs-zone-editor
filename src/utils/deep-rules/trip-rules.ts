// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The rules that compare a trip's stop_times with other trips or with the
 * stops' positions: duplicate trips, overlapping trips of one block on a
 * shared service date, and travel faster than the route type allows. Ported
 * from the MobilityData validator's DuplicateTripsValidator,
 * BlockTripsWithOverlappingStopTimesValidator and
 * StopTimeTravelSpeedValidator.
 */

import { t } from '../../i18n/messages';
import { withText } from '../issue-text';
import {
  type DeepFeed,
  type DeepRun,
  type Report,
  type Row,
  cell,
  stopOrParentLatLon,
  stopTimeId,
  stopsById,
  timeCell,
} from './deep-feed';
import { latLonDistanceM } from './geo';

/** Progress is reported every this many trips. */
const TRIPS_PER_YIELD = 500;

/** A 53-bit hash of a string (cyrb53), standing in for the validator's fingerprints. */
function hash53(s: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

// ─── duplicate_trips ─────────────────────────────────────────────────────────

/** Arrival and departure of each stop_time, -1 when absent. */
function timesKey(st: Row): string {
  return `${timeCell(st, 'arrival_time') ?? -1},${timeCell(st, 'departure_time') ?? -1}`;
}

function sameTrip(a: Row[], b: Row[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (
      cell(a[i], 'stop_id') !== cell(b[i], 'stop_id') ||
      timesKey(a[i]) !== timesKey(b[i])
    ) {
      return false;
    }
  }
  return true;
}

/**
 * duplicate_trips: a trip with the same service_id, stops and times as an
 * earlier trip, reported on the later one. Trips without stop_times, or with a
 * stop_time without a stop_id, are skipped.
 */
export function* duplicateTripsRule(feed: DeepFeed, out: Report): DeepRun {
  const buckets = new Map<number, { tripId: string; serviceId: string }[]>();
  const trips = feed.trips;
  for (let i = 0; i < trips.length; i++) {
    if (i > 0 && i % TRIPS_PER_YIELD === 0) {
      yield i / trips.length;
    }
    const tripId = cell(trips[i], 'trip_id');
    const serviceId = cell(trips[i], 'service_id');
    const stopTimes = tripId === '' ? [] : feed.stopTimes(tripId);
    if (
      stopTimes.length === 0 ||
      stopTimes.some((st) => cell(st, 'stop_id') === '')
    ) {
      continue;
    }
    const key = hash53(
      [
        serviceId,
        ...stopTimes.map((st) => `${cell(st, 'stop_id')}\0${timesKey(st)}`),
      ].join('\0')
    );
    const bucket = buckets.get(key) ?? [];
    const original = bucket.find(
      (other) =>
        other.serviceId === serviceId &&
        sameTrip(stopTimes, feed.stopTimes(other.tripId))
    );
    if (original) {
      out({
        code: 'duplicate_trips',
        file: 'trips.txt',
        id: tripId,
        field: 'trip_id',
        value: tripId,
        message: t('deepRule.duplicateTrips', {
          trip: tripId,
          other: original.tripId,
        }),
      });
    } else {
      bucket.push({ tripId, serviceId });
      buckets.set(key, bucket);
    }
  }
}

// ─── block_trips_with_overlapping_stop_times ─────────────────────────────────

const DAY_MS = 86_400_000;

/** Days since 1970-01-01 of a YYYYMMDD cell, or null when invalid. */
function dayCell(row: Row, field: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(cell(row, field));
  if (!m) {
    return null;
  }
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(ms);
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
    ? ms / DAY_MS
    : null;
}

function formatDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10).replace(/-/g, '');
}

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

/**
 * The dates each service runs on, ascending, from calendar.txt and
 * calendar_dates.txt (CalendarUtil.buildServicePeriodMap and
 * ServicePeriod.toDates). Built per service on first use.
 */
class ServiceDates {
  private calendars = new Map<string, Row>();
  private exceptions = new Map<string, Row[]>();
  private dates = new Map<string, number[]>();
  private intersections = new Map<string, number | null>();

  constructor(calendar: Row[], calendarDates: Row[]) {
    for (const row of calendar) {
      const id = cell(row, 'service_id');
      if (!this.calendars.has(id)) {
        this.calendars.set(id, row);
      }
    }
    for (const row of calendarDates) {
      const id = cell(row, 'service_id');
      const list = this.exceptions.get(id);
      if (list) {
        list.push(row);
      } else {
        this.exceptions.set(id, [row]);
      }
    }
  }

  private of(serviceId: string): number[] {
    const cached = this.dates.get(serviceId);
    if (cached) {
      return cached;
    }
    const days = new Set<number>();
    const calendar = this.calendars.get(serviceId);
    const start = calendar ? dayCell(calendar, 'start_date') : null;
    let end = calendar ? dayCell(calendar, 'end_date') : null;
    if (calendar && start !== null && end !== null) {
      if (start > end) {
        end = start;
      }
      const runs = WEEKDAYS.map((day) => cell(calendar, day) === '1');
      for (let day = start; day <= end; day++) {
        // 1970-01-01 was a Thursday.
        if (runs[(day + 4) % 7]) {
          days.add(day);
        }
      }
    }
    const removed: number[] = [];
    for (const row of this.exceptions.get(serviceId) ?? []) {
      const day = dayCell(row, 'date');
      if (day === null) {
        continue;
      }
      if (cell(row, 'exception_type') === '1') {
        days.add(day);
      } else {
        removed.push(day);
      }
    }
    for (const day of removed) {
      days.delete(day);
    }
    const sorted = [...days].sort((a, b) => a - b);
    this.dates.set(serviceId, sorted);
    return sorted;
  }

  /** The first date both services run on, or null. */
  firstShared(a: string, b: string): number | null {
    const key = a < b ? `${a}\0${b}` : `${b}\0${a}`;
    const cached = this.intersections.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const d1 = this.of(a);
    const d2 = this.of(b);
    let i = 0;
    let j = 0;
    let found: number | null = null;
    while (i < d1.length && j < d2.length) {
      if (d1[i] === d2[j]) {
        found = d1[i];
        break;
      }
      if (d1[i] < d2[j]) {
        i++;
      } else {
        j++;
      }
    }
    this.intersections.set(key, found);
    return found;
  }
}

interface TripInterval {
  tripId: string;
  serviceId: string;
  firstArrival: number;
  firstDeparture: number;
  lastArrival: number;
  lastDeparture: number;
}

/**
 * block_trips_with_overlapping_stop_times: two trips of one block whose
 * first-to-last stop times overlap on a date both run, reported on the trip
 * that starts later. A last stop_time repeated as the next trip's first is
 * not an overlap.
 */
export function* blockOverlapRule(feed: DeepFeed, out: Report): DeepRun {
  const blocks = new Map<string, Row[]>();
  for (const trip of feed.trips) {
    const block = cell(trip, 'block_id');
    if (block === '') {
      continue;
    }
    const list = blocks.get(block);
    if (list) {
      list.push(trip);
    } else {
      blocks.set(block, [trip]);
    }
  }
  const services = new ServiceDates(feed.calendar, feed.calendarDates);
  let done = 0;
  const total = feed.trips.length || 1;
  for (const [block, trips] of blocks) {
    const intervals: TripInterval[] = [];
    for (const trip of trips) {
      const tripId = cell(trip, 'trip_id');
      const stopTimes = tripId === '' ? [] : feed.stopTimes(tripId);
      if (stopTimes.length === 0) {
        continue;
      }
      const first = stopTimes[0];
      const last = stopTimes[stopTimes.length - 1];
      const firstArrival = timeCell(first, 'arrival_time');
      const firstDeparture = timeCell(first, 'departure_time');
      const lastArrival = timeCell(last, 'arrival_time');
      const lastDeparture = timeCell(last, 'departure_time');
      if (
        firstArrival === null ||
        firstDeparture === null ||
        lastArrival === null ||
        lastDeparture === null
      ) {
        continue;
      }
      intervals.push({
        tripId,
        serviceId: cell(trip, 'service_id'),
        firstArrival,
        firstDeparture,
        lastArrival,
        lastDeparture,
      });
    }
    intervals.sort(
      (a, b) =>
        a.firstArrival - b.firstArrival || a.lastDeparture - b.lastDeparture
    );
    for (let i = 0; i < intervals.length; i++) {
      const a = intervals[i];
      for (let j = i + 1; j < intervals.length; j++) {
        const b = intervals[j];
        if (a.lastDeparture <= b.firstArrival) {
          break;
        }
        if (
          a.lastArrival === b.firstArrival &&
          a.lastDeparture === b.firstDeparture
        ) {
          continue;
        }
        const date = services.firstShared(a.serviceId, b.serviceId);
        if (date !== null) {
          out({
            code: 'block_trips_with_overlapping_stop_times',
            file: 'trips.txt',
            id: b.tripId,
            field: 'block_id',
            value: block,
            message: t('deepRule.blockOverlap', {
              trip: b.tripId,
              other: a.tripId,
              block,
              date: formatDay(date),
            }),
          });
        }
      }
    }
    done += trips.length;
    yield done / total;
  }
}

// ─── fast_travel_between_consecutive_stops / _far_stops ──────────────────────

/** Two stops this far apart (km) may not be crossed over the speed limit. */
export const MAX_DISTANCE_OVER_MAX_SPEED_KM = 10;

/** The speed limit (km/h) of a route_type. */
export function maxSpeedKph(routeType: string): number {
  switch (/^\d+$/.test(routeType) ? Number(routeType) : NaN) {
    case 0:
      return 100;
    case 2:
      return 500;
    case 1:
    case 12:
    case 3:
    case 11:
      return 150;
    case 4:
      return 80;
    case 5:
      return 30;
    case 6:
    case 7:
      return 50;
    default:
      // Extended and unknown route types.
      return 200;
  }
}

/**
 * Seconds from a departure to an arrival: a minute when it is not positive,
 * plus a minute when both are on the minute (a schedule rounded to minutes).
 */
function secondsBetween(arrival: number, departure: number): number {
  let seconds = arrival - departure;
  if (seconds <= 0) {
    return 60;
  }
  if (arrival % 60 === 0 && departure % 60 === 0) {
    seconds += 60;
  }
  return seconds;
}

/** Speed (km/h) over `distanceKm` from `start`'s departure to `end`'s arrival. */
export function speedKph(distanceKm: number, start: Row, end: Row): number {
  return (
    (distanceKm * 3600) /
    secondsBetween(
      timeCell(end, 'arrival_time') ?? 0,
      timeCell(start, 'departure_time') ?? 0
    )
  );
}

type LatLon = { lat: number; lon: number };

function distanceKm(a: LatLon, b: LatLon): number {
  return latLonDistanceM(a.lat, a.lon, b.lat, b.lon) / 1000;
}

/**
 * Distance (km) from each stop_time to the next; 0 where the next has no
 * coordinates, which then counts from the last stop that has some.
 */
export function stopDistancesKm(
  stopTimes: Row[],
  stops: ReadonlyMap<string, Row>
): number[] {
  const out: number[] = [];
  let curr = stopOrParentLatLon(stops, cell(stopTimes[0], 'stop_id')) ?? {
    lat: 0,
    lon: 0,
  };
  for (let i = 0; i + 1 < stopTimes.length; i++) {
    const next = stopOrParentLatLon(stops, cell(stopTimes[i + 1], 'stop_id'));
    if (next) {
      out.push(distanceKm(curr, next));
      curr = next;
    } else {
      out.push(0);
    }
  }
  return out;
}

interface TravelGroup {
  routeId: string;
  tripIds: string[];
}

/** Issue on each trip's stop_time at `endIdx`. */
function reportTravel(
  feed: DeepFeed,
  group: TravelGroup,
  code:
    'fast_travel_between_consecutive_stops' | 'fast_travel_between_far_stops',
  startIdx: number,
  endIdx: number,
  speed: number,
  km: number,
  out: Report
): void {
  for (const tripId of group.tripIds) {
    const stopTimes = feed.stopTimes(tripId);
    const start = stopTimes[startIdx];
    const end = stopTimes[endIdx];
    out({
      code,
      file: 'stop_times.txt',
      id: stopTimeId(end),
      field: 'arrival_time',
      value: cell(end, 'arrival_time'),
      ...withText({
        key:
          code === 'fast_travel_between_far_stops'
            ? 'deepRule.fastTravelFar'
            : 'deepRule.fastTravel',
        params: {
          speed_mps: speed / 3.6,
          distance_m: km * 1000,
          from: cell(start, 'stop_id'),
          to: cell(end, 'stop_id'),
          trip: tripId,
        },
      }),
    });
  }
}

function consecutiveStops(
  feed: DeepFeed,
  group: TravelGroup,
  stopTimes: Row[],
  stops: ReadonlyMap<string, Row>,
  limit: number,
  out: Report
): void {
  let startIdx = 0;
  for (let i = 0; i + 1 < stopTimes.length; i++) {
    const start = stopTimes[startIdx];
    const end = stopTimes[i + 1];
    const a = stopOrParentLatLon(stops, cell(start, 'stop_id'));
    const b = stopOrParentLatLon(stops, cell(end, 'stop_id'));
    // Without coordinates or times, compare the next stop with this start.
    if (!a || !b) {
      continue;
    }
    if (
      timeCell(start, 'departure_time') === null ||
      timeCell(end, 'arrival_time') === null
    ) {
      continue;
    }
    const km = distanceKm(a, b);
    const speed = speedKph(km, start, end);
    if (
      speed > limit &&
      stops.has(cell(start, 'stop_id')) &&
      stops.has(cell(end, 'stop_id'))
    ) {
      reportTravel(
        feed,
        group,
        'fast_travel_between_consecutive_stops',
        startIdx,
        i + 1,
        speed,
        km,
        out
      );
    }
    startIdx = i + 1;
  }
}

function farStops(
  feed: DeepFeed,
  group: TravelGroup,
  stopTimes: Row[],
  distances: number[],
  stops: ReadonlyMap<string, Row>,
  limit: number,
  out: Report
): void {
  for (let endIdx = 0; endIdx < stopTimes.length; endIdx++) {
    const end = stopTimes[endIdx];
    if (timeCell(end, 'arrival_time') === null) {
      continue;
    }
    if (!stops.has(cell(end, 'stop_id'))) {
      return;
    }
    let km = 0;
    for (let startIdx = endIdx - 1; startIdx >= 0; startIdx--) {
      const start = stopTimes[startIdx];
      km += distances[startIdx];
      if (timeCell(start, 'departure_time') === null) {
        continue;
      }
      const speed = speedKph(km, start, end);
      if (speed <= limit) {
        continue;
      }
      if (!stops.has(cell(start, 'stop_id'))) {
        return;
      }
      if (km > MAX_DISTANCE_OVER_MAX_SPEED_KM) {
        reportTravel(
          feed,
          group,
          'fast_travel_between_far_stops',
          startIdx,
          endIdx,
          speed,
          km,
          out
        );
        // At most once per trip.
        return;
      }
    }
  }
}

/**
 * fast_travel_between_consecutive_stops and fast_travel_between_far_stops,
 * once per set of trips with the same route, stops and times, on each trip's
 * stop_time where the vehicle arrives too fast.
 */
export function* travelSpeedRule(feed: DeepFeed, out: Report): DeepRun {
  const groups = new Map<number, TravelGroup>();
  const trips = feed.trips;
  for (let i = 0; i < trips.length; i++) {
    if (i > 0 && i % TRIPS_PER_YIELD === 0) {
      yield (0.5 * i) / trips.length;
    }
    const tripId = cell(trips[i], 'trip_id');
    const stopTimes = tripId === '' ? [] : feed.stopTimes(tripId);
    if (stopTimes.length === 0) {
      continue;
    }
    const routeId = cell(trips[i], 'route_id');
    const key = hash53(
      [
        routeId,
        ...stopTimes.map(
          (st) =>
            `${cell(st, 'stop_id')}\0${timeCell(st, 'arrival_time') ?? 0},${timeCell(st, 'departure_time') ?? 0}`
        ),
      ].join('\0')
    );
    const group = groups.get(key);
    if (group) {
      group.tripIds.push(tripId);
    } else {
      groups.set(key, { routeId, tripIds: [tripId] });
    }
  }

  const stops = stopsById(feed.stops);
  const routeTypes = new Map<string, string>();
  for (const route of feed.routes) {
    const id = cell(route, 'route_id');
    if (!routeTypes.has(id)) {
      routeTypes.set(id, cell(route, 'route_type'));
    }
  }
  let done = 0;
  for (const group of groups.values()) {
    if (++done % TRIPS_PER_YIELD === 0) {
      yield 0.5 + (0.5 * done) / groups.size;
    }
    const routeType = routeTypes.get(group.routeId);
    if (routeType === undefined) {
      continue;
    }
    const limit = maxSpeedKph(routeType);
    const stopTimes = feed.stopTimes(group.tripIds[0]);
    const distances = stopDistancesKm(stopTimes, stops);
    consecutiveStops(feed, group, stopTimes, stops, limit, out);
    farStops(feed, group, stopTimes, distances, stops, limit, out);
  }
}
