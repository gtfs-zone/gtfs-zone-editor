// SPDX-FileCopyrightText: 2026 MobilityData IO
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Stops and stations less than 2 m apart: two stops, two stations, or a stop
 * and a station that is not its parent. Locations near (0, 0) or a pole are
 * skipped, and so are pairs that levels.txt puts on different floors. Ported
 * from the MobilityData validator's StopStationDistanceValidator; a grid over
 * unit vectors stands in for its S2 point index.
 */

import { withText } from '../issue-text';
import {
  type DeepFeed,
  type DeepRun,
  type Report,
  type Row,
  cell,
  locationType,
  stopLatLon,
} from './deep-feed';
import {
  EARTH_RADIUS_M,
  isNearOriginOrPole,
  latLonDistanceM,
  toPoint,
} from './geo';

export const STOP_DISTANCE_THRESHOLD_M = 2.0;
const QUERY_BUFFER_M = 2.1;

interface Location {
  row: Row;
  id: string;
  type: '0' | '1';
  lat: number;
  lon: number;
}

/** level_index of each level_id that has a numeric one. */
function levelIndexes(levels: Row[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const level of levels) {
    const id = cell(level, 'level_id');
    const raw = cell(level, 'level_index');
    const index = raw === '' ? NaN : Number(raw);
    if (id !== '' && !out.has(id) && Number.isFinite(index)) {
      out.set(id, index);
    }
  }
  return out;
}

/**
 * Whether levels.txt puts the two on different floors: different levels of
 * one station, or one above ground and one below.
 */
function separatedByLevel(
  a: Location,
  b: Location,
  levels: ReadonlyMap<string, number>
): boolean {
  const i1 = levels.get(cell(a.row, 'level_id'));
  const i2 = levels.get(cell(b.row, 'level_id'));
  if (i1 === undefined || i2 === undefined) {
    return false;
  }
  const parent = cell(a.row, 'parent_station');
  if (parent !== '' && parent === cell(b.row, 'parent_station')) {
    return i1 !== i2;
  }
  return (
    (i1 >= 0 && i2 < 0) ||
    (i2 >= 0 && i1 < 0) ||
    (i1 <= 0 && i2 > 0) ||
    (i2 <= 0 && i1 > 0)
  );
}

function report(
  a: Location,
  b: Location,
  distanceM: number,
  out: Report
): void {
  if (a.type === '1' && b.type === '1') {
    out({
      code: 'stations_too_close',
      file: 'stops.txt',
      id: b.id,
      field: 'stop_id',
      value: b.id,
      ...withText({
        key: 'deepRule.stationsTooClose',
        params: {
          stop: b.id,
          other: a.id,
          distance_m: distanceM,
          limit_m: STOP_DISTANCE_THRESHOLD_M,
        },
      }),
    });
  } else if (a.type === '0' && b.type === '0') {
    out({
      code: 'stops_too_close',
      file: 'stops.txt',
      id: b.id,
      field: 'stop_id',
      value: b.id,
      ...withText({
        key: 'deepRule.stopsTooClose',
        params: {
          stop: b.id,
          other: a.id,
          distance_m: distanceM,
          limit_m: STOP_DISTANCE_THRESHOLD_M,
        },
      }),
    });
  } else {
    const stop = a.type === '0' ? a : b;
    const station = a.type === '1' ? a : b;
    const parent = cell(stop.row, 'parent_station');
    if (parent !== station.id) {
      out({
        code: 'stop_too_close_to_non_parent_station',
        file: 'stops.txt',
        id: stop.id,
        field: 'parent_station',
        value: parent,
        ...withText({
          key: 'deepRule.stopTooCloseToStation',
          params: {
            stop: stop.id,
            station: station.id,
            distance_m: distanceM,
          },
        }),
      });
    }
  }
}

/**
 * stops_too_close, stations_too_close and
 * stop_too_close_to_non_parent_station, each reported once per pair on the
 * later row (the stop, for a stop and a station).
 */
export function* stopDistanceRule(feed: DeepFeed, out: Report): DeepRun {
  const locations: Location[] = [];
  for (const row of feed.stops) {
    const type = locationType(row);
    const at = stopLatLon(row);
    if (
      (type === '0' || type === '1') &&
      at &&
      !isNearOriginOrPole(at.lat, at.lon)
    ) {
      locations.push({ row, id: cell(row, 'stop_id'), type, ...at });
    }
  }
  if (locations.length < 2) {
    return;
  }
  const levels = levelIndexes(feed.levels);

  // Unit vectors bucketed in cubes of the query radius: a neighbour within
  // the radius sits in the same cube or one of the 26 around it.
  const cellSize = QUERY_BUFFER_M / EARTH_RADIUS_M;
  const keys: [number, number, number][] = [];
  const grid = new Map<string, number[]>();
  locations.forEach((loc, i) => {
    const p = toPoint(loc.lat, loc.lon);
    const k: [number, number, number] = [
      Math.floor(p[0] / cellSize),
      Math.floor(p[1] / cellSize),
      Math.floor(p[2] / cellSize),
    ];
    keys.push(k);
    const key = k.join(',');
    const list = grid.get(key);
    if (list) {
      list.push(i);
    } else {
      grid.set(key, [i]);
    }
  });

  for (let i = 0; i < locations.length; i++) {
    if (i > 0 && i % 2000 === 0) {
      yield i / locations.length;
    }
    const [x, y, z] = keys[i];
    const near: number[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (const j of grid.get(`${x + dx},${y + dy},${z + dz}`) ?? []) {
            if (j > i) {
              near.push(j);
            }
          }
        }
      }
    }
    near.sort((a, b) => a - b);
    const a = locations[i];
    for (const j of near) {
      const b = locations[j];
      const d = latLonDistanceM(a.lat, a.lon, b.lat, b.lon);
      if (d < STOP_DISTANCE_THRESHOLD_M && !separatedByLevel(a, b, levels)) {
        report(a, b, d, out);
      }
    }
  }
}
