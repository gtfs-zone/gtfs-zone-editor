// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The sphere geometry the deep rules need, as the validator gets it from the
 * S2 library and `S2Earth`: unit-vector points, great-circle distances, the
 * closest point on a great-circle edge and interpolation along one.
 */

/** A point on the unit sphere. */
export type Point = readonly [number, number, number];

/** S2Earth's mean Earth radius, in metres. */
export const EARTH_RADIUS_M = 6371010;

const DEG = Math.PI / 180;

/** The unit vector of a latitude and longitude in degrees. */
export function toPoint(lat: number, lon: number): Point {
  const phi = lat * DEG;
  const theta = lon * DEG;
  const c = Math.cos(phi);
  return [c * Math.cos(theta), c * Math.sin(theta), Math.sin(phi)];
}

/** Latitude and longitude in degrees of a point. */
export function toLatLon(p: Point): { lat: number; lon: number } {
  return {
    lat: Math.atan2(p[2], Math.sqrt(p[0] * p[0] + p[1] * p[1])) / DEG,
    lon: Math.atan2(p[1], p[0]) / DEG,
  };
}

function cross(a: Point, b: Point): Point {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Point, b: Point): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function norm(a: Point): number {
  return Math.sqrt(dot(a, a));
}

function normalize(a: Point): Point {
  const n = norm(a);
  return n === 0 ? a : [a[0] / n, a[1] / n, a[2] / n];
}

/** Angle between two points, in radians (S2Point.angle). */
export function angle(a: Point, b: Point): number {
  return Math.atan2(norm(cross(a, b)), dot(a, b));
}

/** Great-circle distance between two points, in metres. */
export function pointDistanceM(a: Point, b: Point): number {
  return angle(a, b) * EARTH_RADIUS_M;
}

/** Great-circle distance between two lat/lon pairs, in metres (S2LatLng.getDistance). */
export function latLonDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const p1 = lat1 * DEG;
  const p2 = lat2 * DEG;
  const dlat = Math.sin(0.5 * (p2 - p1));
  const dlon = Math.sin(0.5 * (lon2 * DEG - lon1 * DEG));
  const x = dlat * dlat + dlon * dlon * Math.cos(p1) * Math.cos(p2);
  return 2 * Math.asin(Math.sqrt(Math.min(1, x))) * EARTH_RADIUS_M;
}

/**
 * A vector perpendicular to both a and b (S2.robustCrossProd): (b + a) x
 * (b - a), which is 2 (a x b) but stable when a and b are close. Null when a
 * and b are the same point.
 */
function robustCross(a: Point, b: Point): Point | null {
  const sum: Point = [b[0] + a[0], b[1] + a[1], b[2] + a[2]];
  const diff: Point = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const x = cross(sum, diff);
  return x[0] === 0 && x[1] === 0 && x[2] === 0 ? null : x;
}

/** S2.simpleCCW: whether a, b, c turn counter-clockwise. */
function ccw(a: Point, b: Point, c: Point): boolean {
  return dot(cross(c, a), b) > 0;
}

function distance2(a: Point, b: Point): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}

/** The point on edge ab closest to x (S2EdgeUtil.getClosestPoint). */
export function closestPointOnEdge(x: Point, a: Point, b: Point): Point {
  const n = robustCross(a, b);
  if (n) {
    const k = dot(x, n) / dot(n, n);
    const p: Point = [x[0] - n[0] * k, x[1] - n[1] * k, x[2] - n[2] * k];
    if (ccw(n, a, p) && ccw(p, b, n)) {
      return normalize(p);
    }
  }
  return distance2(x, a) <= distance2(x, b) ? a : b;
}

/** Whether two points are the same within 1e-15 radians (S2.approxEquals). */
export function approxSamePoint(a: Point, b: Point): boolean {
  return angle(a, b) <= 1e-15;
}

/**
 * The point at fraction t of the way from a to b along their great circle
 * (S2EdgeUtil.interpolate).
 */
export function interpolate(t: number, a: Point, b: Point): Point {
  if (t === 0) {
    return a;
  }
  if (t === 1) {
    return b;
  }
  const ax = t * angle(a, b);
  const n = robustCross(a, b) ?? [0, 0, 0];
  const tangent = cross(n, a);
  const tn = norm(tangent);
  if (tn === 0) {
    return a;
  }
  const c = Math.cos(ax);
  const s = Math.sin(ax) / tn;
  return normalize([
    a[0] * c + tangent[0] * s,
    a[1] * c + tangent[1] * s,
    a[2] * c + tangent[2] * s,
  ]);
}

/** S2Earth.isNearOriginOrPole: within 1 degree of (0, 0), or at 89 degrees or more. */
export function isNearOriginOrPole(lat: number, lon: number): boolean {
  return (Math.abs(lat) <= 1 && Math.abs(lon) <= 1) || Math.abs(lat) >= 89;
}
