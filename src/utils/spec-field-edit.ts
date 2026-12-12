/**
 * How a single GTFS field is edited, derived from its spec.
 *
 * Which editor a field gets, how its raw input becomes a stored value, how that
 * value is validated, and how it is displayed are all questions with one answer
 * per field, not one answer per screen. The spec-driven table and the entity
 * property pages both ask them, so they live here rather than in either.
 */

import { GTFS_FIELD_SPECS, GTFSSchemas } from '../types/gtfs';
import {
  GTFSFieldType,
  mapGTFSTypeString,
} from 'gtfs-zone-web-common/gtfs/spec/field-types';
import {
  currencyOptions,
  languageOptions,
  timezoneOptions,
} from './constrained-values';
import { getGTFSPrimaryKey } from 'gtfs-zone-web-common/gtfs/spec/primary-keys';
import { getEntityDisplay, renderOptionLabel } from './entity-display';
import { TimeFormatter } from './time-formatter';
import type { OptionPickerItem } from '../modules/option-picker-modal';
import type {
  GTFSEnumValue,
  GTFSFieldSpec,
} from 'gtfs-zone-web-common/gtfs/spec/types';
import { originLabel } from './spec-origin';
import type { EditorFeed } from '../feed/editor-feed';
import type { InlineMenuOption } from './inline-edit';
import type { z } from 'zod';
import { t } from '../i18n/messages';

export type SpecFieldKind =
  'text' | 'number' | 'enum' | 'foreign' | 'constrained';

/**
 * Field types whose values come from a standard's closed set, and where that
 * set comes from.
 *
 * These are not `enumValues` fields: the spec names the standard rather than
 * listing the values, so the options come from `Intl` instead of the reference
 * snapshot. The lists run to hundreds of entries, so they open the searchable
 * picker rather than an inline menu.
 */
const CONSTRAINED_OPTION_PROVIDERS: Partial<
  Record<GTFSFieldType, () => OptionPickerItem[]>
> = {
  [GTFSFieldType.LanguageCode]: languageOptions,
  [GTFSFieldType.Timezone]: timezoneOptions,
  [GTFSFieldType.CurrencyCode]: currencyOptions,
};

/** The picker options for a constrained field, or null if it is not one. */
export function constrainedOptions(
  spec: GTFSFieldSpec
): OptionPickerItem[] | null {
  const provider = CONSTRAINED_OPTION_PROVIDERS[mapGTFSTypeString(spec.type)];
  return provider ? provider() : null;
}

/** Field types whose values are stored as numbers, so Zod expects a number. */
const NUMERIC_FIELD_TYPES = new Set<GTFSFieldType>([
  GTFSFieldType.Integer,
  GTFSFieldType.NonNegativeInteger,
  GTFSFieldType.NonZeroInteger,
  GTFSFieldType.PositiveInteger,
  GTFSFieldType.Float,
  GTFSFieldType.NonNegativeFloat,
  GTFSFieldType.PositiveFloat,
  GTFSFieldType.Latitude,
  GTFSFieldType.Longitude,
]);

/** Read a table's store name (`stops`) from its file name (`stops.txt`). */
export function specStoreName(tableName: string): string {
  return tableName.replace(/\.txt$/, '');
}

function isNumericEnum(spec: GTFSFieldSpec): boolean {
  return (
    spec.enumValues !== undefined &&
    spec.enumValues.length > 0 &&
    spec.enumValues.every((v) => typeof v.value === 'number')
  );
}

function isNumericField(spec: GTFSFieldSpec): boolean {
  return (
    isNumericEnum(spec) || NUMERIC_FIELD_TYPES.has(mapGTFSTypeString(spec.type))
  );
}

/** Field types entered as a time of day, which accept fuzzy `H:M` input. */
const TIME_FIELD_TYPES = new Set<GTFSFieldType>([
  GTFSFieldType.Time,
  GTFSFieldType.LocalTime,
]);

function isTimeField(spec: GTFSFieldSpec): boolean {
  return TIME_FIELD_TYPES.has(mapGTFSTypeString(spec.type));
}

/** Which editor the field opens: a picker, a menu, or a live input. */
export function specFieldKind(spec: GTFSFieldSpec): SpecFieldKind {
  if (spec.foreignKey && spec.foreignKey.length > 0) {
    return 'foreign';
  }
  if (spec.enumValues && spec.enumValues.length > 0) {
    return 'enum';
  }
  const type = mapGTFSTypeString(spec.type);
  if (CONSTRAINED_OPTION_PROVIDERS[type]) {
    return 'constrained';
  }
  return NUMERIC_FIELD_TYPES.has(type) ? 'number' : 'text';
}

/** The marker an overlay value carries in a picker. */
function originMarker(origin: string | undefined): string | undefined {
  if (origin === undefined) {
    return undefined;
  }
  return originLabel(origin);
}

/** Enum values as inline menu rows, keeping their group and origin marker. */
export function enumMenuOptions(
  values: readonly GTFSEnumValue[]
): InlineMenuOption[] {
  return values.map((v) => ({
    value: String(v.value),
    label: `${v.value} - ${v.label}`,
    group: v.group,
    marker: originMarker(v.origin),
  }));
}

/** Parse a raw input into the type the spec (and Zod) expect. */
export function coerceFieldValue(
  spec: GTFSFieldSpec,
  raw: string
): { value: string | number } | { error: string } {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { value: '' };
  }
  if (isNumericField(spec)) {
    const num = Number(trimmed);
    if (Number.isNaN(num)) {
      return { error: t('value.mustBeNumber') };
    }
    return { value: num };
  }
  if (isTimeField(spec)) {
    return { value: TimeFormatter.castTimeToHHMMSS(trimmed) };
  }
  return { value: trimmed };
}

/**
 * Validate a committed value against the field's Zod schema.
 *
 * Returns an error message, or null when the value may be written. An empty
 * value is a clear, which is legal for anything the spec does not require.
 */
export function validateFieldValue(
  tableName: string,
  field: string,
  spec: GTFSFieldSpec,
  value: string | number
): string | null {
  if (value === '') {
    return spec.presence === 'Required' ? t('value.required') : null;
  }

  const schema = GTFSSchemas[tableName as keyof typeof GTFSSchemas] as
    z.ZodObject<z.ZodRawShape> | undefined;
  // Zod 4 erases the shape to `$ZodType`, which has no `safeParse`.
  const fieldSchema = schema?.shape[field] as z.ZodTypeAny | undefined;
  if (!fieldSchema) {
    return null;
  }

  const result = fieldSchema.safeParse(value);
  return result.success
    ? null
    : (result.error.issues[0]?.message ?? t('value.invalid'));
}

/**
 * Coerce and validate a raw input for `tableName.field` in one step.
 *
 * For editors that store the text they were given but must still reject what
 * the spec forbids. Returns the error message, or null when the value is fine.
 */
export function fieldInputError(
  tableName: string,
  field: string,
  raw: string
): string | null {
  const spec = GTFS_FIELD_SPECS[tableName]?.[field];
  if (!spec) {
    throw new Error(`[spec-field-edit] no spec for ${tableName} ${field}`);
  }
  const coerced = coerceFieldValue(spec, raw);
  if ('error' in coerced) {
    return coerced.error;
  }
  return validateFieldValue(tableName, field, spec, coerced.value);
}

/**
 * The message a raw file table edit to `file.field` is rejected with, or null.
 *
 * Only the edited column is checked, so a bad value elsewhere in the row does
 * not block it. Columns the spec does not define have no rules and pass.
 */
export function rawCellError(
  file: string,
  field: string,
  raw: string
): string | null {
  if (!GTFS_FIELD_SPECS[file]?.[field]) {
    return null;
  }
  const error = fieldInputError(file, field, raw);
  return error ? t('value.fieldError', { field, message: error }) : null;
}

/** Plain-text display for a value, before escaping. */
export function formatSpecValue(
  spec: GTFSFieldSpec,
  kind: SpecFieldKind,
  value: unknown,
  foreignLabels?: Map<string, string>
): string {
  const raw = value === undefined || value === null ? '' : String(value);
  if (raw === '') {
    return '';
  }
  if (kind === 'enum') {
    const option = spec.enumValues?.find((v) => String(v.value) === raw);
    return option ? `${option.value} - ${option.label}` : raw;
  }
  if (kind === 'foreign') {
    return foreignLabels?.get(raw) ?? raw;
  }
  return raw;
}

/** Whether `target.field` is the whole primary key of the table it names. */
function targetIsEntityKey(table: string, field: string): boolean {
  const pk = getGTFSPrimaryKey(table);
  return pk?.type === 'natural' && pk.fields[0] === field;
}

/**
 * Build the picker options for a foreign-ID field.
 *
 * A field may name more than one target table (`fare_leg_rules.network_id`
 * references `routes.network_id` or `networks.network_id`), in which case the
 * option sets are unioned rather than one target winning.
 */
export async function buildForeignKeyOptions(
  feed: EditorFeed,
  spec: GTFSFieldSpec
): Promise<OptionPickerItem[]> {
  const seen = new Map<string, OptionPickerItem>();
  for (const target of spec.foreignKey ?? []) {
    if (!target.file.endsWith('.txt')) {
      // locations.geojson has no table store to read from.
      continue;
    }
    const table = specStoreName(target.file);
    if (!feed.isMirrored(table)) {
      // Worker-only tables (trips, ...) can hold millions of rows: offer
      // their ids without labels.
      for (const key of await feed.distinct(table, target.field)) {
        if (!seen.has(key)) {
          seen.set(key, { value: key, primary: key, secondary: key });
        }
      }
      continue;
    }
    const isEntityKey = targetIsEntityKey(table, target.field);
    for (const row of feed.table(table)) {
      const value = row[target.field];
      if (value === undefined || value === null || value === '') {
        continue;
      }
      const key = String(value);
      if (seen.has(key)) {
        continue;
      }
      const label = isEntityKey
        ? renderOptionLabel(
            getEntityDisplay(table, row as Record<string, string>)
          )
        : key;
      seen.set(key, { value: key, primary: label, secondary: key });
    }
  }
  return [...seen.values()];
}

/**
 * Label only the given foreign-ID values, one row read per value.
 *
 * For a table's cells, which need labels for the ids they hold rather than the
 * whole target table the picker offers. Each value takes the label of the
 * first entity-key target holding it. A value no such target holds is left
 * out and shows raw.
 */
export async function buildForeignKeyLabels(
  feed: EditorFeed,
  spec: GTFSFieldSpec,
  values: Iterable<string>
): Promise<Map<string, string>> {
  const tables = (spec.foreignKey ?? [])
    .filter((target) => target.file.endsWith('.txt'))
    .map((target) => ({
      table: specStoreName(target.file),
      field: target.field,
    }))
    .filter((target) => targetIsEntityKey(target.table, target.field))
    .map((target) => target.table);
  const labels = new Map<string, string>();
  let pending = [...new Set(values)].filter((v) => v !== '');
  for (const table of tables) {
    if (pending.length === 0) {
      break;
    }
    const rows = await feed.byKeys(table, pending);
    const missing: string[] = [];
    pending.forEach((value, i) => {
      const row = rows[i];
      if (row) {
        labels.set(value, renderOptionLabel(getEntityDisplay(table, row)));
      } else {
        missing.push(value);
      }
    });
    pending = missing;
  }
  return labels;
}

/**
 * Resolve the display label for one foreign-ID value.
 *
 * A single-row lookup rather than `buildForeignKeyOptions`, because labelling
 * `stops.parent_station` must not cost a read of every stop in the feed. Falls
 * back to the value itself when the target is not keyed on the named field.
 */
export async function resolveForeignLabel(
  feed: EditorFeed,
  spec: GTFSFieldSpec,
  value: string
): Promise<string> {
  if (value === '') {
    return '';
  }
  for (const target of spec.foreignKey ?? []) {
    if (!target.file.endsWith('.txt')) {
      continue;
    }
    const table = specStoreName(target.file);
    if (!targetIsEntityKey(table, target.field)) {
      continue;
    }
    const [row] = await feed.byKeys(table, [value]);
    if (row) {
      return renderOptionLabel(getEntityDisplay(table, row));
    }
  }
  return value;
}
