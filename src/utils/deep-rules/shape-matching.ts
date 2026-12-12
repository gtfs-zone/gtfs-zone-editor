// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Matching a trip's stops to its shape, ported from the MobilityData
 * validator's `util/shape` package (ShapePoints, StopPoints,
 * StopToShapeMatch, StopToShapeMatcher, Problem).
 *
 * A shape point carries a geo distance (great-circle metres from the first
 * point) and a user distance (shape_dist_traveled). Each stop gets its
 * potential matches on the shape: every local minimum of its distance to the
 * shape within the threshold, or with user distances the point at its
 * shape_dist_traveled. Then the assignment whose geo distances never go
 * backwards and whose summed distance to the shape is smallest wins.
 */

import { type Row, cell, numberCell, stopOrParentLatLon } from './deep-feed';
import {
  type Point,
  approxSamePoint,
  closestPointOnEdge,
  interpolate,
  latLonDistanceM,
  pointDistanceM,
  toPoint,
} from './geo';

/** Thresholds of the matcher (StopToShapeMatcherSettings). */
export interface MatcherSettings {
  /** A stop further than this (m) from the shape does not match it. */
  maxDistanceFromStopToShapeM: number;
  /** The threshold multiplier for the first and last stop of a rail trip. */
  largeStationDistanceMultiplier: number;
  /** More potential matches than this for one stop is a problem. */
  potentialMatchesForStopProblemThreshold: number;
}

export const DEFAULT_MATCHER_SETTINGS: MatcherSettings = {
  maxDistanceFromStopToShapeM: 100,
  largeStationDistanceMultiplier: 4,
  potentialMatchesForStopProblemThreshold: 20,
};

/** Covers rounding errors when skipping segments too far from a location. */
const SKIP_MARGIN_M = 1.0;

/** MathUtil.DOUBLE_STD_ERR */
const DOUBLE_STD_ERR = 1e-9 * 32;

/** MathUtil.nearByFractionOrMargin */
function nearBy(x: number, y: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return false;
  }
  const relative = DOUBLE_STD_ERR * Math.max(Math.abs(x), Math.abs(y));
  return Math.abs(x - y) <= Math.max(DOUBLE_STD_ERR, relative);
}

/** Where a stop matches a shape. */
export class StopToShapeMatch {
  constructor(
    /** Index of the shape point the matched segment starts at. */
    public index = 0,
    /** shape_dist_traveled at the match; 0 when matched by geo distance. */
    public userDistance = 0,
    /** Geo distance from the shape's start to the match, in metres. */
    public geoDistance = 0,
    /** Distance from the stop to the match, in metres. */
    public geoDistanceToShape = Infinity,
    public location: Point = [0, 0, 0]
  ) {}

  copy(): StopToShapeMatch {
    return new StopToShapeMatch(
      this.index,
      this.userDistance,
      this.geoDistance,
      this.geoDistanceToShape,
      this.location
    );
  }

  clearBestMatch(): void {
    this.geoDistanceToShape = Infinity;
  }

  /** Take the location when it is closer than the match so far. */
  keepBestMatch(location: Point, geoDistanceToShape: number, index: number) {
    if (geoDistanceToShape < this.geoDistanceToShape) {
      this.geoDistanceToShape = geoDistanceToShape;
      this.location = location;
      this.index = index;
    }
  }

  hasBestMatch(): boolean {
    return this.geoDistanceToShape !== Infinity;
  }
}

interface ShapePoint {
  geoDistance: number;
  userDistance: number;
  location: Point;
}

/** A shape's points with their geo and user distances. */
export class ShapePoints {
  private segmentLengths: number[] | null = null;

  constructor(readonly points: ShapePoint[]) {}

  /** From shapes.txt rows sorted by shape_pt_sequence. */
  static fromRows(rows: Row[]): ShapePoints {
    const points: ShapePoint[] = [];
    let geoDistance = 0;
    let userDistance = 0;
    let prev: { lat: number; lon: number } | null = null;
    for (const row of rows) {
      const lat = numberCell(row, 'shape_pt_lat');
      const lon = numberCell(row, 'shape_pt_lon');
      if (prev) {
        geoDistance += Math.max(
          0,
          latLonDistanceM(prev.lat, prev.lon, lat, lon)
        );
      }
      userDistance = Math.max(
        userDistance,
        numberCell(row, 'shape_dist_traveled')
      );
      points.push({ geoDistance, userDistance, location: toPoint(lat, lon) });
      prev = { lat, lon };
    }
    return new ShapePoints(points);
  }

  hasUserDistance(): boolean {
    return (
      this.points.length > 0 &&
      this.points[this.points.length - 1].userDistance > 0
    );
  }

  isEmpty(): boolean {
    return this.points.length === 0;
  }

  private lengths(): number[] {
    if (!this.segmentLengths) {
      this.segmentLengths = [];
      for (let i = 0; i + 1 < this.points.length; i++) {
        this.segmentLengths.push(
          pointDistanceM(this.points[i].location, this.points[i + 1].location)
        );
      }
    }
    return this.segmentLengths;
  }

  /** The closest location on the shape. */
  matchFromLocation(location: Point): StopToShapeMatch {
    const match = new StopToShapeMatch();
    const points = this.points;
    if (points.length === 1) {
      match.keepBestMatch(
        points[0].location,
        pointDistanceM(location, points[0].location),
        0
      );
    }
    // A segment is at least (distance to its start - its length) away.
    let lowerBound = 0;
    const lengths = this.lengths();
    for (let i = 0; i + 1 < points.length; i++) {
      const right = points[i + 1];
      lowerBound -= lengths[i];
      if (lowerBound > match.geoDistanceToShape + SKIP_MARGIN_M) {
        continue;
      }
      const closest = closestPointOnEdge(
        location,
        points[i].location,
        right.location
      );
      match.keepBestMatch(closest, pointDistanceM(location, closest), i);
      lowerBound = pointDistanceM(location, right.location);
    }
    if (match.hasBestMatch()) {
      this.fillLocationMatch(match);
    }
    return match;
  }

  /** The location at `userDist`, searching from shape point `startIndex`. */
  matchFromUserDist(
    userDist: number,
    startIndex: number,
    stopLocation: Point
  ): StopToShapeMatch {
    const points = this.points;
    let previous = startIndex;
    let next = startIndex;
    for (
      ;
      next < points.length && userDist >= points[next].userDistance;
      next++
    ) {
      previous = next;
    }
    let fraction = 0;
    if (next > 0 && previous + 1 < points.length) {
      const prevDistance = points[previous].userDistance;
      const nextDistance = points[next].userDistance;
      if (!nearBy(prevDistance, nextDistance)) {
        fraction = (userDist - prevDistance) / (nextDistance - prevDistance);
      }
    }
    const a = points[previous];
    const b = previous + 1 === points.length ? a : points[previous + 1];
    const location = approxSamePoint(a.location, b.location)
      ? a.location
      : interpolate(fraction, a.location, b.location);
    return new StopToShapeMatch(
      previous,
      a.userDistance + fraction * (b.userDistance - a.userDistance),
      a.geoDistance + fraction * (b.geoDistance - a.geoDistance),
      pointDistanceM(stopLocation, location),
      location
    );
  }

  /**
   * Every local minimum of the distance from `location` to the shape within
   * `maxDistance` (m); empty when the shape never comes that close.
   */
  matchesFromLocation(
    location: Point,
    maxDistance: number
  ): StopToShapeMatch[] {
    const matches: StopToShapeMatch[] = [];
    const local = new StopToShapeMatch();
    const points = this.points;
    let distanceToEndOfPrevious = Infinity;
    let previousGettingFurther = false;
    let lowerBound = 0;
    const lengths = this.lengths();
    for (let i = 0; i + 1 < points.length; i++) {
      const right = points[i + 1];
      lowerBound -= lengths[i];
      if (lowerBound > maxDistance + SKIP_MARGIN_M) {
        if (local.hasBestMatch()) {
          matches.push(local.copy());
          local.clearBestMatch();
        }
        continue;
      }
      const closest = closestPointOnEdge(
        location,
        points[i].location,
        right.location
      );
      const distance = pointDistanceM(location, closest);
      if (distance <= maxDistance) {
        // The shape moved away and came back: keep the earlier minimum.
        if (
          previousGettingFurther &&
          distance < distanceToEndOfPrevious &&
          local.hasBestMatch()
        ) {
          matches.push(local.copy());
          local.clearBestMatch();
        }
        local.keepBestMatch(closest, distance, i);
      } else if (local.hasBestMatch()) {
        matches.push(local.copy());
        local.clearBestMatch();
      }
      distanceToEndOfPrevious = pointDistanceM(location, right.location);
      lowerBound = distanceToEndOfPrevious;
      previousGettingFurther = distanceToEndOfPrevious > distance;
    }
    if (local.hasBestMatch()) {
      matches.push(local);
    }
    for (const match of matches) {
      this.fillLocationMatch(match);
    }
    return matches;
  }

  private fillLocationMatch(match: StopToShapeMatch): void {
    const point = this.points[match.index];
    match.geoDistance =
      point.geoDistance + pointDistanceM(match.location, point.location);
    match.userDistance = 0;
  }
}

/** One stop of a trip, as the matcher sees it. */
export interface StopPoint {
  location: Point;
  /** shape_dist_traveled, 0 when empty. */
  userDistance: number;
  stopTime: Row;
  /** First or last stop of a rail trip: matched with a larger threshold. */
  isLargeStation: boolean;
}

/**
 * A trip's stops (StopPoints.fromStopTimes). A stop without coordinates,
 * its own or a parent's, sits at (0, 0) as in the validator.
 */
export function stopPointsFromStopTimes(
  stopTimes: Row[],
  stops: ReadonlyMap<string, Row>,
  largeStations: boolean
): StopPoint[] {
  return stopTimes.map((stopTime, i) => {
    const at = stopOrParentLatLon(stops, cell(stopTime, 'stop_id')) ?? {
      lat: 0,
      lon: 0,
    };
    return {
      location: toPoint(at.lat, at.lon),
      userDistance: numberCell(stopTime, 'shape_dist_traveled'),
      stopTime,
      isLargeStation: largeStations && (i === 0 || i === stopTimes.length - 1),
    };
  });
}

export function stopPointsHaveUserDistance(points: StopPoint[]): boolean {
  return points.length > 0 && points[points.length - 1].userDistance > 0;
}

export type ProblemType =
  | 'stop_too_far_from_shape'
  | 'stop_has_too_many_matches'
  | 'stops_match_out_of_order';

export interface Problem {
  type: ProblemType;
  stopTime: Row;
  match: StopToShapeMatch;
  /** Potential matches, for stop_has_too_many_matches. */
  matchCount: number;
  /** The previous stop, for stops_match_out_of_order. */
  prevStopTime?: Row;
  prevMatch?: StopToShapeMatch;
}

export interface MatchResult {
  /** One match per stop; empty when matching failed. */
  matches: StopToShapeMatch[];
  problems: Problem[];
}

/** A feasible assignment so far, linked back to the previous stop's. */
interface Assignment {
  prev: Assignment | null;
  /** The chosen match's index among the stop's potential matches. */
  index: number;
  /** Sum of geoDistanceToShape of the chosen matches. */
  score: number;
  /** geoDistance of the last chosen match. */
  maxGeoDistance: number;
}

/** The first element with the smallest key, as Collections.min. */
function minBy<T>(items: T[], key: (item: T) => number): T {
  let best = items[0];
  for (let i = 1; i < items.length; i++) {
    if (key(items[i]) < key(best)) {
      best = items[i];
    }
  }
  return best;
}

/** The best feasible assignment through each of a stop's matches. */
function bestIncrementalAssignments(
  potential: StopToShapeMatch[],
  prevAssignments: Assignment[]
): Assignment[] {
  const next: Assignment[] = [];
  potential.forEach((match, i) => {
    let best: Assignment | null = null;
    for (const prev of prevAssignments) {
      if (prev.maxGeoDistance > match.geoDistance) {
        continue;
      }
      if (!best || prev.score < best.score) {
        best = prev;
      }
    }
    if (best) {
      next.push({
        prev: best,
        index: i,
        score: best.score + match.geoDistanceToShape,
        maxGeoDistance: match.geoDistance,
      });
    }
  });
  return next;
}

/**
 * The assignment of potential matches with geo distances that never go back
 * and the smallest summed distance to the shape; empty, with a
 * stops_match_out_of_order problem, when there is none.
 */
function findBestMatches(
  stopPoints: StopPoint[],
  potential: StopToShapeMatch[][],
  problems: Problem[]
): StopToShapeMatch[] {
  const root: Assignment = {
    prev: null,
    index: -1,
    score: 0,
    maxGeoDistance: 0,
  };
  let partial: Assignment[] = [root];
  for (let index = 0; index < potential.length; index++) {
    const next = bestIncrementalAssignments(potential[index], partial);
    if (next.length === 0) {
      const match = minBy(potential[index], (m) => m.geoDistanceToShape);
      const prevBest = minBy(partial, (a) => a.score);
      problems.push({
        type: 'stops_match_out_of_order',
        stopTime: stopPoints[index].stopTime,
        match,
        matchCount: 0,
        prevStopTime: stopPoints[index - 1].stopTime,
        prevMatch: potential[index - 1][prevBest.index],
      });
      return [];
    }
    partial = next;
  }
  const chosen: number[] = [];
  for (
    let a: Assignment | null = minBy(partial, (x) => x.score);
    a && a.prev;
    a = a.prev
  ) {
    chosen.push(a.index);
  }
  chosen.reverse();
  return potential.map((matches, i) => matches[chosen[i]]);
}

/** Matches a trip's stops to its shape (StopToShapeMatcher). */
export class StopToShapeMatcher {
  constructor(readonly settings: MatcherSettings = DEFAULT_MATCHER_SETTINGS) {}

  /** Match by shape_dist_traveled where stops have it, by position elsewhere. */
  matchUsingUserDistance(
    stopPoints: StopPoint[],
    shape: ShapePoints
  ): MatchResult {
    const problems: Problem[] = [];
    if (stopPoints.length === 0 || shape.isEmpty()) {
      return { matches: [], problems };
    }
    const potential: StopToShapeMatch[][] = [];
    let searchFrom = 0;
    for (const point of stopPoints) {
      if (point.userDistance <= 0) {
        const forStop = this.potentialMatches(shape, point, problems);
        if (forStop.length === 0) {
          return { matches: [], problems };
        }
        potential.push(forStop);
      } else {
        const match = shape.matchFromUserDist(
          point.userDistance,
          searchFrom,
          point.location
        );
        searchFrom = match.index;
        potential.push([match]);
      }
    }
    let matches = findBestMatches(stopPoints, potential, problems);
    if (matches.length > 0) {
      let valid = true;
      matches.forEach((match, i) => {
        if (
          match.geoDistanceToShape > this.settings.maxDistanceFromStopToShapeM
        ) {
          problems.push({
            type: 'stop_too_far_from_shape',
            stopTime: stopPoints[i].stopTime,
            match,
            matchCount: 0,
          });
          valid = false;
        }
      });
      if (!valid) {
        matches = [];
      }
    }
    return { matches, problems };
  }

  /** Match by position only. */
  matchUsingGeoDistance(
    stopPoints: StopPoint[],
    shape: ShapePoints
  ): MatchResult {
    const problems: Problem[] = [];
    if (stopPoints.length === 0 || shape.isEmpty()) {
      return { matches: [], problems };
    }
    const potential: StopToShapeMatch[][] = [];
    let ok = true;
    for (const point of stopPoints) {
      const forStop = this.potentialMatches(shape, point, problems);
      potential.push(forStop);
      ok &&= forStop.length > 0;
    }
    if (!ok) {
      return { matches: [], problems };
    }
    return {
      matches: findBestMatches(stopPoints, potential, problems),
      problems,
    };
  }

  /**
   * A stop's potential matches by position. Empty, with a
   * stop_too_far_from_shape problem when the shape is out of reach.
   */
  private potentialMatches(
    shape: ShapePoints,
    point: StopPoint,
    problems: Problem[]
  ): StopToShapeMatch[] {
    const s = this.settings;
    const maxDistance =
      s.maxDistanceFromStopToShapeM *
      (point.isLargeStation ? s.largeStationDistanceMultiplier : 1);
    const matches = shape.matchesFromLocation(point.location, maxDistance);
    if (matches.length === 0) {
      const match = shape.matchFromLocation(point.location);
      if (match.geoDistanceToShape > maxDistance) {
        problems.push({
          type: 'stop_too_far_from_shape',
          stopTime: point.stopTime,
          match,
          matchCount: 0,
        });
      }
      return matches;
    }
    if (matches.length > s.potentialMatchesForStopProblemThreshold) {
      problems.push({
        type: 'stop_has_too_many_matches',
        stopTime: point.stopTime,
        match: minBy(matches, (m) => m.geoDistanceToShape),
        matchCount: matches.length,
      });
    }
    return matches;
  }
}
