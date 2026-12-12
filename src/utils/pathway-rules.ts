// SPDX-FileCopyrightText: 2021 Google LLC
// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The rules pathways.txt puts on its endpoints and on how a station's
 * locations connect: exit gates run one way, a pathway ends at a platform,
 * entrance, node or boarding area (never a station, nor a platform with
 * boarding areas, nor a stop reached from the street), and every location
 * of a station with pathways is reachable from an entrance and reaches an
 * exit. Ported from the MobilityData validator's
 * BidirectionalExitGateValidator, PathwayEndpointTypeValidator,
 * PathwayStopAccessValidator and PathwayReachableLocationValidator.
 */

import { t } from '../i18n/messages';
import type { RuleProblem } from './issue-codes';
import { locationTypeOf } from './stop-rules';

type Row = Record<string, string | undefined>;

const ENDPOINT_FIELDS = ['from_stop_id', 'to_stop_id'] as const;

function cell(row: Row, field: string): string {
  return (row[field] ?? '').trim();
}

/** An exit gate (pathway_mode=7) marked bidirectional. */
export function bidirectionalExitGateProblem(pathway: Row): RuleProblem | null {
  if (
    cell(pathway, 'pathway_mode') !== '7' ||
    cell(pathway, 'is_bidirectional') !== '1'
  ) {
    return null;
  }
  return {
    code: 'bidirectional_exit_gate',
    field: 'is_bidirectional',
    message: t('pathwayRule.bidirectionalExitGate'),
  };
}

/** What the endpoint rules read from stops.txt. */
export interface PathwayStops {
  byId: ReadonlyMap<string, Row>;
  /** stop_ids some other location names as its parent_station. */
  parents: ReadonlySet<string>;
}

/**
 * Index stops.txt for `pathwayEndpointProblems`.
 *
 * @param stops - stops.txt rows
 */
export function pathwayStops(stops: Row[]): PathwayStops {
  const byId = new Map<string, Row>();
  const parents = new Set<string>();
  for (const stop of stops) {
    const id = cell(stop, 'stop_id');
    if (id !== '' && !byId.has(id)) {
      byId.set(id, stop);
    }
    const parent = cell(stop, 'parent_station');
    if (parent !== '') {
      parents.add(parent);
    }
  }
  return { byId, parents };
}

/**
 * Endpoint problems of one pathway: a station, a platform with boarding
 * areas, or a stop with stop_access=1. A missing endpoint is the foreign key
 * check's to report.
 */
export function pathwayEndpointProblems(
  pathway: Row,
  stops: PathwayStops
): RuleProblem[] {
  const out: RuleProblem[] = [];
  const seen = new Set<string>();
  for (const field of ENDPOINT_FIELDS) {
    const stopId = cell(pathway, field);
    const stop = stops.byId.get(stopId);
    if (!stop) {
      continue;
    }
    const type = locationTypeOf(stop);
    if (type === '1') {
      out.push({
        code: 'pathway_to_wrong_location_type',
        field,
        message: t('pathwayRule.toStation', { field, stop: stopId }),
      });
    } else if (type === '0' && stops.parents.has(stopId)) {
      out.push({
        code: 'pathway_to_platform_with_boarding_areas',
        field,
        message: t('pathwayRule.toPlatformWithBoardingAreas', {
          field,
          stop: stopId,
        }),
      });
    }
    // One notice per stop when both ends name it, as the validator does
    if (cell(stop, 'stop_access') === '1' && !seen.has(stopId)) {
      seen.add(stopId);
      out.push({
        code: 'pathway_to_stop_with_access_outside_of_station_pathways',
        field,
        message: t('pathwayRule.toStreetAccessStop', { field, stop: stopId }),
      });
    }
  }
  return out;
}

/** The station a location belongs to, following up to three parents. */
function includingStation(
  byId: ReadonlyMap<string, Row>,
  stopId: string
): string | null {
  let id = stopId;
  for (let depth = 0; depth < 3; depth++) {
    const stop = byId.get(id);
    if (!stop) {
      return null;
    }
    if (locationTypeOf(stop) === '1') {
      return id;
    }
    id = cell(stop, 'parent_station');
    if (id === '') {
      return null;
    }
  }
  return null;
}

/** How a location fails to connect: from no entrance, to no exit, or both. */
export interface Unreachable {
  stopId: string;
  fromEntrance: boolean;
  toExit: boolean;
}

/**
 * Platforms (without boarding areas), generic nodes and boarding areas of
 * stations with pathways that no entrance reaches, or that reach no exit.
 * Breadth-first from every entrance (location_type=2), along pathways and
 * against them; a bidirectional pathway goes both ways.
 *
 * @param stops - stops.txt indexed by `pathwayStops`
 * @param stopRows - stops.txt rows, in file order
 * @param pathways - pathways.txt rows
 */
export function unreachableLocations(
  stops: PathwayStops,
  stopRows: Row[],
  pathways: Row[]
): Unreachable[] {
  const byFrom = new Map<string, Row[]>();
  const byTo = new Map<string, Row[]>();
  const stationsWithPathways = new Set<string>();
  for (const pathway of pathways) {
    for (const [field, index] of [
      ['from_stop_id', byFrom],
      ['to_stop_id', byTo],
    ] as const) {
      const id = cell(pathway, field);
      const list = index.get(id);
      if (list) {
        list.push(pathway);
      } else {
        index.set(id, [pathway]);
      }
      const station = includingStation(stops.byId, id);
      if (station !== null) {
        stationsWithPathways.add(station);
      }
    }
  }
  if (stationsWithPathways.size === 0) {
    return [];
  }

  const entrances = stopRows
    .filter((stop) => locationTypeOf(stop) === '2')
    .map((stop) => cell(stop, 'stop_id'));
  const walk = (forward: boolean): Set<string> => {
    const visited = new Set(entrances);
    const queue = [...entrances];
    for (let head = 0; head < queue.length; head++) {
      const id = queue[head];
      const next: string[] = [];
      for (const pathway of byFrom.get(id) ?? []) {
        if (forward || cell(pathway, 'is_bidirectional') === '1') {
          next.push(cell(pathway, 'to_stop_id'));
        }
      }
      for (const pathway of byTo.get(id) ?? []) {
        if (!forward || cell(pathway, 'is_bidirectional') === '1') {
          next.push(cell(pathway, 'from_stop_id'));
        }
      }
      for (const stopId of next) {
        if (!visited.has(stopId)) {
          visited.add(stopId);
          queue.push(stopId);
        }
      }
    }
    return visited;
  };
  const fromEntrances = walk(true);
  const toExits = walk(false);

  const out: Unreachable[] = [];
  for (const stop of stopRows) {
    const stopId = cell(stop, 'stop_id');
    const station = includingStation(stops.byId, stopId);
    if (station === null || !stationsWithPathways.has(station)) {
      continue;
    }
    const type = locationTypeOf(stop);
    const checked =
      type === '3' ||
      type === '4' ||
      (type === '0' && !stops.parents.has(stopId));
    if (!checked) {
      continue;
    }
    const fromEntrance = fromEntrances.has(stopId);
    const toExit = toExits.has(stopId);
    if (!fromEntrance || !toExit) {
      out.push({ stopId, fromEntrance, toExit });
    }
  }
  return out;
}

/** The message for one unreachable location. */
export function unreachableProblem(u: Unreachable): RuleProblem {
  const key = !u.fromEntrance
    ? !u.toExit
      ? 'pathwayRule.unreachableBoth'
      : 'pathwayRule.unreachableFromEntrance'
    : 'pathwayRule.unreachableToExit';
  return {
    code: 'pathway_unreachable_location',
    field: 'stop_id',
    message: t(key),
  };
}

// Ported from PathwayModeFieldsValidator, PathwayLoopValidator and
// PathwayDanglingGenericNodeValidator.

const PATHWAY_MODES = new Set(['1', '2', '3', '4', '5', '6', '7']);

/**
 * Warnings on one pathway: a non-zero max_slope on a mode other than a
 * walkway (1) or moving sidewalk (3), and a pathway from a location to
 * itself. An unknown mode or a max_slope that is not a number is the format
 * checks' to report.
 */
export function pathwayWarnings(pathway: Row): RuleProblem[] {
  const out: RuleProblem[] = [];
  const mode = cell(pathway, 'pathway_mode');
  const slopeText = cell(pathway, 'max_slope');
  const slope = Number(slopeText);
  if (
    PATHWAY_MODES.has(mode) &&
    mode !== '1' &&
    mode !== '3' &&
    slopeText !== '' &&
    Number.isFinite(slope) &&
    slope !== 0
  ) {
    out.push({
      code: 'irrelevant_max_slope_set_for_pathway_mode',
      field: 'max_slope',
      message: t('pathwayRule.irrelevantMaxSlope', { slope: slopeText, mode }),
    });
  }
  const from = cell(pathway, 'from_stop_id');
  if (from !== '' && from === cell(pathway, 'to_stop_id')) {
    out.push({
      code: 'pathway_loop',
      field: 'to_stop_id',
      message: t('pathwayRule.loop', { stop: from }),
    });
  }
  return out;
}

/** A generic node and the one location its pathways lead to. */
export interface DanglingNode {
  stopId: string;
  neighbour: string;
}

/**
 * Generic nodes (location_type=3) whose pathways, either way, connect to a
 * single other location.
 *
 * @param stopRows - stops.txt rows, in file order
 * @param pathways - pathways.txt rows
 */
export function danglingGenericNodes(
  stopRows: Row[],
  pathways: Row[]
): DanglingNode[] {
  const neighbours = new Map<string, Set<string>>();
  const link = (id: string, other: string) => {
    const set = neighbours.get(id);
    if (set) {
      set.add(other);
    } else {
      neighbours.set(id, new Set([other]));
    }
  };
  for (const pathway of pathways) {
    const from = cell(pathway, 'from_stop_id');
    const to = cell(pathway, 'to_stop_id');
    link(from, to);
    link(to, from);
  }
  const out: DanglingNode[] = [];
  for (const stop of stopRows) {
    const stopId = cell(stop, 'stop_id');
    const set = neighbours.get(stopId);
    if (locationTypeOf(stop) === '3' && set?.size === 1) {
      out.push({ stopId, neighbour: [...set][0] });
    }
  }
  return out;
}

/** The message for one dangling generic node. */
export function danglingNodeProblem(node: DanglingNode): RuleProblem {
  return {
    code: 'pathway_dangling_generic_node',
    field: 'stop_id',
    message: t('pathwayRule.danglingNode', { stop: node.neighbour }),
  };
}
