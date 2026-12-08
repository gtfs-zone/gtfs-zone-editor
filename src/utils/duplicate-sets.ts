/**
 * Which shapes and services are duplicates: shapes with the same points
 * (coordinates and shape_dist_traveled, in sequence order) and services that
 * run on the same dates by the same calendar row and calendar_dates rows.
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
