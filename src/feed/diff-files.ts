/**
 * Diff of the non-table archive entries (feed worker, diff mode).
 *
 * A passthrough file compares by bytes: one whole-file entry (`WHOLE_FILE`)
 * added, removed or changed. `locations.geojson` compares per feature id:
 * one entry per feature added, removed or changed, with the differing
 * members (`geometry`, any other member but `id` and `properties`) and
 * property names as its columns. Its whole-file entry is added or removed
 * with the file itself, changed when the members beside `features` differ,
 * and formatting only when the bytes differ and nothing else does (spacing,
 * key or feature order). A `locations.geojson` that is not a feature
 * collection with a unique, non-empty id on every feature compares by
 * bytes.
 */

import { GTFS_TABLES } from '../types/gtfs';
import type { DiffEntry } from './feed-diff';
import type { ReferenceStore } from './feed-reference';

/** The entry key of a file as a whole. Feature ids are never empty. */
export const WHOLE_FILE = '';

/** True when a summary or list name is a non-table file, not a table. */
export function isDiffFile(name: string): boolean {
  return name.includes('.');
}

/** A whole file: both texts, null where absent or not UTF-8 text. */
export interface DiffFileText extends DiffEntry {
  key: typeof WHOLE_FILE;
  part: 'file';
  reference: string | null;
  live: string | null;
  /** Either side is not UTF-8 text, so neither text is given. */
  binary: boolean;
}

/** One `locations.geojson` feature on both sides. */
export interface DiffFileFeature extends DiffEntry {
  key: string;
  part: 'feature';
  reference: GeoJSON.Feature | null;
  live: GeoJSON.Feature | null;
}

export type DiffFileEntity = DiffFileText | DiffFileFeature;

interface Collection {
  features: Map<string, GeoJSON.Feature>;
  /** Members beside `features`, as stable JSON. */
  rest: string;
}

/** JSON with object keys sorted, so key order never differs. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .filter((k) => obj[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableJson(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

/** The collection in `bytes`, or why it cannot be diffed per feature. */
function parseCollection(bytes: Uint8Array): Collection | string {
  let root: unknown;
  try {
    root = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return 'not valid JSON';
  }
  if (root === null || typeof root !== 'object' || Array.isArray(root)) {
    return 'not a JSON object';
  }
  const { features, ...rest } = root as Record<string, unknown>;
  if (!Array.isArray(features)) {
    return 'no features array';
  }
  const out = new Map<string, GeoJSON.Feature>();
  for (const f of features as unknown[]) {
    if (f === null || typeof f !== 'object' || Array.isArray(f)) {
      return 'a feature is not an object';
    }
    const id = (f as GeoJSON.Feature).id;
    const key = id === undefined || id === null ? '' : String(id);
    if (key === '') {
      return 'a feature has no id';
    }
    if (out.has(key)) {
      return `feature id ${key} is repeated`;
    }
    out.set(key, f as GeoJSON.Feature);
  }
  return { features: out, rest: stableJson(rest) };
}

/** The differing columns of two features with one id. */
function featureChanges(a: GeoJSON.Feature, b: GeoJSON.Feature): string[] {
  const out: string[] = [];
  const members = new Set([...Object.keys(a), ...Object.keys(b)]);
  members.delete('id');
  members.delete('properties');
  const ra = a as unknown as Record<string, unknown>;
  const rb = b as unknown as Record<string, unknown>;
  for (const m of [...members].sort()) {
    if (stableJson(ra[m]) !== stableJson(rb[m])) {
      out.push(m);
    }
  }
  const pa = (a.properties ?? {}) as Record<string, unknown>;
  const pb = (b.properties ?? {}) as Record<string, unknown>;
  const props = new Set([...Object.keys(pa), ...Object.keys(pb)]);
  for (const p of [...props].sort()) {
    if (stableJson(pa[p]) !== stableJson(pb[p])) {
      out.push(p);
    }
  }
  return out;
}

function entry(
  kind: DiffEntry['kind'],
  changed: string[] = [],
  formatting = false
): DiffEntry {
  return { kind, changed, formatting };
}

const EMPTY: Collection = { features: new Map(), rest: '' };

function featureEntries(
  a: Collection | null,
  b: Collection | null
): Map<string, DiffEntry> {
  const out = new Map<string, DiffEntry>();
  if (!a) {
    out.set(WHOLE_FILE, entry('added'));
  } else if (!b) {
    out.set(WHOLE_FILE, entry('removed'));
  } else if (a.rest !== b.rest) {
    out.set(WHOLE_FILE, entry('changed'));
  }
  const fa = (a ?? EMPTY).features;
  const fb = (b ?? EMPTY).features;
  for (const [id, f] of fa) {
    const g = fb.get(id);
    if (!g) {
      out.set(id, entry('removed'));
      continue;
    }
    const changed = featureChanges(f, g);
    if (changed.length > 0) {
      out.set(id, entry('changed', changed));
    }
  }
  for (const id of fb.keys()) {
    if (!fa.has(id)) {
      out.set(id, entry('added'));
    }
  }
  return out;
}

/** UTF-8 text of `bytes`, null when absent, undefined when not text. */
function textOf(bytes: Uint8Array | null): string | null | undefined {
  if (!bytes) {
    return null;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

export class FileDiff {
  /** File name to its entries by key, for files with any difference. */
  private results = new Map<string, Map<string, DiffEntry>>();
  /** Parsed collections by their bytes: store files are not copied on read. */
  private parsed = new WeakMap<Uint8Array, Collection | string>();

  constructor(private readonly ref: ReferenceStore) {}

  /** Diff every file of either store. */
  full(live: ReferenceStore): void {
    this.results.clear();
    const names = new Set([...this.ref.fileNames(), ...live.fileNames()]);
    for (const name of names) {
      this.update(live, name);
    }
  }

  /** Diff file `name` again, after a patch wrote it. */
  update(live: ReferenceStore, name: string): void {
    const entries = this.compare(name, this.ref.file(name), live.file(name));
    if (entries.size > 0) {
      this.results.set(name, entries);
    } else {
      this.results.delete(name);
    }
  }

  /** Names of the differing files, sorted. */
  names(): string[] {
    return [...this.results.keys()].sort();
  }

  /** Entries of file `name` by key; empty when it does not differ. */
  entries(name: string): [string, DiffEntry][] {
    return [...(this.results.get(name) ?? [])];
  }

  /** One entry of file `name` with both sides; null when unchanged. */
  entity(
    live: ReferenceStore,
    name: string,
    key: string
  ): DiffFileEntity | null {
    const e = this.results.get(name)?.get(key);
    if (!e) {
      return null;
    }
    const a = this.ref.file(name);
    const b = live.file(name);
    if (key !== WHOLE_FILE) {
      const feature = (bytes: Uint8Array | null) => {
        const c = bytes ? this.collection(bytes) : null;
        return typeof c === 'object' ? (c?.features.get(key) ?? null) : null;
      };
      return {
        key,
        ...e,
        part: 'feature',
        reference: feature(a),
        live: feature(b),
      };
    }
    const ta = textOf(a);
    const tb = textOf(b);
    const binary = ta === undefined || tb === undefined;
    return {
      key: WHOLE_FILE,
      ...e,
      part: 'file',
      reference: binary ? null : ta,
      live: binary ? null : tb,
      binary,
    };
  }

  private collection(bytes: Uint8Array): Collection | string {
    let c = this.parsed.get(bytes);
    if (c === undefined) {
      c = parseCollection(bytes);
      this.parsed.set(bytes, c);
    }
    return c;
  }

  private compare(
    name: string,
    a: Uint8Array | null,
    b: Uint8Array | null
  ): Map<string, DiffEntry> {
    if ((!a && !b) || (a && b && sameBytes(a, b))) {
      return new Map();
    }
    if (name === GTFS_TABLES.LOCATIONS_GEOJSON) {
      const ca = a ? this.collection(a) : null;
      const cb = b ? this.collection(b) : null;
      if (typeof ca === 'string' || typeof cb === 'string') {
        console.log(
          `[FileDiff] ${name}: ${typeof ca === 'string' ? `reference ${ca}` : `live ${cb as string}`}, comparing bytes`
        );
      } else {
        const out = featureEntries(ca, cb);
        if (out.size === 0 && a && b) {
          out.set(WHOLE_FILE, entry('changed', [], true));
        }
        return out;
      }
    }
    return new Map([
      [WHOLE_FILE, entry(!a ? 'added' : !b ? 'removed' : 'changed')],
    ]);
  }
}
