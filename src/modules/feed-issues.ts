/**
 * Feed issues.
 *
 * Turns the validator's per-row messages into groups (one per issue kind and
 * file / field) and their instances, which the Check modal lists, and holds the
 * latest set so nothing re-runs validation on every draw (a full pass walks
 * stop_times). `ISSUE_KINDS` gives each issue code its label, note and,
 * optionally, a fix: a preview of what it changes on each instance and the
 * actions that apply it to a selection.
 *
 * Severities are the validator's three: error, warning and info. Most infos
 * are cleanups, changes that make the feed smaller or tidier (shapes that
 * simplify, unused rows, duplicates); the sweep works out the value, which
 * the kind previews.
 */

import type { ValidationEntity, ValidationResults } from './gtfs-validator';
import {
  ruleSeverityLabel,
  type IssueListRow,
  type IssueRule,
  type IssueSeverity,
} from 'gtfs-zone-web-common/ui/issue-list';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { getNaturalKeyField } from 'gtfs-zone-web-common/gtfs/spec/primary-keys';
import {
  instanceSummary,
  type InstanceChange,
  type InstanceLink,
  type InstanceText,
  type IssueInstance,
  type IssueInstanceMember,
} from 'gtfs-zone-web-common/ui/instance-list';
import { timetableModalState, type PageState } from '../types/page-state';
import { pageStateHref } from './page-state-manager';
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
import { describeShapeSimplify, simplifyShapes } from '../utils/shape-simplify';
import { issueText, issueTextHtml } from '../utils/issue-text';
import { formatDistance, formatSpeed, getUnits } from '../utils/units';
import { CHILD_FAR_M, CHILD_TOO_FAR_M } from '../utils/stop-rules';
import {
  TRANSFER_FAR_M,
  TRANSFER_TOO_FAR_M,
  TRANSFER_WALK_MPS,
} from '../utils/transfer-rules';
import { MAX_DISTANCE_OVER_MAX_SPEED_KM } from '../utils/deep-rules/trip-rules';
import { DEFAULT_MATCHER_SETTINGS } from '../utils/deep-rules/shape-matching';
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
import {
  describeRouteNetworkFix,
  fixRouteNetworkIds,
} from '../utils/route-network-fix';
import { formatGtfsDate } from '../utils/gtfs-date';
import { getEntityDisplay, renderOptionLabel } from '../utils/entity-display';
import { CONFIG } from '../config';
import { FARES_TABLES } from '../utils/fares-tables';
import { getShapeTolerance } from '../utils/shape-tolerance';
import { runWhenIdle } from '../utils/run-when-idle';
import type { EditorFeed } from '../feed/editor-feed';
import { t, tHtml } from '../i18n/messages';
import { gtfsName } from 'gtfs-zone-web-common/gtfs/field';
import { fillHtml, htmlText } from '../utils/html-text';
import {
  ISSUE_CODES,
  validatorRuleUrl,
  validatorSeverity,
  type IssueCode,
} from '../utils/issue-codes';

/** Rows for the entity labels: the feed's mirrors. */
export type FeedIssueRowSource = EditorFeed;

/**
 * What `refreshFeedIssuesIfStale` needs to re-run a pass on its own: the
 * validator, the rows for the labels, a key that tells it whether the feed
 * has moved since the last pass, and the loaded feed's generation (null with
 * no feed open).
 */
export interface FeedIssueRevalidator {
  validate(
    onProgress: (pass: string, progress: number) => void
  ): Promise<ValidationResults>;
  source: FeedIssueRowSource;
  getStalenessKey(): string;
  getFeedGeneration(): number | null;
}

/**
 * Where the next published issues are: a pass running (its pass name and
 * progress, 0 to 1), or scheduled passes held for the map.
 */
export type FeedIssuePassProgress =
  | { waiting: false; pass: string; value: number }
  | { waiting: true; pass: ''; value: 0 };

/**
 * Files whose rows have their own page, and the page-state key to navigate by.
 * A file absent here still lists its offending rows, just without a link.
 * trips.txt is the one exception, handled by `timetableNav`: a trip has no
 * page but does have a timetable to open.
 */
const ENTITY_PAGES: Record<
  string,
  { idField: string; page(id: string): PageState }
> = {
  'agency.txt': {
    idField: 'agency_id',
    page: (agency_id) => ({ type: 'agency', agency_id }),
  },
  'routes.txt': {
    idField: 'route_id',
    page: (route_id) => ({ type: 'route', route_id }),
  },
  'stops.txt': {
    idField: 'stop_id',
    page: (stop_id) => ({ type: 'stop', stop_id }),
  },
  'calendar.txt': {
    idField: 'service_id',
    page: (service_id) => ({ type: 'service', service_id }),
  },
  'calendar_dates.txt': {
    idField: 'service_id',
    page: (service_id) => ({ type: 'service', service_id }),
  },
  'pathways.txt': {
    idField: 'pathway_id',
    page: (pathway_id) => ({ type: 'pathway', pathway_id }),
  },
  'shapes.txt': {
    idField: 'shape_id',
    page: (shape_id) => ({ type: 'shape', shape_id }),
  },
};

/**
 * shapes.txt codes raised once per shape, keyed by shape_id. The other
 * shapes.txt codes key one point (`shape_id:shape_pt_sequence`) and stay
 * unlinked, as shapes.txt rows are not mirrored.
 */
const WHOLE_SHAPE_CODES: ReadonlySet<IssueCode> = new Set<IssueCode>([
  'shape_simplifiable',
  'duplicate_shape',
  'unused_shape',
]);

/** A distance for a Check label, in the current units. */
function distanceLabel(metres: number): string {
  return formatDistance(metres, getUnits());
}

/** The href of an id's page, or undefined when its file has no page. */
function idHref(file: string, id: string): string | undefined {
  const page = ENTITY_PAGES[file];
  return page && id !== '' ? pageStateHref(page.page(id)) : undefined;
}

/** An id as an instance text part: linked when its file has a page. */
function idPart(file: string, id: string): string | InstanceLink {
  const href = idHref(file, id);
  return href ? { text: id, href } : id;
}

/** Marks where `withLink` puts the link in a message. */
const LINK_SLOT = '\u0000';

/** A message with `LINK_SLOT` in it, the slot replaced by `link`. */
function withLink(message: string, link: string | InstanceLink): InstanceText {
  const [before, after] = message.split(LINK_SLOT);
  if (after === undefined) {
    throw new Error(`[FeedIssues] message has no link slot: ${message}`);
  }
  return [before, link, after];
}

/**
 * One action of an issue kind, run on the selected instances only, and only on
 * those the kind's preview gives a change.
 */
export interface IssueKindAction {
  id: string;
  /** The action's name in the fix choice. */
  label: string;
  /**
   * The apply button's text, also the confirm title: verb, count and what
   * one instance is ("Delete 3 rows").
   */
  apply(selected: readonly IssueInstance[]): string;
  /** Deletes rows, so the confirm button is red. */
  destructive?: boolean;
  /** The confirm modal's body as HTML, stating how many rows the run touches. */
  confirm(entities: ValidationEntity[]): string;
  /** Writes one patch and returns the result notification's text. */
  run(entities: ValidationEntity[], deps: EditableTableDeps): Promise<string>;
}

/** An issue kind's automatic fix. */
export interface IssueKindFix {
  /**
   * What the fix would change on each entity, in the same order. Undefined
   * for an entity it would leave alone, which then lists dimmed and cannot be selected.
   */
  preview(
    entities: ValidationEntity[],
    source: FeedIssueRowSource | undefined
  ): (InstanceChange | undefined)[];
  actions: IssueKindAction[];
}

export interface IssueKind {
  /** HTML: names in the `.gtfs-name` style. */
  label(group: IssueGroup): string;
  /** HTML, like `label`. */
  note?(group: IssueGroup): string | undefined;
  /** An instance's detail line; default `field: value`. */
  detail?(entity: ValidationEntity): InstanceText | undefined;
  /** The rows an instance groups, listed under it in place of its detail. */
  members?(entity: ValidationEntity): IssueInstanceMember[];
  /**
   * One level 1 row for the code across every file and column: each instance
   * is a file, labelled by its name, with the column as its detail.
   */
  oneRow?: boolean;
  /**
   * The issue is about the whole row: an entity page marks it on the row's key
   * field, or beside the page title when the file has no single key field.
   */
  wholeRow?: boolean;
  fix?: IssueKindFix;
  /** The rows the fix would delete across every entity, for Storage. */
  removes?(entities: ValidationEntity[]): RowsRemoved;
}

/** Rows a cleanup would delete from one file. */
interface RowsRemoved {
  file: string;
  rows: number;
}

/** Keys of the cleanup groups the bulk-tool buttons open Check on. */
export const CLEANUP_KEYS = {
  simplifyShapes: 'shapes.txt:shape_simplifiable:shape_id',
} as const;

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

/** `items` joined by ", ", those past `shown` collapsed behind "and N more". */
function collapsedList(items: string[], shown: number): InstanceText {
  const head = items.slice(0, shown).join(', ');
  const rest = items.slice(shown);
  return rest.length > 0
    ? [head, { more: [`, ${rest.join(', ')}`], count: rest.length }]
    : head;
}

/** `issues.rows` as HTML, with `textHtml` (already HTML) in its `{text}`. */
function rowsHtml(file: string, textHtml: string): string {
  return fillHtml(tHtml('issues.rows', { file }), { text: textHtml });
}

/** `${file} rows ${text}`, the shape most labels take; `text` is HTML. */
function rowsLabel(text: string): IssueKind['label'] {
  return (group) => rowsHtml(group.file, text);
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
    wholeRow: true,
    detail: (entity) => {
      // Only the tooltip shows this; the instance list has the members.
      const ids = collapsedList(
        entity.cleanup?.members ?? [],
        CONFIG.ISSUE_DETAIL_IDS
      );
      return t('issues.copies', { ids: instanceSummary(ids) });
    },
    members: (entity) =>
      (entity.cleanup?.members ?? []).map((id) => {
        const href = idHref(entity.file, id);
        return href ? { label: id, href } : { label: id };
      }),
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
          text: withLink(
            t('issues.mergeInto', {
              count: entity.cleanup?.members?.length ?? 0,
              keep: LINK_SLOT,
            }),
            idPart(entity.file, entity.id)
          ),
        })),
      actions: [
        {
          id: 'merge-duplicates',
          label: t('issues.merge'),
          apply: (selected) =>
            t('issues.mergeApply', {
              count: selected.reduce(
                (sum, instance) => sum + (instance.members?.length ?? 0),
                0
              ),
            }),
          destructive: true,
          confirm: (entities) =>
            tHtml('issues.mergeConfirm', {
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

/** `${file} rows ${text}`, naming the field when the group has one; HTML. */
function fieldLabel(
  withField: (field: string) => string,
  without: string
): IssueKind['label'] {
  return (group) =>
    rowsHtml(group.file, group.field ? withField(group.field) : without);
}

/**
 * A deep pass notice: its detail is the message the rule wrote, formatted in
 * the current units when it carries `text`.
 */
function deepKind(text: string, wholeRow = false): IssueKind {
  return {
    label: rowsLabel(text),
    detail: (entity) =>
      entity.text
        ? issueText(entity.text, getUnits())
        : (entity.detail ?? [{ name: entity.field }, `: ${entity.value}`]),
    ...(wholeRow && { wholeRow }),
  };
}

/** The unclean-value notices: one fix for all three. */
function uncleanKind(label: IssueKind['label']): IssueKind {
  return {
    label,
    note: () => tHtml('issues.hiddenWhitespaceNote'),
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
          apply: (selected) => t('issues.fixApply', { count: selected.length }),
          confirm: (entities) =>
            tHtml('issues.fixConfirm', {
              values: t('issues.values', { count: entities.length }),
            }),
          run: async (entities, deps) =>
            describeWhitespaceFix(
              await applyWhitespaceFix(entities, deps.feed)
            ),
        },
      ],
    },
  };
}

/** An unclean-value label: `key` names the field, `fallback` does not. */
function uncleanLabel(
  key:
    | 'issues.hiddenWhitespaceField'
    | 'issues.newLineField'
    | 'issues.nonPrintableField'
): IssueKind['label'] {
  return (group) =>
    tHtml(key, { file: group.file, field: group.field || t('issues.value') });
}

/** The unused-row cleanups: one delete for every file. */
function unusedKind(label: IssueKind['label']): IssueKind {
  return {
    label,
    wholeRow: true,
    note: (group) => {
      const target = unusedTarget(group.file);
      if (!target) {
        throw new Error(`[FeedIssues] unused rows on ${group.file}`);
      }
      const refs = usageRefs(target)
        .map((ref) => gtfsName(`${ref.table}.${ref.field}`))
        .join(', ');
      const note = fillHtml(tHtml('issues.unusedNote'), { refs });
      return group.file === 'stops.txt'
        ? `${note} ${tHtml('issues.unusedStopsNote')}`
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
          apply: (selected) =>
            t('issues.deleteRowsApply', { count: selected.length }),
          destructive: true,
          confirm: (entities) =>
            tHtml('issues.deleteUnusedConfirm', {
              count: entities.length,
              file: entities[0]?.file ?? '',
            }),
          run: async (entities, deps) =>
            describeUnusedDelete(await deleteUnusedRows(entities, deps.feed)),
        },
      ],
    },
  };
}

/** A prior-notice field the booking type forbids. */
function bookingForbiddenKind(type: string): IssueKind {
  return { label: rowsLabel(tHtml('issues.bookingForbidden', { type })) };
}

/** A field a pickup/drop-off window forbids. */
function windowForbiddenKind(field: string): IssueKind {
  return { label: rowsLabel(tHtml('issues.flexForbidden', { field })) };
}

/** A missing prior-notice field. */
function missingNamedKind(field: string): IssueKind {
  return { label: rowsLabel(tHtml('issues.missingNamed', { field })) };
}

const invalidCodeKind: IssueKind = {
  label: (group) =>
    tHtml('issues.invalidCode', {
      file: group.file,
      field: group.field || t('issues.value'),
    }),
};

const ISSUE_KINDS: Record<IssueCode, IssueKind> = {
  missing_required_field: {
    label: fieldLabel(
      (field) => tHtml('issues.missingNamed', { field }),
      tHtml('issues.missingRequiredField')
    ),
  },
  missing_required_agency_id: {
    label: rowsLabel(tHtml('issues.missingAgencyId')),
  },
  inconsistent_agency_timezone: {
    label: rowsLabel(tHtml('issues.agencyTimezoneMismatch')),
  },
  inconsistent_agency_lang: {
    label: rowsLabel(tHtml('issues.agencyLangMismatch')),
  },
  feed_info_lang_and_agency_lang_mismatch: {
    label: rowsLabel(tHtml('issues.feedLangMismatch')),
  },
  missing_feed_contact_email_and_url: {
    label: rowsLabel(tHtml('issues.feedContactMissing')),
  },
  missing_feed_info_date: {
    label: rowsLabel(tHtml('issues.feedDateMissing')),
  },
  attribution_without_role: {
    label: rowsLabel(tHtml('issues.attributionWithoutRole')),
  },
  route_short_name_too_long: {
    label: rowsLabel(tHtml('issues.routeShortNameTooLong')),
  },
  route_long_name_contains_short_name: {
    label: rowsLabel(tHtml('issues.routeLongNameContainsShort')),
  },
  same_name_and_description_for_route: {
    label: rowsLabel(tHtml('issues.routeDescIsName')),
  },
  route_color_contrast: {
    label: rowsLabel(tHtml('issues.routeColorContrast')),
  },
  duplicate_route_name: {
    label: rowsLabel(tHtml('issues.duplicateRouteName')),
  },
  same_route_and_agency_url: {
    label: rowsLabel(tHtml('issues.routeUrlIsAgencyUrl')),
  },
  same_stop_and_agency_url: {
    label: rowsLabel(tHtml('issues.stopUrlIsAgencyUrl')),
  },
  same_stop_and_route_url: {
    label: rowsLabel(tHtml('issues.stopUrlIsRouteUrl')),
  },
  missing_bike_allowance: { label: rowsLabel(tHtml('issues.bikeAllowance')) },
  translation_unexpected_value: {
    label: rowsLabel(tHtml('issues.translationUnexpectedValue')),
  },
  route_both_short_and_long_name_missing: {
    label: rowsLabel(tHtml('issues.routeNameMissing')),
  },
  missing_stop_name: { label: rowsLabel(tHtml('issues.missingStopName')) },
  stop_without_location: {
    label: rowsLabel(tHtml('issues.stopWithoutLocation')),
  },
  station_with_parent_station: {
    label: rowsLabel(tHtml('issues.stationWithParent')),
  },
  location_without_parent_station: {
    label: rowsLabel(tHtml('issues.parentRequired')),
  },
  wrong_parent_location_type: {
    label: rowsLabel(tHtml('issues.wrongParentType')),
  },
  stop_access_specified_for_incorrect_location: {
    label: rowsLabel(tHtml('issues.accessIncorrectLocation')),
  },
  stop_access_specified_for_stop_with_no_parent_station: {
    label: rowsLabel(tHtml('issues.accessNoParent')),
  },
  location_with_unexpected_stop_time: {
    label: rowsLabel(tHtml('issues.unexpectedStopTime')),
  },
  missing_level_id: { label: rowsLabel(tHtml('issues.missingLevel')) },
  bidirectional_exit_gate: {
    label: rowsLabel(tHtml('issues.bidirectionalExitGate')),
  },
  pathway_to_wrong_location_type: {
    label: rowsLabel(tHtml('issues.pathwayToStation')),
  },
  pathway_to_platform_with_boarding_areas: {
    label: rowsLabel(tHtml('issues.pathwayToPlatformWithBoardingAreas')),
  },
  pathway_to_stop_with_access_outside_of_station_pathways: {
    label: rowsLabel(tHtml('issues.pathwayToStreetAccessStop')),
  },
  pathway_unreachable_location: {
    label: rowsLabel(tHtml('issues.pathwayUnreachable')),
  },
  transfer_with_invalid_stop_location_type: {
    label: rowsLabel(tHtml('issues.transferStopType')),
  },
  transfer_with_invalid_trip_and_route: {
    label: rowsLabel(tHtml('issues.transferTripAndRoute')),
  },
  transfer_with_invalid_trip_and_stop: {
    label: rowsLabel(tHtml('issues.transferTripAndStop')),
  },
  same_name_and_description_for_stop: {
    label: rowsLabel(tHtml('issues.sameNameAndDescription')),
  },
  child_stop_too_far_from_parent_station: {
    label: rowsLabel(
      tHtml('issues.childStopTooFar', {
        distance: distanceLabel(CHILD_TOO_FAR_M),
      })
    ),
  },
  irrelevant_max_slope_set_for_pathway_mode: {
    label: rowsLabel(tHtml('issues.irrelevantMaxSlope')),
  },
  pathway_loop: { label: rowsLabel(tHtml('issues.pathwayLoop')) },
  pathway_dangling_generic_node: {
    label: rowsLabel(tHtml('issues.pathwayDanglingNode')),
  },
  transfer_distance_too_large: {
    label: rowsLabel(
      tHtml('issues.transferTooFar', {
        distance: distanceLabel(TRANSFER_TOO_FAR_M),
      })
    ),
  },
  transfer_with_suspicious_mid_trip_in_seat: {
    label: rowsLabel(tHtml('issues.transferMidTripInSeat')),
  },
  inconsistent_route_type_for_in_seat_transfer: {
    label: rowsLabel(tHtml('issues.transferInSeatRouteType')),
  },
  platform_without_parent_station: {
    label: rowsLabel(tHtml('issues.platformWithoutParent')),
  },
  parent_station_missing_timezone: {
    label: rowsLabel(tHtml('issues.parentMissingTimezone')),
  },
  child_stop_far_from_parent_station: {
    label: rowsLabel(
      tHtml('issues.childStopFar', {
        min: distanceLabel(CHILD_FAR_M),
        max: distanceLabel(CHILD_TOO_FAR_M),
      })
    ),
  },
  stop_without_zone_id: { label: rowsLabel(tHtml('issues.stopWithoutZone')) },
  transfer_distance_above_2_km: {
    label: rowsLabel(
      tHtml('issues.transferAbove2Km', {
        min: distanceLabel(TRANSFER_FAR_M),
        max: distanceLabel(TRANSFER_TOO_FAR_M),
      })
    ),
  },
  transfer_walking_speed_too_fast: {
    label: rowsLabel(
      tHtml('issues.transferWalkingSpeed', {
        speed: formatSpeed(TRANSFER_WALK_MPS * 3.6, getUnits()),
      })
    ),
  },
  service_has_no_active_day_of_the_week: {
    label: rowsLabel(tHtml('issues.noActiveDay')),
    wholeRow: true,
  },
  expired_calendar: { label: rowsLabel(tHtml('issues.expiredCalendar')) },
  feed_expiration_date7_days: {
    label: rowsLabel(tHtml('issues.feedExpiration7')),
  },
  feed_expiration_date30_days: {
    label: rowsLabel(tHtml('issues.feedExpiration30')),
  },
  future_feed: { label: rowsLabel(tHtml('issues.futureFeed')) },
  future_calendar: { label: rowsLabel(tHtml('issues.futureCalendar')) },
  big_gap_in_service: {
    label: rowsLabel(tHtml('issues.bigGapInService')),
    wholeRow: true,
  },
  service_extends_far_in_the_future: {
    label: rowsLabel(tHtml('issues.serviceExtendsFar')),
  },
  feed_valid_beyond_total_service_window: {
    label: rowsLabel(tHtml('issues.feedBeyondWindow')),
  },
  missing_required_element: {
    label: fieldLabel(
      (field) => tHtml('issues.missingNamed', { field }),
      tHtml('issues.missingNamed', { field: 'id' })
    ),
  },
  // Deeper validation: the detail is the full message
  stops_too_close: deepKind(tHtml('issues.stopsTooClose'), true),
  stations_too_close: deepKind(tHtml('issues.stationsTooClose'), true),
  stop_too_close_to_non_parent_station: deepKind(
    tHtml('issues.stopTooCloseToStation')
  ),
  duplicate_trips: deepKind(tHtml('issues.duplicateTrips'), true),
  block_trips_with_overlapping_stop_times: deepKind(
    tHtml('issues.blockOverlap')
  ),
  fast_travel_between_consecutive_stops: deepKind(tHtml('issues.fastTravel')),
  fast_travel_between_far_stops: deepKind(
    tHtml('issues.fastTravelFar', {
      distance: distanceLabel(MAX_DISTANCE_OVER_MAX_SPEED_KM * 1000),
    })
  ),
  stop_too_far_from_shape: deepKind(
    tHtml('issues.stopTooFarFromShape', {
      distance: distanceLabel(
        DEFAULT_MATCHER_SETTINGS.maxDistanceFromStopToShapeM
      ),
    })
  ),
  stop_too_far_from_shape_using_user_distance: deepKind(
    tHtml('issues.stopTooFarFromShapeUserDistance', {
      distance: distanceLabel(
        DEFAULT_MATCHER_SETTINGS.maxDistanceFromStopToShapeM
      ),
    })
  ),
  stop_has_too_many_matches_for_shape: deepKind(
    tHtml('issues.stopTooManyMatches')
  ),
  stops_match_shape_out_of_order: deepKind(tHtml('issues.stopsOutOfOrder')),
  unusable_trip: { label: rowsLabel(tHtml('issues.unusableTrip')) },
  missing_trip_edge: { label: rowsLabel(tHtml('issues.missingTripEdge')) },
  stop_time_with_only_arrival_or_departure_time: {
    label: rowsLabel(tHtml('issues.onlyArrivalOrDeparture')),
  },
  stop_time_with_arrival_before_previous_departure_time: {
    label: rowsLabel(tHtml('issues.arrivalBeforePreviousDeparture')),
  },
  stop_time_timepoint_without_times: {
    label: rowsLabel(tHtml('issues.timepointWithoutTimes')),
  },
  missing_timepoint_value: {
    label: rowsLabel(tHtml('issues.missingTimepointValue')),
  },
  too_many_consecutive_stop_times_with_same_time: {
    label: rowsLabel(tHtml('issues.sameTimeRun')),
  },
  decreasing_or_equal_stop_time_distance: {
    label: rowsLabel(tHtml('issues.decreasingStopTimeDistance')),
  },
  forbidden_shape_dist_traveled: {
    label: rowsLabel(tHtml('issues.forbiddenShapeDistTraveled')),
  },
  trip_headsign_matches_intermediate_stop: {
    label: rowsLabel(tHtml('issues.headsignMatchesIntermediateStop')),
  },
  trip_with_shape_dist_traveled_but_no_shape_distances: {
    label: rowsLabel(tHtml('issues.shapeWithoutDistances')),
  },
  trip_distance_exceeds_shape_distance: {
    label: rowsLabel(tHtml('issues.tripDistanceExceedsShape')),
  },
  trip_distance_exceeds_shape_distance_below_threshold: {
    label: rowsLabel(tHtml('issues.tripDistanceExceedsShapeNear')),
  },
  inconsistent_route_type_for_block_id: {
    label: rowsLabel(tHtml('issues.blockRouteTypes')),
  },
  decreasing_shape_distance: {
    label: rowsLabel(tHtml('issues.decreasingShapeDistance')),
  },
  equal_shape_distance_diff_coordinates: {
    label: rowsLabel(tHtml('issues.equalShapeDistance')),
  },
  equal_shape_distance_diff_coordinates_distance_below_threshold: {
    label: rowsLabel(tHtml('issues.equalShapeDistanceNear')),
  },
  equal_shape_distance_same_coordinates: {
    label: rowsLabel(tHtml('issues.duplicateShapePoint')),
  },
  single_shape_point: { label: rowsLabel(tHtml('issues.singleShapePoint')) },
  missing_required_file: {
    label: () => tHtml('issues.missingRequiredFile'),
    oneRow: true,
  },
  missing_calendar_and_calendar_date_files: {
    label: rowsLabel(tHtml('issues.missingCalendar')),
  },
  foreign_key_violation: {
    label: (group) => {
      if (group.file === 'routes.txt' && group.field === 'agency_id') {
        return tHtml('issues.routesBadAgency');
      }
      return group.field
        ? tHtml('issues.badRefField', { file: group.file, field: group.field })
        : tHtml('issues.badRef', { file: group.file });
    },
    note: (group) =>
      group.file === 'routes.txt' && group.field === 'agency_id'
        ? tHtml('issues.routesBadAgencyNote')
        : undefined,
  },
  empty_required_file: {
    label: () => tHtml('issues.emptyRequiredFile'),
    oneRow: true,
  },
  duplicate_key: { label: rowsLabel(tHtml('issues.duplicateKey')) },
  duplicate_geography_id: {
    label: rowsLabel(tHtml('issues.duplicateGeographyId')),
  },
  number_out_of_range: {
    label: fieldLabel(
      (field) => tHtml('issues.outOfRangeField', { field }),
      tHtml('issues.outOfRange')
    ),
  },
  invalid_date: { label: rowsLabel(tHtml('issues.invalidDate')) },
  invalid_time: { label: rowsLabel(tHtml('issues.invalidTime')) },
  invalid_integer: { label: rowsLabel(tHtml('issues.invalidNumber')) },
  invalid_url: { label: rowsLabel(tHtml('issues.invalidUrl')) },
  invalid_language_code: invalidCodeKind,
  invalid_timezone: invalidCodeKind,
  invalid_currency: invalidCodeKind,
  unexpected_enum_value: {
    label: (group) =>
      tHtml('issues.unexpectedEnum', {
        file: group.file,
        field: group.field || t('issues.value'),
      }),
  },
  start_and_end_range_equal: { label: rowsLabel(tHtml('issues.rangeEqual')) },
  start_and_end_range_out_of_order: {
    label: rowsLabel(tHtml('issues.rangeOrder')),
  },
  empty_file: {
    label: () => tHtml('issues.emptyFile'),
    oneRow: true,
  },
  missing_required_column: {
    label: () => tHtml('issues.missingColumn'),
    oneRow: true,
  },
  invalid_character: {
    label: (group) =>
      rowsHtml(
        group.file,
        tHtml('issues.invalidCharacter', {
          field: group.field || t('issues.value'),
        })
      ),
  },
  invalid_color: { label: rowsLabel(tHtml('issues.invalidColor')) },
  invalid_currency_amount: {
    label: rowsLabel(tHtml('issues.invalidCurrencyAmount')),
  },
  invalid_email: { label: rowsLabel(tHtml('issues.invalidEmail')) },
  invalid_float: { label: rowsLabel(tHtml('issues.invalidNumber')) },
  point_near_origin: { label: rowsLabel(tHtml('issues.nearOrigin')) },
  point_near_pole: { label: rowsLabel(tHtml('issues.nearPole')) },
  missing_recommended_field: {
    label: fieldLabel(
      (field) => tHtml('issues.missingNamed', { field }),
      tHtml('issues.missingRecommendedField')
    ),
    note: () => tHtml('issues.missingRecommendedNote'),
    detail: (entity) => {
      if (entity.file === 'feed_info.txt') {
        return undefined;
      }
      if (entity.file === 'trips.txt') {
        return tripContext(entity.id);
      }
      return [{ name: entity.field }, `: ${formatIssueValue(entity.value)}`];
    },
  },
  missing_suggested_field: {
    label: fieldLabel(
      (field) => tHtml('issues.missingNamed', { field }),
      tHtml('issues.missingSuggestedField')
    ),
    note: () => tHtml('issues.missingSuggestedNote'),
    detail: (entity) =>
      entity.file === 'trips.txt' ? tripContext(entity.id) : undefined,
  },
  missing_recommended_file: {
    label: () => tHtml('issues.missingRecommendedFile'),
    oneRow: true,
  },
  more_than_one_entity: {
    label: rowsLabel(tHtml('issues.moreThanOne')),
    wholeRow: true,
  },
  unknown_column: {
    label: () => tHtml('issues.unknownColumn'),
    note: () => tHtml('issues.unknownColumnNote'),
    oneRow: true,
  },
  mixed_case_recommended_field: {
    label: (group) =>
      rowsHtml(
        group.file,
        tHtml('issues.mixedCase', { field: group.field || t('issues.value') })
      ),
  },
  malformed_json: {
    label: (group) => tHtml('issues.malformedJson', { file: group.file }),
  },
  unsupported_geometry_type: {
    label: (group) => tHtml('issues.unsupportedGeometry', { file: group.file }),
  },
  invalid_geometry: {
    label: (group) => tHtml('issues.invalidGeometry', { file: group.file }),
  },
  conditional_presence: {
    label: rowsLabel(tHtml('issues.conditional')),
  },
  forbidden_geography_id: { label: rowsLabel(tHtml('issues.flexIdConflict')) },
  missing_pickup_or_drop_off_window: {
    label: rowsLabel(tHtml('issues.flexWindowMissing')),
  },
  forbidden_arrival_or_departure_time: {
    label: rowsLabel(tHtml('issues.flexTimesWithWindow')),
  },
  invalid_pickup_drop_off_window: {
    label: rowsLabel(tHtml('issues.flexWindowOrder')),
  },
  forbidden_pickup_type: windowForbiddenKind('pickup_type'),
  forbidden_drop_off_type: windowForbiddenKind('drop_off_type'),
  forbidden_continuous_pickup_drop_off: windowForbiddenKind(
    'continuous_pickup / continuous_drop_off'
  ),
  forbidden_real_time_booking_field_value: bookingForbiddenKind('0'),
  forbidden_same_day_booking_field_value: bookingForbiddenKind('1'),
  forbidden_prior_day_booking_field_value: bookingForbiddenKind('2'),
  forbidden_prior_notice_start_day: {
    label: rowsLabel(tHtml('issues.startDayWithMax')),
  },
  forbidden_prior_notice_start_time: {
    label: rowsLabel(
      tHtml('issues.withoutField', {
        field: 'prior_notice_start_time',
        other: 'prior_notice_start_day',
      })
    ),
  },
  missing_prior_notice_duration_min: missingNamedKind(
    'prior_notice_duration_min'
  ),
  missing_prior_notice_last_day: missingNamedKind('prior_notice_last_day'),
  missing_prior_notice_last_time: missingNamedKind('prior_notice_last_time'),
  missing_prior_notice_start_time: missingNamedKind('prior_notice_start_time'),
  duplicate_fare_media: {
    label: rowsLabel(tHtml('issues.duplicateFareMedia')),
  },
  fare_transfer_rule_invalid_transfer_count: {
    label: rowsLabel(tHtml('issues.transferCountInvalid')),
  },
  fare_transfer_rule_with_forbidden_transfer_count: {
    label: rowsLabel(tHtml('issues.transferCountForbidden')),
  },
  fare_transfer_rule_without_transfer_count: {
    label: rowsLabel(tHtml('issues.transferCountMissing')),
  },
  timeframe_overlap: { label: rowsLabel(tHtml('issues.timeframeOverlap')) },
  geo_json_unknown_element: {
    label: (group) =>
      tHtml('issues.geoJsonUnknownElement', { file: group.file }),
  },
  unsupported_feature_type: {
    label: (group) =>
      tHtml('issues.unsupportedFeatureType', { file: group.file }),
  },
  unsupported_geo_json_type: {
    label: (group) =>
      tHtml('issues.unsupportedGeoJsonType', { file: group.file }),
  },
  overlapping_zone_and_pickup_drop_off_window: {
    label: rowsLabel(tHtml('issues.zoneWindowOverlap')),
  },
  missing_stop_times_record: {
    label: rowsLabel(tHtml('issues.missingStopTimesRecord')),
  },
  missing_pickup_drop_off_booking_rule_id: {
    label: rowsLabel(tHtml('issues.bookingRuleMissing')),
  },
  invalid_prior_notice_duration_min: {
    label: rowsLabel(tHtml('issues.priorNoticeDurationOrder')),
  },
  prior_notice_last_day_after_start_day: {
    label: rowsLabel(tHtml('issues.priorNoticeLastDayAfterStart')),
  },
  timeframe_only_start_or_end_time_specified: {
    label: rowsLabel(
      tHtml('issues.onlyOneOf', { a: 'start_time', b: 'end_time' })
    ),
  },
  timeframe_start_or_end_time_greater_than_twenty_four_hours: {
    label: rowsLabel(tHtml('issues.timeAfter24')),
  },
  fare_transfer_rule_duration_limit_without_type: {
    label: rowsLabel(
      tHtml('issues.withoutField', {
        field: 'duration_limit',
        other: 'duration_limit_type',
      })
    ),
  },
  fare_transfer_rule_duration_limit_type_without_duration_limit: {
    label: rowsLabel(
      tHtml('issues.withoutField', {
        field: 'duration_limit_type',
        other: 'duration_limit',
      })
    ),
  },
  invalid_area_assignment: { label: rowsLabel(tHtml('issues.invalidArea')) },
  translation_unknown_table_name: {
    label: () => tHtml('issues.translationUnknownTable'),
  },
  translation_unknown_field_name: {
    label: () => tHtml('issues.translationUnknownField'),
  },
  translation_foreign_key_violation: {
    label: () => tHtml('issues.translationOrphanedRecord'),
  },
  translation_unknown_field_value: {
    label: () => tHtml('issues.translationOrphanedValue'),
  },
  unused_trip: {
    label: rowsLabel(tHtml('issues.noStopTimes')),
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
          apply: (selected) =>
            t('issues.deleteRowsApply', { count: selected.length }),
          destructive: true,
          confirm: (entities) =>
            tHtml('issues.deleteTripsConfirm', {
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
  orphaned_stop: {
    label: rowsLabel(tHtml('issues.orphaned')),
    note: () => tHtml('issues.orphanedNote'),
  },
  unpaired_flex_row: {
    label: rowsLabel(tHtml('issues.unpairedFlex')),
    note: () => tHtml('issues.unpairedFlexNote'),
  },
  fare_product_with_multiple_default_rider_categories: {
    label: () => tHtml('issues.riderDefaultMany'),
  },
  fare_product_without_default_rider_category: {
    label: () => tHtml('issues.riderDefaultNone'),
  },
  route_networks_specified_in_more_than_one_file: {
    label: rowsLabel(tHtml('issues.networkConflict')),
    note: () => tHtml('issues.networkConflictNote'),
    fix: {
      preview: (entities, source) =>
        entities.map((entity) => {
          const network = entity.value.trim();
          const link = source?.byKey('route_networks', entity.id);
          return {
            text: link
              ? t('issues.networkAlreadyLinked', {
                  network: link.network_id ?? '',
                })
              : t('issues.networkMoveInto', { network }),
          };
        }),
      actions: [
        {
          id: 'move-network-ids',
          label: t('issues.networkMove'),
          apply: (selected) =>
            t('issues.networkMoveApply', { count: selected.length }),
          confirm: (entities) =>
            tHtml('issues.networkMoveConfirm', { count: entities.length }),
          run: async (entities, deps) =>
            describeRouteNetworkFix(
              await fixRouteNetworkIds(entities, deps.feed, true)
            ),
        },
        {
          id: 'clear-network-ids',
          label: t('issues.networkClear'),
          apply: (selected) =>
            t('issues.networkClearApply', { count: selected.length }),
          destructive: true,
          confirm: (entities) =>
            tHtml('issues.networkClearConfirm', { count: entities.length }),
          run: async (entities, deps) =>
            describeRouteNetworkFix(
              await fixRouteNetworkIds(entities, deps.feed, false)
            ),
        },
      ],
    },
  },
  missing_coords_inherited: {
    label: rowsLabel(tHtml('issues.inheritedCoords')),
  },
  leading_or_trailing_whitespaces: uncleanKind(
    uncleanLabel('issues.hiddenWhitespaceField')
  ),
  new_line_in_value: uncleanKind(uncleanLabel('issues.newLineField')),
  non_ascii_or_non_printable_char: uncleanKind(
    uncleanLabel('issues.nonPrintableField')
  ),
  overlapping_frequency: { label: rowsLabel(tHtml('issues.frequencyOverlap')) },
  frequency_end_ambiguous: {
    label: rowsLabel(tHtml('issues.frequencyEnd')),
  },
  unknown_file: {
    label: () => tHtml('issues.unknownFiles'),
    note: () => tHtml('issues.unknownFileNote'),
    oneRow: true,
  },
  shape_simplifiable: {
    label: () => tHtml('issues.shapesSimplify'),
    note: () =>
      tHtml('issues.shapesSimplifyNote', {
        distance: formatDistance(getShapeTolerance(), getUnits()),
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
          apply: (selected) =>
            t('issues.simplifyApply', { count: selected.length }),
          confirm: (entities) =>
            tHtml('issues.simplifyConfirm', {
              shapes: t('shapes.count', { count: entities.length }),
              distance: formatDistance(getShapeTolerance(), getUnits()),
            }),
          run: async (entities, deps) =>
            describeShapeSimplify(
              await simplifyShapes(
                entities.map((entity) => entity.id),
                deps.feed,
                getShapeTolerance()
              )
            ),
        },
      ],
    },
  },
  route_text_contrast: {
    label: () => tHtml('issues.routeTextContrast'),
    note: () => tHtml('issues.routeTextContrastNote'),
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
          apply: (selected) =>
            t('issues.setTextColorApply', { count: selected.length }),
          confirm: (entities) =>
            tHtml('issues.setTextColorConfirm', {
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
  unused_row: unusedKind((group) =>
    tHtml('issues.unused', { file: group.file })
  ),
  unused_shape: unusedKind((group) =>
    tHtml('issues.unused', { file: group.file })
  ),
  unused_station: unusedKind(() => tHtml('issues.unusedStations')),
  stop_without_stop_time: unusedKind((group) =>
    tHtml('issues.unused', { file: group.file })
  ),
  redundant_exception: {
    label: () => tHtml('issues.redundantExceptions'),
    note: () => tHtml('issues.redundantExceptionsNote'),
    detail: (entity) => {
      return collapsedList(
        entity.value.split(' ').map(formatGtfsDate),
        CONFIG.ISSUE_DETAIL_DATES
      );
    },
    removes: (entities) => ({
      file: 'calendar_dates.txt',
      rows: entities.reduce(
        (sum, entity) => sum + (entity.cleanup?.removes ?? 0),
        0
      ),
    }),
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
          apply: (selected) =>
            t('issues.deleteRedundantApply', { count: selected.length }),
          destructive: true,
          confirm: (entities) =>
            tHtml('issues.deleteRedundantConfirm', {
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
  duplicate_shape: duplicateKind(
    () => tHtml('issues.duplicateShapes'),
    () => tHtml('issues.duplicateShapesNote'),
    'shapes.txt'
  ),
  duplicate_service: duplicateKind(
    () => tHtml('issues.duplicateServices'),
    () => tHtml('issues.duplicateServicesNote'),
    'calendar_dates.txt'
  ),
  duplicate_stop: duplicateKind(
    () => tHtml('issues.duplicateStops'),
    () =>
      tHtml('issues.duplicateStopsNote', {
        distance: formatDistance(CONFIG.DUPLICATE_STOP_RADIUS_M, getUnits()),
      }),
    'stops.txt'
  ),
  service_window_outside_feed_period: {
    label: (group) =>
      tHtml(
        group.field === 'feed_start_date'
          ? 'issues.feedStartsLate'
          : 'issues.feedEndsEarly'
      ),
    note: () => tHtml('issues.feedInfoWindowNote'),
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
          apply: (selected) =>
            t('issues.widenFeedDatesApply', { count: selected.length }),
          confirm: (entities) =>
            tHtml('issues.widenFeedDatesConfirm', {
              field: entities[0]?.field,
            }),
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
};

function issueKind(code: IssueCode): IssueKind {
  return ISSUE_KINDS[code];
}

/** A message's code as an issue code; an info code here is a bug. */
function asIssueCode(code: string): IssueCode {
  if (!(code in ISSUE_CODES)) {
    throw new Error(`[FeedIssues] ${code} is not an issue code`);
  }
  return code as IssueCode;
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

/** The feed generation the published issues were derived from. */
let publishedGeneration: number | null = null;

/** The running pass's progress, while one runs. */
let passRunning: { pass: string; value: number } | null = null;

const progressListeners = new Set<() => void>();

/** Run `listener` whenever `getFeedIssuePassProgress` may have changed. */
export function onFeedIssuePassProgress(listener: () => void): () => void {
  progressListeners.add(listener);
  return () => progressListeners.delete(listener);
}

function progressChanged(): void {
  for (const listener of progressListeners) {
    try {
      listener();
    } catch (error) {
      console.error('[FeedIssues] progress listener failed:', error);
    }
  }
}

/** The pass running, or held for the map; null when neither. */
export function getFeedIssuePassProgress(): FeedIssuePassProgress | null {
  if (passRunning) {
    return { waiting: false, ...passRunning };
  }
  return passGate ? { waiting: true, pass: '', value: 0 } : null;
}

/**
 * Whether the published issues come from the loaded feed, even if edits have
 * moved it on since. False from a feed load until its first pass publishes.
 */
export function feedIssuesFromLoadedFeed(): boolean {
  const generation = revalidator?.getFeedGeneration() ?? null;
  return generation === null || generation === publishedGeneration;
}

/** One issue kind in one file / field, with every row it was raised on. */
export interface IssueGroup {
  file: string;
  code: IssueCode;
  field: string;
  severity: Extract<IssueSeverity, 'error' | 'warning' | 'info'>;
  count: number;
  entities: ValidationEntity[];
  /** Messages raised without a row, e.g. a missing file. */
  loose: string[];
  /** Raised by the deeper validation, kept until an edit touches its files. */
  deep?: boolean;
}

/** A group's key in the issue list and in `modal_table`. */
export function groupKey(group: IssueGroup): string {
  return `${group.file}:${group.code}:${group.field}`;
}

/**
 * Groups messages by file, code and field. Field is part of the key because a
 * single file raises foreign_key_violation for several different columns, and
 * "stop_times rows with a stop_id that does not exist" is actionable where
 * "stop_times rows referencing a record that does not exist" is not. A
 * `oneRow` kind groups by code only, under file `feed` and no field.
 */
export function deriveFeedIssueGroups(
  results: ValidationResults
): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();
  const levels = [
    ['error', results.errors],
    ['warning', results.warnings],
    ['info', results.info],
  ] as const;
  for (const [severity, messages] of levels) {
    for (const message of messages) {
      const code = asIssueCode(message.code);
      const oneRow = issueKind(code).oneRow === true;
      const candidate: IssueGroup = {
        file: oneRow ? 'feed' : (message.file ?? 'feed'),
        code,
        field: oneRow ? '' : (message.field ?? ''),
        severity,
        count: 0,
        entities: [],
        loose: [],
      };
      const key = groupKey(candidate);
      const group = groups.get(key) ?? candidate;
      group.count += 1;
      if (message.deep) {
        group.deep = true;
      }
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

/** A group's label and note, from its kind, as HTML. */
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

/** The validator rule a code reports under; undefined for editor codes. */
export function feedIssueRule(code: IssueCode): IssueRule | undefined {
  const href = validatorRuleUrl(code);
  if (!href) {
    return undefined;
  }
  return {
    href,
    text: t('issues.validatorRule'),
    id: code,
    severity: validatorSeverity(code),
  };
}

/** A group's row in the Check issue list. */
export function feedIssueListRow(group: IssueGroup): IssueListRow {
  const { label, note } = feedIssueGroupLabel(group);
  const rule = feedIssueRule(group.code);
  return {
    key: groupKey(group),
    severity: group.severity,
    labelHtml: label,
    count: group.count,
    whyHtml: group.deep
      ? [note, tHtml('check.deep.marker')].filter(Boolean).join(' ')
      : (note ?? ''),
    ...(rule && { rule }),
    quickFix: issueKind(group.code).fix !== undefined,
  };
}

/** One instance of a group, with the entity it stands for. */
export interface FeedIssueInstance {
  instance: IssueInstance;
  /** Absent for a message raised without a row. */
  entity?: ValidationEntity;
}

/**
 * A group's instances, labelled from the rows of the last pass. Ids are the
 * entity's file, key and field (plus an occurrence count, as duplicate_key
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
    const { label, href } = kind.oneRow
      ? { label: entity.file, href: undefined }
      : describeEntity(group.code, entity, index);
    const members = kind.members?.(entity);
    const instance: IssueInstance = {
      id: n === 0 ? base : `${base}#${n}`,
      label,
      ...(kind.oneRow && { file: true }),
      ...(href !== undefined && { href }),
    };
    if (members) {
      instance.members = members;
    } else if (kind.detail) {
      instance.detail = kind.detail(entity);
    } else if (kind.oneRow) {
      instance.detail = entity.field ? [{ name: entity.field }] : undefined;
    } else if (entity.text) {
      instance.detail = issueText(entity.text, getUnits());
    } else {
      instance.detail = [
        { name: entity.field },
        `: ${formatIssueValue(entity.value)}`,
      ];
    }
    const change = changes[i];
    if (change) {
      instance.change = change;
    }
    return { instance, entity };
  });
  group.loose.forEach((message, i) => {
    out.push({ instance: { id: `loose#${i}`, label: message } });
  });
  return out;
}

/** The offending row's display label and where its link goes. */
function describeEntity(
  code: IssueCode,
  entity: ValidationEntity,
  index: RowIndex
): { label: string; href?: string } {
  const page = ENTITY_PAGES[entity.file];
  const row = index.get(entity.file, entity.id);
  const table = entity.file.replace(/\.txt$/, '');
  // A row without a name or id of its own reads as its key.
  const label =
    (row &&
      renderOptionLabel(
        getEntityDisplay(table, row as Record<string, string>)
      )) ||
    entity.id ||
    entity.file;

  if (page && row && String(row[page.idField] ?? '') !== '') {
    return { label, href: idHref(entity.file, String(row[page.idField])) };
  }
  if (entity.file === 'calendar.txt' && !row && entity.id !== '') {
    // A service defined only in calendar_dates.txt still has its page.
    return { label, href: idHref(entity.file, entity.id) };
  }
  if (WHOLE_SHAPE_CODES.has(code)) {
    return { label, href: idHref(entity.file, entity.id) };
  }
  if (entity.file === 'trips.txt' && row) {
    return { label, href: timetableHref(row) };
  }
  if (entity.file === 'frequencies.txt' && row) {
    // A headway period is edited in the timetable band of its trip's
    // timetable, so it navigates by the trip's route and service. A period
    // whose trip does not exist has nothing to open.
    const trip = index.get('trips.txt', String(row.trip_id ?? ''));
    return { label, href: trip ? timetableHref(trip) : undefined };
  }
  if (FARES_TABLES.includes(entity.file)) {
    return {
      label,
      href: pageStateHref({
        type: 'home',
        modal: { type: 'fares', table: entity.file },
      }),
    };
  }
  if (entity.file === 'feed_info.txt') {
    // Feed info is edited on the home page.
    return { label, href: pageStateHref({ type: 'home' }) };
  }
  return { label };
}

/**
 * Where a trips.txt row's link goes.
 *
 * A trip has no page of its own: it is shown inside the timetable for its
 * route and service, which takes fields off the row rather than the one id
 * `ENTITY_PAGES` carries. The link focuses the trip's own column. A trip
 * missing either id has no timetable to open.
 */
function timetableHref(row: Record<string, unknown>): string | undefined {
  const route_id = String(row.route_id ?? '');
  const service_id = String(row.service_id ?? '');
  if (route_id === '' || service_id === '') {
    return undefined;
  }
  // The timetable is a modal; the link opens it over home, on the trip.
  return pageStateHref({
    type: 'home',
    modal: timetableModalState(
      route_id,
      service_id,
      String(row.direction_id ?? ''),
      String(row.trip_id ?? '')
    ),
  });
}

/** A trip's route label and `service_id`, joined by " - ". */
function tripContext(trip_id: string): string | undefined {
  const index = new RowIndex(publishedSource);
  const trip = index.get('trips.txt', trip_id);
  if (!trip) {
    return undefined;
  }
  const route_id = String(trip.route_id ?? '');
  const route = index.get('routes.txt', route_id);
  const routeLabel = route
    ? renderOptionLabel(
        getEntityDisplay('routes', route as Record<string, string>)
      )
    : route_id;
  return (
    [routeLabel, String(trip.service_id ?? '')].filter(Boolean).join(' - ') ||
    undefined
  );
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
  code: IssueCode;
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
  info: 2,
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
  publishedGeneration = revalidator?.getFeedGeneration() ?? null;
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
 * The patch version is part of the staleness watermark because every user edit
 * goes through the patch log, and it moves on undo, redo and jump too, so
 * undoing a fix brings the issue back. The feed generation is another part:
 * the patch version resets to 0 on a feed swap, so a fresh unedited feed and
 * the empty boot scaffold both read 0 and the version alone would report "not
 * stale" while these issues describe a feed that is no longer loaded.
 * The shape simplify tolerance is the last: moving the Check slider re-runs
 * shape_simplifiable.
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
  const start = performance.mark('gtfs:issuePass:start').startTime;
  passRunning = { pass: '', value: 0 };
  progressChanged();
  pending = active
    .validate((pass, value) => {
      passRunning = { pass, value };
      progressChanged();
    })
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
      performance.measure('gtfs:issuePass', 'gtfs:issuePass:start');
      console.log(
        `[FeedIssues] revalidated in ${Math.round(performance.now() - start)}ms`
      );
    })
    .finally(() => {
      pending = null;
      passRunning = null;
      progressChanged();
    });
  await pending;
  return publishCount !== publishedBefore;
}

/** The debounce timer of the scheduled pass, while it is counting down. */
let passTimer: ReturnType<typeof setTimeout> | null = null;

/** Cancels the scheduled pass's idle callback, while it is waiting. */
let cancelPassIdle: (() => void) | null = null;

/** While set, scheduled passes wait for it (the map after a feed load). */
let passGate: Promise<void> | null = null;

/** A pass was asked for while `passGate` was closed. */
let passWaitingOnGate = false;

function passScheduled(): boolean {
  return passTimer !== null || cancelPassIdle !== null || passWaitingOnGate;
}

/**
 * Hold scheduled passes until `ready` settles, then run the one that was asked
 * for meanwhile. A later call replaces the gate; the earlier one then opens
 * nothing. On-demand callers (`refreshFeedIssuesIfStale`) are not held.
 */
export function holdFeedIssuePassUntil(ready: Promise<unknown>): void {
  const gate: Promise<void> = ready.then(
    () => openPassGate(gate),
    (error: unknown) => {
      console.warn('[FeedIssues] pass gate failed, opening it:', error);
      openPassGate(gate);
    }
  );
  passGate = gate;
  console.log('[FeedIssues] scheduled passes held');
  progressChanged();
  if (passTimer !== null || cancelPassIdle !== null) {
    scheduleFeedIssuePass();
  }
}

/** Resolve once no gate holds scheduled passes. */
export async function feedIssuePassGateOpen(): Promise<void> {
  while (passGate) {
    await passGate;
  }
}

function openPassGate(gate: Promise<void>): void {
  if (passGate !== gate) {
    return;
  }
  passGate = null;
  console.log('[FeedIssues] scheduled passes released');
  progressChanged();
  if (passWaitingOnGate) {
    passWaitingOnGate = false;
    scheduleFeedIssuePass();
  }
}

/**
 * Validate once the feed has been quiet for `VALIDATE_DEBOUNCE_MS` and the
 * browser is idle. Called after a feed load and after every patch (undo and
 * redo included); each call restarts the countdown, so a burst of edits costs
 * one pass. While a gate is held (`holdFeedIssuePassUntil`), the countdown
 * starts only once it opens.
 */
export function scheduleFeedIssuePass(): void {
  if (passTimer !== null) {
    clearTimeout(passTimer);
    passTimer = null;
  }
  cancelPassIdle?.();
  cancelPassIdle = null;
  if (passGate) {
    passWaitingOnGate = true;
    return;
  }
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
          issue.code === 'foreign_key_violation' &&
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

/** Whether an issue is about the whole row rather than the field it names. */
function isWholeRowIssue(issue: RowIssue): boolean {
  return !issue.entity.field || issueKind(issue.code).wholeRow === true;
}

/** A file's single key field (`stop_id` for stops.txt), or null. */
function keyFieldOf(file: string): string | null {
  return getNaturalKeyField(file.replace(/\.(txt|geojson)$/, ''));
}

/**
 * The issues on one field of one row, errors first. The row's key field also
 * carries its whole-row issues.
 */
export function getFieldIssues(
  file: string,
  recordId: string,
  field: string
): RowIssue[] {
  const onKey = field === keyFieldOf(file);
  return getRowIssues(file, recordId).filter((issue) =>
    isWholeRowIssue(issue) ? onKey : issue.entity.field === field
  );
}

/**
 * What a row's issue markers show, so a page can tell whether a publish
 * changed them and it needs a redraw.
 */
export function rowIssueSignature(file: string, recordId: string): string {
  return getRowIssues(file, recordId)
    .map((issue) => `${issue.key}=${issue.entity.value}`)
    .join('\n');
}

/** daisyUI classes per severity: badge, and a field box's border. */
const SEVERITY_CLASSES: Record<
  RowIssue['severity'],
  { badge: string; field: string; text: string }
> = {
  error: {
    badge: 'badge-error',
    field: 'text-error border-error',
    text: 'text-error font-semibold',
  },
  warning: {
    badge: 'badge-warning',
    field: 'border-warning',
    text: 'text-warning font-semibold',
  },
  info: {
    badge: 'badge-info',
    field: 'border-info',
    text: 'text-info',
  },
};

/** The attributes the Check link listener opens an issue's group by. */
function checkLinkAttrs(issue: RowIssue): string {
  return `data-check-issue="${escapeHtml(issue.key)}" data-check-row="${escapeHtml(issue.entity.id)}"`;
}

/** `InstanceText` as HTML for a tooltip: names styled, tails summarised. */
function instanceSummaryHtml(text: InstanceText): string {
  if (typeof text === 'string') {
    return escapeHtml(text);
  }
  return text
    .map((part) =>
      typeof part === 'string'
        ? escapeHtml(part)
        : 'more' in part
          ? escapeHtml(instanceSummary([part]))
          : 'name' in part
            ? gtfsName(part.name)
            : escapeHtml(part.text)
    )
    .join('');
}

/** One issue's detail as HTML: what is wrong with which field. */
function rowIssueDetailHtml(issue: RowIssue): string {
  const { entity } = issue;
  if (issue.code === 'foreign_key_violation') {
    return tHtml('issues.danglingRef', {
      field: entity.field,
      value: formatIssueValue(entity.value),
    });
  }
  if (entity.text) {
    return issueTextHtml(entity.text, getUnits());
  }
  const kind = issueKind(issue.code);
  if (kind.detail) {
    return instanceSummaryHtml(kind.detail(entity) ?? '');
  }
  return entity.field
    ? `${gtfsName(entity.field)}: ${escapeHtml(formatIssueValue(entity.value))}`
    : '';
}

function rowIssueLabelHtml(issue: RowIssue): string {
  const group = getFeedIssueGroup(issue.key);
  return group ? feedIssueGroupLabel(group).label : escapeHtml(issue.code);
}

/** An issue's label and detail as one HTML line. */
function rowIssueLineHtml(issue: RowIssue): string {
  return [rowIssueLabelHtml(issue), rowIssueDetailHtml(issue)]
    .filter(Boolean)
    .join(': ');
}

/**
 * Marks the element wrapping an entity page's fields with its row's issue
 * signature, which the redraw after a validation pass compares.
 */
export function rowIssuesSlotAttrs(file: string, recordId: string): string {
  return `data-row-issues data-file="${escapeHtml(file)}" data-row="${escapeHtml(recordId)}" data-sig="${escapeHtml(rowIssueSignature(file, recordId))}"`;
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

/**
 * An issue's full description for a hover tooltip, one HTML line each:
 * label and detail, note and, for a validator notice, its rule.
 */
function issueDescriptionLines(issue: RowIssue): string[] {
  const group = getFeedIssueGroup(issue.key);
  const note = group ? issueKind(issue.code).note?.(group) : undefined;
  const severity = validatorSeverity(issue.code);
  const rule = severity
    ? tHtml('issues.validatorRuleTip', {
        code: issue.code,
        severity: ruleSeverityLabel(severity),
      })
    : undefined;
  return [rowIssueLineHtml(issue), note, rule].filter(
    (line): line is string => !!line
  );
}

function markIssues(issues: RowIssue[]): IssueMarking {
  if (issues.length === 0) {
    return { marker: '', fieldClass: '', textClass: '', titles: [] };
  }
  const worst = issues[0];
  const classes = SEVERITY_CLASSES[worst.severity];
  const titles = issues.map((issue) => htmlText(rowIssueLineHtml(issue)));
  const descriptions = issues.map(issueDescriptionLines);
  const tooltip = `<div class="space-y-2">${descriptions
    .map(
      (lines) =>
        `<div class="space-y-1">${lines.map((line) => `<div>${line}</div>`).join('')}</div>`
    )
    .join('')}</div>`;
  const label = descriptions
    .map((lines) => lines.map(htmlText).join('\n'))
    .join('\n\n');
  return {
    marker: `<button type="button" tabindex="-1" class="badge badge-xs ${classes.badge} cursor-pointer field-tooltip-trigger" data-field-issue-marker ${checkLinkAttrs(worst)} data-tooltip-content="${escapeHtml(tooltip)}" aria-label="${escapeHtml(label)}">!</button>`,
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

/**
 * The marking beside an entity page's title, for a file with no single key
 * field to carry its whole-row issues (shapes.txt, feed_info.txt).
 */
export function rowTitleIssueMarker(
  file: string,
  recordId: string
): IssueMarking {
  if (keyFieldOf(file) !== null) {
    throw new Error(
      `[FeedIssues] ${file} marks whole-row issues on its key field, not the title`
    );
  }
  return markIssues(getRowIssues(file, recordId).filter(isWholeRowIssue));
}

/** A whole row's marking, from its worst issue on any field. */
export function rowIssueMarker(file: string, recordId: string): IssueMarking {
  return markIssues(getRowIssues(file, recordId));
}
