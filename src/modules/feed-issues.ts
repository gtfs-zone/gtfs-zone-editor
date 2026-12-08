/**
 * Feed issues.
 *
 * Turns the validator's per-row messages into groups (one per issue kind and
 * file / field) and their instances, which the Check modal lists, and holds the
 * latest set so nothing re-runs validation on every draw (a full pass walks
 * stop_times). `ISSUE_KINDS` gives each validator code its label, note and,
 * optionally, a fix: a preview of what it changes on each instance and the
 * actions that apply it to a selection.
 *
 * Errors, warnings and cleanups are grouped: the info level carries row counts
 * (ROUTE_COUNT, STOP_COUNT, ...), which are not problems. A cleanup is what a
 * bulk tool would change (shapes that simplify, services short of the feed's
 * dates); the sweep works out its value, which the kind previews.
 */

import type { ValidationEntity, ValidationResults } from './gtfs-validator';
import {
  severityLabel,
  type IssueListRow,
  type IssueSeverity,
} from 'gtfs-zone-web-common/ui/issue-list';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type {
  InstanceChange,
  IssueInstance,
} from 'gtfs-zone-web-common/ui/instance-list';
import type { EditableTableDeps } from './editable-table';
import {
  applyWhitespaceFix,
  describeWhitespaceFix,
  whitespaceFixValue,
} from '../utils/whitespace-fix';
import {
  deleteTrips,
  describeTripDelete,
  frequenciesPerTrip,
} from '../utils/trip-delete';
import {
  describeShapeSimplify,
  formatDistance,
  simplifyShapes,
} from '../utils/shape-simplify';
import {
  describeTrimOrExtend,
  feedBounds,
  trimOrExtendServices,
} from '../utils/feed-bounds';
import {
  applyCleanupValues,
  type CleanupValuesResult,
} from '../utils/cleanup-values';
import { deleteUnusedRows, describeUnusedDelete } from '../utils/unused-delete';
import { unusedTarget, usageRefs } from '../utils/unused-rows';
import {
  deleteRedundantExceptions,
  describeRedundantDelete,
} from '../utils/redundant-exceptions-delete';
import { describeMerge, mergeDuplicates } from '../utils/merge-duplicates';
import { formatGtfsDate } from '../utils/gtfs-date';
import { getEntityDisplay, renderOptionLabel } from '../utils/entity-display';
import { CONFIG } from '../config';
import { runWhenIdle } from '../utils/run-when-idle';
import type { EditorFeed } from '../feed/editor-feed';
import { t } from '../i18n/messages';

/** Rows for the entity labels: the feed's mirrors. */
export type FeedIssueRowSource = EditorFeed;

/**
 * What `refreshFeedIssuesIfStale` needs to re-run a pass on its own: the
 * validator, the rows for the labels, and a key that tells it whether the feed
 * has moved since the last pass.
 */
export interface FeedIssueRevalidator {
  validate(): Promise<ValidationResults>;
  source: FeedIssueRowSource;
  getStalenessKey(): string;
}

/**
 * Files whose rows have their own page, and the page-state key to navigate by.
 * A file absent here still lists its offending rows, just without a link.
 * trips.txt is the one exception, handled by `timetableNav`: a trip has no
 * page but does have a timetable to open.
 */
const ENTITY_PAGES: Record<string, { nav: string; idField: string }> = {
  'agency.txt': { nav: 'agency', idField: 'agency_id' },
  'routes.txt': { nav: 'route', idField: 'route_id' },
  'stops.txt': { nav: 'stop', idField: 'stop_id' },
  'calendar.txt': { nav: 'service', idField: 'service_id' },
  'calendar_dates.txt': { nav: 'service', idField: 'service_id' },
  'pathways.txt': { nav: 'pathway', idField: 'pathway_id' },
};

/**
 * One action of an issue kind, run on the selected instances only, and only on
 * those the kind's preview gives a change.
 */
export interface IssueKindAction {
  id: string;
  label: string;
  /** Deletes rows, so the confirm button is red. */
  destructive?: boolean;
  /** The confirm modal's body, stating how many rows the run touches. */
  confirm(entities: ValidationEntity[]): string;
  /** Writes one patch and returns the result notification's text. */
  run(entities: ValidationEntity[], deps: EditableTableDeps): Promise<string>;
}

/** An issue kind's automatic fix. */
export interface IssueKindFix {
  /**
   * What the fix would change on each entity, in the same order. Undefined
   * for an entity it would leave alone, which then lists without a checkbox.
   */
  preview(
    entities: ValidationEntity[],
    source: FeedIssueRowSource | undefined
  ): (InstanceChange | undefined)[];
  actions: IssueKindAction[];
}

export interface IssueKind {
  label(group: IssueGroup): string;
  note?(group: IssueGroup): string | undefined;
  /** An instance's detail line; default `field: value`. */
  detail?(entity: ValidationEntity): string | undefined;
  fix?: IssueKindFix;
  /** The rows the fix would delete across every entity, for Storage. */
  removes?(entities: ValidationEntity[]): RowsRemoved;
}

/** Rows a cleanup would delete from one file. */
interface RowsRemoved {
  file: string;
  rows: number;
}

/** calendar_dates rows a trim or extend deletes, from the sweep's proposal. */
function serviceBoundRemoves(entities: ValidationEntity[]): RowsRemoved {
  return {
    file: 'calendar_dates.txt',
    rows: entities.reduce(
      (sum, entity) => sum + (entity.cleanup?.removes ?? 0),
      0
    ),
  };
}

/** Keys of the cleanup groups the bulk-tool buttons open Check on. */
export const CLEANUP_KEYS = {
  simplifyShapes: 'shapes.txt:SHAPE_SIMPLIFIABLE:shape_id',
  trimServices: 'calendar.txt:SERVICE_STARTS_BEFORE_FEED:start_date',
  extendServices: 'calendar.txt:SERVICE_ENDS_BEFORE_FEED:end_date',
} as const;

/**
 * Preview of a trim or extend: the date it moves and the calendar_dates rows
 * it deletes, from the proposal the sweep attached.
 */
function serviceBoundPreview(
  entities: ValidationEntity[]
): (InstanceChange | undefined)[] {
  return entities.map((entity) => {
    const after = entity.cleanup?.after ?? entity.value;
    const removes = entity.cleanup?.removes ?? 0;
    const exceptions = t('count.exceptions', { count: removes });
    if (after !== entity.value && removes > 0) {
      return {
        text: t('issues.moveAndDelete', {
          from: entity.value,
          to: after,
          exceptions,
        }),
      };
    }
    if (after !== entity.value) {
      return { from: formatIssueValue(entity.value), to: after };
    }
    return removes > 0
      ? { text: t('issues.deleteExceptions', { exceptions }) }
      : undefined;
  });
}

/** The action of a trim or extend, on the selected services. */
function serviceBoundAction(field: 'start_date' | 'end_date'): IssueKindAction {
  const trim = field === 'start_date';
  return {
    id: trim ? 'trim-services' : 'extend-services',
    label: t(trim ? 'issues.trim' : 'issues.extend'),
    confirm: (entities) =>
      t(trim ? 'issues.trimConfirm' : 'issues.extendConfirm', {
        services: t('count.services', { count: entities.length }),
      }),
    run: async (entities, deps) => {
      const bounds = feedBounds(deps.feed);
      const bound = trim ? bounds.start : bounds.end;
      if (!bound) {
        throw new Error(`[FeedIssues] feed_info has no ${field} bound`);
      }
      return describeTrimOrExtend(
        field,
        await trimOrExtendServices(
          deps.feed,
          field,
          bound,
          new Set(entities.map((entity) => entity.id))
        )
      );
    },
  };
}

/** The notification text after a cleanup wrote proposed values. */
function describeCleanupValues(result: CleanupValuesResult): string {
  const parts = [t('fix.written', { count: result.written })];
  if (result.skippedStale > 0) {
    parts.push(t('fix.skippedStale', { count: result.skippedStale }));
  }
  if (result.skippedMissing > 0) {
    parts.push(t('fix.skippedMissing', { count: result.skippedMissing }));
  }
  return parts.join('; ');
}

/** `${file} rows ${text}`, the shape most labels take. */
function rowsLabel(text: string): IssueKind['label'] {
  return (group) => t('issues.rows', { file: group.file, text });
}

/**
 * A duplicate-set cleanup: each instance is a kept row and the ids merged
 * into it; `removedFile` is the file whose rows `cleanup.removes` counts.
 */
function duplicateKind(
  label: IssueKind['label'],
  note: IssueKind['note'],
  removedFile: string
): IssueKind {
  return {
    label,
    note,
    detail: (entity) => {
      const ids = entity.cleanup?.members ?? [];
      const shown = ids.slice(0, CONFIG.ISSUE_DETAIL_IDS).join(', ');
      const more = ids.length - CONFIG.ISSUE_DETAIL_IDS;
      return t('issues.copies', {
        ids: more > 0 ? shown + t('delete.andMore', { count: more }) : shown,
      });
    },
    removes: (entities) => ({
      file: removedFile,
      rows: entities.reduce(
        (sum, entity) => sum + (entity.cleanup?.removes ?? 0),
        0
      ),
    }),
    fix: {
      preview: (entities) =>
        entities.map((entity) => ({
          text: t('issues.mergeInto', {
            count: entity.cleanup?.members?.length ?? 0,
            keep: entity.id,
          }),
        })),
      actions: [
        {
          id: 'merge-duplicates',
          label: t('issues.merge'),
          destructive: true,
          confirm: (entities) =>
            t('issues.mergeConfirm', {
              count: entities.reduce(
                (sum, entity) => sum + (entity.cleanup?.members?.length ?? 0),
                0
              ),
              file: entities[0]?.file ?? '',
            }),
          run: async (entities, deps) =>
            describeMerge(await mergeDuplicates(entities, deps.feed)),
        },
      ],
    },
  };
}

const ISSUE_KINDS: Record<string, IssueKind> = {
  MISSING_REQUIRED_FIELD: {
    label: rowsLabel(t('issues.missingRequiredField')),
  },
  MISSING_REQUIRED_FILE: { label: rowsLabel(t('issues.missingRequiredFile')) },
  INVALID_REFERENCE: {
    label: (group) => {
      if (group.file === 'routes.txt' && group.field === 'agency_id') {
        return t('issues.routesBadAgency');
      }
      return group.field
        ? t('issues.badRefField', { file: group.file, field: group.field })
        : t('issues.badRef', { file: group.file });
    },
    note: (group) =>
      group.file === 'routes.txt' && group.field === 'agency_id'
        ? t('issues.routesBadAgencyNote')
        : undefined,
  },
  EMPTY_FILE: { label: rowsLabel(t('issues.empty')) },
  DUPLICATE_ID: { label: rowsLabel(t('issues.duplicateId')) },
  INVALID_COORDINATE: { label: rowsLabel(t('issues.invalidCoordinate')) },
  INVALID_DATE_FORMAT: { label: rowsLabel(t('issues.invalidDate')) },
  INVALID_TIME_FORMAT: { label: rowsLabel(t('issues.invalidTime')) },
  INVALID_NUMBER: { label: rowsLabel(t('issues.invalidNumber')) },
  INVALID_URL: { label: rowsLabel(t('issues.invalidUrl')) },
  INVALID_CODE: {
    label: (group) =>
      t('issues.invalidCode', {
        file: group.file,
        field: group.field || t('issues.value'),
      }),
  },
  INVALID_GEOMETRY: {
    label: (group) => t('issues.invalidGeometry', { file: group.file }),
  },
  CONDITIONAL_PRESENCE: {
    label: rowsLabel(t('issues.conditional')),
  },
  UNKNOWN_ROUTE_TYPE: { label: rowsLabel(t('issues.unknownRouteType')) },
  UNKNOWN_LOCATION_TYPE: { label: rowsLabel(t('issues.unknownLocationType')) },
  INVALID_EXCEPTION_TYPE: {
    label: rowsLabel(t('issues.invalidExceptionType')),
  },
  INVALID_AREA_ASSIGNMENT: { label: rowsLabel(t('issues.invalidArea')) },
  TRANSLATION_UNKNOWN_FIELD: {
    label: () => t('issues.translationUnknownField'),
  },
  TRANSLATION_ORPHANED_RECORD: {
    label: () => t('issues.translationOrphanedRecord'),
  },
  TRANSLATION_ORPHANED_VALUE: {
    label: () => t('issues.translationOrphanedValue'),
  },
  TRIP_WITHOUT_STOP_TIMES: {
    label: rowsLabel(t('issues.noStopTimes')),
    fix: {
      preview: (entities, source) => {
        const frequencies = source ? frequenciesPerTrip(source) : new Map();
        return entities.map((entity) => {
          const count = frequencies.get(entity.id) ?? 0;
          return {
            text:
              count > 0
                ? t('issues.deleteWithFrequencies', { count })
                : t('issues.delete'),
          };
        });
      },
      actions: [
        {
          id: 'delete-trips',
          label: t('issues.deleteTrips'),
          destructive: true,
          confirm: (entities) =>
            t('issues.deleteTripsConfirm', {
              trips: t('count.trips', { count: entities.length }),
            }),
          run: async (entities, deps) =>
            describeTripDelete(
              await deleteTrips(
                entities.map((entity) => entity.id),
                deps.feed
              )
            ),
        },
      ],
    },
  },
  ORPHANED_STOP: {
    label: rowsLabel(t('issues.orphaned')),
    note: () => t('issues.orphanedNote'),
  },
  UNPAIRED_FLEX_ROW: {
    label: rowsLabel(t('issues.unpairedFlex')),
    note: () => t('issues.unpairedFlexNote'),
  },
  RIDER_CATEGORY_DEFAULT: {
    label: () => t('issues.riderDefault'),
  },
  NETWORK_ID_CONFLICT: { label: rowsLabel(t('issues.networkConflict')) },
  MISSING_CALENDAR_FILE: { label: rowsLabel(t('issues.missingCalendar')) },
  MISSING_COORDS_INHERITED: {
    label: rowsLabel(t('issues.inheritedCoords')),
  },
  UNCLEAN_VALUE: {
    label: (group) =>
      group.field
        ? t('issues.hiddenWhitespaceField', {
            file: group.file,
            field: group.field,
          })
        : rowsLabel(t('issues.hiddenWhitespace'))(group),
    note: () => t('issues.hiddenWhitespaceNote'),
    fix: {
      // From the value the validator read, so a worker-only table previews
      // too. A value the fix would empty in a required field stays unfixed.
      preview: (entities) =>
        entities.map((entity) => {
          const cleaned = whitespaceFixValue(
            entity.file,
            entity.field,
            entity.value
          );
          return cleaned === undefined
            ? undefined
            : {
                from: formatIssueValue(entity.value),
                to: formatIssueValue(cleaned),
              };
        }),
      actions: [
        {
          id: 'fix-whitespace',
          label: t('issues.fix'),
          confirm: (entities) =>
            t('issues.fixConfirm', {
              values: t('issues.values', { count: entities.length }),
            }),
          run: async (entities, deps) =>
            describeWhitespaceFix(
              await applyWhitespaceFix(entities, deps.feed)
            ),
        },
      ],
    },
  },
  DUPLICATE_KEY: { label: rowsLabel(t('issues.duplicateKey')) },
  FREQUENCY_OVERLAP: { label: rowsLabel(t('issues.frequencyOverlap')) },
  FREQUENCY_END_AMBIGUOUS: {
    label: rowsLabel(t('issues.frequencyEnd')),
  },
  UNKNOWN_FILE: {
    label: (group) => t('issues.unknownFile', { file: group.file }),
    note: () => t('issues.unknownFileNote'),
  },
  SHAPE_SIMPLIFIABLE: {
    label: () => t('issues.shapesSimplify'),
    note: () =>
      t('issues.shapesSimplifyNote', {
        distance: formatDistance(CONFIG.SHAPE_CLEANUP_TOLERANCE_M),
      }),
    detail: () => undefined,
    removes: (entities) => ({
      file: 'shapes.txt',
      rows: entities.reduce(
        (sum, entity) =>
          sum +
          Number(entity.value) -
          Number(entity.cleanup?.after ?? entity.value),
        0
      ),
    }),
    fix: {
      preview: (entities) =>
        entities.map((entity) => ({
          from: t('shapes.points', { count: Number(entity.value) }),
          to: t('shapes.points', {
            count: Number(entity.cleanup?.after ?? entity.value),
          }),
        })),
      actions: [
        {
          id: 'simplify-shapes',
          label: t('issues.simplify'),
          confirm: (entities) =>
            t('issues.simplifyConfirm', {
              shapes: t('shapes.count', { count: entities.length }),
              distance: formatDistance(CONFIG.SHAPE_CLEANUP_TOLERANCE_M),
            }),
          run: async (entities, deps) =>
            describeShapeSimplify(
              await simplifyShapes(
                entities.map((entity) => entity.id),
                deps.feed,
                CONFIG.SHAPE_CLEANUP_TOLERANCE_M
              )
            ),
        },
      ],
    },
  },
  ROUTE_TEXT_CONTRAST: {
    label: () => t('issues.routeTextContrast'),
    note: () => t('issues.routeTextContrastNote'),
    fix: {
      preview: (entities) =>
        entities.map((entity) => ({
          from: formatIssueValue(entity.value),
          to: entity.cleanup?.after ?? entity.value,
        })),
      actions: [
        {
          id: 'route-text-color',
          label: t('issues.setTextColor'),
          confirm: (entities) =>
            t('issues.setTextColorConfirm', {
              routes: t('count.routes', { count: entities.length }),
            }),
          run: async (entities, deps) =>
            describeCleanupValues(
              await applyCleanupValues(
                entities,
                deps.feed,
                t('fix.textColorLabel', { count: entities.length })
              )
            ),
        },
      ],
    },
  },
  UNUSED_ROW: {
    label: rowsLabel(t('issues.unused')),
    note: (group) => {
      const target = unusedTarget(group.file);
      if (!target) {
        throw new Error(`[FeedIssues] UNUSED_ROW on ${group.file}`);
      }
      const refs = usageRefs(target)
        .map((ref) => `${ref.table}.${ref.field}`)
        .join(', ');
      const note = t('issues.unusedNote', { refs });
      return group.file === 'stops.txt'
        ? `${note} ${t('issues.unusedStopsNote')}`
        : note;
    },
    detail: () => undefined,
    removes: (entities) => ({
      file: entities[0]?.file ?? 'feed',
      rows: entities.reduce(
        (sum, entity) => sum + (entity.cleanup?.removes ?? 0),
        0
      ),
    }),
    fix: {
      preview: (entities) => entities.map(() => ({ text: t('issues.delete') })),
      actions: [
        {
          id: 'delete-unused',
          label: t('issues.deleteUnused'),
          destructive: true,
          confirm: (entities) =>
            t('issues.deleteUnusedConfirm', {
              count: entities.length,
              file: entities[0]?.file ?? '',
            }),
          run: async (entities, deps) =>
            describeUnusedDelete(await deleteUnusedRows(entities, deps.feed)),
        },
      ],
    },
  },
  REDUNDANT_EXCEPTION: {
    label: () => t('issues.redundantExceptions'),
    note: () => t('issues.redundantExceptionsNote'),
    detail: (entity) => {
      const dates = entity.value.split(' ');
      const shown = dates
        .slice(0, CONFIG.ISSUE_DETAIL_DATES)
        .map(formatGtfsDate)
        .join(', ');
      const more = dates.length - CONFIG.ISSUE_DETAIL_DATES;
      return more > 0 ? shown + t('delete.andMore', { count: more }) : shown;
    },
    removes: serviceBoundRemoves,
    fix: {
      preview: (entities) =>
        entities.map((entity) => ({
          text: t('issues.deleteExceptions', {
            exceptions: t('count.exceptions', {
              count: entity.cleanup?.removes ?? 0,
            }),
          }),
        })),
      actions: [
        {
          id: 'delete-redundant-exceptions',
          label: t('issues.deleteRedundant'),
          destructive: true,
          confirm: (entities) =>
            t('issues.deleteRedundantConfirm', {
              exceptions: t('count.exceptions', {
                count: entities.reduce(
                  (sum, entity) => sum + (entity.cleanup?.removes ?? 0),
                  0
                ),
              }),
              services: t('count.services', { count: entities.length }),
            }),
          run: async (entities, deps) =>
            describeRedundantDelete(
              await deleteRedundantExceptions(entities, deps.feed)
            ),
        },
      ],
    },
  },
  DUPLICATE_SHAPE: duplicateKind(
    () => t('issues.duplicateShapes'),
    () => t('issues.duplicateShapesNote'),
    'shapes.txt'
  ),
  DUPLICATE_SERVICE: duplicateKind(
    () => t('issues.duplicateServices'),
    () => t('issues.duplicateServicesNote'),
    'calendar_dates.txt'
  ),
  DUPLICATE_STOP: duplicateKind(
    () => t('issues.duplicateStops'),
    () =>
      t('issues.duplicateStopsNote', {
        radius: CONFIG.DUPLICATE_STOP_RADIUS_M,
      }),
    'stops.txt'
  ),
  FEED_INFO_NARROWER_THAN_SERVICE: {
    label: (group) =>
      t(
        group.field === 'feed_start_date'
          ? 'issues.feedStartsLate'
          : 'issues.feedEndsEarly'
      ),
    note: () => t('issues.feedInfoWindowNote'),
    detail: () => undefined,
    fix: {
      preview: (entities) =>
        entities.map((entity) => ({
          from: formatGtfsDate(entity.value.trim()),
          to: formatGtfsDate(entity.cleanup?.after ?? entity.value),
        })),
      actions: [
        {
          id: 'widen-feed-dates',
          label: t('issues.widenFeedDates'),
          confirm: (entities) =>
            t('issues.widenFeedDatesConfirm', { field: entities[0]?.field }),
          run: async (entities, deps) =>
            describeCleanupValues(
              await applyCleanupValues(
                entities,
                deps.feed,
                t('fix.widenFeedDatesLabel', { field: entities[0]?.field })
              )
            ),
        },
      ],
    },
  },
  SERVICE_STARTS_BEFORE_FEED: {
    label: () => t('issues.servicesBeforeStart'),
    note: () => t('issues.servicesBeforeStartNote'),
    removes: serviceBoundRemoves,
    fix: {
      preview: serviceBoundPreview,
      actions: [serviceBoundAction('start_date')],
    },
  },
  SERVICE_ENDS_BEFORE_FEED: {
    label: () => t('issues.servicesBeforeEnd'),
    note: () => t('issues.servicesBeforeEndNote'),
    removes: serviceBoundRemoves,
    fix: {
      preview: serviceBoundPreview,
      actions: [serviceBoundAction('end_date')],
    },
  },
};

/** Codes already warned about for having no kind, so each warns once. */
const warnedCodes = new Set<string>();

/** The kind for a code, or a generic one built from the code itself. */
function issueKind(code: string): IssueKind {
  const kind = ISSUE_KINDS[code];
  if (kind) {
    return kind;
  }
  if (!warnedCodes.has(code)) {
    warnedCodes.add(code);
    console.warn(
      `[FeedIssues] no issue kind for ${code}, using a generic label`
    );
  }
  return { label: rowsLabel(code.toLowerCase().replace(/_/g, ' ')) };
}

/** Every group the last pass produced, most instances first. */
let currentGroups: IssueGroup[] = [];

/** The same groups, keyed by `file:code:field`. */
const groupsByKey = new Map<string, IssueGroup>();

/** The rows the last pass labelled its instances from. */
let publishedSource: FeedIssueRowSource | undefined;

const publishListeners = new Set<() => void>();

/** Run `listener` after every publish; returns the unsubscribe. */
export function onFeedIssuesPublished(listener: () => void): () => void {
  publishListeners.add(listener);
  return () => publishListeners.delete(listener);
}

/** The groups of the last pass. */
export function getFeedIssueGroups(): IssueGroup[] {
  return currentGroups;
}

/** One group of the last pass. */
export function getFeedIssueGroup(key: string): IssueGroup | undefined {
  return groupsByKey.get(key);
}

/** The actions a group offers. None without entities to act on. */
export function getIssueActions(group: IssueGroup): IssueKindAction[] {
  return group.entities.length > 0
    ? (issueKind(group.code).fix?.actions ?? [])
    : [];
}

/** A group's action, by the id its button carries. */
export function getIssueAction(
  group: IssueGroup,
  actionId: string
): IssueKindAction | undefined {
  return getIssueActions(group).find((action) => action.id === actionId);
}

/**
 * The revalidator and the staleness key the published issues were derived at.
 * `null` until the editor registers one, which is only the case before boot
 * finishes: until then a render draws the empty list rather than validating.
 */
let revalidator: FeedIssueRevalidator | null = null;
let validatedKey: string | null = null;

/** The pass currently running, if any. */
let pending: Promise<void> | null = null;

/** Bumped on every publish, so a caller can tell whether its wait published. */
let publishCount = 0;

/** One issue kind in one file / field, with every row it was raised on. */
export interface IssueGroup {
  file: string;
  code: string;
  field: string;
  severity: Extract<IssueSeverity, 'error' | 'warning' | 'cleanup'>;
  count: number;
  entities: ValidationEntity[];
  /** Messages raised without a row, e.g. a missing file. */
  loose: string[];
}

/** A group's key in the issue list and in `modal_table`. */
export function groupKey(group: IssueGroup): string {
  return `${group.file}:${group.code}:${group.field}`;
}

/**
 * Groups messages by file, code and field. Field is part of the key because a
 * single file raises INVALID_REFERENCE for several different columns, and
 * "stop_times rows with a stop_id that does not exist" is actionable where
 * "stop_times rows referencing a record that does not exist" is not.
 */
export function deriveFeedIssueGroups(
  results: ValidationResults
): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();
  const levels = [
    ['error', results.errors],
    ['warning', results.warnings],
    ['cleanup', results.cleanup],
  ] as const;
  for (const [severity, messages] of levels) {
    for (const message of messages) {
      const candidate: IssueGroup = {
        file: message.file ?? 'feed',
        code: message.code ?? 'UNKNOWN',
        field: message.field ?? '',
        severity,
        count: 0,
        entities: [],
        loose: [],
      };
      const key = groupKey(candidate);
      const group = groups.get(key) ?? candidate;
      group.count += 1;
      if (message.entity) {
        group.entities.push(message.entity);
      } else {
        group.loose.push(message.message);
      }
      groups.set(key, group);
    }
  }

  return [...groups.values()].sort((a, b) => b.count - a.count);
}

/** A group's label and note, from its kind. */
export function feedIssueGroupLabel(group: IssueGroup): {
  label: string;
  note?: string;
} {
  const kind = issueKind(group.code);
  return { label: kind.label(group), note: kind.note?.(group) };
}

/** The rows a group's fix would delete, or undefined when its kind has none. */
export function feedIssueRemoves(group: IssueGroup): RowsRemoved | undefined {
  return issueKind(group.code).removes?.(group.entities);
}

/** Spec anchor of a file's section, or nothing for a non-file group. */
function specUrl(file: string): string | undefined {
  return file.endsWith('.txt')
    ? `https://gtfs.org/documentation/schedule/reference/#${file.replace('.', '')}`
    : undefined;
}

/** A group's row in the Check issue list. */
export function feedIssueListRow(group: IssueGroup): IssueListRow {
  const { label, note } = feedIssueGroupLabel(group);
  return {
    key: groupKey(group),
    severity: group.severity,
    label,
    count: group.count,
    why: note,
    specUrl: specUrl(group.file),
  };
}

/** Where an instance's link goes. */
export type IssueNav =
  | { kind: 'page'; nav: string; id: string }
  | {
      kind: 'timetable';
      route_id: string;
      service_id: string;
      direction_id?: string;
    };

/** One instance of a group, with the entity it stands for. */
export interface FeedIssueInstance {
  instance: IssueInstance;
  /** Absent for a message raised without a row. */
  entity?: ValidationEntity;
  nav?: IssueNav;
}

/**
 * A group's instances, labelled from the rows of the last pass. Ids are the
 * entity's file, key and field (plus an occurrence count, as DUPLICATE_ID
 * raises the same key twice), so a selection follows a row across re-checks.
 * An instance the kind's fix previews gets that change, which makes it
 * selectable; the others only link to their page.
 */
export function feedIssueInstances(group: IssueGroup): FeedIssueInstance[] {
  const index = new RowIndex(publishedSource);
  const kind = issueKind(group.code);
  const changes = kind.fix?.preview(group.entities, publishedSource) ?? [];
  const seen = new Map<string, number>();
  const out: FeedIssueInstance[] = group.entities.map((entity, i) => {
    const base = `${entity.file}|${entity.id}|${entity.field}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const { label, nav } = describeEntity(entity, index);
    const instance: IssueInstance = {
      id: n === 0 ? base : `${base}#${n}`,
      label,
      detail: kind.detail
        ? kind.detail(entity)
        : `${entity.field}: ${formatIssueValue(entity.value)}`,
      link: nav !== undefined,
    };
    const change = changes[i];
    if (change) {
      instance.change = change;
    }
    return { instance, entity, nav };
  });
  group.loose.forEach((message, i) => {
    out.push({ instance: { id: `loose#${i}`, label: message } });
  });
  return out;
}

/** The offending row's display label and where its link goes. */
function describeEntity(
  entity: ValidationEntity,
  index: RowIndex
): { label: string; nav?: IssueNav } {
  const page = ENTITY_PAGES[entity.file];
  const row = index.get(entity.file, entity.id);
  const table = entity.file.replace(/\.txt$/, '');
  const label = row
    ? renderOptionLabel(getEntityDisplay(table, row as Record<string, string>))
    : entity.id || entity.file;

  if (page && row && String(row[page.idField] ?? '') !== '') {
    return {
      label,
      nav: { kind: 'page', nav: page.nav, id: String(row[page.idField]) },
    };
  }
  if (entity.file === 'calendar.txt' && !row && entity.id !== '') {
    // A service defined only in calendar_dates.txt still has its page.
    return { label, nav: { kind: 'page', nav: 'service', id: entity.id } };
  }
  if (entity.file === 'trips.txt' && row) {
    return { label, nav: timetableNav(row) };
  }
  if (entity.file === 'frequencies.txt' && row) {
    // A headway period is edited in the timetable band of its trip's
    // timetable, so it navigates by the trip's route and service. A period
    // whose trip does not exist has nothing to open.
    const trip = index.get('trips.txt', String(row.trip_id ?? ''));
    return { label, nav: trip ? timetableNav(trip) : undefined };
  }
  return { label };
}

/**
 * Where a trips.txt row's link goes.
 *
 * A trip has no page of its own: it is shown inside the timetable for its
 * route and service, which takes three fields off the row rather than the one
 * id `ENTITY_PAGES` carries. A trip missing either id has no timetable to open.
 */
function timetableNav(row: Record<string, unknown>): IssueNav | undefined {
  const route_id = String(row.route_id ?? '');
  const service_id = String(row.service_id ?? '');
  if (route_id === '' || service_id === '') {
    return undefined;
  }
  const direction_id = String(row.direction_id ?? '');
  return {
    kind: 'timetable',
    route_id,
    service_id,
    ...(direction_id !== '' && { direction_id }),
  };
}

/**
 * The offending value, made readable. A value whose problem is invisible
 * (surrounding whitespace, an embedded newline from a quoted CSV field) is
 * quoted with its control characters escaped, so "20261231\n" does not read as
 * a perfectly good date.
 *
 * Shared with the use sites (the read-only field tooltips, the picker's
 * synthetic option) so a broken value never renders as a clean id in one place
 * and a quoted one in another.
 */
export function formatIssueValue(value: string): string {
  if (value === '') {
    return '(empty)';
  }
  const hasControlChar = [...value].some((char) => char.charCodeAt(0) < 32);
  if (hasControlChar || value !== value.trim()) {
    return JSON.stringify(value);
  }
  return value;
}

/**
 * Rows by file and primary key, from the mirrors. A worker-only table gives
 * no row, so its issues are labelled by id.
 */
class RowIndex {
  constructor(private readonly source?: FeedIssueRowSource) {}

  get(file: string, id: string): Record<string, unknown> | undefined {
    if (!this.source || id === '') {
      return undefined;
    }
    if (!file.endsWith('.txt')) {
      return undefined;
    }
    const table = file.slice(0, -'.txt'.length);
    if (!this.source.isMirrored(table)) {
      return undefined;
    }
    return this.source.byKey(table, id) ?? undefined;
  }
}

// ─── Issues by row ────────────────────────────────────────────────────────────
// The use sites (entity pages, the timetable) ask what the last pass raised
// on the row they are about to render, by file and primary key.

/** One issue raised on a row, with the group the Check modal opens on. */
export interface RowIssue {
  key: string;
  code: string;
  severity: IssueGroup['severity'];
  entity: ValidationEntity;
}

const issuesByRow = new Map<string, RowIssue[]>();

/** The timetable's files: a publish that changes their issues redraws it. */
const TIMETABLE_FILES = new Set(['trips.txt', 'stop_times.txt']);

let timetableIssueSig = '';

/** Bumped by a publish that changes the issues on trips or stop_times rows. */
let timetableIssuesVersion = 0;

/** Moves when a publish changes the issues the timetable marks. */
export function getTimetableIssuesVersion(): number {
  return timetableIssuesVersion;
}

function rowKey(file: string, id: string): string {
  return `${file}:${id}`;
}

const SEVERITY_RANK: Record<RowIssue['severity'], number> = {
  error: 0,
  warning: 1,
  cleanup: 2,
};

/** Index the groups' entities by row. */
function indexRowIssues(groups: IssueGroup[]): void {
  issuesByRow.clear();
  const timetableParts: string[] = [];
  for (const group of groups) {
    const key = groupKey(group);
    for (const entity of group.entities) {
      const row = rowKey(entity.file, entity.id);
      const issue: RowIssue = {
        key,
        code: group.code,
        severity: group.severity,
        entity,
      };
      issuesByRow.set(row, [...(issuesByRow.get(row) ?? []), issue]);
      if (TIMETABLE_FILES.has(entity.file)) {
        timetableParts.push(`${key}|${entity.id}|${entity.value}`);
      }
    }
  }
  for (const issues of issuesByRow.values()) {
    issues.sort(
      (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    );
  }
  const sig = timetableParts.join('\n');
  if (sig !== timetableIssueSig) {
    timetableIssueSig = sig;
    timetableIssuesVersion += 1;
  }
}

/**
 * Publish the groups the Check modal lists, index them by row so the use
 * sites can mark them, and tell the listeners.
 */
function publishFeedIssues(
  results: ValidationResults,
  source?: FeedIssueRowSource
): void {
  currentGroups = deriveFeedIssueGroups(results);
  groupsByKey.clear();
  for (const group of currentGroups) {
    groupsByKey.set(groupKey(group), group);
  }
  indexRowIssues(currentGroups);
  publishedSource = source;
  validatedKey = revalidator?.getStalenessKey() ?? null;
  publishCount += 1;
  for (const listener of publishListeners) {
    try {
      listener();
    } catch (error) {
      console.error('[FeedIssues] publish listener failed:', error);
    }
  }
}

export function setFeedIssueRevalidator(next: FeedIssueRevalidator): void {
  revalidator = next;
}

/** Whether the published issues are behind the feed (a pass is due). */
export function feedIssuesNeedRefresh(): boolean {
  return revalidator !== null && revalidator.getStalenessKey() !== validatedKey;
}

/**
 * Re-run validation now if the feed has changed since the issues were
 * published.
 *
 * The scheduled pass (`scheduleFeedIssuePass`) calls this once edits settle;
 * callers that act on the issues (the Check modal, export) call it directly so
 * they never act on a pass that is behind the feed.
 *
 * The patch version is half the staleness watermark because every user edit
 * goes through the patch log, and it moves on undo, redo and jump too, so
 * undoing a fix brings the issue back. The feed generation is the other half:
 * the patch version resets to 0 on a feed swap, so a fresh unedited feed and
 * the empty boot scaffold both read 0 and the version alone would report "not
 * stale" while these issues describe a feed that is no longer loaded.
 *
 * The pass yields to the event loop, so callers arriving during one are
 * serialized behind it rather than sweeping every table alongside it, and a
 * pass whose key moved on while it ran is discarded instead of published.
 *
 * @returns Whether new issues were published while this call waited
 */
export async function refreshFeedIssuesIfStale(): Promise<boolean> {
  if (!revalidator) {
    return false;
  }
  const publishedBefore = publishCount;
  // Wait out a pass that is already running rather than sweeping every table
  // alongside it. At boot the home panel asks once against the empty scaffold
  // and again once the stored feed is restored, and those two used to overlap.
  while (pending) {
    await pending;
  }

  const active = revalidator;
  const key = active.getStalenessKey();
  if (key === validatedKey) {
    return publishCount !== publishedBefore;
  }
  console.log(
    `[FeedIssues] revalidating: issues are from ${validatedKey}, feed is at ${key}`
  );
  const start = performance.now();
  pending = active
    .validate()
    .then((results) => {
      // The feed moved on while the pass ran. Publishing now would stamp these
      // results with the key they no longer describe, leaving issues from a
      // feed that is not loaded looking current. Drop them; the next caller
      // sees the key is still stale and revalidates.
      if (active.getStalenessKey() !== key) {
        console.warn(
          `[FeedIssues] discarding pass from ${key}: feed is now at ${active.getStalenessKey()}`
        );
        return;
      }
      publishFeedIssues(results, active.source);
      console.log(
        `[FeedIssues] revalidated in ${Math.round(performance.now() - start)}ms`
      );
    })
    .finally(() => {
      pending = null;
    });
  await pending;
  return publishCount !== publishedBefore;
}

/** The debounce timer of the scheduled pass, while it is counting down. */
let passTimer: ReturnType<typeof setTimeout> | null = null;

/** Cancels the scheduled pass's idle callback, while it is waiting. */
let cancelPassIdle: (() => void) | null = null;

/** Told after each scheduled pass, with the error if it failed. */
const passSettledListeners = new Set<(error?: unknown) => void>();

function passScheduled(): boolean {
  return passTimer !== null || cancelPassIdle !== null;
}

/**
 * Validate once the feed has been quiet for `VALIDATE_DEBOUNCE_MS` and the
 * browser is idle. Called after a feed load and after every patch (undo and
 * redo included); each call restarts the countdown, so a burst of edits costs
 * one pass.
 */
export function scheduleFeedIssuePass(): void {
  if (passTimer !== null) {
    clearTimeout(passTimer);
  }
  cancelPassIdle?.();
  cancelPassIdle = null;
  passTimer = setTimeout(() => {
    passTimer = null;
    cancelPassIdle = runWhenIdle(() => {
      cancelPassIdle = null;
      void runScheduledPass();
    });
  }, CONFIG.VALIDATE_DEBOUNCE_MS);
}

async function runScheduledPass(): Promise<void> {
  let failure: unknown;
  try {
    await refreshFeedIssuesIfStale();
  } catch (error) {
    console.error('[FeedIssues] scheduled pass failed:', error);
    failure = error;
  }
  // A pass discarded because the feed moved on: the edit that moved it has
  // normally scheduled the next one already.
  if (failure === undefined && feedIssuesNeedRefresh() && !passScheduled()) {
    scheduleFeedIssuePass();
  }
  for (const listener of passSettledListeners) {
    listener(failure);
  }
}

/**
 * Resolve once the published issues describe the feed as it is, or once
 * `stillWanted` turns false. Waits on the scheduled pass rather than running
 * one, scheduling it if none is due. Rejects if a scheduled pass fails.
 */
export async function waitForCurrentFeedIssues(
  stillWanted: () => boolean
): Promise<void> {
  while (stillWanted() && feedIssuesNeedRefresh()) {
    if (!passScheduled()) {
      scheduleFeedIssuePass();
    }
    await new Promise<void>((resolve, reject) => {
      const listener = (error?: unknown): void => {
        passSettledListeners.delete(listener);
        if (error === undefined) {
          resolve();
        } else {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      };
      passSettledListeners.add(listener);
    });
  }
}

/**
 * Drop a reference from the index once it has been repointed, so the use site
 * stops showing it as broken without waiting for the next validation pass.
 */
export function markReferenceResolved(
  file: string,
  field: string,
  value: string
): void {
  for (const [row, issues] of issuesByRow) {
    const kept = issues.filter(
      (issue) =>
        !(
          issue.code === 'INVALID_REFERENCE' &&
          issue.entity.file === file &&
          issue.entity.field === field &&
          issue.entity.value === value
        )
    );
    if (kept.length === 0) {
      issuesByRow.delete(row);
    } else if (kept.length !== issues.length) {
      issuesByRow.set(row, kept);
    }
  }
}

/** Every issue the last pass raised on one row, errors first. */
export function getRowIssues(file: string, recordId: string): RowIssue[] {
  return issuesByRow.get(rowKey(file, recordId)) ?? [];
}

/** The issues on one field of one row, errors first. */
export function getFieldIssues(
  file: string,
  recordId: string,
  field: string
): RowIssue[] {
  return getRowIssues(file, recordId).filter(
    (issue) => issue.entity.field === field
  );
}

/**
 * What a row's issue lines show, so a page can tell whether a publish changed
 * them and it needs a redraw.
 */
export function rowIssueSignature(file: string, recordId: string): string {
  return getRowIssues(file, recordId)
    .map((issue) => `${issue.key}=${issue.entity.value}`)
    .join('\n');
}

/** daisyUI classes per severity: badge, and a field box's border. */
const SEVERITY_CLASSES: Record<
  RowIssue['severity'],
  { badge: string; field: string; text: string; line: string }
> = {
  error: {
    badge: 'badge-error',
    field: 'text-error border-error',
    text: 'text-error font-semibold',
    line: 'border-error/40 bg-error/10',
  },
  warning: {
    badge: 'badge-warning',
    field: 'border-warning',
    text: 'text-warning font-semibold',
    line: 'border-warning/40 bg-warning/10',
  },
  cleanup: {
    badge: 'badge-info',
    field: 'border-info',
    text: 'text-info',
    line: 'border-info/40 bg-info/10',
  },
};

/** The attributes the Check link listener opens an issue's group by. */
function checkLinkAttrs(issue: RowIssue): string {
  return `data-check-issue="${escapeHtml(issue.key)}" data-check-row="${escapeHtml(issue.entity.id)}"`;
}

/** One issue line's detail: what is wrong with which field. */
function rowIssueDetail(issue: RowIssue): string {
  const { entity } = issue;
  if (issue.code === 'INVALID_REFERENCE') {
    return t('issues.danglingRef', {
      field: entity.field,
      value: formatIssueValue(entity.value),
    });
  }
  const kind = issueKind(issue.code);
  if (kind.detail) {
    return kind.detail(entity) ?? '';
  }
  return entity.field
    ? `${entity.field}: ${formatIssueValue(entity.value)}`
    : '';
}

function rowIssueLabel(issue: RowIssue): string {
  const group = getFeedIssueGroup(issue.key);
  return group ? feedIssueGroupLabel(group).label : issue.code;
}

/**
 * The issue lines at the top of an entity page: one per issue on its row, each
 * opening Check on that issue, scoped to the row. Always renders its slot, so
 * a publish that raises the first issue can tell the page is behind.
 */
export function renderRowIssues(file: string, recordId: string): string {
  const lines = getRowIssues(file, recordId).map((issue) => {
    const classes = SEVERITY_CLASSES[issue.severity];
    const detail = rowIssueDetail(issue);
    return `
      <button type="button" class="flex w-full items-start gap-2 rounded-box border ${classes.line} px-2 py-1 text-left text-xs hover:brightness-95" ${checkLinkAttrs(issue)}>
        <span class="badge badge-xs ${classes.badge} mt-0.5 shrink-0">${escapeHtml(severityLabel(issue.severity))}</span>
        <span class="min-w-0">
          <span class="block">${escapeHtml(rowIssueLabel(issue))}</span>
          ${detail ? `<span class="block opacity-70 break-all">${escapeHtml(detail)}</span>` : ''}
        </span>
      </button>`;
  });
  return `<div class="space-y-1" data-row-issues data-file="${escapeHtml(file)}" data-row="${escapeHtml(recordId)}" data-sig="${escapeHtml(rowIssueSignature(file, recordId))}">${lines.join('')}</div>`;
}

/** How a field or row with issues is marked; all empty without issues. */
export interface IssueMarking {
  /** A badge button opening Check on the worst issue. */
  marker: string;
  /** Border and text classes for an entity page's field box. */
  fieldClass: string;
  /** Text classes for a timetable value. */
  textClass: string;
  /** One line per issue: its label and detail. */
  titles: string[];
}

function markIssues(issues: RowIssue[]): IssueMarking {
  if (issues.length === 0) {
    return { marker: '', fieldClass: '', textClass: '', titles: [] };
  }
  const worst = issues[0];
  const classes = SEVERITY_CLASSES[worst.severity];
  const titles = issues.map((issue) =>
    [rowIssueLabel(issue), rowIssueDetail(issue)].filter(Boolean).join(': ')
  );
  const title = escapeHtml(titles.join('\n'));
  return {
    marker: `<button type="button" tabindex="-1" class="badge badge-xs ${classes.badge} cursor-pointer" data-field-issue-marker ${checkLinkAttrs(worst)} title="${title}" aria-label="${title}">!</button>`,
    fieldClass: classes.field,
    textClass: classes.text,
    titles,
  };
}

/** A field's marking, from its worst issue. */
export function fieldIssueMarker(
  file: string,
  recordId: string,
  field: string
): IssueMarking {
  return markIssues(getFieldIssues(file, recordId, field));
}

/** A whole row's marking, from its worst issue on any field. */
export function rowIssueMarker(file: string, recordId: string): IssueMarking {
  return markIssues(getRowIssues(file, recordId));
}
