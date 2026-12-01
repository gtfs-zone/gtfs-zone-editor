/**
 * Field Component Utility
 *
 * Provides reusable functions for creating consistent form fields with DaisyUI styling,
 * tooltips, and Zod schema descriptions across the application.
 *
 * Uses proper DaisyUI fieldset structure as documented at:
 * https://daisyui.com/components/fieldset/
 */

import {
  fieldLabel,
  fieldLabelText,
  gtfsField,
} from 'gtfs-zone-web-common/gtfs/field';
import { getLocale } from 'gtfs-zone-web-common/i18n/index';
import type { FieldLabelOptions } from 'gtfs-zone-web-common/ui/field-label';
import {
  GTFS_ENTITY_ID_FIELDS,
  GTFS_FIELD_TYPES,
  GTFS_FIELD_SPECS,
} from '../types/gtfs';
import type { GTFSPresence } from 'gtfs-zone-web-common/gtfs/spec/types';
import type { z } from 'zod';
import {
  GTFSFieldType,
  getInputTypeForFieldType,
  getInputAttributesForFieldType,
  mapGTFSTypeString,
} from 'gtfs-zone-web-common/gtfs/spec/field-types';
import {
  getEnumOptions,
  isEnumField,
  type GTFSEnumOption,
} from '../types/gtfs-enums';
import { t } from '../i18n/messages';

export interface FieldConfig {
  /** Field name in the GTFS specification (e.g., 'stop_name', 'stop_lat') */
  field: string;
  /** Label shown for the field: its spec label, or a context label */
  label: string;
  /** Input type: text, number, select, textarea, email, url, tel, color, date, time */
  type:
    | 'text'
    | 'number'
    | 'select'
    | 'textarea'
    | 'email'
    | 'url'
    | 'tel'
    | 'color'
    | 'date'
    | 'time';
  /** Current value of the field */
  value?: string | number;
  /** Placeholder text for empty inputs */
  placeholder?: string;
  /** Additional HTML attributes for the input */
  attributes?: Record<string, string | number>;
  /** Options for select inputs */
  options?: Array<{ value: string | number; label: string }>;
  /** GTFS table name for fetching descriptions (e.g., 'stops.txt') */
  tableName?: string;
  /** Whether the field is required (hard Required only, drives HTML required attribute) */
  required?: boolean;
  /** Spec presence level for this field */
  presence?: GTFSPresence;
  /** When an enum field has an empty-equivalent value in spec, its implicit default */
  emptyEquivalentValue?: string | number;
  /** Custom CSS classes for the input element */
  inputClasses?: string;
  /** Whether the field is readonly (typically for primary keys) */
  readonly?: boolean;
  /** Record identifier used for patch tracking (e.g. agency_id value, or 'feed_info') */
  recordId?: string;
  /** GTFS field type for specialized handling */
  gtfsFieldType?: GTFSFieldType;
  /**
   * An open draft (`openDraft` in `inline-editable-field`) this field commits
   * into instead of the database.
   */
  draftId?: string;
}

/** The GTFS reference section for a file; empty when there is no file. */
export function getSpecUrl(tableName: string | undefined): string {
  if (!tableName) {
    return '';
  }
  return (
    'https://gtfs.org/documentation/schedule/reference/#' +
    tableName.replace('.', '')
  );
}

/**
 * The label for a field, linked to its reference section with the spec
 * definition as its tooltip. `config.label` replaces the field's own label (a
 * context label such as "Name" for a zone's `stop_name`). A non-spec column
 * shows its raw name with a "non-spec" badge and no link.
 *
 * The tooltip is portaled to `document.body` by `initFieldTooltipPortal`, so
 * it is not clipped by the scrollable ancestors these labels render inside.
 */
export function renderFieldLabelContent(
  config: FieldConfig,
  options?: FieldLabelOptions
): string {
  return fieldLabel(gtfsField(config.tableName ?? '', config.field), {
    label: config.label,
    presence: config.presence,
    short: options?.short,
  });
}

/**
 * Render a field's label: the spec-linked name and its presence badge.
 *
 * `inputId` is omitted for click-to-edit fields, which have no input to point
 * a `for` attribute at until one is opened.
 */
export function renderFieldLabel(
  config: FieldConfig,
  inputId?: string,
  options?: FieldLabelOptions
): string {
  const labelContent = renderFieldLabelContent(config, options);

  return `
    <label class="label"${inputId ? ` for="${inputId}"` : ''}>${labelContent}</label>
  `;
}

/**
 * Scan enum options for the "An empty value is equivalent to X" pattern in spec descriptions.
 * Returns the equivalent value (as number if parseable, else string), or undefined if absent.
 */
function findEmptyEquivalent(
  options: GTFSEnumOption[]
): string | number | undefined {
  const marker = 'An empty value is equivalent to ';
  for (const opt of options) {
    if (!opt.description) {
      continue;
    }
    const idx = opt.description.indexOf(marker);
    if (idx === -1) {
      continue;
    }
    const rest = opt.description.slice(idx + marker.length);
    // Take the first word and strip trailing period
    const token = rest.split(' ')[0].replace(/\.$/, '');
    const num = Number(token);
    return Number.isNaN(num) ? token : num;
  }
  return undefined;
}

/**
 * Generate field configurations from a Zod schema
 *
 * @param schema - Zod schema (e.g., StopsSchema, RoutesSchema)
 * @param data - Current data object
 * @param tableName - GTFS table name (e.g., 'stops.txt')
 * @returns Array of field configurations with primary keys marked as readonly
 *
 * @example
 * ```typescript
 * import { StopsSchema, GTFS_TABLES } from '../types/gtfs';
 * const configs = generateFieldConfigsFromSchema(
 *   StopsSchema,
 *   stop,
 *   GTFS_TABLES.STOPS
 * );
 * ```
 */
/**
 * Detect GTFS field type from tableName and field name using generated field type mappings
 */
function detectGTFSFieldType(
  tableName: string,
  fieldName: string,
  _innerSchema: z.ZodTypeAny
): GTFSFieldType | undefined {
  // Look up the field type from the generated GTFS_FIELD_TYPES mapping
  const tableTypes =
    GTFS_FIELD_TYPES[tableName as keyof typeof GTFS_FIELD_TYPES];
  if (!tableTypes) {
    return undefined;
  }

  const gtfsTypeString = tableTypes[fieldName as keyof typeof tableTypes];
  if (!gtfsTypeString) {
    return undefined;
  }

  // Map the GTFS type string to the GTFSFieldType enum
  return mapGTFSTypeString(gtfsTypeString);
}

export function generateFieldConfigsFromSchema(
  schema: z.ZodObject<z.ZodRawShape>,
  data: Record<string, string | number | undefined>,
  tableName: string
): FieldConfig[] {
  const configs: FieldConfig[] = [];
  const shape = schema.shape;

  // The entity ID field, read-only in forms
  const primaryKeyField =
    GTFS_ENTITY_ID_FIELDS[tableName as keyof typeof GTFS_ENTITY_ID_FIELDS];

  for (const [fieldName, fieldSchema] of Object.entries(shape)) {
    // Unwrap optional/nullable to get inner type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let innerSchema: any = fieldSchema;
    while (innerSchema._def?.innerType) {
      innerSchema = innerSchema._def.innerType;
    }

    // Determine field type and options
    const typeName = innerSchema._def?.typeName;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const isOptional = (fieldSchema as any).isOptional?.() ?? false;

    // Detect GTFS field type for specialized handling
    const gtfsFieldType = detectGTFSFieldType(
      tableName,
      fieldName,
      innerSchema
    );

    let fieldType:
      | 'text'
      | 'number'
      | 'select'
      | 'textarea'
      | 'email'
      | 'url'
      | 'tel'
      | 'color'
      | 'date'
      | 'time' = 'text';
    let options: Array<{ value: string | number; label: string }> | undefined;
    const attributes: Record<string, string | number> = {};

    // Check if this is an enum field first
    let emptyEquivalentValue: string | number | undefined;
    if (isEnumField(fieldName)) {
      fieldType = 'select';
      const enumOptions = getEnumOptions(fieldName);
      if (enumOptions) {
        emptyEquivalentValue = findEmptyEquivalent(enumOptions);
        options = enumOptions.map((opt) => ({
          value: opt.value,
          label: opt.value !== '' ? `${opt.value} - ${opt.label}` : opt.label,
        }));
      }
    }
    // Use GTFS field type metadata if available
    else if (gtfsFieldType) {
      const inputType = getInputTypeForFieldType(gtfsFieldType);
      const typeAttributes = getInputAttributesForFieldType(gtfsFieldType);

      // Map input types
      if (inputType === 'email') {
        fieldType = 'email';
      } else if (inputType === 'url') {
        fieldType = 'url';
      } else if (inputType === 'tel') {
        fieldType = 'tel';
      } else if (inputType === 'color') {
        fieldType = 'color';
      } else if (inputType === 'date') {
        fieldType = 'date';
      } else if (inputType === 'time') {
        fieldType = 'time';
      } else if (inputType === 'number') {
        fieldType = 'number';
      } else {
        fieldType = 'text';
      }

      // Merge type-specific attributes
      Object.assign(attributes, typeAttributes);
    }
    // Fallback to Zod schema type detection
    else if (typeName === 'ZodNumber') {
      fieldType = 'number';

      // Check for min/max constraints
      const checks = innerSchema._def?.checks || [];
      for (const check of checks) {
        if (check.kind === 'min') {
          attributes.min = check.value;
        }
        if (check.kind === 'max') {
          attributes.max = check.value;
        }
      }

      // Special handling for latitude/longitude
      if (fieldName.includes('_lat')) {
        attributes.step = '0.000001';
      } else if (fieldName.includes('_lon')) {
        attributes.step = '0.000001';
      }
    } else if (typeName === 'ZodEnum') {
      fieldType = 'select';
      const enumValues = innerSchema._def?.values || [];
      options = enumValues.map((v: string | number) => ({
        value: v,
        label: String(v),
      }));
    } else if (
      fieldName.includes('_desc') ||
      fieldName.includes('description')
    ) {
      fieldType = 'textarea';
      attributes.rows = '3';
    }

    // Check if this field is a primary key
    const isPrimaryKey = fieldName === primaryKeyField;

    const label = fieldLabelText(gtfsField(tableName, fieldName));

    // Look up field spec for presence metadata
    const fieldSpec = GTFS_FIELD_SPECS[tableName]?.[fieldName];

    configs.push({
      field: fieldName,
      label: label,
      type: fieldType,
      value: data[fieldName],
      placeholder: isOptional
        ? t('field.optionalPlaceholder', { label: inlineLabel(label) })
        : t('field.enterPlaceholder', { label: inlineLabel(label) }),
      tableName,
      required: fieldSpec ? fieldSpec.presence === 'Required' : !isOptional,
      presence: fieldSpec?.presence,
      emptyEquivalentValue,
      options,
      attributes: Object.keys(attributes).length > 0 ? attributes : undefined,
      readonly: isPrimaryKey,
      gtfsFieldType,
    });
  }

  // Sort configs: primary keys first, then required fields, then optional fields
  configs.sort((a, b) => {
    if (a.readonly !== b.readonly) {
      return a.readonly ? -1 : 1;
    }
    if (a.required === b.required) {
      return 0;
    }
    return a.required ? -1 : 1;
  });

  return configs;
}

/**
 * A label as it reads mid-sentence: first letter lowercased ("Stop name" to
 * "stop name"), except for an acronym ("URL") or in German, where nouns keep
 * their capital.
 */
function inlineLabel(label: string): string {
  if (
    getLocale() === 'de' ||
    label.charAt(1) !== label.charAt(1).toLowerCase()
  ) {
    return label;
  }
  return label.charAt(0).toLowerCase() + label.slice(1);
}
