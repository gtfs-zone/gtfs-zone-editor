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
import type { PageState } from '../types/page-state';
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
import {
  describeShapeSimplify,
  formatDistance,
  simplifyShapes,
} from '../utils/shape-simplify';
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
import { getShapeTolerance } from '../utils/shape-tolerance';
import { runWhenIdle } from '../utils/run-when-idle';
import type { EditorFeed } from '../feed/editor-feed';
import { t } from '../i18n/messages';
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
};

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
  /** The confirm modal's body, stating how many rows the run touches. */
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
  label(group: IssueGroup): string;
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

/** `${file} rows ${text}`, naming the field when the group has one. */
function fieldLabel(
  withField: (field: string) => string,
  without: string
): IssueKind['label'] {
  return (group) =>
    t('issues.rows', {
      file: group.file,
      text: group.field ? withField(group.field) : without,
    });
}

/** The unclean-value notices: one fix for all three. */
/** A deep pass notice: its detail is the message the rule wrote. */
function deepKind(text: string, wholeRow = false): IssueKind {
  return {
    label: rowsLabel(text),
    detail: (entity) => entity.detail ?? `${entity.field}: ${entity.value}`,
    ...(wholeRow && { wholeRow }),
  };
}

function uncleanKind(label: IssueKind['label']): IssueKind {
  return {
    label,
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
          apply: (selected) => t('issues.fixApply', { count: selected.length }),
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
    t(key, { file: group.file, field: group.field || t('issues.value') });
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
          apply: (selected) =>
            t('issues.deleteRowsApply', { count: selected.length }),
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
  };
}

/** A prior-notice field the booking type forbids. */
function bookingForbiddenKind(type: string): IssueKind {
  return { label: rowsLabel(t('issues.bookingForbidden', { type })) };
}

/** A field a pickup/drop-off window forbids. */
function windowForbiddenKind(field: string): IssueKind {
  return { label: rowsLabel(t('issues.flexForbidden', { field })) };
}

/** A missing prior-notice field. */
function missingNamedKind(field: string): IssueKind {
  return { label: rowsLabel(t('issues.missingNamed', { field })) };
}

const invalidCodeKind: IssueKind = {
  label: (group) =>
    t('issues.invalidCode', {
      file: group.file,
      field: group.field || t('issues.value'),
    }),
};

const ISSUE_KINDS: Record<IssueCode, IssueKind> = {
  missing_required_field: {
    label: fieldLabel(
      (field) => t('issues.missingNamed', { field }),
      t('issues.missingRequiredField')
    ),
  },
  missing_required_agency_id: { label: rowsLabel(t('issues.missingAgencyId')) },
  inconsistent_agency_timezone: {
    label: rowsLabel(t('issues.agencyTimezoneMismatch')),
  },
  inconsistent_agency_lang: {
    label: rowsLabel(t('issues.agencyLangMismatch')),
  },
  feed_info_lang_and_agency_lang_mismatch: {
    label: rowsLabel(t('issues.feedLangMismatch')),
  },
  missing_feed_contact_email_and_url: {
    label: rowsLabel(t('issues.feedContactMissing')),
  },
  missing_feed_info_date: {
    label: rowsLabel(t('issues.feedDateMissing')),
  },
  attribution_without_role: {
    label: rowsLabel(t('issues.attributionWithoutRole')),
  },
  route_short_name_too_long: {
    label: rowsLabel(t('issues.routeShortNameTooLong')),
  },
  route_long_name_contains_short_name: {
    label: rowsLabel(t('issues.routeLongNameContainsShort')),
  },
  same_name_and_description_for_route: {
    label: rowsLabel(t('issues.routeDescIsName')),
  },
  route_color_contrast: { label: rowsLabel(t('issues.routeColorContrast')) },
  duplicate_route_name: { label: rowsLabel(t('issues.duplicateRouteName')) },
  same_route_and_agency_url: {
    label: rowsLabel(t('issues.routeUrlIsAgencyUrl')),
  },
  same_stop_and_agency_url: {
    label: rowsLabel(t('issues.stopUrlIsAgencyUrl')),
  },
  same_stop_and_route_url: {
    label: rowsLabel(t('issues.stopUrlIsRouteUrl')),
  },
  missing_bike_allowance: { label: rowsLabel(t('issues.bikeAllowance')) },
  translation_unexpected_value: {
    label: rowsLabel(t('issues.translationUnexpectedValue')),
  },
  route_both_short_and_long_name_missing: {
    label: rowsLabel(t('issues.routeNameMissing')),
  },
  missing_stop_name: { label: rowsLabel(t('issues.missingStopName')) },
  stop_without_location: {
    label: rowsLabel(t('issues.stopWithoutLocation')),
  },
  station_with_parent_station: {
    label: rowsLabel(t('issues.stationWithParent')),
  },
  location_without_parent_station: {
    label: rowsLabel(t('issues.parentRequired')),
  },
  wrong_parent_location_type: {
    label: rowsLabel(t('issues.wrongParentType')),
  },
  stop_access_specified_for_incorrect_location: {
    label: rowsLabel(t('issues.accessIncorrectLocation')),
  },
  stop_access_specified_for_stop_with_no_parent_station: {
    label: rowsLabel(t('issues.accessNoParent')),
  },
  location_with_unexpected_stop_time: {
    label: rowsLabel(t('issues.unexpectedStopTime')),
  },
  missing_level_id: { label: rowsLabel(t('issues.missingLevel')) },
  bidirectional_exit_gate: {
    label: rowsLabel(t('issues.bidirectionalExitGate')),
  },
  pathway_to_wrong_location_type: {
    label: rowsLabel(t('issues.pathwayToStation')),
  },
  pathway_to_platform_with_boarding_areas: {
    label: rowsLabel(t('issues.pathwayToPlatformWithBoardingAreas')),
  },
  pathway_to_stop_with_access_outside_of_station_pathways: {
    label: rowsLabel(t('issues.pathwayToStreetAccessStop')),
  },
  pathway_unreachable_location: {
    label: rowsLabel(t('issues.pathwayUnreachable')),
  },
  transfer_with_invalid_stop_location_type: {
    label: rowsLabel(t('issues.transferStopType')),
  },
  transfer_with_invalid_trip_and_route: {
    label: rowsLabel(t('issues.transferTripAndRoute')),
  },
  transfer_with_invalid_trip_and_stop: {
    label: rowsLabel(t('issues.transferTripAndStop')),
  },
  same_name_and_description_for_stop: {
    label: rowsLabel(t('issues.sameNameAndDescription')),
  },
  child_stop_too_far_from_parent_station: {
    label: rowsLabel(t('issues.childStopTooFar')),
  },
  irrelevant_max_slope_set_for_pathway_mode: {
    label: rowsLabel(t('issues.irrelevantMaxSlope')),
  },
  pathway_loop: { label: rowsLabel(t('issues.pathwayLoop')) },
  pathway_dangling_generic_node: {
    label: rowsLabel(t('issues.pathwayDanglingNode')),
  },
  transfer_distance_too_large: {
    label: rowsLabel(t('issues.transferTooFar')),
  },
  transfer_with_suspicious_mid_trip_in_seat: {
    label: rowsLabel(t('issues.transferMidTripInSeat')),
  },
  inconsistent_route_type_for_in_seat_transfer: {
    label: rowsLabel(t('issues.transferInSeatRouteType')),
  },
  platform_without_parent_station: {
    label: rowsLabel(t('issues.platformWithoutParent')),
  },
  parent_station_missing_timezone: {
    label: rowsLabel(t('issues.parentMissingTimezone')),
  },
  child_stop_far_from_parent_station: {
    label: rowsLabel(t('issues.childStopFar')),
  },
  stop_without_zone_id: { label: rowsLabel(t('issues.stopWithoutZone')) },
  transfer_distance_above_2_km: {
    label: rowsLabel(t('issues.transferAbove2Km')),
  },
  transfer_walking_speed_too_fast: {
    label: rowsLabel(t('issues.transferWalkingSpeed')),
  },
  service_has_no_active_day_of_the_week: {
    label: rowsLabel(t('issues.noActiveDay')),
    wholeRow: true,
  },
  expired_calendar: { label: rowsLabel(t('issues.expiredCalendar')) },
  feed_expiration_date7_days: {
    label: rowsLabel(t('issues.feedExpiration7')),
  },
  feed_expiration_date30_days: {
    label: rowsLabel(t('issues.feedExpiration30')),
  },
  future_feed: { label: rowsLabel(t('issues.futureFeed')) },
  future_calendar: { label: rowsLabel(t('issues.futureCalendar')) },
  big_gap_in_service: {
    label: rowsLabel(t('issues.bigGapInService')),
    wholeRow: true,
  },
  service_extends_far_in_the_future: {
    label: rowsLabel(t('issues.serviceExtendsFar')),
  },
  feed_valid_beyond_total_service_window: {
    label: rowsLabel(t('issues.feedBeyondWindow')),
  },
  missing_required_element: {
    label: fieldLabel(
      (field) => t('issues.missingNamed', { field }),
      t('issues.missingNamed', { field: 'id' })
    ),
  },
  // Deeper validation: the detail is the full message
  stops_too_close: deepKind(t('issues.stopsTooClose'), true),
  stations_too_close: deepKind(t('issues.stationsTooClose'), true),
  stop_too_close_to_non_parent_station: deepKind(
    t('issues.stopTooCloseToStation')
  ),
  duplicate_trips: deepKind(t('issues.duplicateTrips'), true),
  block_trips_with_overlapping_stop_times: deepKind(t('issues.blockOverlap')),
  fast_travel_between_consecutive_stops: deepKind(t('issues.fastTravel')),
  fast_travel_between_far_stops: deepKind(t('issues.fastTravelFar')),
  stop_too_far_from_shape: deepKind(t('issues.stopTooFarFromShape')),
  stop_too_far_from_shape_using_user_distance: deepKind(
    t('issues.stopTooFarFromShapeUserDistance')
  ),
  stop_has_too_many_matches_for_shape: deepKind(t('issues.stopTooManyMatches')),
  stops_match_shape_out_of_order: deepKind(t('issues.stopsOutOfOrder')),
  unusable_trip: { label: rowsLabel(t('issues.unusableTrip')) },
  missing_trip_edge: { label: rowsLabel(t('issues.missingTripEdge')) },
  stop_time_with_only_arrival_or_departure_time: {
    label: rowsLabel(t('issues.onlyArrivalOrDeparture')),
  },
  stop_time_with_arrival_before_previous_departure_time: {
    label: rowsLabel(t('issues.arrivalBeforePreviousDeparture')),
  },
  stop_time_timepoint_without_times: {
    label: rowsLabel(t('issues.timepointWithoutTimes')),
  },
  missing_timepoint_value: {
    label: rowsLabel(t('issues.missingTimepointValue')),
  },
  too_many_consecutive_stop_times_with_same_time: {
    label: rowsLabel(t('issues.sameTimeRun')),
  },
  decreasing_or_equal_stop_time_distance: {
    label: rowsLabel(t('issues.decreasingStopTimeDistance')),
  },
  forbidden_shape_dist_traveled: {
    label: rowsLabel(t('issues.forbiddenShapeDistTraveled')),
  },
  trip_headsign_matches_intermediate_stop: {
    label: rowsLabel(t('issues.headsignMatchesIntermediateStop')),
  },
  trip_with_shape_dist_traveled_but_no_shape_distances: {
    label: rowsLabel(t('issues.shapeWithoutDistances')),
  },
  trip_distance_exceeds_shape_distance: {
    label: rowsLabel(t('issues.tripDistanceExceedsShape')),
  },
  trip_distance_exceeds_shape_distance_below_threshold: {
    label: rowsLabel(t('issues.tripDistanceExceedsShapeNear')),
  },
  inconsistent_route_type_for_block_id: {
    label: rowsLabel(t('issues.blockRouteTypes')),
  },
  decreasing_shape_distance: {
    label: rowsLabel(t('issues.decreasingShapeDistance')),
  },
  equal_shape_distance_diff_coordinates: {
    label: rowsLabel(t('issues.equalShapeDistance')),
  },
  equal_shape_distance_diff_coordinates_distance_below_threshold: {
    label: rowsLabel(t('issues.equalShapeDistanceNear')),
  },
  equal_shape_distance_same_coordinates: {
    label: rowsLabel(t('issues.duplicateShapePoint')),
  },
  single_shape_point: { label: rowsLabel(t('issues.singleShapePoint')) },
  missing_required_file: {
    label: () => t('issues.missingRequiredFile'),
    oneRow: true,
  },
  missing_calendar_and_calendar_date_files: {
    label: rowsLabel(t('issues.missingCalendar')),
  },
  foreign_key_violation: {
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
  empty_required_file: {
    label: () => t('issues.emptyRequiredFile'),
    oneRow: true,
  },
  duplicate_key: { label: rowsLabel(t('issues.duplicateKey')) },
  duplicate_geography_id: {
    label: rowsLabel(t('issues.duplicateGeographyId')),
  },
  number_out_of_range: {
    label: fieldLabel(
      (field) => t('issues.outOfRangeField', { field }),
      t('issues.outOfRange')
    ),
  },
  invalid_date: { label: rowsLabel(t('issues.invalidDate')) },
  invalid_time: { label: rowsLabel(t('issues.invalidTime')) },
  invalid_integer: { label: rowsLabel(t('issues.invalidNumber')) },
  invalid_url: { label: rowsLabel(t('issues.invalidUrl')) },
  invalid_language_code: invalidCodeKind,
  invalid_timezone: invalidCodeKind,
  invalid_currency: invalidCodeKind,
  unexpected_enum_value: {
    label: (group) =>
      t('issues.unexpectedEnum', {
        file: group.file,
        field: group.field || t('issues.value'),
      }),
  },
  start_and_end_range_equal: { label: rowsLabel(t('issues.rangeEqual')) },
  start_and_end_range_out_of_order: {
    label: rowsLabel(t('issues.rangeOrder')),
  },
  empty_file: {
    label: () => t('issues.emptyFile'),
    oneRow: true,
  },
  missing_required_column: {
    label: () => t('issues.missingColumn'),
    oneRow: true,
  },
  invalid_character: {
    label: (group) =>
      t('issues.rows', {
        file: group.file,
        text: t('issues.invalidCharacter', {
          field: group.field || t('issues.value'),
        }),
      }),
  },
  invalid_color: { label: rowsLabel(t('issues.invalidColor')) },
  invalid_currency_amount: {
    label: rowsLabel(t('issues.invalidCurrencyAmount')),
  },
  invalid_email: { label: rowsLabel(t('issues.invalidEmail')) },
  invalid_float: { label: rowsLabel(t('issues.invalidNumber')) },
  point_near_origin: { label: rowsLabel(t('issues.nearOrigin')) },
  point_near_pole: { label: rowsLabel(t('issues.nearPole')) },
  missing_recommended_field: {
    label: fieldLabel(
      (field) => t('issues.missingNamed', { field }),
      t('issues.missingRecommendedField')
    ),
  },
  missing_recommended_file: {
    label: () => t('issues.missingRecommendedFile'),
    oneRow: true,
  },
  more_than_one_entity: {
    label: rowsLabel(t('issues.moreThanOne')),
    wholeRow: true,
  },
  unknown_column: {
    label: () => t('issues.unknownColumn'),
    note: () => t('issues.unknownColumnNote'),
    oneRow: true,
  },
  mixed_case_recommended_field: {
    label: (group) =>
      t('issues.rows', {
        file: group.file,
        text: t('issues.mixedCase', {
          field: group.field || t('issues.value'),
        }),
      }),
  },
  malformed_json: {
    label: (group) => t('issues.malformedJson', { file: group.file }),
  },
  unsupported_geometry_type: {
    label: (group) => t('issues.unsupportedGeometry', { file: group.file }),
  },
  invalid_geometry: {
    label: (group) => t('issues.invalidGeometry', { file: group.file }),
  },
  conditional_presence: {
    label: rowsLabel(t('issues.conditional')),
  },
  forbidden_geography_id: { label: rowsLabel(t('issues.flexIdConflict')) },
  missing_pickup_or_drop_off_window: {
    label: rowsLabel(t('issues.flexWindowMissing')),
  },
  forbidden_arrival_or_departure_time: {
    label: rowsLabel(t('issues.flexTimesWithWindow')),
  },
  invalid_pickup_drop_off_window: {
    label: rowsLabel(t('issues.flexWindowOrder')),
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
    label: rowsLabel(t('issues.startDayWithMax')),
  },
  forbidden_prior_notice_start_time: {
    label: rowsLabel(
      t('issues.withoutField', {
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
  duplicate_fare_media: { label: rowsLabel(t('issues.duplicateFareMedia')) },
  fare_transfer_rule_invalid_transfer_count: {
    label: rowsLabel(t('issues.transferCountInvalid')),
  },
  fare_transfer_rule_with_forbidden_transfer_count: {
    label: rowsLabel(t('issues.transferCountForbidden')),
  },
  fare_transfer_rule_without_transfer_count: {
    label: rowsLabel(t('issues.transferCountMissing')),
  },
  timeframe_overlap: { label: rowsLabel(t('issues.timeframeOverlap')) },
  geo_json_unknown_element: {
    label: (group) => t('issues.geoJsonUnknownElement', { file: group.file }),
  },
  unsupported_feature_type: {
    label: (group) => t('issues.unsupportedFeatureType', { file: group.file }),
  },
  unsupported_geo_json_type: {
    label: (group) => t('issues.unsupportedGeoJsonType', { file: group.file }),
  },
  overlapping_zone_and_pickup_drop_off_window: {
    label: rowsLabel(t('issues.zoneWindowOverlap')),
  },
  missing_stop_times_record: {
    label: rowsLabel(t('issues.missingStopTimesRecord')),
  },
  missing_pickup_drop_off_booking_rule_id: {
    label: rowsLabel(t('issues.bookingRuleMissing')),
  },
  invalid_prior_notice_duration_min: {
    label: rowsLabel(t('issues.priorNoticeDurationOrder')),
  },
  prior_notice_last_day_after_start_day: {
    label: rowsLabel(t('issues.priorNoticeLastDayAfterStart')),
  },
  timeframe_only_start_or_end_time_specified: {
    label: rowsLabel(t('issues.onlyOneOf', { a: 'start_time', b: 'end_time' })),
  },
  timeframe_start_or_end_time_greater_than_twenty_four_hours: {
    label: rowsLabel(t('issues.timeAfter24')),
  },
  fare_transfer_rule_duration_limit_without_type: {
    label: rowsLabel(
      t('issues.withoutField', {
        field: 'duration_limit',
        other: 'duration_limit_type',
      })
    ),
  },
  fare_transfer_rule_duration_limit_type_without_duration_limit: {
    label: rowsLabel(
      t('issues.withoutField', {
        field: 'duration_limit_type',
        other: 'duration_limit',
      })
    ),
  },
  invalid_area_assignment: { label: rowsLabel(t('issues.invalidArea')) },
  translation_unknown_table_name: {
    label: () => t('issues.translationUnknownTable'),
  },
  translation_unknown_field_name: {
    label: () => t('issues.translationUnknownField'),
  },
  translation_foreign_key_violation: {
    label: () => t('issues.translationOrphanedRecord'),
  },
  translation_unknown_field_value: {
    label: () => t('issues.translationOrphanedValue'),
  },
  unused_trip: {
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
          apply: (selected) =>
            t('issues.deleteRowsApply', { count: selected.length }),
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
  orphaned_stop: {
    label: rowsLabel(t('issues.orphaned')),
    note: () => t('issues.orphanedNote'),
  },
  unpaired_flex_row: {
    label: rowsLabel(t('issues.unpairedFlex')),
    note: () => t('issues.unpairedFlexNote'),
  },
  fare_product_with_multiple_default_rider_categories: {
    label: () => t('issues.riderDefaultMany'),
  },
  fare_product_without_default_rider_category: {
    label: () => t('issues.riderDefaultNone'),
  },
  route_networks_specified_in_more_than_one_file: {
    label: rowsLabel(t('issues.networkConflict')),
    note: () => t('issues.networkConflictNote'),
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
            t('issues.networkMoveConfirm', { count: entities.length }),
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
            t('issues.networkClearConfirm', { count: entities.length }),
          run: async (entities, deps) =>
            describeRouteNetworkFix(
              await fixRouteNetworkIds(entities, deps.feed, false)
            ),
        },
      ],
    },
  },
  missing_coords_inherited: {
    label: rowsLabel(t('issues.inheritedCoords')),
  },
  leading_or_trailing_whitespaces: uncleanKind(
    uncleanLabel('issues.hiddenWhitespaceField')
  ),
  new_line_in_value: uncleanKind(uncleanLabel('issues.newLineField')),
  non_ascii_or_non_printable_char: uncleanKind(
    uncleanLabel('issues.nonPrintableField')
  ),
  overlapping_frequency: { label: rowsLabel(t('issues.frequencyOverlap')) },
  frequency_end_ambiguous: {
    label: rowsLabel(t('issues.frequencyEnd')),
  },
  unknown_file: {
    label: () => t('issues.unknownFiles'),
    note: () => t('issues.unknownFileNote'),
    oneRow: true,
  },
  shape_simplifiable: {
    label: () => t('issues.shapesSimplify'),
    note: () =>
      t('issues.shapesSimplifyNote', {
        distance: formatDistance(getShapeTolerance()),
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
            t('issues.simplifyConfirm', {
              shapes: t('shapes.count', { count: entities.length }),
              distance: formatDistance(getShapeTolerance()),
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
          apply: (selected) =>
            t('issues.setTextColorApply', { count: selected.length }),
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
  unused_row: unusedKind((group) => t('issues.unused', { file: group.file })),
  unused_shape: unusedKind((group) => t('issues.unused', { file: group.file })),
  unused_station: unusedKind(() => t('issues.unusedStations')),
  stop_without_stop_time: unusedKind((group) =>
    t('issues.unused', { file: group.file })
  ),
  redundant_exception: {
    label: () => t('issues.redundantExceptions'),
    note: () => t('issues.redundantExceptionsNote'),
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
  duplicate_shape: duplicateKind(
    () => t('issues.duplicateShapes'),
    () => t('issues.duplicateShapesNote'),
    'shapes.txt'
  ),
  duplicate_service: duplicateKind(
    () => t('issues.duplicateServices'),
    () => t('issues.duplicateServicesNote'),
    'calendar_dates.txt'
  ),
  duplicate_stop: duplicateKind(
    () => t('issues.duplicateStops'),
    () =>
      t('issues.duplicateStopsNote', {
        radius: CONFIG.DUPLICATE_STOP_RADIUS_M,
      }),
    'stops.txt'
  ),
  service_window_outside_feed_period: {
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
          apply: (selected) =>
            t('issues.widenFeedDatesApply', { count: selected.length }),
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
    labelHtml: escapeHtml(label),
    count: group.count,
    whyHtml: escapeHtml(
      group.deep
        ? [note, t('check.deep.marker')].filter(Boolean).join(' ')
        : (note ?? '')
    ),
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
      : describeEntity(entity, index);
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
      instance.detail = entity.field || undefined;
    } else {
      instance.detail = `${entity.field}: ${formatIssueValue(entity.value)}`;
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
  entity: ValidationEntity,
  index: RowIndex
): { label: string; href?: string } {
  const page = ENTITY_PAGES[entity.file];
  const row = index.get(entity.file, entity.id);
  const table = entity.file.replace(/\.txt$/, '');
  const label = row
    ? renderOptionLabel(getEntityDisplay(table, row as Record<string, string>))
    : entity.id || entity.file;

  if (page && row && String(row[page.idField] ?? '') !== '') {
    return { label, href: idHref(entity.file, String(row[page.idField])) };
  }
  if (entity.file === 'calendar.txt' && !row && entity.id !== '') {
    // A service defined only in calendar_dates.txt still has its page.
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
  return { label };
}

/**
 * Where a trips.txt row's link goes.
 *
 * A trip has no page of its own: it is shown inside the timetable for its
 * route and service, which takes three fields off the row rather than the one
 * id `ENTITY_PAGES` carries. A trip missing either id has no timetable to open.
 */
function timetableHref(row: Record<string, unknown>): string | undefined {
  const route_id = String(row.route_id ?? '');
  const service_id = String(row.service_id ?? '');
  if (route_id === '' || service_id === '') {
    return undefined;
  }
  const direction_id = String(row.direction_id ?? '');
  // The timetable is a modal; the link opens it over home.
  return pageStateHref({
    type: 'home',
    modal: {
      type: 'timetable',
      route_id,
      service_id,
      ...(direction_id !== '' && { direction_id }),
    },
  });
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

/** Told after each scheduled pass, with the error if it failed. */
const passSettledListeners = new Set<(error?: unknown) => void>();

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

/** One issue's detail: what is wrong with which field. */
function rowIssueDetail(issue: RowIssue): string {
  const { entity } = issue;
  if (issue.code === 'foreign_key_violation') {
    return t('issues.danglingRef', {
      field: entity.field,
      value: formatIssueValue(entity.value),
    });
  }
  const kind = issueKind(issue.code);
  if (kind.detail) {
    return instanceSummary(kind.detail(entity) ?? '');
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
 * An issue's full description for a hover tooltip: label, detail, note and,
 * for a validator notice, its rule.
 */
function issueDescription(issue: RowIssue): string {
  const group = getFeedIssueGroup(issue.key);
  const note = group ? issueKind(issue.code).note?.(group) : undefined;
  const severity = validatorSeverity(issue.code);
  const rule = severity
    ? t('issues.validatorRuleTip', {
        code: issue.code,
        severity: ruleSeverityLabel(severity),
      })
    : undefined;
  return [
    [rowIssueLabel(issue), rowIssueDetail(issue)].filter(Boolean).join(': '),
    note,
    rule,
  ]
    .filter(Boolean)
    .join('\n');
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
  const title = escapeHtml(issues.map(issueDescription).join('\n\n'));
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
