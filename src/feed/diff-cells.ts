/**
 * Cell comparison for diff mode: each cell of a reference row against the
 * matching live row is equal, a renamed id, formatting only, or changed.
 *
 * Numbers compare as numbers (`1.50` = `1.5`, `01` = `1`), times as seconds
 * (`8:00:00` = `08:00:00`), colors case-insensitively. Ids and text never
 * normalize: `007` and `7` are different stop_ids. A column that is absent
 * on one side and `""` on the other is formatting only.
 */

import {
  GTFSFieldType,
  mapGTFSTypeString,
} from 'gtfs-zone-web-common/gtfs/spec/field-types';
import type { Row } from 'gtfs-zone-web-common/gtfs/store/col-table';
import { GTFS_FIELD_TYPES, GTFS_FOREIGN_KEYS } from '../types/gtfs';

/** True when `a` and `b` (already unequal) are the same value. */
type SameValue = (a: string, b: string) => boolean;

const NUMBER_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const TIME_RE = /^(\d+):(\d\d):(\d\d)$/;

const sameNumber: SameValue = (a, b) =>
  NUMBER_RE.test(a) && NUMBER_RE.test(b) && Number(a) === Number(b);

function seconds(v: string): number | null {
  const m = TIME_RE.exec(v);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

const sameTime: SameValue = (a, b) => {
  const x = seconds(a);
  return x !== null && x === seconds(b);
};

const sameColor: SameValue = (a, b) => a.toLowerCase() === b.toLowerCase();

const NUMERIC_TYPES = new Set([
  GTFSFieldType.Integer,
  GTFSFieldType.NonNegativeInteger,
  GTFSFieldType.NonZeroInteger,
  GTFSFieldType.PositiveInteger,
  GTFSFieldType.Float,
  GTFSFieldType.NonNegativeFloat,
  GTFSFieldType.PositiveFloat,
  GTFSFieldType.CurrencyAmount,
  GTFSFieldType.Enum,
  GTFSFieldType.Latitude,
  GTFSFieldType.Longitude,
]);

/** Spec type of column `col` of store table `table` (`stops`, no `.txt`). */
function fieldType(table: string, col: string): GTFSFieldType | null {
  const type = GTFS_FIELD_TYPES[`${table}.txt`]?.[col];
  return type ? mapGTFSTypeString(type) : null;
}

/** The formatting test for a column, or null when any difference is real. */
export function sameValueFor(table: string, col: string): SameValue | null {
  const type = fieldType(table, col);
  if (type === GTFSFieldType.Time) {
    return sameTime;
  }
  if (type === GTFSFieldType.Color) {
    return sameColor;
  }
  if (type !== null && NUMERIC_TYPES.has(type)) {
    return sameNumber;
  }
  return null;
}

/**
 * A canonical form of a column's values, so formatting-only variants hash
 * alike: numbers as `Number` text, times as seconds, colors lower case.
 * Null when values are compared verbatim.
 */
export function canonFor(
  table: string,
  col: string
): ((v: string) => string) | null {
  const type = fieldType(table, col);
  if (type === GTFSFieldType.Time) {
    return (v) => {
      const s = seconds(v);
      return s === null ? v : String(s);
    };
  }
  if (type === GTFSFieldType.Color) {
    return (v) => v.toLowerCase();
  }
  if (type !== null && NUMERIC_TYPES.has(type)) {
    return (v) => (NUMBER_RE.test(v) ? String(Number(v)) : v);
  }
  return null;
}

/** Entities whose ids can be renamed between the two feeds. */
export type EntityKind =
  'agency_id' | 'route_id' | 'stop_id' | 'service_id' | 'shape_id' | 'trip_id';

const KINDS = new Set<string>([
  'agency_id',
  'route_id',
  'stop_id',
  'service_id',
  'shape_id',
  'trip_id',
] satisfies EntityKind[]);

/** Reference id -> live id, per entity. */
export type RenameMaps = Record<EntityKind, Map<string, string>>;

/** `table.col` -> the entity its values name, from the spec's foreign keys. */
const REFERENCES = new Map<string, EntityKind>();
for (const ref of GTFS_FOREIGN_KEYS) {
  const target = ref.targets.find((t) => KINDS.has(t.field));
  if (target) {
    const table = ref.file.replace(/\.(txt|geojson)$/, '');
    REFERENCES.set(`${table}.${ref.field}`, target.field as EntityKind);
  }
}

/** The entity a column names: its own id column or a foreign key. */
export function entityOf(table: string, col: string): EntityKind | null {
  return (
    REFERENCES.get(`${table}.${col}`) ??
    (KINDS.has(col) ? (col as EntityKind) : null)
  );
}

/** Columns with a non-empty value in at least one of `rows`. */
export function presentColumns(rows: Iterable<Row>): Set<string> {
  const present = new Set<string>();
  for (const row of rows) {
    for (const col in row) {
      if (row[col] !== '') {
        present.add(col);
      }
    }
  }
  return present;
}

export type CellKind = 'equal' | 'renamed' | 'formatting' | 'changed';

export class CellComparer {
  private renames: (Map<string, string> | null)[];
  private same: (SameValue | null)[];
  /** Column is present on exactly one side. */
  private oneSided: boolean[];

  /**
   * `presentA` and `presentB` are the table's present columns on the
   * reference and live side (`presentColumns`).
   */
  constructor(
    readonly table: string,
    readonly cols: string[],
    maps: RenameMaps,
    presentA: ReadonlySet<string>,
    presentB: ReadonlySet<string>
  ) {
    this.renames = cols.map((c) => {
      const kind = entityOf(table, c);
      return kind && maps[kind].size > 0 ? maps[kind] : null;
    });
    this.same = cols.map((c) => sameValueFor(table, c));
    this.oneSided = cols.map((c) => presentA.has(c) !== presentB.has(c));
  }

  /** The value a reference cell takes once renames are applied. */
  mapped(i: number, v: string): string {
    return this.renames[i]?.get(v) ?? v;
  }

  /** Compare column `i`; a missing value reads as `""`. */
  cell(i: number, a: string | undefined, b: string | undefined): CellKind {
    const x = a ?? '';
    const y = b ?? '';
    if (x === y) {
      // Empty here and absent from the other side's table.
      return x === '' && this.oneSided[i] ? 'formatting' : 'equal';
    }
    if (this.renames[i]?.get(x) === y) {
      return 'renamed';
    }
    const same = this.same[i];
    return same && same(x, y) ? 'formatting' : 'changed';
  }
}
