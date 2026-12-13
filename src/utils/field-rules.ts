// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The generic field and file rules every GTFS table gets, driven by the spec
 * layer (field types, presence, enums, primary keys): required columns and
 * values, value formats, number bounds, start/end ranges, coordinates near
 * the origin or a pole, currency amount precision and duplicate keys.
 * Ported from the MobilityData validator's RowParser, DefaultFieldValidator,
 * DefaultTableHeaderValidator and its generated EndRange, LatLon and
 * CurrencyAmount validators.
 */

import {
  GTFSFieldType,
  mapGTFSTypeString,
} from 'gtfs-zone-web-common/gtfs/spec/field-types';
import { getGTFSPrimaryKey } from 'gtfs-zone-web-common/gtfs/spec/primary-keys';
import type { GTFSFieldSpec } from 'gtfs-zone-web-common/gtfs/spec/types';
import { t } from '../i18n/messages';
import { GTFS_FIELD_SPECS } from '../types/gtfs';
import type { IssueCode, RuleProblem } from './issue-codes';

type Row = Record<string, string | undefined>;

export type FieldLevel = 'error' | 'warning' | 'info';

/** A broken rule with the level it reports at and the value it blames. */
export interface FieldProblem extends RuleProblem {
  level: FieldLevel;
  value: string;
}

/** How a field's value is parsed, from its spec type. */
type ValueCheck =
  | 'text'
  | 'id'
  | 'url'
  | 'email'
  | 'integer'
  | 'float'
  | 'decimal'
  | 'latitude'
  | 'longitude'
  | 'color'
  | 'date'
  | 'time'
  | 'enum'
  | 'none';

type Bound = 'positive' | 'non_negative' | 'non_zero';

interface FieldRule {
  field: string;
  check: ValueCheck;
  bound: Bound | null;
  /** Integer values of a numeric enum. */
  enumValues: ReadonlySet<number> | null;
  /** The value may be empty (an enum with an empty value). */
  allowEmpty: boolean;
  /** A value is required in every row. */
  required: boolean;
  /** The column is required, even where a value is not. */
  requiredColumn: boolean;
  /** An empty value is a missing_recommended_field warning. */
  recommended: boolean;
  /** The value should be written in mixed case. */
  mixedCase: boolean;
}

/** Two fields that bound a range, as the validator's `@EndRange` declares. */
interface EndRange {
  start: string;
  end: string;
  allowEqual: boolean;
}

export interface FileRules {
  file: string;
  fields: FieldRule[];
  /** Columns the spec defines. */
  known: ReadonlySet<string>;
  /** Fields a row is keyed on; null for a single-row file. */
  key: string[] | null;
  /** Key fields whose empty value leaves the row out of the key check. */
  keyRequired: ReadonlySet<string>;
  ranges: EndRange[];
  /** A currency amount and the code that fixes its decimal places. */
  currency: { amount: string; code: string } | null;
  /** A latitude and longitude pair. */
  latLon: { lat: string; lon: string } | null;
  /** The file allows one row (feed_info.txt). */
  singleRow: boolean;
}

/**
 * Required fields the validator only needs as a column: an empty value
 * takes the field's default (`@RequiredColumn`).
 */
const REQUIRED_COLUMN_ONLY = new Set([
  'transfers.txt:transfer_type',
  'rider_categories.txt:is_default_fare_category',
]);

/**
 * Bounds that differ from the spec type: fare_transfer_rules.transfer_count
 * has its own notice (fare_transfer_rule_invalid_transfer_count).
 */
const NO_BOUND = new Set(['fare_transfer_rules.txt:transfer_count']);

/** Fields the validator recommends beyond the spec's Recommended ones. */
const RECOMMENDED = new Set(['trips.txt:trip_headsign']);

/** Optional fields worth filling, raised as missing_suggested_field. */
const SUGGESTED: Record<string, readonly string[]> = {
  'agency.txt': ['agency_fare_url'],
  'stops.txt': ['wheelchair_boarding'],
  'trips.txt': ['wheelchair_accessible', 'bikes_allowed'],
  'routes.txt': ['route_color', 'route_text_color'],
};

/** The validator's `@MixedCase` fields. */
const MIXED_CASE = new Set([
  'agency.txt:agency_name',
  'booking_rules.txt:message',
  'booking_rules.txt:pickup_message',
  'booking_rules.txt:drop_off_message',
  'levels.txt:level_name',
  'location_groups.txt:location_group_name',
  'networks.txt:network_name',
  'pathways.txt:signposted_as',
  'pathways.txt:reversed_signposted_as',
  'routes.txt:route_short_name',
  'routes.txt:route_long_name',
  'routes.txt:route_desc',
  'stops.txt:stop_name',
  'trips.txt:trip_headsign',
  'trips.txt:trip_short_name',
]);

/** The validator's `@EndRange` declarations. frequencies.txt runs its own. */
const END_RANGES: Record<string, EndRange[]> = {
  'calendar.txt': [{ start: 'start_date', end: 'end_date', allowEqual: true }],
  'feed_info.txt': [
    { start: 'feed_start_date', end: 'feed_end_date', allowEqual: true },
  ],
  'timeframes.txt': [
    { start: 'start_time', end: 'end_time', allowEqual: false },
  ],
  'stop_times.txt': [
    { start: 'arrival_time', end: 'departure_time', allowEqual: true },
  ],
};

/** The value check and bound of a spec field. */
function valueCheck(spec: GTFSFieldSpec): {
  check: ValueCheck;
  bound: Bound | null;
} {
  const raw = spec.type.trim();
  const numericEnum =
    spec.enumValues !== undefined &&
    spec.enumValues.some((v) => String(v.value) !== '') &&
    spec.enumValues.every((v) => /^-?\d*$/.test(String(v.value)));
  if (numericEnum) {
    return { check: 'enum', bound: null };
  }
  if (raw === 'Non-null integer') {
    return { check: 'integer', bound: 'non_zero' };
  }
  switch (mapGTFSTypeString(raw)) {
    case GTFSFieldType.Text:
      return { check: 'text', bound: null };
    case GTFSFieldType.ID:
    case GTFSFieldType.UniqueID:
    case GTFSFieldType.ForeignID:
      return { check: 'id', bound: null };
    case GTFSFieldType.URL:
      return { check: 'url', bound: null };
    case GTFSFieldType.Email:
      return { check: 'email', bound: null };
    case GTFSFieldType.CurrencyAmount:
      return { check: 'decimal', bound: null };
    case GTFSFieldType.Color:
      return { check: 'color', bound: null };
    case GTFSFieldType.Date:
      return { check: 'date', bound: null };
    case GTFSFieldType.Time:
    case GTFSFieldType.LocalTime:
      return { check: 'time', bound: null };
    case GTFSFieldType.Integer:
      return { check: 'integer', bound: null };
    case GTFSFieldType.NonNegativeInteger:
      return { check: 'integer', bound: 'non_negative' };
    case GTFSFieldType.PositiveInteger:
      return { check: 'integer', bound: 'positive' };
    case GTFSFieldType.NonZeroInteger:
      return { check: 'integer', bound: 'non_zero' };
    case GTFSFieldType.Float:
      return { check: 'float', bound: null };
    case GTFSFieldType.NonNegativeFloat:
      return { check: 'float', bound: 'non_negative' };
    case GTFSFieldType.PositiveFloat:
      return { check: 'float', bound: 'positive' };
    case GTFSFieldType.Latitude:
      return { check: 'latitude', bound: null };
    case GTFSFieldType.Longitude:
      return { check: 'longitude', bound: null };
    default:
      // Phone numbers need libphonenumber; language, timezone and currency
      // codes are the constrained-codes pass's.
      return { check: 'none', bound: null };
  }
}

const rulesCache = new Map<string, FileRules | null>();

/**
 * The rules of one spec file, or null for a file the spec gives no fields
 * (locations.geojson, unknown files).
 *
 * @param file - File name, e.g. "stops.txt"
 */
export function fileRules(file: string): FileRules | null {
  const cached = rulesCache.get(file);
  if (cached !== undefined) {
    return cached;
  }
  const specs = GTFS_FIELD_SPECS[file];
  if (!specs) {
    rulesCache.set(file, null);
    return null;
  }
  const fields: FieldRule[] = Object.values(specs).map((spec) => {
    const at = `${file}:${spec.name}`;
    const { check, bound } = valueCheck(spec);
    const enumValues =
      check === 'enum'
        ? new Set(
            (spec.enumValues ?? [])
              .map((v) => String(v.value))
              .filter((v) => v !== '')
              .map(Number)
          )
        : null;
    const allowEmpty =
      spec.enumValues?.some((v) => String(v.value) === '') ?? false;
    const requiredPresence = spec.presence === 'Required' && !allowEmpty;
    return {
      field: spec.name,
      check,
      bound: NO_BOUND.has(at) ? null : bound,
      enumValues,
      allowEmpty,
      required: requiredPresence && !REQUIRED_COLUMN_ONLY.has(at),
      requiredColumn: requiredPresence,
      recommended: spec.presence === 'Recommended' || RECOMMENDED.has(at),
      mixedCase: MIXED_CASE.has(at),
    };
  });
  const pk = getGTFSPrimaryKey(file.replace(/\.txt$/, ''));
  let key: string[] | null = null;
  if (pk?.type === 'natural' || pk?.type === 'composite') {
    key = pk.fields;
  } else if (pk?.type === 'all_fields') {
    key = Object.keys(specs);
  }
  const keyRequired = new Set(
    pk?.type === 'natural'
      ? pk.fields
      : (key ?? []).filter((f) => specs[f]?.presence === 'Required')
  );
  const amount = fields.find((f) => f.check === 'decimal');
  const code = Object.values(specs).find(
    (s) => mapGTFSTypeString(s.type) === GTFSFieldType.CurrencyCode
  );
  const lat = fields.find((f) => f.check === 'latitude');
  const lon = fields.find((f) => f.check === 'longitude');
  const rules: FileRules = {
    file,
    fields,
    known: new Set(Object.keys(specs)),
    key,
    keyRequired,
    ranges: END_RANGES[file] ?? [],
    currency: amount && code ? { amount: amount.field, code: code.name } : null,
    latLon: lat && lon ? { lat: lat.field, lon: lon.field } : null,
    singleRow: pk?.type === 'none',
  };
  rulesCache.set(file, rules);
  return rules;
}

// ─── Value parsers, as the validator's RowParser reads each type ────────────

const INTEGER = /^[+-]?\d+$/;
const FLOAT = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?[fFdD]?$/;
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const TIME = /^(\d{1,3}):(\d\d):(\d\d)$/;
const HOST =
  /^(([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}|\d{1,3}(\.\d{1,3}){3}|localhost)$/i;
const EMAIL = /^[^\s@]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

/**
 * An http, https or ftp URL with a domain name or IPv4 host, as Apache's
 * UrlValidator accepts by default (without its TLD list).
 */
export function isGtfsUrl(value: string): boolean {
  if (/\s/.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return (
      ['http:', 'https:', 'ftp:'].includes(url.protocol) &&
      HOST.test(url.hostname)
    );
  } catch {
    return false;
  }
}

/** A 32-bit integer (Java `Integer.parseInt`), or null. */
export function parseGtfsInteger(value: string): number | null {
  if (!INTEGER.test(value)) {
    return null;
  }
  const n = Number(value);
  return n >= -2147483648 && n <= 2147483647 ? n : null;
}

/** A float (Java `Double.parseDouble`, decimal forms), or null. */
export function parseGtfsFloat(value: string): number | null {
  return FLOAT.test(value) ? parseFloat(value) : null;
}

/** Seconds of H:MM:SS, HH:MM:SS or HHH:MM:SS, or null. */
export function parseGtfsTime(value: string): number | null {
  const m = TIME.exec(value);
  if (!m) {
    return null;
  }
  const [h, min, s] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return min < 60 && s < 60 ? h * 3600 + min * 60 + s : null;
}

/** Whether a value is a real YYYYMMDD calendar date. */
export function isGtfsDate(value: string): boolean {
  if (!/^\d{8}$/.test(value)) {
    return false;
  }
  const y = Number(value.slice(0, 4));
  const m = Number(value.slice(4, 6));
  const d = Number(value.slice(6));
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    m >= 1 &&
    m <= 12 &&
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

/** Decimal places of a decimal string (Java `BigDecimal.scale`). */
function decimalScale(value: string): number {
  const [mantissa, exponent] = value.split(/[eE]/);
  const dot = mantissa.indexOf('.');
  const digits = dot === -1 ? 0 : mantissa.length - dot - 1;
  return digits - (exponent === undefined ? 0 : Number(exponent));
}

/** ISO 4217 minor units other than 2. */
const MINOR_UNITS: Record<string, number> = {
  BIF: 0,
  CLP: 0,
  DJF: 0,
  GNF: 0,
  ISK: 0,
  JPY: 0,
  KMF: 0,
  KRW: 0,
  PYG: 0,
  RWF: 0,
  UGX: 0,
  UYI: 0,
  VND: 0,
  VUV: 0,
  XAF: 0,
  XOF: 0,
  XPF: 0,
  BHD: 3,
  IQD: 3,
  JOD: 3,
  KWD: 3,
  LYD: 3,
  OMR: 3,
  TND: 3,
  CLF: 4,
  UYW: 4,
};

let currencies: Set<string> | null = null;

/** ISO 4217 decimal places of a currency, or null for an unknown code. */
export function currencyDigits(code: string): number | null {
  currencies ??= new Set(Intl.supportedValuesOf('currency'));
  if (code in MINOR_UNITS) {
    return MINOR_UNITS[code];
  }
  return currencies.has(code) ? 2 : null;
}

/** Within 1 degree of 0, 0 (S2Earth.isNearOrigin). */
export function isNearOrigin(lat: number, lon: number): boolean {
  return Math.abs(lat) <= 1 && Math.abs(lon) <= 1;
}

/** Within 1 degree of a pole (S2Earth.isNearPole). */
export function isNearPole(lat: number): boolean {
  return Math.abs(lat) >= 89;
}

// ─── Rules ───────────────────────────────────────────────────────────────────

/** A problem of `field`, blaming `value`. */
function problem(
  level: FieldLevel,
  code: IssueCode,
  field: string,
  value: string,
  message: string
): FieldProblem {
  return { level, code, field, value, message };
}

/** The number a parsed value must lie in, or null when it does. */
function outOfBound(n: number, bound: Bound | null): string | null {
  if (bound === 'positive' && !(n > 0)) {
    return t('fieldRule.positive');
  }
  if (bound === 'non_negative' && !(n >= 0)) {
    return t('fieldRule.nonNegative');
  }
  if (bound === 'non_zero' && n === 0) {
    return t('fieldRule.nonZero');
  }
  return null;
}

/** Problems of one value of a field. */
function valueProblems(rule: FieldRule, value: string, out: FieldProblem[]) {
  const { field } = rule;
  const err = (code: IssueCode, message: string) =>
    out.push(problem('error', code, field, value, message));
  switch (rule.check) {
    case 'url':
      if (!isGtfsUrl(value)) {
        err('invalid_url', t('fieldRule.url', { field, value }));
      }
      return;
    case 'email':
      if (!EMAIL.test(value)) {
        err('invalid_email', t('fieldRule.email', { field, value }));
      }
      return;
    case 'color':
      if (!/^[0-9A-Fa-f]{6}$/.test(value)) {
        err('invalid_color', t('fieldRule.color', { field, value }));
      }
      return;
    case 'date':
      if (!isGtfsDate(value)) {
        err('invalid_date', t('fieldRule.date', { field, value }));
      }
      return;
    case 'time':
      if (parseGtfsTime(value) === null) {
        err('invalid_time', t('fieldRule.time', { field, value }));
      }
      return;
    case 'integer':
    case 'enum': {
      const n = parseGtfsInteger(value);
      if (n === null) {
        err('invalid_integer', t('fieldRule.integer', { field, value }));
        return;
      }
      if (rule.enumValues && !rule.enumValues.has(n)) {
        out.push(
          problem(
            'warning',
            'unexpected_enum_value',
            field,
            value,
            t('fieldRule.enum', { field, value })
          )
        );
      }
      const range = outOfBound(n, rule.bound);
      if (range) {
        err(
          'number_out_of_range',
          t('fieldRule.outOfRange', { field, value, range })
        );
      }
      return;
    }
    case 'id':
      // Control characters are the whitespace pass's; this is DEL and up.
      if ([...value].some((ch) => ch.codePointAt(0)! > 0x7e)) {
        out.push(
          problem(
            'warning',
            'non_ascii_or_non_printable_char',
            field,
            value,
            t('fieldRule.nonAscii', { field, value })
          )
        );
      }
      return;
    case 'float':
    case 'decimal':
    case 'latitude':
    case 'longitude': {
      const pattern = rule.check === 'decimal' ? DECIMAL : FLOAT;
      if (!pattern.test(value)) {
        err('invalid_float', t('fieldRule.float', { field, value }));
        return;
      }
      const n = parseFloat(value);
      let range = outOfBound(n, rule.bound);
      if (rule.check === 'latitude' && !(n >= -90 && n <= 90)) {
        range = t('fieldRule.latitude');
      }
      if (rule.check === 'longitude' && !(n >= -180 && n <= 180)) {
        range = t('fieldRule.longitude');
      }
      if (range) {
        err(
          'number_out_of_range',
          t('fieldRule.outOfRange', { field, value, range })
        );
      }
      return;
    }
    default:
      return;
  }
}

/**
 * Whether a value passes the validator's mixed-case rule: a single word of
 * two or more letters is not all lowercase, and among two or more words at
 * least one mixes cases. Words are runs of letters; like Java's split, a
 * leading separator gives an empty first word and trailing ones give none.
 */
export function isMixedCase(value: string): boolean {
  const tokens = value.split(/[^\p{L}]+/u);
  while (tokens.length > 1 && tokens[tokens.length - 1] === '') {
    tokens.pop();
  }
  if (tokens.length === 1) {
    const [token] = tokens;
    return !(token.length > 1 && !/\d/.test(token) && /^\p{Ll}+$/u.test(token));
  }
  let words = 0;
  let mixed = false;
  for (const token of tokens) {
    if (token.length === 1 || /\d/.test(token)) {
      continue;
    }
    words++;
    if (/\p{Lu}/u.test(token) && /\p{Ll}/u.test(token)) {
      mixed = true;
    }
  }
  return words < 2 || mixed;
}

/** A date or time as a comparable number, or null when it does not parse. */
function rangeValue(
  check: ValueCheck | undefined,
  value: string
): number | null {
  if (check === 'date') {
    return isGtfsDate(value) ? Number(value) : null;
  }
  return parseGtfsTime(value);
}

/**
 * Problems of one row's spec fields: presence, value formats and bounds,
 * then the row-level rules (ranges, coordinates, currency amounts). A field
 * whose column is missing (`undefined`) is left to `headerProblems`.
 *
 * @param rules - The file's rules (`fileRules`)
 * @param row - The row
 * @param only - Check only these fields, when given
 */
export function fieldProblems(
  rules: FileRules,
  row: Row,
  only?: ReadonlySet<string>
): FieldProblem[] {
  const out: FieldProblem[] = [];
  const has = (field: string) => !only || only.has(field);
  for (const rule of rules.fields) {
    const { field } = rule;
    if (!has(field)) {
      continue;
    }
    const raw = row[field];
    const value = (raw ?? '').trim();
    if (value === '') {
      if (rule.required && raw !== undefined) {
        out.push(
          problem(
            'error',
            'missing_required_field',
            field,
            raw,
            t('fieldRule.required', { field })
          )
        );
      } else if (rule.recommended) {
        out.push(
          problem(
            'warning',
            'missing_recommended_field',
            field,
            raw ?? '',
            t('fieldRule.recommended', { field })
          )
        );
      }
      continue;
    }
    if (value.includes('\uFFFD')) {
      out.push(
        problem(
          'error',
          'invalid_character',
          field,
          raw!,
          t('fieldRule.character', { field })
        )
      );
    }
    valueProblems(rule, value, out);
    if (rule.mixedCase && !isMixedCase(value)) {
      out.push(
        problem(
          'warning',
          'mixed_case_recommended_field',
          field,
          value,
          t('fieldRule.mixedCase', { field, value })
        )
      );
    }
  }

  for (const range of rules.ranges) {
    if (!has(range.start) || !has(range.end)) {
      continue;
    }
    const start = (row[range.start] ?? '').trim();
    const end = (row[range.end] ?? '').trim();
    const check = rules.fields.find((f) => f.field === range.start)?.check;
    const a = rangeValue(check, start);
    const b = rangeValue(check, end);
    if (a === null || b === null) {
      continue;
    }
    if (a > b) {
      out.push(
        problem(
          'error',
          'start_and_end_range_out_of_order',
          range.end,
          end,
          t('fieldRule.rangeOrder', { start: range.start, end: range.end })
        )
      );
    } else if (a === b && !range.allowEqual) {
      out.push(
        problem(
          'error',
          'start_and_end_range_equal',
          range.end,
          end,
          t('fieldRule.rangeEqual', { start: range.start, end: range.end })
        )
      );
    }
  }

  if (rules.latLon && has(rules.latLon.lat) && has(rules.latLon.lon)) {
    const lat = parseGtfsFloat((row[rules.latLon.lat] ?? '').trim());
    const lon = parseGtfsFloat((row[rules.latLon.lon] ?? '').trim());
    if (lat !== null && lon !== null) {
      const value = row[rules.latLon.lat] ?? '';
      const at = { lat: String(lat), lon: String(lon) };
      if (isNearOrigin(lat, lon)) {
        out.push(
          problem(
            'error',
            'point_near_origin',
            rules.latLon.lat,
            value,
            t('fieldRule.nearOrigin', at)
          )
        );
      }
      if (isNearPole(lat)) {
        out.push(
          problem(
            'error',
            'point_near_pole',
            rules.latLon.lat,
            value,
            t('fieldRule.nearPole', at)
          )
        );
      }
    }
  }

  if (rules.currency && has(rules.currency.amount)) {
    const amount = (row[rules.currency.amount] ?? '').trim();
    const code = (row[rules.currency.code] ?? '').trim();
    const digits = currencyDigits(code);
    if (DECIMAL.test(amount) && digits !== null) {
      const scale = decimalScale(amount);
      if (scale !== digits) {
        out.push(
          problem(
            'error',
            'invalid_currency_amount',
            rules.currency.amount,
            amount,
            t('fieldRule.currencyAmount', {
              field: rules.currency.amount,
              value: amount,
              currency: code,
              digits,
            })
          )
        );
      }
    }
  }
  return out;
}

/**
 * True when a stops.txt row's wheelchair_boarding is its own: a stop or
 * station without a parent. A child stop or entrance with an empty value
 * inherits its parent station's; nodes and boarding areas have no value.
 */
function ownsWheelchairBoarding(row: Row): boolean {
  const type = (row.location_type ?? '').trim();
  return (
    (row.parent_station ?? '').trim() === '' &&
    (type === '' || type === '0' || type === '1')
  );
}

/**
 * Empty optional fields worth filling (`SUGGESTED`), as
 * missing_suggested_field infos. A missing column counts as empty.
 *
 * @param file - File name, e.g. "trips.txt"
 * @param row - The row
 */
export function suggestedFieldProblems(file: string, row: Row): FieldProblem[] {
  const out: FieldProblem[] = [];
  for (const field of SUGGESTED[file] ?? []) {
    const raw = row[field];
    if ((raw ?? '').trim() !== '') {
      continue;
    }
    if (field === 'wheelchair_boarding' && !ownsWheelchairBoarding(row)) {
      continue;
    }
    out.push(
      problem(
        'info',
        'missing_suggested_field',
        field,
        raw ?? '',
        t('fieldRule.suggested', { field })
      )
    );
  }
  return out;
}

/**
 * Problems of a file's header: no header row at all, a required column
 * missing, or a column the spec does not define. Reported on the file, with
 * the column as the field.
 *
 * @param rules - The file's rules
 * @param columns - The file's columns
 */
export function headerProblems(
  rules: FileRules,
  columns: readonly string[]
): FieldProblem[] {
  if (columns.length === 0) {
    return [
      problem(
        'error',
        'empty_file',
        '',
        '',
        t('fieldRule.emptyFile', { file: rules.file })
      ),
    ];
  }
  const present = new Set(columns);
  const missing = rules.fields
    .filter((rule) => rule.requiredColumn && !present.has(rule.field))
    .map((rule) =>
      problem(
        'error',
        'missing_required_column',
        rule.field,
        '',
        t('fieldRule.requiredColumn', { file: rules.file, field: rule.field })
      )
    );
  const unknown = columns
    .filter((column) => column !== '' && !rules.known.has(column))
    .map((column) =>
      problem(
        'info',
        'unknown_column',
        column,
        '',
        t('fieldRule.unknownColumn', { file: rules.file, field: column })
      )
    );
  return [...missing, ...unknown];
}

/**
 * Tracks primary keys across a file's rows and names the repeats. A row
 * missing a required key field is left to the required-field check.
 */
export class KeyTracker {
  private seen = new Map<string, number>();

  constructor(private rules: FileRules) {}

  /**
   * The duplicate_key problem of a row, or null.
   *
   * @param row - The row
   * @param line - Its row number, for the message of a later repeat
   */
  check(row: Row, line: number): FieldProblem | null {
    const fields = this.rules.key;
    if (!fields) {
      return null;
    }
    const values = fields.map((f) => (row[f] ?? '').trim());
    if (
      fields.some((f, i) => values[i] === '' && this.rules.keyRequired.has(f))
    ) {
      return null;
    }
    const key = JSON.stringify(values);
    const first = this.seen.get(key);
    if (first === undefined) {
      this.seen.set(key, line);
      return null;
    }
    const field = fields[0];
    return problem(
      'error',
      'duplicate_key',
      field,
      row[field] ?? '',
      t('fieldRule.duplicateKey', {
        key: fields
          .map((f, i) => `${f}=${values[i]}`)
          .filter((_, i) => values[i] !== '' || fields.length === 1)
          .join(', '),
        line: first,
      })
    );
  }
}
