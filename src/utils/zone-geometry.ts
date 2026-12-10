/**
 * Polygon validity and overlap for locations.geojson zones, following the
 * rules JTS applies in the MobilityData validator (`IsValidOp`,
 * `Geometry.overlaps`). Coordinates are planar [lon, lat]; only the first two
 * numbers of a position are read.
 *
 * Not checked: a polygon interior that touching holes split in two ("Interior
 * is disconnected").
 */

type Pt = readonly [number, number];
/** Closed rings, shell first, with consecutive repeated points removed. */
type Polygon = Pt[][];
/** A Polygon or MultiPolygon as its polygons. */
export type ZoneArea = Polygon[];

interface Segment {
  poly: number;
  ring: number;
  index: number;
  /** Segment count of the ring. */
  count: number;
  a: Pt;
  b: Pt;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const NONE = 0;
const TOUCH = 1;
const PROPER = 2;
const OVERLAP = 3;

function orient(a: Pt, b: Pt, c: Pt): number {
  const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

function inBox(p: Pt, s: Segment): boolean {
  return p[0] >= s.minX && p[0] <= s.maxX && p[1] >= s.minY && p[1] <= s.maxY;
}

/** How two segments meet: not at all, at a point, crossing, or along a line. */
function meet(s: Segment, t: Segment): number {
  const o1 = orient(s.a, s.b, t.a);
  const o2 = orient(s.a, s.b, t.b);
  const o3 = orient(t.a, t.b, s.a);
  const o4 = orient(t.a, t.b, s.b);
  if (o1 === 0 && o2 === 0) {
    const axis = Math.abs(s.b[0] - s.a[0]) >= Math.abs(s.b[1] - s.a[1]) ? 0 : 1;
    const lo = Math.max(
      Math.min(s.a[axis], s.b[axis]),
      Math.min(t.a[axis], t.b[axis])
    );
    const hi = Math.min(
      Math.max(s.a[axis], s.b[axis]),
      Math.max(t.a[axis], t.b[axis])
    );
    return lo > hi ? NONE : lo === hi ? TOUCH : OVERLAP;
  }
  if (o1 * o2 < 0 && o3 * o4 < 0) {
    return PROPER;
  }
  if (
    (o1 === 0 && inBox(t.a, s)) ||
    (o2 === 0 && inBox(t.b, s)) ||
    (o3 === 0 && inBox(s.a, t)) ||
    (o4 === 0 && inBox(s.b, t))
  ) {
    return TOUCH;
  }
  return NONE;
}

function segments(area: ZoneArea): Segment[] {
  const out: Segment[] = [];
  area.forEach((polygon, poly) => {
    polygon.forEach((points, ring) => {
      const count = points.length - 1;
      for (let index = 0; index < count; index++) {
        const a = points[index];
        const b = points[index + 1];
        out.push({
          poly,
          ring,
          index,
          count,
          a,
          b,
          minX: Math.min(a[0], b[0]),
          maxX: Math.max(a[0], b[0]),
          minY: Math.min(a[1], b[1]),
          maxY: Math.max(a[1], b[1]),
        });
      }
    });
  });
  return out;
}

/** Calls `fn` for every pair of segments whose boxes meet; stops on a string. */
function sweepPairs(
  segs: Segment[],
  fn: (s: Segment, t: Segment) => string | null
): string | null {
  const sorted = [...segs].sort((p, q) => p.minX - q.minX);
  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    for (let j = i + 1; j < sorted.length && sorted[j].minX <= s.maxX; j++) {
      const t = sorted[j];
      if (t.minY > s.maxY || t.maxY < s.minY) {
        continue;
      }
      const result = fn(s, t);
      if (result !== null) {
        return result;
      }
    }
  }
  return null;
}

function adjacent(s: Segment, t: Segment): boolean {
  const gap = Math.abs(s.index - t.index);
  return gap === 1 || gap === s.count - 1;
}

type Location = 'in' | 'on' | 'out';

/**
 * Where a point lies against a ring. `tolerance` widens the boundary, for
 * points computed along a segment.
 */
function locateInRing(p: Pt, ring: Pt[], tolerance = 0): Location {
  let inside = false;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i];
    const b = ring[i + 1];
    const onEdge =
      tolerance > 0
        ? distanceToSegment(p, a, b) <= tolerance
        : orient(a, b, p) === 0 &&
          p[0] >= Math.min(a[0], b[0]) &&
          p[0] <= Math.max(a[0], b[0]) &&
          p[1] >= Math.min(a[1], b[1]) &&
          p[1] <= Math.max(a[1], b[1]);
    if (onEdge) {
      return 'on';
    }
    if (a[1] > p[1] !== b[1] > p[1]) {
      const x = a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
      if (x > p[0]) {
        inside = !inside;
      }
    }
  }
  return inside ? 'in' : 'out';
}

function distanceToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function locateInPolygon(p: Pt, polygon: Polygon, tolerance = 0): Location {
  const shell = locateInRing(p, polygon[0], tolerance);
  if (shell !== 'in') {
    return shell;
  }
  for (const hole of polygon.slice(1)) {
    const where = locateInRing(p, hole, tolerance);
    if (where === 'on') {
      return 'on';
    }
    if (where === 'in') {
      return 'out';
    }
  }
  return 'in';
}

function locateInArea(p: Pt, area: ZoneArea, tolerance = 0): Location {
  let on = false;
  for (const polygon of area) {
    const where = locateInPolygon(p, polygon, tolerance);
    if (where === 'in') {
      return 'in';
    }
    on ||= where === 'on';
  }
  return on ? 'on' : 'out';
}

/** Where a ring lies against another: from its first vertex off the other's boundary. */
function ringAgainst(ring: Pt[], other: Pt[]): Location {
  for (const p of ring) {
    const where = locateInRing(p, other);
    if (where !== 'on') {
      return where;
    }
  }
  return 'on';
}

function isPosition(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  );
}

/** One polygon's rings, closed and deduplicated, or the reason it is invalid. */
function parsePolygon(raw: unknown): Polygon | string {
  if (!Array.isArray(raw) || raw.length === 0) {
    return 'Polygon has no rings';
  }
  const rings: Pt[][] = [];
  for (const ring of raw) {
    if (!Array.isArray(ring) || !ring.every(isPosition)) {
      return 'Invalid Coordinate';
    }
    const points = ring.map((p): Pt => [p[0], p[1]]);
    const first = points[0];
    const last = points[points.length - 1];
    if (points.length > 0 && (first[0] !== last[0] || first[1] !== last[1])) {
      return 'Points of LinearRing do not form a closed linestring';
    }
    if (points.length < 4) {
      return `Invalid number of points in LinearRing (found ${points.length} - must be 0 or >= 4)`;
    }
    const distinct = points.filter(
      (p, i) =>
        i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]
    );
    if (distinct.length < 4) {
      return 'Too few distinct points in geometry component';
    }
    rings.push(distinct);
  }
  return rings;
}

/** The first self-intersection among the segments, by JTS's messages. */
function intersectionError(segs: Segment[]): string | null {
  return sweepPairs(segs, (s, t) => {
    const kind = meet(s, t);
    if (kind === NONE) {
      return null;
    }
    if (s.poly === t.poly && s.ring === t.ring) {
      if (adjacent(s, t)) {
        return kind === OVERLAP ? 'Ring Self-intersection' : null;
      }
      return 'Ring Self-intersection';
    }
    return kind === PROPER || kind === OVERLAP ? 'Self-intersection' : null;
  });
}

function holesError(polygon: Polygon): string | null {
  const [shell, ...holes] = polygon;
  for (const hole of holes) {
    if (ringAgainst(hole, shell) === 'out') {
      return 'Hole lies outside shell';
    }
  }
  for (let i = 0; i < holes.length; i++) {
    for (let j = 0; j < holes.length; j++) {
      if (i !== j && ringAgainst(holes[i], holes[j]) === 'in') {
        return 'Holes are nested';
      }
    }
  }
  return null;
}

/** A shell inside another polygon of the same MultiPolygon. */
function nestedShellsError(area: ZoneArea): string | null {
  for (let i = 0; i < area.length; i++) {
    for (let j = 0; j < area.length; j++) {
      if (i === j) {
        continue;
      }
      for (const p of area[i][0]) {
        const where = locateInPolygon(p, area[j]);
        if (where === 'in') {
          return 'Nested shells';
        }
        if (where === 'out') {
          break;
        }
      }
    }
  }
  return null;
}

/**
 * A Polygon or MultiPolygon geometry as its polygons, or the reason it is
 * not a valid one. Other geometry types are not handled here.
 */
export function zoneArea(geometry: {
  type?: unknown;
  coordinates?: unknown;
}): { area: ZoneArea } | { error: string } {
  const raw = geometry.coordinates;
  const rawPolygons =
    geometry.type === 'MultiPolygon'
      ? Array.isArray(raw)
        ? raw
        : null
      : [raw];
  if (rawPolygons === null || rawPolygons.length === 0) {
    return { error: 'MultiPolygon has no polygons' };
  }
  const area: ZoneArea = [];
  for (const rawPolygon of rawPolygons) {
    const polygon = parsePolygon(rawPolygon);
    if (typeof polygon === 'string') {
      return { error: polygon };
    }
    const error = intersectionError(segments([polygon])) ?? holesError(polygon);
    if (error) {
      return { error };
    }
    area.push(polygon);
  }
  if (area.length > 1) {
    const error = intersectionError(segments(area)) ?? nestedShellsError(area);
    if (error) {
      return { error };
    }
  }
  return { area };
}

function bounds(area: ZoneArea): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const polygon of area) {
    for (const [x, y] of polygon[0]) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return [minX, minY, maxX, maxY];
}

/** Tolerance of a point computed along a segment, in coordinate units. */
const ON_BOUNDARY = 1e-9;

/**
 * Whether the boundary of `a` has pieces strictly inside and strictly
 * outside `b`. Each segment of `a` is cut where it meets `b`'s boundary, and
 * the middle of each piece is located in `b`.
 */
function boundarySides(
  a: ZoneArea,
  b: ZoneArea
): { inside: boolean; outside: boolean } {
  const bSegs = segments(b);
  let inside = false;
  let outside = false;
  for (const s of segments(a)) {
    const dx = s.b[0] - s.a[0];
    const dy = s.b[1] - s.a[1];
    const len2 = dx * dx + dy * dy;
    const along = (p: Pt): number =>
      ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / len2;
    const cuts = [0, 1];
    for (const t of bSegs) {
      if (
        t.minX > s.maxX ||
        t.maxX < s.minX ||
        t.minY > s.maxY ||
        t.maxY < s.minY
      ) {
        continue;
      }
      const kind = meet(s, t);
      if (kind === PROPER) {
        const ex = t.b[0] - t.a[0];
        const ey = t.b[1] - t.a[1];
        const denom = dx * ey - dy * ex;
        cuts.push(((t.a[0] - s.a[0]) * ey - (t.a[1] - s.a[1]) * ex) / denom);
      } else if (kind !== NONE) {
        for (const p of [t.a, t.b]) {
          if (orient(s.a, s.b, p) === 0 && inBox(p, s)) {
            cuts.push(along(p));
          }
        }
      }
    }
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] - cuts[i] <= 1e-12) {
        continue;
      }
      const m = (cuts[i] + cuts[i + 1]) / 2;
      const where = locateInArea(
        [s.a[0] + m * dx, s.a[1] + m * dy],
        b,
        ON_BOUNDARY
      );
      inside ||= where === 'in';
      outside ||= where === 'out';
      if (inside && outside) {
        return { inside, outside };
      }
    }
  }
  return { inside, outside };
}

/**
 * JTS `overlaps` for two valid areas: their interiors meet and neither
 * covers the other. Touching, equal or nested zones do not overlap.
 */
export function areasOverlap(a: ZoneArea, b: ZoneArea): boolean {
  const [ax0, ay0, ax1, ay1] = bounds(a);
  const [bx0, by0, bx1, by1] = bounds(b);
  if (ax0 >= bx1 || bx0 >= ax1 || ay0 >= by1 || by0 >= ay1) {
    return false;
  }
  const aSides = boundarySides(a, b);
  if (!aSides.outside) {
    return false;
  }
  const bSides = boundarySides(b, a);
  return bSides.outside && (aSides.inside || bSides.inside);
}
