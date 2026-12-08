/**
 * Which shapes, services and stops are duplicates: shapes with the same points
 * (coordinates and shape_dist_traveled, in sequence order), services that run
 * on the same dates by the same calendar row and calendar_dates rows, and
 * stops with the same name and identifying fields within a few metres.
 * Each set keeps its first id in sort order; the others merge into it.
 */

type Row = Record<string, string | undefined>;

/** One set of duplicates: the id kept and the ids merged into it. */
export interface DuplicateSet {
  keep: string;
  members: string[];
}

/** Sets with more than one id, from ids grouped by an equal key. */
export function duplicateSets(groups: Iterable<string[]>): DuplicateSet[] {
  const out: DuplicateSet[] = [];
  for (const ids of groups) {
    if (ids.length < 2) {
      continue;
    }
    const [keep, ...members] = [...ids].sort();
    out.push({ keep, members });
  }
  return out.sort((a, b) => (a.keep < b.keep ? -1 : a.keep > b.keep ? 1 : 0));
}

const sameNumber = (a: number, b: number): boolean =>
  a === b || (Number.isNaN(a) && Number.isNaN(b));

/** Whether two number lists hold the same values, NaN equal to NaN. */
export function sameNumbers(a: Float64Array, b: Float64Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (!sameNumber(a[i], b[i])) {
      return false;
    }
  }
  return true;
}

/** FNV-1a over the bytes of the arrays: a bucket key, not proof of equality. */
export function hashNumbers(...arrays: Float64Array[]): number {
  let h = 0x811c9dc5;
  for (const array of arrays) {
    const bytes = new Uint8Array(
      array.buffer,
      array.byteOffset,
      array.byteLength
    );
    for (let i = 0; i < bytes.length; i++) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193);
    }
  }
  return h >>> 0;
}

/**
 * Splits ids whose arrays hashed alike into runs of exactly equal arrays.
 * `values` gives an id's arrays (points, then distances).
 */
export function splitEqual(
  ids: string[],
  values: (id: string) => Float64Array[]
): string[][] {
  const runs: { arrays: Float64Array[]; ids: string[] }[] = [];
  for (const id of ids) {
    const arrays = values(id);
    const run = runs.find((r) =>
      r.arrays.every((a, i) => sameNumbers(a, arrays[i]))
    );
    if (run) {
      run.ids.push(id);
    } else {
      runs.push({ arrays, ids: [id] });
    }
  }
  return runs.map((r) => r.ids);
}

/** A shape's points as rows, to [lon, lat, ...] and distances in sequence. */
export function shapeArrays(rows: Row[]): [Float64Array, Float64Array] {
  const sorted = [...rows].sort(
    (a, b) =>
      (Number(a.shape_pt_sequence) || 0) - (Number(b.shape_pt_sequence) || 0)
  );
  const coords = new Float64Array(sorted.length * 2);
  const dists = new Float64Array(sorted.length);
  sorted.forEach((row, i) => {
    coords[2 * i] = parseFloat(row.shape_pt_lon ?? '');
    coords[2 * i + 1] = parseFloat(row.shape_pt_lat ?? '');
    const dist = (row.shape_dist_traveled ?? '').trim();
    dists[i] = dist === '' ? NaN : Number(dist);
  });
  return [coords, dists];
}

/** Whether two shapes' point rows draw the same line with the same distances. */
export function sameShape(a: Row[], b: Row[]): boolean {
  const [coordsA, distsA] = shapeArrays(a);
  const [coordsB, distsB] = shapeArrays(b);
  return sameNumbers(coordsA, coordsB) && sameNumbers(distsA, distsB);
}

const CALENDAR_FIELDS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
  'start_date',
  'end_date',
] as const;

/**
 * A service's dates as one string: its calendar row's days and range (or none)
 * and its calendar_dates rows, sorted. Equal strings run on the same dates.
 */
export function serviceSignature(
  calendar: Row | null | undefined,
  dates: Row[]
): string {
  const days = calendar
    ? CALENDAR_FIELDS.map((field) => (calendar[field] ?? '').trim()).join(',')
    : '-';
  const exceptions = dates
    .map(
      (row) => `${(row.date ?? '').trim()}:${(row.exception_type ?? '').trim()}`
    )
    .sort();
  return `${days}|${exceptions.join(',')}`;
}

const EARTH_RADIUS_M = 6_371_008.8;
const RAD = Math.PI / 180;

/** Metres between two points, equirectangular (exact enough under 1 km). */
export function stopDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const x = (lon2 - lon1) * RAD * Math.cos(((lat1 + lat2) / 2) * RAD);
  const y = (lat2 - lat1) * RAD;
  return Math.hypot(x, y) * EARTH_RADIUS_M;
}

/**
 * The fields two stops must share to be duplicates: the name (trimmed, inner
 * whitespace collapsed, case ignored), location_type, parent_station,
 * platform_code, stop_code and level_id. Null for a stop with no name.
 */
export function stopMatchKey(row: Row): string | null {
  const name = (row.stop_name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (name === '') {
    return null;
  }
  const field = (f: string) => (row[f] ?? '').trim();
  return [
    name,
    field('location_type') || '0',
    field('parent_station'),
    field('platform_code'),
    field('stop_code'),
    field('level_id'),
  ].join('\u0000');
}

/** A stop's coordinates, or null when either is missing or not a number. */
export function stopPoint(row: Row): [number, number] | null {
  const lat = parseFloat(row.stop_lat ?? '');
  const lon = parseFloat(row.stop_lon ?? '');
  return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : null;
}

/** Whether two stops match by `stopMatchKey` and lie within `radiusM`. */
export function sameStop(a: Row, b: Row, radiusM: number): boolean {
  const key = stopMatchKey(a);
  const pa = stopPoint(a);
  const pb = stopPoint(b);
  return (
    key !== null &&
    key === stopMatchKey(b) &&
    pa !== null &&
    pb !== null &&
    stopDistanceM(pa[0], pa[1], pb[0], pb[1]) <= radiusM
  );
}

interface StopPoint {
  id: string;
  lat: number;
  lon: number;
}

/**
 * Sets of stops with the same `stopMatchKey` within `radiusM` of the kept
 * stop. Ids are taken in sort order: each one not yet in a set keeps every
 * later free stop within the radius, so every member is near its kept stop
 * (no chaining). Neighbours are searched in a latitude window.
 */
export function nearStopSets(stops: Row[], radiusM: number): DuplicateSet[] {
  const groups = new Map<string, StopPoint[]>();
  for (const row of stops) {
    const id = row.stop_id ?? '';
    const key = stopMatchKey(row);
    const point = stopPoint(row);
    if (id === '' || key === null || point === null) {
      continue;
    }
    const group = groups.get(key);
    const entry = { id, lat: point[0], lon: point[1] };
    if (group) {
      group.push(entry);
    } else {
      groups.set(key, [entry]);
    }
  }

  const window = radiusM / (EARTH_RADIUS_M * RAD);
  const out: DuplicateSet[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) {
      continue;
    }
    const byLat = [...group].sort((a, b) => a.lat - b.lat);
    const byId = [...group].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    );
    const taken = new Set<string>();
    for (const keep of byId) {
      if (taken.has(keep.id)) {
        continue;
      }
      // First index at or above keep.lat - window.
      let lo = 0;
      let hi = byLat.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (byLat[mid].lat < keep.lat - window) {
          lo = mid + 1;
        } else {
          hi = mid;
        }
      }
      const members: string[] = [];
      for (let i = lo; i < byLat.length; i++) {
        const other = byLat[i];
        if (other.lat > keep.lat + window) {
          break;
        }
        if (
          other.id !== keep.id &&
          !taken.has(other.id) &&
          stopDistanceM(keep.lat, keep.lon, other.lat, other.lon) <= radiusM
        ) {
          members.push(other.id);
        }
      }
      if (members.length === 0) {
        continue;
      }
      taken.add(keep.id);
      members.forEach((id) => taken.add(id));
      out.push({ keep: keep.id, members: members.sort() });
    }
  }
  return out.sort((a, b) => (a.keep < b.keep ? -1 : a.keep > b.keep ? 1 : 0));
}
