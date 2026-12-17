/**
 * Spec-driven editable table.
 *
 * Renders any GTFS table straight from web-common's `gtfs/spec/`: columns, tooltips,
 * cell editors, validation and foreign-key pickers all come from the field
 * specs, so a new table is a few lines of configuration rather than a bespoke
 * renderer plus a bespoke add/edit modal.
 *
 * Editing follows the same contract as the timetable (see `utils/inline-edit`):
 * a display span is swapped for a live input, blur commits, Escape cancels,
 * and one editor is live at a time. Every mutation writes the database and
 * records a patch, so edits are undoable.
 *
 * Usage: build one config object per table instance, keep it, and re-assign
 * `config.rows` before each re-render. The delegated click handlers hold that
 * same object, so they always see the rows the user is looking at.
 */

import {
  showModal,
  renderTrashIcon,
  isOutsideTopModal,
} from 'gtfs-zone-web-common/ui/modal-utils';
import {
  showMultiOptionPickerModal,
  showOptionPickerModal,
  type OptionPickerItem,
} from './option-picker-modal';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import { formatIssueValue } from './feed-issues';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import {
  renderPickerTrigger,
  setPickerTriggerContent,
} from '../utils/picker-trigger';
import { openInlineEditor, openInlineMenu } from '../utils/inline-edit';
import {
  convertValueToGTFS,
  formatValueForDisplay,
} from '../utils/field-formatters';
import {
  GTFSFieldType,
  mapGTFSTypeString,
} from 'gtfs-zone-web-common/gtfs/spec/field-types';
import {
  getGTFSPrimaryKey,
  getNaturalKeyField,
} from 'gtfs-zone-web-common/gtfs/spec/primary-keys';
import { generateCompositeKeyFromRecord } from '../utils/gtfs-primary-keys';
import {
  clearRenameAfter,
  renderRenameTrigger,
  setRenameAfter,
} from '../utils/rename-action';
import type { EditorFeed } from '../feed/editor-feed';
import { deleteOp, insertOp, updateOp } from '../feed/patch-build';
import {
  generateFieldConfigsFromSchema,
  renderFieldLabelContent,
  type FieldConfig,
} from '../utils/field-component';
import { fieldLabel, gtfsField } from 'gtfs-zone-web-common/gtfs/field';
import {
  buildForeignKeyLabels,
  buildForeignKeyOptions,
  coerceFieldValue,
  formatSpecValue,
  constrainedOptions,
  enumMenuOptions,
  specFieldKind,
  specStoreName,
  validateFieldValue,
  type SpecFieldKind,
} from '../utils/spec-field-edit';
import {
  addExtensionColumn,
  extensionFieldSpec,
  extensionFields,
  hiddenOverlayFields,
  shownSpecFields,
  validateExtensionColumnName,
} from '../utils/extension-fields';
import { GTFSSchemas, GTFS_FIELD_SPECS } from '../types/gtfs';
import type { GTFSFieldSpec } from 'gtfs-zone-web-common/gtfs/spec/types';
import type { z } from 'zod';
import { t, tHtml } from '../i18n/messages';
import {
  diffEntries,
  entityDiff,
  fieldDiff,
  loadDiff,
  onPageDiffChanged,
  pageDiffOn,
  tableDiffCounts,
  type FieldDiff,
} from './page-diff';
import { diffDot, diffOldValueHtml } from '../utils/diff-field';
import {
  diffRowKey,
  ghostRows,
  matchDiffKeys,
  removedDiffKeys,
} from '../utils/diff-table';
import {
  absorbRemovedRows,
  listMemberDiffs,
  type MemberDiff,
} from '../utils/diff-members';
import type { DiffKind } from '../feed/feed-diff';

export interface EditableTableDeps {
  feed: EditorFeed;
}

export interface EditableTableColumnOverride {
  /** Column header text, replacing the spec-derived label. */
  label?: string;
  /** Cells render as plain text, with no editor. */
  readonly?: boolean;
  /** Plain-text cell display, replacing the spec-derived formatting. */
  format?: (value: unknown, row: Record<string, unknown>) => string;
  /**
   * Tailwind width class for the column, e.g. `min-w-64`. Applied to the header
   * and to every cell's display span; without one a column is only as wide as
   * its widest value, which reads as cramped for an ID people scan by.
   */
  widthClass?: string;
  /** Picker options, replacing the ones derived from the field's foreignKey. */
  options?: () => Promise<OptionPickerItem[]>;
  /**
   * Autocomplete values for a free-text column, for ID fields that are not
   * foreign keys but where existing values are usually what is wanted.
   */
  suggestions?: () => Promise<string[]>;
  /**
   * Collapse rows that differ only in this column into one row, listing every
   * distinct value here newline-separated. For composite keys whose repeated
   * member is the only thing that varies (a fare product sold on three media),
   * so the table shows one product rather than three near-identical rows.
   *
   * A list cell opens a multi-select, and committing it reconciles the rows
   * behind the collapsed row to the selection: adding a value inserts the rows
   * it implies, removing one deletes them. The rest of a collapsed row stays
   * editable, and an edit or a delete there applies to every row behind it.
   */
  list?: boolean;
}

/**
 * A column of values that live in a join table rather than on the row.
 *
 * Row grouping cannot produce these: an area's stops are `stop_areas` rows, not
 * a column of `areas`. The table renders and picks; the host owns the write, so
 * nothing here needs to know the join table's shape.
 */
export interface EditableTableJoinColumn {
  label: string;
  /**
   * The join table and the field this column edits, for the header tooltip.
   * The column is not a field of the rendered table, so the spec description
   * has to be looked up against the join table instead.
   */
  spec?: { tableName: string; field: string };
  /**
   * The row's members, already labelled for display. In diff mode `diff`
   * marks the ones added, and reference members gone from live come back
   * marked removed: shown struck, never part of the picked set.
   */
  values: (
    row: Record<string, unknown>
  ) => { value: string; label: string; diff?: MemberDiff }[];
  options: () => Promise<OptionPickerItem[]>;
  /** Persist the new membership. The host writes and re-renders. */
  apply: (row: Record<string, unknown>, values: string[]) => Promise<void>;
}

export interface EditableTableConfig {
  /** Distinguishes this table's cells from any other instance on the page. */
  instanceId: string;
  /** GTFS table name including extension, e.g. `fare_products.txt`. */
  tableName: string;
  /** Columns to show, in order. Defaults to every field, in spec order. */
  fields?: string[];
  /** Rows as last rendered. Re-assign before each re-render. */
  rows: Record<string, unknown>[];
  /** Row key, defaulting to the table's spec primary key. */
  primaryKey?: (row: Record<string, unknown>) => string;
  columnOverrides?: Record<string, EditableTableColumnOverride>;
  /**
   * Columns appended after the spec columns, for members named by a join table
   * (an area's stops) rather than stored on the row.
   */
  joinColumns?: EditableTableJoinColumn[];
  deps: EditableTableDeps;
  /** The table is the page's `.scroll-rows` region, under a pinned header. */
  scrollRows?: boolean;
  /**
   * Values every new row carries but no column shows, for a table rendering
   * rows that all share them (one service's removed dates). They are merged
   * into the record before it is keyed, validated and written, so `fields`
   * must leave them out.
   */
  fixedValues?: Record<string, unknown>;
  /**
   * Write the new row in place of the table's own insert. For a table showing
   * a filtered subset, where a key that collides with a row outside the subset
   * has to be reconciled rather than inserted. Returns an error message to
   * show on the cell, or null once it has written and recorded its patch.
   */
  insertRow?: (record: Record<string, unknown>) => Promise<string | null>;
  /**
   * Shown in place of the rows when the table is empty. Trusted markup: it is
   * either literal copy or a rendered spec description, never user input.
   */
  emptyMessage?: string;
  /** Omit the trailing blank row, for a table whose rows are added elsewhere. */
  hideNewRow?: boolean;
  /**
   * Cross-field check on the whole record, run once the row is complete and
   * just before it is written. Per-field validation comes from the spec; this
   * is for the conditional rules that span fields, such as a timeframe needing
   * both of its times or neither. Returns an error message, or null to allow.
   */
  validateRow?: (row: Record<string, unknown>) => string | null;
  /**
   * Post-write hooks. The write and its patch have already landed by the time
   * these run; they exist so the host can re-render and refresh row counts.
   */
  onInsert?: (key: string, record: Record<string, unknown>) => void;
  onUpdate?: (key: string, record: Record<string, unknown>) => void;
  onDelete?: (key: string) => void;
  /**
   * A list or join column changed which rows exist. Cell displays are patched
   * in place elsewhere, but this cannot be: the host has to re-render.
   */
  onRowsChanged?: () => void;
  /**
   * The pointer entered or left a row, for hosts that light the row's subject
   * elsewhere (the stop page's transfers light their counterpart on the map).
   * Null when the pointer leaves.
   */
  onRowHover?: (row: Record<string, unknown> | null) => void;
  /**
   * In diff mode, which removed reference rows a table showing a slice lists
   * (a stop's transfers). Rows not carrying every `fixedValues` entry are
   * left out without one.
   */
  diffRemovedFilter?: (refRow: Record<string, string>) => boolean;
}

interface EditableTableInstance {
  config: EditableTableConfig;
  /** Values typed into the trailing blank row, not yet written. */
  pending: Record<string, string>;
}

const instances = new Map<string, EditableTableInstance>();
let listenerInstalled = false;
/** The row the pointer is currently over, so a re-entry does not re-fire. */
let hoveredRowElement: HTMLElement | null = null;

// ─── Spec lookups ─────────────────────────────────────────────────────────────

function fieldSpecs(tableName: string): Record<string, GTFSFieldSpec> {
  const specs = GTFS_FIELD_SPECS[tableName];
  if (!specs) {
    throw new Error(`[EditableTable] no spec for table ${tableName}`);
  }
  return specs;
}

/**
 * The columns to render: the spec's fields that show for these rows, then any
 * non-spec columns the rows actually carry. An explicit `fields` list is taken
 * as given.
 */
function columnFields(config: EditableTableConfig): string[] {
  if (config.fields) {
    return config.fields;
  }
  return [
    ...shownSpecFields(config.tableName, config.rows),
    ...extensionFields(config.tableName, config.rows),
  ];
}

/** A field's spec, or the synthetic text spec an extension column gets. */
function specFor(tableName: string, field: string): GTFSFieldSpec {
  return fieldSpecs(tableName)[field] ?? extensionFieldSpec(field);
}

function rowKey(
  config: EditableTableConfig,
  row: Record<string, unknown>
): string {
  if (config.primaryKey) {
    return config.primaryKey(row);
  }
  return generateCompositeKeyFromRecord(specStoreName(config.tableName), row);
}

/**
 * Whether editing this field re-keys the row.
 *
 * `all_fields` tables key on their whole content, so every field re-keys.
 */
function isKeyField(tableName: string, field: string): boolean {
  const pk = getGTFSPrimaryKey(specStoreName(tableName));
  if (!pk) {
    return false;
  }
  return pk.type === 'all_fields' || pk.fields.includes(field);
}

// ─── Row grouping ─────────────────────────────────────────────────────────────

/**
 * One visual row: a single record, or several that a list column collapsed.
 *
 * Groups are recomputed from `config.rows` wherever they are needed rather
 * than being cached, so they always describe the rows the user is looking at.
 */
interface RowGroup {
  /** Key of the first row, standing in for the group in the DOM. */
  key: string;
  keys: string[];
  rows: Record<string, unknown>[];
}

function listFields(config: EditableTableConfig): string[] {
  return columnFields(config).filter(
    (field) => config.columnOverrides?.[field]?.list
  );
}

/** Every combination of one value from each set, in set order. */
function combinations(sets: string[][]): string[][] {
  return sets.reduce<string[][]>(
    (acc, values) => acc.flatMap((prefix) => values.map((v) => [...prefix, v])),
    [[]]
  );
}

/**
 * Split rows that share their non-list columns into blocks whose list values
 * form a complete set of combinations.
 *
 * With one list column that is always the whole set of rows. With two or more,
 * a block only collapses when every pairing of its listed values is actually
 * present, so a reader can take any value from one list column together with
 * any value from another and know that row exists. Rows that do not complete a
 * combination stay in a block of their own.
 */
function crossProductBlocks(
  rows: Record<string, unknown>[],
  lists: string[]
): Record<string, unknown>[][] {
  if (lists.length < 2) {
    return [rows];
  }

  // Keyed by list values only: rows the rendered columns cannot tell apart
  // share an entry, and stay together in whichever block that entry lands in.
  const comboKey = (values: string[]) => JSON.stringify(values);
  const remaining = new Map<string, Record<string, unknown>[]>();
  for (const row of rows) {
    const key = comboKey(lists.map((field) => String(row[field] ?? '')));
    const existing = remaining.get(key);
    if (existing) {
      existing.push(row);
      continue;
    }
    remaining.set(key, [row]);
  }

  const blocks: Record<string, unknown>[][] = [];
  while (remaining.size > 0) {
    const seed = remaining.keys().next().value as string;
    const sets = (JSON.parse(seed) as string[]).map((value) => [value]);
    // Grow one value at a time, keeping every combination present.
    let grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < lists.length; i++) {
        const candidates = new Set<string>();
        for (const key of remaining.keys()) {
          const values = JSON.parse(key) as string[];
          if (!sets[i].includes(values[i])) {
            candidates.add(values[i]);
          }
        }
        for (const candidate of candidates) {
          const trial = sets.map((set, j) => (j === i ? [candidate] : set));
          if (combinations(trial).every((c) => remaining.has(comboKey(c)))) {
            sets[i].push(candidate);
            grew = true;
          }
        }
      }
    }
    const keys = combinations(sets).map(comboKey);
    blocks.push(keys.flatMap((key) => remaining.get(key)!));
    for (const key of keys) {
      remaining.delete(key);
    }
  }
  return blocks;
}

/**
 * Collapse rows that are identical across every non-list column.
 *
 * With no list columns each row is its own group, which renders exactly as the
 * plain one-row-per-record table it was before.
 */
function groupRows(config: EditableTableConfig): RowGroup[] {
  const lists = listFields(config);
  if (lists.length === 0) {
    return config.rows.map((row) => ({
      key: rowKey(config, row),
      keys: [rowKey(config, row)],
      rows: [row],
    }));
  }

  const listSet = new Set(lists);
  const shared = columnFields(config).filter((field) => !listSet.has(field));
  const candidates: Record<string, unknown>[][] = [];
  const byValues = new Map<string, Record<string, unknown>[]>();
  for (const row of config.rows) {
    const groupKey = JSON.stringify(shared.map((field) => row[field] ?? ''));
    const existing = byValues.get(groupKey);
    if (existing) {
      existing.push(row);
      continue;
    }
    const candidate = [row];
    byValues.set(groupKey, candidate);
    candidates.push(candidate);
  }

  return candidates.flatMap((candidate) =>
    crossProductBlocks(candidate, lists).map((rows) => ({
      key: rowKey(config, rows[0]),
      keys: rows.map((row) => rowKey(config, row)),
      rows,
    }))
  );
}

/** The group a cell or delete button's key belongs to. */
function findGroup(
  config: EditableTableConfig,
  key: string
): RowGroup | undefined {
  return groupRows(config).find((group) => group.keys.includes(key));
}

// ─── Foreign key options ──────────────────────────────────────────────────────

/** The field's picker options, or the column's override where one is given. */
async function foreignOptions(
  config: EditableTableConfig,
  field: string,
  spec: GTFSFieldSpec
): Promise<OptionPickerItem[]> {
  const override = config.columnOverrides?.[field]?.options;
  if (override) {
    return override();
  }
  return buildForeignKeyOptions(config.deps.feed, spec);
}

// ─── Rendering ────────────────────────────────────────────────────────────────

/**
 * Prefetch the id -> label map for every foreign-ID column, so cells can show
 * "Adult (adult)" instead of a bare id.
 *
 * Only the ids the rows hold are labelled. Columns naming the same targets
 * (`from_stop_id` and `to_stop_id`) share one map, so each id is read once.
 */
async function foreignLabelMaps(
  config: EditableTableConfig,
  fields: string[],
  extraRows: Record<string, unknown>[]
): Promise<Map<string, Map<string, string>>> {
  const specs = fieldSpecs(config.tableName);
  const maps = new Map<string, Map<string, string>>();
  const byTargets = new Map<
    string,
    { spec: GTFSFieldSpec; fields: string[]; values: Set<string> }
  >();
  for (const field of fields) {
    const spec = specs[field];
    if (!spec || specFieldKind(spec) !== 'foreign') {
      continue;
    }
    const override = config.columnOverrides?.[field];
    if (override?.format) {
      continue;
    }
    if (override?.options) {
      const options = await override.options();
      maps.set(field, new Map(options.map((o) => [o.value, o.primary])));
      continue;
    }
    const targetsKey = JSON.stringify(spec.foreignKey ?? []);
    let entry = byTargets.get(targetsKey);
    if (!entry) {
      entry = { spec, fields: [], values: new Set() };
      byTargets.set(targetsKey, entry);
    }
    entry.fields.push(field);
    for (const row of [...config.rows, ...extraRows]) {
      const value = row[field];
      if (value !== undefined && value !== null && value !== '') {
        entry.values.add(String(value));
      }
    }
  }
  for (const { spec, fields, values } of byTargets.values()) {
    const labels = await buildForeignKeyLabels(config.deps.feed, spec, values);
    for (const field of fields) {
      maps.set(field, labels);
    }
  }
  return maps;
}

/** A cell's display text: the column's own formatter, or the spec's. */
function cellText(
  config: EditableTableConfig,
  field: string,
  spec: GTFSFieldSpec,
  row: Record<string, unknown>,
  foreignLabels: Map<string, string> | undefined
): string {
  const override = config.columnOverrides?.[field];
  return override?.format
    ? override.format(row[field], row)
    : formatSpecValue(spec, specFieldKind(spec), row[field], foreignLabels);
}

/** Labels shown in a list cell before it stops and counts the rest. */
const LIST_CELL_MAX = 8;

/**
 * A list of values, one per line, capped so a long list cannot take the row
 * over. The full set is always in the picker the cell opens. Members the diff
 * marks are never capped away, so an added or removed one always shows.
 */
function renderListValues(
  members: { label: string; diff?: MemberDiff }[]
): string {
  if (members.length === 0) {
    return '-';
  }
  let plain = 0;
  const lines: string[] = [];
  for (const { label, diff } of members) {
    if (diff === 'added') {
      lines.push(`${diffDot('added', false)} ${escapeHtml(label)}`);
    } else if (diff === 'removed') {
      lines.push(
        `${diffDot('removed', false)} <span class="line-through opacity-60">${escapeHtml(label)}</span>`
      );
    } else if (plain++ < LIST_CELL_MAX) {
      lines.push(escapeHtml(label));
    }
  }
  const hidden = plain - LIST_CELL_MAX;
  if (hidden > 0) {
    lines.push(escapeHtml(`+${hidden} more`));
  }
  return lines.join('\n');
}

/** The distinct raw values of a list column across a group, in row order. */
function listValues(group: RowGroup, field: string): string[] {
  const seen = new Set<string>();
  for (const row of group.rows) {
    seen.add(
      row[field] === undefined || row[field] === null ? '' : String(row[field])
    );
  }
  return [...seen];
}

/** What a group's list cells show in diff mode. */
interface ListCellDiff {
  /** The diff state of each of the group's rows; null when it is unchanged. */
  kindOf: (row: Record<string, unknown>) => DiffKind | null;
  /**
   * Reference rows whose list values the cell compares against: removed rows
   * the group took in, and the reference side of its changed rows.
   */
  references: Record<string, string>[];
}

/**
 * A list column's cell: every distinct value in the group, one per line.
 *
 * Not truncated the way a single-value cell is: a clipped list would hide
 * values with no sign that it had. Clicking it opens a multi-select over the
 * column's options.
 */
function renderListCell(
  config: EditableTableConfig,
  field: string,
  spec: GTFSFieldSpec,
  group: RowGroup,
  foreignLabels: Map<string, string> | undefined,
  diff: ListCellDiff | null
): string {
  const raw = (row: Record<string, unknown>): string =>
    row[field] === undefined || row[field] === null ? '' : String(row[field]);
  const members = listMemberDiffs(
    group.rows.map((row) => ({
      value: raw(row),
      kind: diff ? diff.kindOf(row) : null,
    })),
    diff ? diff.references.map(raw) : []
  );
  const seen = new Set<string>();
  const labelled: { label: string; diff: MemberDiff }[] = [];
  for (const member of members) {
    const row = group.rows.find((r) => raw(r) === member.value) ?? {
      ...group.rows[0],
      [field]: member.value,
    };
    const text = cellText(config, field, spec, row, foreignLabels);
    if (text === '' || seen.has(text)) {
      continue;
    }
    seen.add(text);
    labelled.push({ label: text, diff: member.diff });
  }
  return `<td class="align-middle p-1">
    ${renderPickerTrigger({
      content: `<span class="whitespace-pre-line">${renderListValues(labelled)}</span>`,
      className: 'editable-cell min-w-8 items-start',
      truncate: false,
      attrs: `
      tabindex="0"
      data-et="${escapeHtml(config.instanceId)}"
      data-key="${escapeHtml(group.key)}"
      data-field="${escapeHtml(field)}"
      data-kind="${specFieldKind(spec)}"
      data-list="1"
      data-values="${escapeHtml(JSON.stringify(listValues(group, field)))}"`,
    })}
  </td>`;
}

/**
 * A join column's cell: the row's members, picked from the join's options.
 * A row added since the reference marks none of its members added.
 */
function renderJoinCell(
  config: EditableTableConfig,
  column: EditableTableJoinColumn,
  index: number,
  row: Record<string, unknown>,
  key: string,
  rowAdded: boolean
): string {
  const members = column
    .values(row)
    .map((m) => (rowAdded && m.diff === 'added' ? { ...m, diff: null } : m));
  const picked = members.filter((m) => m.diff !== 'removed');
  return `<td class="align-middle p-1">
    ${renderPickerTrigger({
      content: `<span class="whitespace-pre-line">${renderListValues(members)}</span>`,
      className: 'editable-cell min-w-8 items-start',
      truncate: false,
      attrs: `
      tabindex="0"
      data-et="${escapeHtml(config.instanceId)}"
      data-key="${escapeHtml(key)}"
      data-join="${index}"
      data-values="${escapeHtml(JSON.stringify(picked.map((m) => m.value)))}"`,
    })}
  </td>`;
}

// ─── Diff ─────────────────────────────────────────────────────────────────────

/** The diff a table shows in diff mode: its rows' entries and removed rows. */
interface TableDiff {
  store: string;
  /** Entry key of each row that differs. */
  keys: Map<Record<string, unknown>, string>;
  /** Reference rows of removed entries, shown struck after the live rows. */
  ghosts: Record<string, string>[];
  addedColumns: string[];
  removedColumns: string[];
}

async function loadTableDiff(
  config: EditableTableConfig
): Promise<TableDiff | null> {
  if (!pageDiffOn()) {
    return null;
  }
  const store = specStoreName(config.tableName);
  const counts = tableDiffCounts(store);
  const entries = await diffEntries(store);
  if (!counts || !entries) {
    return null;
  }
  const matched = matchDiffKeys(
    config.rows.map((row) => diffRowKey(store, row)),
    entries
  );
  const keys = new Map<Record<string, unknown>, string>();
  config.rows.forEach((row, i) => {
    const key = matched[i];
    if (key !== null) {
      keys.set(row, key);
    }
  });
  const removed = removedDiffKeys(entries);
  await loadDiff(store, [...keys.values(), ...removed]);
  const ghosts = ghostRows(
    removed.flatMap((key) => {
      const entity = entityDiff(store, key);
      return entity && 'reference' in entity ? [entity] : [];
    }),
    config.diffRemovedFilter,
    config.fixedValues
  );
  return {
    store,
    keys,
    ghosts,
    addedColumns: counts.addedColumns,
    removedColumns: counts.removedColumns,
  };
}

/** Reference rows the diff shows, so their foreign ids get labels too. */
function diffReferenceRows(diff: TableDiff | null): Record<string, string>[] {
  if (!diff) {
    return [];
  }
  const refs = [...diff.keys.values()].flatMap((key) => {
    const entity = entityDiff(diff.store, key);
    return entity && 'reference' in entity && entity.reference
      ? [entity.reference]
      : [];
  });
  return [...refs, ...diff.ghosts];
}

/** What a cell adds in diff mode: the row's dot and the field's old value. */
interface CellDiff {
  dot: string;
  old: string;
}

function cellDiff(
  config: EditableTableConfig,
  field: string,
  spec: GTFSFieldSpec,
  row: Record<string, unknown>,
  diff: FieldDiff | null,
  foreignLabels: Map<string, string> | undefined,
  dot: string
): CellDiff | null {
  let old = '';
  if (diff && diff.old !== null) {
    if (diff.renamed) {
      old = diffOldValueHtml(diff.old, { prefix: t('diff.fieldRenamedFrom') });
    } else if (diff.formatting) {
      const raw =
        row[field] === undefined || row[field] === null
          ? ''
          : String(row[field]);
      old = diffOldValueHtml(diff.old, { now: raw });
    } else {
      old = diffOldValueHtml(
        cellText(
          config,
          field,
          spec,
          { ...row, [field]: diff.old },
          foreignLabels
        )
      );
    }
  }
  return dot || old ? { dot, old } : null;
}

function diffTd(tdClass: string, inner: string, diff: CellDiff | null): string {
  if (!diff) {
    return `<td class="${tdClass}">${inner}</td>`;
  }
  const body = diff.dot
    ? `<div class="flex items-center gap-1">${diff.dot}${inner}</div>`
    : inner;
  return `<td class="${tdClass}">${body}${diff.old}</td>`;
}

/** A removed reference row: struck, read-only, after the live rows. */
function renderGhostRow(
  config: EditableTableConfig,
  fields: string[],
  ref: Record<string, string>,
  labels: Map<string, Map<string, string>>
): string {
  const cells = fields
    .map((field, i) => {
      const text = cellText(
        config,
        field,
        specFor(config.tableName, field),
        ref,
        labels.get(field)
      );
      const width = config.columnOverrides?.[field]?.widthClass ?? '';
      const span = `<span class="inline-block min-w-8 max-w-full truncate px-1 line-through opacity-60 ${width}">${escapeHtml(text) || '-'}</span>`;
      return diffTd(
        'align-middle p-1',
        span,
        i === 0 ? { dot: diffDot('removed', false), old: '' } : null
      );
    })
    .join('');
  const joinCells = (config.joinColumns ?? []).map(() => '<td></td>').join('');
  return `<tr data-diff-removed>${cells}${joinCells}<td></td></tr>`;
}

function renderCell(
  config: EditableTableConfig,
  field: string,
  spec: GTFSFieldSpec,
  row: Record<string, unknown>,
  key: string,
  foreignLabels: Map<string, string> | undefined,
  diff: CellDiff | null
): string {
  const override = config.columnOverrides?.[field];
  const kind = specFieldKind(spec);
  const raw =
    row[field] === undefined || row[field] === null ? '' : String(row[field]);
  const text = cellText(config, field, spec, row, foreignLabels);

  // A natural primary key re-keys every row referencing it, so it opens the
  // impact modal instead of an inline editor. The trigger carries no
  // `.editable-cell` class, so `openCellEditor` never sees it.
  const store = specStoreName(config.tableName);
  // A single-agency feed may leave agency_id blank; setting one is a rename
  if (
    (raw !== '' || store === 'agency') &&
    getNaturalKeyField(store) === field
  ) {
    return diffTd(
      'align-middle p-1',
      renderRenameTrigger(
        store,
        raw,
        `min-w-8 max-w-full cursor-pointer rounded px-1 hover:bg-base-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${override?.widthClass ?? ''}`,
        config.instanceId
      ),
      diff
    );
  }

  if (override?.readonly) {
    return diffTd(
      `align-middle ${override.widthClass ?? ''}`,
      escapeHtml(text) || '-',
      diff
    );
  }

  const attrs = `
      tabindex="0"
      data-et="${escapeHtml(config.instanceId)}"
      data-key="${escapeHtml(key)}"
      data-field="${escapeHtml(field)}"
      data-kind="${kind}"
      data-value="${escapeHtml(raw)}"`;
  const content = escapeHtml(text) || '-';

  // A foreign ID and a standards code open the searchable modal; an enum drops
  // an inline menu and everything else swaps for an input, so only the modal
  // kinds wear the chevron. An empty foreign cell renders plain: a large
  // table has thousands of them, and the chevron SVG is most of their cost.
  const span =
    (kind === 'foreign' && raw !== '') || kind === 'constrained'
      ? renderPickerTrigger({
          content,
          className: `editable-cell min-w-8 ${override?.widthClass ?? ''}`,
          attrs,
        })
      : `<span class="editable-cell inline-block min-w-8 max-w-full truncate cursor-pointer rounded px-1 hover:bg-base-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${override?.widthClass ?? ''}" ${attrs}>${content}</span>`;

  return diffTd('align-middle p-1', span, diff);
}

/**
 * Render the table's HTML.
 *
 * Async because foreign-ID columns are shown by label, which means reading the
 * referenced tables.
 */
export async function renderEditableTable(
  config: EditableTableConfig
): Promise<string> {
  const started = performance.now();
  const specs = fieldSpecs(config.tableName);
  const diff = await loadTableDiff(config);
  // A column only the reference has values in still shows, so its removed
  // values have somewhere to be; a host pinning its columns decided otherwise.
  const fields = columnFields(config);
  if (diff && !config.fields) {
    fields.push(...diff.removedColumns.filter((f) => !fields.includes(f)));
  }
  const labels = await foreignLabelMaps(
    config,
    fields,
    diffReferenceRows(diff)
  );
  const headerDot = (field: string): string => {
    if (diff?.addedColumns.includes(field)) {
      return ` ${diffDot('columnAdded', false)}`;
    }
    if (diff?.removedColumns.includes(field)) {
      return ` ${diffDot('columnRemoved', false)}`;
    }
    return '';
  };

  const schema = GTFSSchemas[
    config.tableName as keyof typeof GTFSSchemas
  ] as z.ZodObject<z.ZodRawShape>;
  const configsByField = new Map<string, FieldConfig>(
    generateFieldConfigsFromSchema(schema, {}, config.tableName).map((c) => [
      c.field,
      c,
    ])
  );

  const headerHtml = fields
    .map((field) => {
      const override = config.columnOverrides?.[field];
      const fieldConfig = configsByField.get(field);
      const widthClass = override?.widthClass ?? '';
      // A non-spec column keeps its raw name and a "non-spec" badge.
      if (!specs[field]) {
        return `<th class="align-bottom ${widthClass}">${fieldLabel(
          gtfsField(config.tableName, field)
        )}${headerDot(field)}</th>`;
      }
      if (!fieldConfig) {
        return `<th class="${widthClass}"><span class="field-label font-normal">${escapeHtml(override?.label ?? field)}</span>${headerDot(field)}</th>`;
      }
      return `<th class="align-bottom ${widthClass}">${renderFieldLabelContent(
        override?.label
          ? { ...fieldConfig, label: override.label }
          : fieldConfig,
        { short: true }
      )}${headerDot(field)}</th>`;
    })
    .join('');

  const joinColumns = config.joinColumns ?? [];
  const joinHeaderHtml = joinColumns
    .map(
      (column) =>
        `<th class="align-bottom">${
          column.spec
            ? fieldLabel(gtfsField(column.spec.tableName, column.spec.field), {
                label: column.label,
              })
            : `<span class="field-label font-normal">${escapeHtml(column.label)}</span>`
        }</th>`
    )
    .join('');

  const groups = groupRows(config);
  // A removed row whose group is still live shows as struck list members, not
  // as a ghost row of its own.
  const lists = listFields(config);
  const { absorbed, ghosts } =
    diff && lists.length > 0
      ? absorbRemovedRows(
          groups.map((g) => g.rows),
          diff.ghosts,
          columnFields(config).filter((f) => !lists.includes(f))
        )
      : { absorbed: [], ghosts: diff?.ghosts ?? [] };
  const entityOf = (r: Record<string, unknown>) => {
    const k = diff?.keys.get(r);
    return diff && k ? entityDiff(diff.store, k) : null;
  };
  const bodyHtml = groups
    .map((group, groupIndex) => {
      const { key } = group;
      const row = group.rows[0];
      const diffKey = diff
        ? (group.rows.map((r) => diff.keys.get(r)).find((k) => k) ?? null)
        : null;
      const entity = diff && diffKey ? entityDiff(diff.store, diffKey) : null;
      const groupEntities = group.rows.map(entityOf);
      const listDiff: ListCellDiff | null = diff
        ? {
            kindOf: (r) => entityOf(r)?.kind ?? null,
            references: [
              ...(absorbed[groupIndex] ?? []),
              ...groupEntities.flatMap((e) =>
                e?.kind === 'changed' && 'reference' in e && e.reference
                  ? [e.reference]
                  : []
              ),
            ],
          }
        : null;
      const groupAdded = groupEntities.every((e) => e?.kind === 'added');
      let rowDot = '';
      if (groupAdded) {
        rowDot = diffDot('added', false);
      } else if ((absorbed[groupIndex] ?? []).length > 0) {
        rowDot = diffDot('changed', false);
      } else if (entity) {
        rowDot = diffDot(
          groupEntities.some((e) => e?.kind === 'added')
            ? 'changed'
            : entity.kind,
          groupEntities.every((e) => !e || e.formatting)
        );
      }
      const cells = fields
        .map((field) => {
          const spec = specFor(config.tableName, field);
          if (config.columnOverrides?.[field]?.list) {
            return renderListCell(
              config,
              field,
              spec,
              group,
              labels.get(field),
              listDiff
            );
          }
          const cell = cellDiff(
            config,
            field,
            spec,
            row,
            diff && diffKey ? fieldDiff(diff.store, diffKey, field) : null,
            labels.get(field),
            rowDot
          );
          rowDot = '';
          return renderCell(
            config,
            field,
            spec,
            row,
            key,
            labels.get(field),
            cell
          );
        })
        .join('');
      const joinCells = joinColumns
        .map((column, i) =>
          renderJoinCell(config, column, i, row, key, groupAdded)
        )
        .join('');
      const deleteTitle =
        group.rows.length > 1
          ? t('table.deleteRows', { count: group.rows.length })
          : t('table.deleteRow');
      return `<tr data-et-row="${escapeHtml(key)}" data-et="${escapeHtml(config.instanceId)}">${cells}${joinCells}<td class="align-middle w-8">
        <button class="editable-table-delete btn btn-xs btn-ghost text-error" data-et="${escapeHtml(config.instanceId)}" data-key="${escapeHtml(key)}" title="${escapeHtml(deleteTitle)}">${renderTrashIcon('h-3.5 w-3.5')}</button>
      </td></tr>`;
    })
    .join('');
  const ghostHtml = ghosts
    .map((ref) => renderGhostRow(config, fields, ref, labels))
    .join('');

  const emptyHtml =
    config.rows.length === 0 && config.emptyMessage
      ? `<tr><td colspan="${fields.length + joinColumns.length + 1}" class="text-base-content/60 py-4">${config.emptyMessage}</td></tr>`
      : '';

  // The trailing blank row is how rows are added: typing into any of its cells
  // starts a record, and it is written as soon as every required field is set.
  // Each empty cell shows its field name as a placeholder; `data-value` stays
  // empty, so the placeholder never reaches the record.
  const newRowCells = fields
    .map((field) => {
      const spec = specFor(config.tableName, field);
      const kind = specFieldKind(spec);
      const required = spec.presence === 'Required';
      const attrs = `
            tabindex="0"
            data-et="${escapeHtml(config.instanceId)}"
            data-key=""
            data-field="${escapeHtml(field)}"
            data-kind="${kind}"
            data-value=""${required ? '\n            data-required="1"' : ''}`;
      const placeholderClass = newRowPlaceholderClass(required);
      const span =
        kind === 'foreign'
          ? renderPickerTrigger({
              content: escapeHtml(field),
              className: `editable-cell min-w-8 ${placeholderClass}`,
              attrs,
            })
          : `<span class="editable-cell inline-block min-w-8 max-w-full truncate cursor-pointer rounded px-1 ${placeholderClass} hover:bg-base-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" ${attrs}>${escapeHtml(field)}</span>`;
      return `<td class="align-middle p-1">${span}</td>`;
    })
    .join('');
  const newRowStart = `<button class="editable-table-new-row-start btn btn-xs btn-primary whitespace-nowrap" data-et="${escapeHtml(config.instanceId)}">${t('table.new')}</button>`;

  // A host that pins its columns has decided what the table shows, so a new
  // column would be created and then not rendered.
  const addFieldHtml = config.fields
    ? ''
    : `<button class="editable-table-add-field btn btn-xs btn-ghost font-normal whitespace-nowrap" data-et="${escapeHtml(config.instanceId)}" title="${t('table.addFieldTip', { table: escapeHtml(config.tableName) })}">${t('table.addFieldBtn')}</button>`;

  const newRowHtml = config.hideNewRow
    ? ''
    : `<tr class="editable-table-new-row bg-base-200/50 border-t border-dashed border-base-content/20">${newRowCells}${joinColumns.map(() => '<td></td>').join('')}<td class="align-middle">${newRowStart}</td></tr>`;

  console.log(
    `[EditableTable] render ${config.instanceId}: ${config.rows.length} rows in ${Math.round(performance.now() - started)} ms`
  );

  return `
    <div class="${config.scrollRows ? 'scroll-rows' : 'overflow-x-auto'}" data-diff-slot data-et-table="${escapeHtml(config.instanceId)}">
      <table class="table table-xs table-pin-rows">
        <thead><tr>${headerHtml}${joinHeaderHtml}<th class="align-bottom text-right">${addFieldHtml}</th></tr></thead>
        <tbody>${emptyHtml}${bodyHtml}${ghostHtml}${newRowHtml}</tbody>
      </table>
    </div>
  `;
}

// ─── Editing ──────────────────────────────────────────────────────────────────

/**
 * Register a table's config and make sure the delegated listeners exist.
 *
 * The listeners are bound to `document` once for all instances: the containers
 * these tables live in have their `innerHTML` replaced wholesale on every
 * refresh, which would silently drop a container-bound listener.
 */
export function installEditableTableHandlers(
  config: EditableTableConfig
): void {
  instances.set(config.instanceId, { config, pending: {} });
  if (config.onRowsChanged) {
    setRenameAfter(config.instanceId, () => config.onRowsChanged?.());
  }

  if (listenerInstalled) {
    return;
  }
  listenerInstalled = true;

  onPageDiffChanged(() => {
    redrawTablesForDiff().catch((err: unknown) =>
      console.error('[EditableTable] redraw after diff failed:', err)
    );
  });

  document.addEventListener('click', (e) => {
    if (isOutsideTopModal(e.target)) {
      return;
    }
    const cell = (e.target as Element)?.closest?.('.editable-cell');
    if (cell instanceof HTMLElement) {
      openCellEditor(cell);
      return;
    }
    const deleteBtn = (e.target as Element)?.closest?.(
      '.editable-table-delete'
    );
    if (deleteBtn instanceof HTMLElement) {
      void deleteRow(deleteBtn);
      return;
    }
    const addFieldBtn = (e.target as Element)?.closest?.(
      '.editable-table-add-field'
    );
    if (addFieldBtn instanceof HTMLElement) {
      void addFieldColumn(addFieldBtn);
      return;
    }
    const newRowBtn = (e.target as Element)?.closest?.(
      '.editable-table-new-row-start'
    );
    if (newRowBtn instanceof HTMLElement) {
      startNewRow(newRowBtn);
    }
  });

  // Cells are focusable, so they must open on Enter and Space too, not only
  // on a click.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') {
      return;
    }
    if (isOutsideTopModal(e.target)) {
      return;
    }
    const cell = (e.target as Element)?.closest?.('.editable-cell');
    if (cell instanceof HTMLElement) {
      e.preventDefault();
      openCellEditor(cell);
    }
  });

  // pointerover/out rather than enter/leave: only these bubble to document.
  document.addEventListener('pointerover', (e) => {
    const row = hoveredRow(e);
    if (row && row !== hoveredRowElement) {
      hoveredRowElement = row;
      notifyRowHover(row);
    }
  });
  document.addEventListener('pointerout', (e) => {
    const row = hoveredRow(e);
    if (row === null || row !== hoveredRowElement) {
      return;
    }
    // Moving between two cells of the same row is not a leave.
    const next = (e as PointerEvent).relatedTarget;
    if (next instanceof Element && next.closest('[data-et-row]') === row) {
      return;
    }
    hoveredRowElement = null;
    instances.get(row.dataset.et ?? '')?.config.onRowHover?.(null);
  });
}

/**
 * Redraw every shown table outside the sidebar, whose page redraws whole on a
 * diff change. A table with a cell editor open is left as it is, so a diff
 * refresh never eats what is being typed.
 */
async function redrawTablesForDiff(): Promise<void> {
  for (const [id, { config }] of instances) {
    const el = document.querySelector(`[data-et-table="${CSS.escape(id)}"]`);
    if (!el || el.closest('#panel-content')) {
      continue;
    }
    const active = document.activeElement;
    if (active && el.contains(active) && active.matches('input, textarea')) {
      console.log(`[EditableTable] ${id}: editing, diff redraw skipped`);
      continue;
    }
    const html = await renderEditableTable(config);
    if (el.isConnected && instances.get(id)?.config === config) {
      el.outerHTML = html;
    }
  }
}

/** The row element under an event, or null when the event is not over one. */
function hoveredRow(e: Event): HTMLElement | null {
  const row = (e.target as Element)?.closest?.('[data-et-row]');
  return row instanceof HTMLElement ? row : null;
}

function notifyRowHover(row: HTMLElement): void {
  const state = instances.get(row.dataset.et ?? '');
  if (!state?.config.onRowHover) {
    return;
  }
  const key = row.dataset.etRow ?? '';
  const hovered = state.config.rows.find(
    (r) => rowKey(state.config, r) === key
  );
  state.config.onRowHover(hovered ?? null);
}

/** Drop an instance's state, e.g. when its modal closes. */
export function uninstallEditableTableHandlers(instanceId: string): void {
  instances.delete(instanceId);
  clearRenameAfter(instanceId);
}

// ─── Extension columns ────────────────────────────────────────────────────────

/**
 * Prompt for a non-spec column name and add it to the table.
 *
 * The column is only remembered, not written onto any row: see
 * `addExtensionColumn`. That is why the dialog says an empty column will not
 * reach the exported file.
 */
async function addFieldColumn(button: HTMLElement): Promise<void> {
  const { et } = button.dataset;
  if (!et) {
    return;
  }
  const state = instances.get(et);
  if (!state) {
    console.warn(`[EditableTable] no registered instance ${et}`);
    return;
  }
  const { config } = state;
  const inputId = `add-field-${config.instanceId}`;
  // Overlay fields the table does not show yet, offered by name. Picking one
  // fills the input; it then shows with its typed spec.
  const overlay = hiddenOverlayFields(config.tableName, config.rows);
  const overlayHtml =
    overlay.length > 0
      ? `<div class="flex flex-wrap items-center gap-1 mt-3">
          <span class="text-sm opacity-70 mr-1">${t('table.addFieldGoogle')}</span>
          ${overlay
            .map(
              (name) =>
                `<button type="button" class="btn btn-xs btn-ghost font-mono" data-overlay-field="${escapeHtml(name)}">${escapeHtml(name)}</button>`
            )
            .join('')}
        </div>`
      : '';

  await showModal({
    title: tHtml('table.addFieldTitle', { table: config.tableName }),
    body: `
      <p class="text-sm opacity-70 mb-3">
        ${t('table.addFieldBody')}
      </p>
      <input id="${escapeHtml(inputId)}" type="text" class="input input-bordered w-full" placeholder="my_field" autocomplete="off" />
      <p id="${escapeHtml(inputId)}-error" class="text-error text-sm mt-2 hidden"></p>
      ${overlayHtml}
      <p class="text-sm opacity-70 mt-3">
        ${t('table.addFieldNote')}
      </p>
    `,
    enterAction: 0,
    escapeAction: 1,
    actions: [
      {
        label: t('table.addField'),
        className: 'btn-primary',
        onClick: async () => {
          const input = document.getElementById(inputId) as HTMLInputElement;
          const errorEl = document.getElementById(`${inputId}-error`);
          const name = input?.value ?? '';
          const error = validateExtensionColumnName(
            config.tableName,
            config.rows,
            name
          );
          if (error) {
            if (errorEl) {
              errorEl.textContent = error;
              errorEl.classList.remove('hidden');
            }
            return true;
          }
          await addExtensionColumn(config.tableName, name);
          notify.success(
            t('table.fieldAdded', {
              name: name.trim(),
              table: config.tableName,
            })
          );
          config.onRowsChanged?.();
          return;
        },
      },
      { label: t('common.cancel'), className: 'btn-ghost', onClick: () => {} },
    ],
    onMount: () => {
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      for (const button of document.querySelectorAll<HTMLElement>(
        '[data-overlay-field]'
      )) {
        button.addEventListener('click', () => {
          if (input) {
            input.value = button.dataset.overlayField ?? '';
            input.focus();
          }
        });
      }
      input?.focus();
    },
  });
}

function resolve(
  span: HTMLElement
): { state: EditableTableInstance; spec: GTFSFieldSpec; field: string } | null {
  const { et, field } = span.dataset;
  if (!et || !field) {
    return null;
  }
  const state = instances.get(et);
  if (!state) {
    console.warn(`[EditableTable] no registered instance ${et}`);
    return null;
  }
  return { state, spec: specFor(state.config.tableName, field), field };
}

/** The values a list or join cell carries, as written by its renderer. */
function cellValues(span: HTMLElement): string[] {
  const raw = span.dataset.values;
  if (!raw) {
    return [];
  }
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
}

function openCellEditor(span: HTMLElement): void {
  if (span.dataset.join !== undefined) {
    void openJoinEditor(span);
    return;
  }

  const resolved = resolve(span);
  if (!resolved) {
    return;
  }
  const { state, spec, field } = resolved;
  const current = span.dataset.value ?? '';

  // A list cell stands for every row behind it, so it picks a set rather than
  // a value, and committing reconciles those rows to what was picked.
  if (span.dataset.list === '1') {
    void (async () => {
      const selected = cellValues(span).filter((value) => value !== '');
      const options = await foreignOptions(state.config, field, spec);
      for (const value of selected) {
        if (!options.some((o) => o.value === value)) {
          options.push({
            value,
            primary: t('field.dangling', { value: formatIssueValue(value) }),
          });
        }
      }
      const picked = await showMultiOptionPickerModal({
        title: tHtml('field.selectTitle', { field }),
        options,
        selectedValues: selected,
        searchable: true,
        emptyOption: {
          label: t('table.leaveBlank'),
          hint: t('table.matchesEverything'),
        },
      });
      if (picked !== null) {
        await commitListCell(state, span, field, spec, picked);
      }
    })();
    return;
  }

  if (span.dataset.kind === 'enum') {
    openInlineMenu(span, {
      title: tHtml('field.selectTitle', { field }),
      currentValue: current,
      options: [
        { value: '', label: '-' },
        ...enumMenuOptions(spec.enumValues ?? []),
      ],
      onPick: (value) => void commitCell(state, span, field, spec, value),
    });
    return;
  }

  if (span.dataset.kind === 'foreign') {
    void (async () => {
      const options = await foreignOptions(state.config, field, spec);
      // A value that no longer resolves is offered back, so the picker cannot
      // silently blank a dangling reference the user did not touch.
      if (current && !options.some((o) => o.value === current)) {
        options.push({
          value: current,
          primary: t('field.dangling', { value: formatIssueValue(current) }),
        });
      }
      const picked = await showOptionPickerModal({
        title: tHtml('field.selectTitle', { field }),
        options: [{ value: '', primary: t('common.noneOption') }, ...options],
        selectedValue: current,
        searchable: true,
      });
      if (picked !== null && picked !== current) {
        await commitCell(state, span, field, spec, picked);
      }
    })();
    return;
  }

  if (span.dataset.kind === 'constrained') {
    void (async () => {
      const options = constrainedOptions(spec) ?? [];
      // A value the standard's list does not carry is offered back, so the
      // picker cannot silently blank a code the user did not touch.
      const extra =
        current && !options.some((o) => o.value === current)
          ? [
              {
                value: current,
                primary: current,
                secondary: t('field.currentValue'),
              },
            ]
          : [];
      let custom = false;
      const picked = await showOptionPickerModal({
        title: tHtml('field.selectTitle', { field }),
        options: [
          { value: '', primary: t('common.noneOption') },
          ...extra,
          ...options,
        ],
        selectedValue: current,
        searchable: true,
        footerAction: {
          label: t('field.customValue'),
          onClick: () => {
            custom = true;
          },
        },
      });
      if (custom) {
        openInlineEditor(span, {
          value: current,
          className: 'w-full',
          onCommit: (value) => commitCell(state, span, field, spec, value),
        });
        return;
      }
      if (picked !== null && picked !== current) {
        await commitCell(state, span, field, spec, picked);
      }
    })();
    return;
  }

  // A date gets the browser's picker, which speaks `YYYY-MM-DD` while GTFS
  // stores `YYYYMMDD`, so the dashes are added and stripped at this boundary.
  if (mapGTFSTypeString(spec.type) === GTFSFieldType.Date) {
    openInlineEditor(span, {
      value: current ? formatValueForDisplay(current, GTFSFieldType.Date) : '',
      inputType: 'date',
      className: 'w-full',
      onCommit: (value) =>
        commitCell(
          state,
          span,
          field,
          spec,
          convertValueToGTFS(value, GTFSFieldType.Date)
        ),
    });
    return;
  }

  // A color is picked from the swatch popover, which speaks `#RRGGBB` while
  // GTFS stores `RRGGBB`, so the hash is added and stripped at this boundary.
  if (mapGTFSTypeString(spec.type) === GTFSFieldType.Color) {
    openInlineEditor(span, {
      value: current ? formatValueForDisplay(current, GTFSFieldType.Color) : '',
      inputType: 'color',
      className: 'w-full',
      onCommit: (value) =>
        commitCell(
          state,
          span,
          field,
          spec,
          convertValueToGTFS(value, GTFSFieldType.Color)
        ),
    });
    return;
  }

  const suggest = state.config.columnOverrides?.[field]?.suggestions;
  if (suggest) {
    void (async () => {
      const suggestions = await suggest();
      openInlineEditor(span, {
        value: current,
        className: 'w-full',
        suggestions,
        onCommit: (value) => commitCell(state, span, field, spec, value),
      });
    })();
    return;
  }

  openInlineEditor(span, {
    value: current,
    inputType: span.dataset.kind === 'number' ? 'number' : 'text',
    className: 'w-full',
    onCommit: (value) => commitCell(state, span, field, spec, value),
  });
}

/**
 * A join column's cell: pick the row's members, then hand them to the host.
 *
 * No write happens here. The join table's shape belongs to whoever configured
 * the column, and their `apply` is expected to re-render the table.
 */
async function openJoinEditor(span: HTMLElement): Promise<void> {
  const { et, join, key } = span.dataset;
  if (!et || join === undefined) {
    return;
  }
  const state = instances.get(et);
  if (!state) {
    console.warn(`[EditableTable] no registered instance ${et}`);
    return;
  }
  const column = state.config.joinColumns?.[Number(join)];
  if (!column) {
    console.warn(`[EditableTable] no join column ${join}`);
    return;
  }
  const row = state.config.rows.find(
    (r) => rowKey(state.config, r) === (key ?? '')
  );
  if (!row) {
    console.warn(`[EditableTable] row ${key} is gone`);
    return;
  }

  const selected = cellValues(span);
  const options = await column.options();
  for (const value of selected) {
    if (!options.some((o) => o.value === value)) {
      options.push({
        value,
        primary: t('field.dangling', { value: formatIssueValue(value) }),
      });
    }
  }
  const picked = await showMultiOptionPickerModal({
    title: tHtml('field.selectTitle', { field: column.label }),
    options,
    selectedValues: selected,
    searchable: true,
  });
  if (picked === null) {
    return;
  }
  await column.apply(row, picked);
  // The members live outside this table's rows, so the host re-reads them.
  state.config.onRowsChanged?.();
}

function markCellError(span: HTMLElement, message: string): void {
  span.classList.add('text-error', 'underline', 'decoration-error');
  span.title = message;
  notify.error(message, { duration: 4000 });
}

function clearCellError(span: HTMLElement): void {
  span.classList.remove('text-error', 'underline', 'decoration-error');
  span.removeAttribute('title');
}

/**
 * Validate a committed cell value and route it to an insert or an update.
 *
 * On a validation failure the cell keeps its pre-edit value: nothing is
 * written, so reverting the display is the honest thing to show.
 */
async function commitCell(
  state: EditableTableInstance,
  span: HTMLElement,
  field: string,
  spec: GTFSFieldSpec,
  raw: string
): Promise<void> {
  const coerced = coerceFieldValue(spec, raw);
  if ('error' in coerced) {
    markCellError(span, coerced.error);
    return;
  }

  // Requiredness on the blank row is checked once the whole record is
  // assembled, so a half-filled row is not an error yet.
  const isNewRow = (span.dataset.key ?? '') === '';
  const error =
    isNewRow && coerced.value === ''
      ? null
      : validateFieldValue(state.config.tableName, field, spec, coerced.value);

  if (error) {
    markCellError(span, error);
    return;
  }

  // An existing row is complete by definition, so its cross-field rules are
  // checked here, before the display moves on to the new value. The blank row
  // is checked in `commitNewRow`, once it has everything it needs.
  if (!isNewRow) {
    const key = span.dataset.key ?? '';
    const before = state.config.rows.find(
      (r) => rowKey(state.config, r) === key
    );
    const rowError = before
      ? state.config.validateRow?.({ ...before, [field]: coerced.value })
      : null;
    if (rowError) {
      markCellError(span, rowError);
      return;
    }
  }

  clearCellError(span);
  setCellDisplay(span, spec, coerced.value);

  if (isNewRow) {
    await commitNewRow(state, span, field, coerced.value);
  } else {
    await commitUpdate(state, span, field, coerced.value);
  }
}

/**
 * Muted text for a blank-row placeholder. Required fields are upright, so they
 * stand out from the optional ones.
 */
function newRowPlaceholderClass(required: boolean): string {
  return required ? 'text-base-content/40' : 'text-base-content/40 italic';
}

/** Open the blank row's first required cell, else its first cell. */
function startNewRow(button: HTMLElement): void {
  const row = button.closest('tr');
  const cell =
    row?.querySelector<HTMLElement>('.editable-cell[data-required="1"]') ??
    row?.querySelector<HTMLElement>('.editable-cell');
  if (!cell) {
    console.warn(
      `[EditableTable] no cell to start a new row in ${button.dataset.et}`
    );
    return;
  }
  cell.focus();
  openCellEditor(cell);
}

/** Reflect a committed value in the span, without waiting for a re-render. */
function setCellDisplay(
  span: HTMLElement,
  spec: GTFSFieldSpec,
  value: string | number
): void {
  span.dataset.value = value === '' ? '' : String(value);
  const kind = (span.dataset.kind ?? 'text') as SpecFieldKind;
  const label = formatSpecValue(spec, kind, value, undefined);
  const isNewRow = span.dataset.key === '';
  setPickerTriggerContent(
    span,
    escapeHtml(label) || (isNewRow ? escapeHtml(span.dataset.field ?? '') : '-')
  );
  const placeholder = newRowPlaceholderClass(
    span.dataset.required === '1'
  ).split(' ');
  if (label) {
    span.classList.remove(...placeholder);
  } else if (isNewRow) {
    span.classList.add(...placeholder);
  }
}

async function commitUpdate(
  state: EditableTableInstance,
  span: HTMLElement,
  field: string,
  value: string | number
): Promise<void> {
  const { config } = state;
  const key = span.dataset.key ?? '';
  const table = specStoreName(config.tableName);
  // A collapsed row is edited as one row: the write covers every record behind
  // it, in a single patch, so it undoes as one step too.
  const group = findGroup(config, key);
  if (!group) {
    console.warn(`[EditableTable] row ${key} is gone from ${table}`);
    return;
  }

  const edits = group.rows.map((before, i) => ({
    key: group.keys[i],
    before,
    after: { ...before, [field]: value },
  }));

  if (!isKeyField(config.tableName, field)) {
    console.log(
      `[EditableTable] update ${table} ${key}.${field} (${edits.length} row(s))`
    );
    await config.deps.feed.apply(
      edits.map((edit) => updateOp(table, edit.before, edit.after)),
      `Edit ${field} on ${table}`
    );
    edits.forEach((edit) => replaceRow(config, edit.key, edit.after));
    config.onUpdate?.(key, edits[0].after);
    return;
  }

  // The edit changed the rows' identity, so it is a delete plus an insert
  // rather than an in-place write.
  const newKeys = edits.map((edit) => rowKey(config, edit.after));
  const groupKeys = new Set(group.keys);
  const taken = new Set(
    config.rows.map((r) => rowKey(config, r)).filter((k) => !groupKeys.has(k))
  );
  if (newKeys.some((newKey) => taken.has(newKey))) {
    markCellError(span, t('table.keyTaken'));
    return;
  }

  console.log(
    `[EditableTable] rekey ${table} ${key} -> ${newKeys[0]} (${edits.length} row(s))`
  );
  // Every delete lands before any insert, so a key moving onto one that is
  // still occupied by another row of the same group cannot collide.
  await config.deps.feed.apply(
    [
      ...edits.map((edit) => deleteOp(table, edit.before)),
      ...edits.map((edit) => insertOp(table, edit.after)),
    ],
    `Edit ${field} on ${table}`
  );
  edits.forEach((edit) => replaceRow(config, edit.key, edit.after));
  rekeyRowElement(span, newKeys[0]);
  config.onUpdate?.(newKeys[0], edits[0].after);
}

/**
 * Reconcile the rows behind a collapsed row to a list column's new selection.
 *
 * The displayed block is a complete cross product of its list columns (see
 * `crossProductBlocks`), so replacing one column's values means the block
 * becomes the cross product of the other columns with the new set. Rows that
 * survive keep their existing record, so fields the table does not render are
 * not lost; the rest are deleted and the new combinations inserted, all in one
 * patch so the edit undoes as one step.
 *
 * An empty selection means one blank value, which in the fare rules is the
 * "matches everything" row rather than no row at all.
 */
async function commitListCell(
  state: EditableTableInstance,
  span: HTMLElement,
  field: string,
  spec: GTFSFieldSpec,
  picked: string[]
): Promise<void> {
  const { config } = state;
  const table = specStoreName(config.tableName);
  const group = findGroup(config, span.dataset.key ?? '');
  if (!group) {
    console.warn(
      `[EditableTable] row ${span.dataset.key} is gone from ${table}`
    );
    return;
  }

  const values: (string | number)[] = [];
  for (const raw of picked.length === 0 ? [''] : picked) {
    const coerced = coerceFieldValue(spec, raw);
    if ('error' in coerced) {
      markCellError(span, coerced.error);
      return;
    }
    const error = validateFieldValue(
      config.tableName,
      field,
      spec,
      coerced.value
    );
    if (error) {
      markCellError(span, error);
      return;
    }
    values.push(coerced.value);
  }

  // The block's value sets, with this column's replaced by the selection.
  const lists = listFields(config);
  const sets = lists.map((listField) =>
    listField === field
      ? values.map((v) => String(v))
      : listValues(group, listField)
  );

  const byCombo = new Map<string, Record<string, unknown>>();
  for (const row of group.rows) {
    byCombo.set(JSON.stringify(lists.map((f) => String(row[f] ?? ''))), row);
  }

  // A displayed value is a string, but the stored one may be a number, so a
  // value carried over from another row is written back as that row stored it.
  const storedAs = new Map<string, unknown>();
  for (const row of group.rows) {
    for (const listField of lists) {
      storedAs.set(
        `${listField}\0${String(row[listField] ?? '')}`,
        row[listField]
      );
    }
  }
  for (const value of values) {
    storedAs.set(`${field}\0${String(value)}`, value);
  }

  const records = combinations(sets).map((combo) => {
    const record = { ...(byCombo.get(JSON.stringify(combo)) ?? group.rows[0]) };
    lists.forEach((listField, i) => {
      const stored = storedAs.get(`${listField}\0${combo[i]}`);
      record[listField] = stored === undefined ? combo[i] : stored;
    });
    return record;
  });

  for (const record of records) {
    const rowError = config.validateRow?.(record);
    if (rowError) {
      markCellError(span, rowError);
      return;
    }
  }

  const newKeys = records.map((record) => rowKey(config, record));
  const groupKeys = new Set(group.keys);
  const kept = new Set(newKeys.filter((key) => groupKeys.has(key)));
  const deletes = group.keys
    .map((key, i) => ({ key, record: group.rows[i] }))
    .filter((entry) => !kept.has(entry.key));
  const inserts = records
    .map((record, i) => ({ key: newKeys[i], record }))
    .filter((entry) => !groupKeys.has(entry.key));

  if (deletes.length === 0 && inserts.length === 0) {
    return;
  }

  const taken = new Set(
    config.rows.map((r) => rowKey(config, r)).filter((k) => !groupKeys.has(k))
  );
  if (inserts.some((entry) => taken.has(entry.key))) {
    markCellError(span, t('table.keyTaken'));
    return;
  }

  clearCellError(span);
  console.log(
    `[EditableTable] list edit ${table} ${group.key}.${field} (-${deletes.length} +${inserts.length})`
  );
  await config.deps.feed.apply(
    [
      ...deletes.map((entry) => deleteOp(table, entry.record)),
      ...inserts.map((entry) => insertOp(table, entry.record)),
    ],
    `Edit ${field} on ${table}`
  );

  // The group gained or lost rows, so the display cannot be patched in place.
  config.onRowsChanged?.();
}

/**
 * Keep `config.rows` in step with a write, so the next edit of the same row
 * sees the value that was just committed.
 *
 * Cell displays are updated in place rather than by re-rendering the table:
 * a re-render on every commit would destroy the editor the user has already
 * moved on to opening.
 */
function replaceRow(
  config: EditableTableConfig,
  key: string,
  after: Record<string, unknown>
): void {
  const index = config.rows.findIndex((r) => rowKey(config, r) === key);
  if (index >= 0) {
    config.rows[index] = after;
  }
}

/** Point a re-keyed row's cells and delete button at its new key. */
function rekeyRowElement(span: HTMLElement, newKey: string): void {
  const row = span.closest('tr');
  row?.querySelectorAll<HTMLElement>('[data-key]').forEach((el) => {
    el.dataset.key = newKey;
  });
  if (row instanceof HTMLElement) {
    row.dataset.etRow = newKey;
  }
}

/**
 * Show which required fields the blank row still needs, in a row under it, or
 * remove that row once none are missing.
 */
function showNewRowHint(row: HTMLTableRowElement, missing: string[]): void {
  const next = row.nextElementSibling;
  const existing = next?.classList.contains('editable-table-new-row-hint')
    ? next
    : null;
  if (missing.length === 0) {
    existing?.remove();
    return;
  }
  const hint = existing ?? document.createElement('tr');
  hint.className = 'editable-table-new-row-hint';
  hint.innerHTML = `<td colspan="${row.children.length}" class="px-2 pb-1 text-xs text-error">${escapeHtml(t('table.fillToSave', { fields: missing.join(', ') }))}</td>`;
  if (!existing) {
    row.after(hint);
  }
}

/**
 * Accumulate the blank row's values, and write the record once every required
 * field has one. Missing required fields are marked in place instead of
 * failing loudly: the user is still filling the row in.
 */
async function commitNewRow(
  state: EditableTableInstance,
  span: HTMLElement,
  field: string,
  value: string | number
): Promise<void> {
  const { config } = state;
  const table = specStoreName(config.tableName);

  if (value === '') {
    delete state.pending[field];
  } else {
    state.pending[field] = String(value);
  }

  if (Object.keys(state.pending).length === 0) {
    const row = span.closest('tr');
    if (row) {
      showNewRowHint(row, []);
    }
    return;
  }

  const fields = columnFields(config);
  const missing = fields.filter(
    (f) =>
      specFor(config.tableName, f).presence === 'Required' && !state.pending[f]
  );

  const row = span.closest('tr');
  fields.forEach((f) => {
    const cell = row?.querySelector<HTMLElement>(`[data-field="${f}"]`);
    if (cell) {
      const isMissing = missing.includes(f);
      cell.classList.toggle('ring-1', isMissing);
      cell.classList.toggle('ring-error', isMissing);
      if (isMissing) {
        cell.title = t('value.required');
      } else if (cell.title === t('value.required')) {
        cell.removeAttribute('title');
      }
    }
  });
  if (row) {
    showNewRowHint(row, missing);
  }
  if (missing.length > 0) {
    return;
  }

  const record: Record<string, unknown> = {};
  for (const f of fields) {
    const pendingValue = state.pending[f];
    if (pendingValue === undefined) {
      continue;
    }
    const coerced = coerceFieldValue(
      specFor(config.tableName, f),
      pendingValue
    );
    record[f] = 'error' in coerced ? pendingValue : coerced.value;
  }

  Object.assign(record, config.fixedValues ?? {});

  const rowError = config.validateRow?.(record);
  if (rowError) {
    markCellError(span, rowError);
    return;
  }

  // The store is checked rather than `config.rows`, which may hold a subset of
  // the table or nothing at all. A host key or a host insert has its own
  // notion of a collision, so those only check the rows on screen.
  const key = rowKey(config, record);
  const exists =
    config.primaryKey || config.insertRow
      ? config.rows.some((r) => rowKey(config, r) === key)
      : (await config.deps.feed.byKeys(table, [key]))[0] !== null;
  if (exists) {
    markCellError(span, t('table.rowExists'));
    return;
  }

  if (config.insertRow) {
    const hostError = await config.insertRow(record);
    if (hostError) {
      markCellError(span, hostError);
      return;
    }
    state.pending = {};
    config.onInsert?.(key, record);
    return;
  }

  console.log(`[EditableTable] insert ${table} ${key}`);
  await config.deps.feed.apply([insertOp(table, record)]);
  state.pending = {};
  config.onInsert?.(key, record);
}

async function deleteRow(button: HTMLElement): Promise<void> {
  const { et, key } = button.dataset;
  if (!et || !key) {
    return;
  }
  const state = instances.get(et);
  if (!state) {
    console.warn(`[EditableTable] no registered instance ${et}`);
    return;
  }
  const { config } = state;
  const table = specStoreName(config.tableName);
  // A collapsed row deletes as one row: every record behind it goes, in one
  // patch.
  const group = findGroup(config, key);
  if (!group) {
    console.warn(`[EditableTable] row ${key} is gone from ${table}`);
    return;
  }

  const count = group.rows.length;
  const question =
    count === 1 ? t('table.confirmOne') : t('table.confirmMany', { count });

  await showModal({
    title: t('table.confirmTitle'),
    body: `<p>${question} ${t('table.undoHint')}</p>`,
    enterAction: 0,
    actions: [
      {
        label: t('common.delete'),
        className: 'btn-error',
        onClick: async () => {
          await config.deps.feed.apply(
            group.rows.map((record) => deleteOp(table, record)),
            t('table.labelDeleteRows', { count, table })
          );
          console.log(
            `[EditableTable] delete ${table} ${key} (${count} row(s))`
          );
          config.onDelete?.(key);
        },
      },
      { label: t('common.cancel'), className: 'btn-ghost', onClick: () => {} },
    ],
    escapeAction: 1,
  });
}
