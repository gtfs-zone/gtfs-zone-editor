/**
 * Feed validation over the store (runs in the feed worker).
 *
 * The sweep is a generator that yields every `CONFIG.VALIDATE_CHUNK_ROWS`
 * rows. `FeedValidator.step` runs it for up to `CONFIG.VALIDATE_STEP_MS` per
 * worker call, so other calls run between steps; a store change between two
 * steps restarts the sweep.
 *
 * stop_times rules other than the times run once per stop list (the trips of
 * a pattern share every column but trip_id and the times) and are reported
 * for each trip using it. The times of unedited trips and the points of
 * unedited shapes are checked once per base and cached.
 *
 * Besides errors and warnings the sweep raises infos, mostly cleanups: rows a
 * fix would rewrite or delete (shapes that simplify, unused rows, duplicates).
 * Each carries what the cleanup would write, so the Check modal can preview it
 * without reading the rows again.
 */

import type {
  FeedStore,
  Row,
} from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { Patterns } from 'gtfs-zone-web-common/gtfs/store/patterns';
import type { ShapeTable } from 'gtfs-zone-web-common/gtfs/store/shapes';
import { CONFIG } from '../config';
import {
  GTFS_FIELD_SPECS,
  GTFS_FOREIGN_KEYS,
  GTFS_TABLES,
} from '../types/gtfs';
import { ALL_GTFS_FILES } from '../modules/gtfs-file-registry';
import {
  GTFSFieldType,
  mapGTFSTypeString,
} from 'gtfs-zone-web-common/gtfs/spec/field-types';
import type { Pathways, Stops } from '../types/gtfs-entities';
import { stopLocationType } from '../utils/area-hierarchy';
import {
  isValidCurrencyCode,
  isValidLanguageCode,
  isValidTimezone,
} from '../utils/constrained-values';
import {
  duplicateFareMedia,
  fareLegJoinRuleProblem,
  fareTransferCountProblem,
  fareTransferRuleProblem,
  timeframeOverlaps,
  timeframeProblem,
  transferProblem,
} from '../utils/fares-rules';
import { validateValue } from '../utils/field-formatters';
import {
  bookingRuleProblem,
  type FlexTripContext,
  flexStopTimeProblem,
  flexTripProblems,
  geoJsonRootProblems,
  priorNoticeDayRangeProblem,
  priorNoticeDurationProblem,
  routeContinuousField,
  validateLocationGroupId,
  zoneFeatureProblems,
} from '../utils/flex-rules';
import {
  frequencyEndIsAmbiguous,
  frequencyPeriodKey,
  frequencyRowProblem,
} from '../utils/frequency-rules';
import { generateCompositeKeyFromRecord } from '../utils/gtfs-primary-keys';
import {
  type FieldProblem,
  KeyTracker,
  fieldProblems,
  fileRules,
  headerProblems,
  isNearOrigin,
  isNearPole,
  parseGtfsTime,
  suggestedFieldProblems,
} from '../utils/field-rules';
import type {
  FeedLevelCode,
  IssueCode,
  RuleProblem,
} from '../utils/issue-codes';
import type { IssueText } from '../utils/issue-text';
import {
  contrastRatio,
  isGtfsHexColor,
  legibleTextColor,
} from '../utils/color-contrast';
import { simplifyIndices } from '../utils/simplify-path';
import { UNUSED_TARGETS, usageRefs } from '../utils/unused-rows';
import {
  type DuplicateSet,
  duplicateSets,
  hashNumbers,
  nearStopSets,
  serviceSignature,
  splitEqual,
} from '../utils/duplicate-sets';
import {
  bidirectionalExitGateProblem,
  danglingGenericNodes,
  danglingNodeProblem,
  pathwayEndpointProblems,
  pathwayStops,
  pathwayWarnings,
  unreachableLocations,
  unreachableProblem,
} from '../utils/pathway-rules';
import { isRedundantException } from '../utils/redundant-exceptions';
import {
  elevatorEndpoints,
  missingLevelProblem,
  stopHierarchyProblems,
  stopInfos,
  stopWarnings,
  unexpectedStopTimeProblem,
  zoneFaredRoutes,
} from '../utils/stop-rules';
import {
  type TransferContext,
  transferInfos,
  transferProblems,
  transferStops,
  transferWarnings,
} from '../utils/transfer-rules';
import {
  blockRouteTypeProblem,
  inconsistentBlocks,
  type LeveledProblem,
  type RowProblem,
  type StopListFlags,
  stopListFlags,
  stopListProblems,
  summarizeStopList,
  type TripContext,
  tripProblems,
  tripTimeProblems,
} from '../utils/trip-rules';
import {
  shapePointProblems,
  type ShapeSummary,
  shapeSummary,
} from '../utils/shape-rules';
import {
  type ServiceWindow,
  widenServiceWindow,
} from '../utils/service-window';
import {
  bigGapProblem,
  expiredProblem,
  expiredServices,
  extendsFarProblem,
  feedBeyondWindowProblem,
  feedExpirationProblem,
  futureCalendarProblem,
  futureFeedProblem,
  noActiveDayProblem,
  serviceRuns,
  totalServiceWindow,
} from '../utils/calendar-rules';
import { todayGtfsDate } from '../utils/gtfs-date';
import {
  buildStopCoordResolver,
  hasValidCoords,
} from 'gtfs-zone-web-common/gtfs/stop-coords';
import { TimeFormatter } from '../utils/time-formatter';
import {
  translatableTables,
  translationRecordFields,
} from '../utils/translation-targets';
import {
  agencyConsistencyProblems,
  agencyIdProblem,
  attributionProblem,
  feedInfoProblems,
  feedLangProblems,
} from '../utils/agency-rules';
import {
  bikeAllowanceProblem,
  duplicateRouteNameProblems,
  ferryRouteIds,
  routeColorContrastProblem,
  routeNameProblems,
  routeUrlProblems,
  stopUrlProblems,
  urlIndex,
} from '../utils/route-rules';
import { translationUnexpectedValues } from '../utils/translation-rules';
import { areasOverlap, type ZoneArea, zoneArea } from '../utils/zone-geometry';
import { t } from '../i18n/messages';

/** The offending row, so a message can be traced back to an editable object. */
export interface ValidationEntity {
  /** File the offending row lives in, e.g. "trips.txt". */
  file: string;
  /** Primary key of that row, as produced by generateCompositeKeyFromRecord. */
  id: string;
  /** Field carrying the problem. */
  field: string;
  /** Value of that field. */
  value: string;
  /**
   * A cleanup's proposal: the value it writes, rows it deletes with it, and
   * for a merge the ids merged into the row.
   */
  cleanup?: { after: string; removes?: number; members?: string[] };
  /** The full message, shown in place of `field: value` (deep pass issues). */
  detail?: string;
  /** The message by key and raw values, shown in place of `field: value`. */
  text?: IssueText;
}

export interface ValidationMessage {
  level: 'error' | 'warning' | 'info';
  message: string;
  code: IssueCode;
  file?: string;
  line?: number;
  field?: string;
  entity?: ValidationEntity;
  /** Raised by the on-demand deep pass (`feed-validate-deep.ts`). */
  deep?: boolean;
}

export interface ValidationResults {
  errors: ValidationMessage[];
  warnings: ValidationMessage[];
  info: ValidationMessage[];
  summary: {
    isValid: boolean;
    errorCount: number;
    warningCount: number;
    infoCount: number;
  };
}

/**
 * One `validateStep` reply: the pass still running and the sweep's progress
 * (0 to 1), or the results.
 */
export type ValidateStep =
  | { done: false; pass: string; progress: number }
  | { done: true; results: ValidationResults };

/** A pass may yield its own share done (0 to 1) at a chunk boundary. */
type Pass = Generator<number | void, void, void>;

/** Where a sweep is: the running pass and the progress (0 to 1). */
interface SweepAt {
  pass: string;
  progress: number;
}

/**
 * Declarations the generic sweep must not treat as hard references. They stay
 * on the spec because the pickers use them to offer options.
 *
 * - calendar_dates.service_id: the reference type is "Foreign ID referencing
 *   calendar.service_id or ID", so a service defined only in calendar_dates.txt
 *   is valid, not dangling.
 * - stop_times.location_id: locations.geojson is not a row table; the
 *   stop_times pass checks it against the zone ids.
 */
const SKIPPED_FOREIGN_KEYS = new Set([
  'calendar_dates.txt:service_id',
  'stop_times.txt:location_id',
]);

/** Leading/trailing whitespace, or a control character anywhere in the value. */
// eslint-disable-next-line no-control-regex
const UNCLEAN_VALUE = /^\s|\s$|[\u0000-\u001f]/;

/** The notice an unclean value reports under: line break, edge, or other. */
function uncleanCode(value: string): IssueCode {
  if (/[\n\r]/.test(value)) {
    return 'new_line_in_value';
  }
  return /^\s|\s$/.test(value)
    ? 'leading_or_trailing_whitespaces'
    : 'non_ascii_or_non_printable_char';
}

const STOP_TIMES = GTFS_TABLES.STOP_TIMES;
const SHAPES = GTFS_TABLES.SHAPES;

const isValidDate = (v: string) => validateValue(v, GTFSFieldType.Date).valid;

/** Store table name of a file name. */
const tableOf = (file: string): string => file.replace(/\.txt$/, '');

/** Primary key of a row, or '' when it has none. */
function rowId(table: string, row: Record<string, unknown>): string {
  try {
    return generateCompositeKeyFromRecord(table, row);
  } catch {
    return '';
  }
}

type MessageLevel = 'error' | 'warning' | 'info';

/** A message before it is tied to a row of stop_times or shapes. */
interface RowIssue {
  level: MessageLevel;
  code: IssueCode;
  text: string;
  entity: { field: string; value: string };
}

/** A field rule's problem as a RowIssue. */
function rowIssue(problem: FieldProblem): RowIssue {
  return {
    level: problem.level,
    code: problem.code,
    text: problem.message,
    entity: { field: problem.field, value: problem.value },
  };
}

const TRIP_ID = new Set(['trip_id']);

/** What one sweep reads and writes. */
class Sweep {
  readonly errors: ValidationMessage[] = [];
  readonly warnings: ValidationMessage[] = [];
  readonly info: ValidationMessage[] = [];
  readonly counts: Record<string, number>;
  /** Non-empty locations.geojson feature ids. */
  readonly zoneIds = new Set<string>();
  readonly zones: GeoJSON.Feature[];
  /** The parsed locations.geojson, or null when absent or unreadable. */
  readonly zoneRoot: unknown = null;
  private valueCache = new Map<string, Set<string>>();

  constructor(
    readonly s: FeedStore,
    readonly extensionColumns: Record<string, string[]>,
    /** shape_simplifiable's tolerance, in metres. */
    readonly shapeToleranceM: number
  ) {
    this.counts = s.counts();
    const bytes = s.file(GTFS_TABLES.LOCATIONS_GEOJSON);
    let collection: Partial<GeoJSON.FeatureCollection> | null = null;
    if (bytes) {
      try {
        collection = JSON.parse(new TextDecoder().decode(bytes));
      } catch (err) {
        this.feedError(
          `locations.geojson is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
          'malformed_json',
          GTFS_TABLES.LOCATIONS_GEOJSON
        );
      }
    }
    this.zoneRoot = collection;
    // Entries that are not objects are skipped, as the validator does.
    this.zones = (
      Array.isArray(collection?.features) ? collection.features : []
    ).filter(
      (feature) =>
        typeof feature === 'object' &&
        feature !== null &&
        !Array.isArray(feature)
    );
    for (const feature of this.zones) {
      const id = String(feature.id ?? '').trim();
      if (id !== '') {
        this.zoneIds.add(id);
      }
    }
  }

  has(table: string): boolean {
    return (this.counts[table] ?? 0) > 0;
  }

  /** A problem of one row (or one file, for unknown_file), named by `entity`. */
  push(
    level: MessageLevel,
    message: string,
    code: IssueCode,
    file: string | null,
    line: number | null,
    entity: ValidationEntity
  ): void {
    const list =
      level === 'error'
        ? this.errors
        : level === 'warning'
          ? this.warnings
          : this.info;
    list.push({
      level,
      message,
      code,
      file: file || undefined,
      line: line || undefined,
      field: entity.field,
      entity,
    });
  }

  error(
    message: string,
    code: IssueCode,
    file: string | null,
    line: number | null,
    entity: ValidationEntity
  ): void {
    this.push('error', message, code, file, line, entity);
  }

  warning(
    message: string,
    code: IssueCode,
    file: string | null,
    line: number | null,
    entity: ValidationEntity
  ): void {
    this.push('warning', message, code, file, line, entity);
  }

  /** A problem with no row to name, only a file or the feed as a whole. */
  feedError(
    message: string,
    code: FeedLevelCode,
    file: string | null = null
  ): void {
    this.errors.push({
      level: 'error',
      message,
      code,
      file: file || undefined,
    });
  }

  /** A problem of a whole file, its entity naming the file alone. */
  fileError(message: string, code: FeedLevelCode, file: string): void {
    this.error(message, code, file, null, {
      file,
      id: '',
      field: '',
      value: '',
    });
  }

  /** Distinct non-empty values of one column of any table, memoized. */
  values(table: string, field: string): Set<string> {
    const key = `${table}:${field}`;
    const cached = this.valueCache.get(key);
    if (cached) {
      return cached;
    }
    const out = new Set<string>();
    const s = this.s;
    if (!s.hasTable(table)) {
      // No rows: nothing to match.
    } else if (table === 'shapes') {
      if (field !== 'shape_id') {
        throw new Error(`[FeedValidator] no values of shapes.${field}`);
      }
      for (const id of s.shapeIds()) {
        out.add(id);
      }
    } else if (table === 'stop_times') {
      if (field === 'trip_id') {
        for (const id of s.tripsWithStopTimes()) {
          out.add(id);
        }
      } else {
        s.forEachStopList((_stops, tripIds) => {
          for (const row of s.stopTimesForTrip(tripIds[0])) {
            const v = row[field] ?? '';
            if (v !== '') {
              out.add(v);
            }
          }
        });
      }
    } else {
      s.scan(table, [field], ([v]) => {
        if (v !== '') {
          out.add(v);
        }
      });
    }
    this.valueCache.set(key, out);
    return out;
  }
}

/** Every row of an ordinary table, with its position, chunked. */
function* eachRow(
  s: FeedStore,
  table: string,
  fn: (row: Row, index: number) => void
): Pass {
  if (!s.hasTable(table)) {
    return;
  }
  const ids: number[] = [];
  s.scan(table, [], (_values, id) => {
    ids.push(id);
  });
  for (let i = 0; i < ids.length; i++) {
    if (i > 0 && i % CONFIG.VALIDATE_CHUNK_ROWS === 0) {
      yield i / ids.length;
    }
    fn(s.row(table, ids[i])!, i);
  }
}

/** Every row of a small ordinary table. */
function allRows(s: FeedStore, table: string): Row[] {
  return s.hasTable(table) ? s.rows(table).map((r) => r.row) : [];
}

/** Unclean-value issues of one row's fields, skipping `skip`. */
function whitespaceIssues(
  row: Row,
  out: RowIssue[],
  skip?: ReadonlySet<string>
): void {
  for (const field in row) {
    const value = row[field];
    if (skip?.has(field) || !UNCLEAN_VALUE.test(value)) {
      continue;
    }
    out.push({
      level: 'warning',
      code: uncleanCode(value),
      text: `${field} ${JSON.stringify(value)} has surrounding whitespace or a control character`,
      entity: { field, value },
    });
  }
}

/** The value set and message wording for each foreign key one file declares. */
interface ForeignKeyCheck {
  field: string;
  known: Set<string>;
  targetNames: string;
}

function foreignKeyChecks(c: Sweep, file: string): ForeignKeyCheck[] {
  const checks: ForeignKeyCheck[] = [];
  for (const ref of GTFS_FOREIGN_KEYS) {
    if (
      ref.file !== file ||
      SKIPPED_FOREIGN_KEYS.has(`${ref.file}:${ref.field}`)
    ) {
      continue;
    }
    const known = new Set<string>();
    for (const target of ref.targets) {
      for (const v of c.values(tableOf(target.file), target.field)) {
        known.add(v);
      }
    }
    const targetNames = ref.targets
      .map((target) => `${tableOf(target.file)}.${target.field}`)
      .join(' or ');
    checks.push({ field: ref.field, known, targetNames });
  }
  return checks;
}

function foreignKeyIssues(
  checks: ForeignKeyCheck[],
  row: Row,
  out: RowIssue[]
): void {
  for (const check of checks) {
    const value = row[check.field] ?? '';
    if (value === '' || check.known.has(value)) {
      continue;
    }
    out.push({
      level: 'error',
      code: 'foreign_key_violation',
      text: `${check.field} '${value}' not found in ${check.targetNames}`,
      entity: { field: check.field, value },
    });
  }
}

// ─── Passes ──────────────────────────────────────────────────────────────────

function requiredFiles(c: Sweep): void {
  // stops.txt is Conditionally Required: optional when the feed defines
  // demand-responsive zones in locations.geojson, required otherwise.
  const required = [
    'agency',
    'routes',
    'trips',
    ...(c.zoneIds.size > 0 ? [] : ['stops']),
    'stop_times',
  ];
  for (const table of required) {
    if (!c.s.hasTable(table)) {
      c.fileError(
        `Required file ${table}.txt is missing`,
        'missing_required_file',
        `${table}.txt`
      );
    } else if (!c.has(table)) {
      c.fileError(
        `Required file ${table}.txt has no rows`,
        'empty_required_file',
        `${table}.txt`
      );
    }
  }
  if (!c.has('calendar') && !c.has('calendar_dates')) {
    c.feedError(
      'At least one calendar file is required: calendar.txt or calendar_dates.txt',
      'missing_calendar_and_calendar_date_files'
    );
  }
  // feed_info.txt is required once translations.txt exists.
  if (!c.has('feed_info') && c.s.hasTable('translations')) {
    c.fileError(
      'Required file feed_info.txt is missing: translations.txt needs it',
      'missing_required_file',
      GTFS_TABLES.FEED_INFO
    );
  }
  recommendedFiles(c);
}

/**
 * feed_info.txt, and shapes.txt unless some trip serves only zones or only
 * location groups (MissingFeedInfoValidator, MissingShapesFileValidator).
 * Raised on the file, like unknown_file.
 */
function recommendedFiles(c: Sweep): void {
  const missing = (file: string) =>
    c.warning(
      `Recommended file ${file} is missing`,
      'missing_recommended_file',
      null,
      null,
      { file, id: '', field: '', value: '' }
    );
  if (!c.has('feed_info') && !c.s.hasTable('translations')) {
    missing(GTFS_TABLES.FEED_INFO);
  }
  if (c.has('shapes')) {
    return;
  }
  const groups = c.has('location_groups');
  let flexOnly = false;
  if (c.has('stop_times')) {
    c.s.forEachStopList((_stops, tripIds) => {
      flexOnly ||= c.s
        .stopTimesForTrip(tripIds[0])
        .some(
          (row) =>
            (row.stop_id ?? '').trim() === '' &&
            ((row.location_id ?? '').trim() !== '' ||
              (groups && (row.location_group_id ?? '').trim() !== ''))
        );
    });
  }
  if (!flexOnly) {
    missing(GTFS_TABLES.SHAPES);
  }
}

/**
 * Entries kept as files that the spec does not define (e.g. `trips2.txt`).
 * Raised feed-level with the file as the entity, so they form one group.
 */
function unknownFiles(c: Sweep): void {
  for (const name of c.s.fileNames()) {
    if (!ALL_GTFS_FILES.includes(name)) {
      c.warning(
        `${name} is not a GTFS file; it is kept unchanged for export`,
        'unknown_file',
        null,
        null,
        { file: name, id: '', field: '', value: '' }
      );
    }
  }
}

function agencies(c: Sweep): void {
  const file = GTFS_TABLES.AGENCY;
  const rows = allRows(c.s, 'agency');
  if (rows.length === 0) {
    return;
  }
  rows.forEach((agency, index) => {
    const rowNum = index + 1;
    const id = agency.agency_id ?? '';
    if (id === '' && rows.length > 1) {
      c.error(
        `Row ${rowNum}: agency_id is required when multiple agencies exist`,
        'missing_required_agency_id',
        file,
        rowNum,
        {
          file: file,
          id: rowId('agency', agency),
          field: 'agency_id',
          value: agency.agency_id ?? '',
        }
      );
    }
  });
}

/**
 * Rules across agency.txt, feed_info.txt, attributions.txt and the rows
 * naming an agency (`utils/agency-rules.ts`), reported on the row that
 * breaks them.
 */
function agencyRules(c: Sweep): void {
  const agencyRows = allRows(c.s, 'agency');
  const report = (
    level: 'error' | 'warning',
    table: string,
    row: Row,
    index: number,
    problem: RuleProblem
  ) => {
    const file = `${table}.txt`;
    c.push(
      level,
      `Row ${index + 1}: ${problem.message}`,
      problem.code,
      file,
      index + 1,
      {
        file,
        id: rowId(table, row),
        field: problem.field,
        value: row[problem.field] ?? '',
      }
    );
  };
  for (const p of agencyConsistencyProblems(agencyRows)) {
    const level =
      p.code === 'inconsistent_agency_timezone' ? 'error' : 'warning';
    report(level, 'agency', agencyRows[p.index], p.index, p);
  }
  for (const table of ['routes', 'fare_attributes']) {
    allRows(c.s, table).forEach((row, index) => {
      const problem = agencyIdProblem(row, agencyRows.length);
      if (problem) {
        report('error', table, row, index, problem);
      }
    });
  }
  const feedInfo = allRows(c.s, 'feed_info')[0];
  for (const p of feedLangProblems(feedInfo, agencyRows)) {
    report('warning', 'agency', agencyRows[p.index], p.index, p);
  }
  if (feedInfo) {
    for (const p of feedInfoProblems(feedInfo)) {
      report('warning', 'feed_info', feedInfo, 0, p);
    }
  }
  const columns = c.s.hasTable('attributions')
    ? c.s.columns('attributions')
    : [];
  allRows(c.s, 'attributions').forEach((row, index) => {
    const problem = attributionProblem(row, columns);
    if (problem) {
      report('warning', 'attributions', row, index, problem);
    }
  });
}

/**
 * routes.txt best practices and the URLs and ferry trips they cover
 * (`utils/route-rules.ts`), reported as warnings on the row that breaks
 * them.
 */
function routeRules(c: Sweep): void {
  const routeRows = allRows(c.s, 'routes');
  if (routeRows.length === 0) {
    return;
  }
  const report = (table: string, row: Row, index: number, p: RuleProblem) => {
    const file = `${table}.txt`;
    c.warning(`Row ${index + 1}: ${p.message}`, p.code, file, index + 1, {
      file,
      id: rowId(table, row),
      field: p.field,
      value: row[p.field] ?? '',
    });
  };
  const agencyUrls = urlIndex(
    allRows(c.s, 'agency'),
    'agency_url',
    'agency_name'
  );
  routeRows.forEach((route, index) => {
    const color = routeColorContrastProblem(route);
    for (const p of [
      ...routeNameProblems(route),
      ...(color ? [color] : []),
      ...routeUrlProblems(route, agencyUrls),
    ]) {
      report('routes', route, index, p);
    }
  });
  for (const p of duplicateRouteNameProblems(routeRows)) {
    report('routes', routeRows[p.index], p.index, p);
  }
  if (c.s.hasTable('stops')) {
    const routeUrls = urlIndex(routeRows, 'route_url', 'route_id');
    let index = 0;
    c.s.scan('stops', ['stop_id', 'stop_url'], ([stopId, stopUrl]) => {
      for (const p of stopUrlProblems(stopUrl, agencyUrls, routeUrls)) {
        report('stops', { stop_id: stopId, stop_url: stopUrl }, index, p);
      }
      index++;
    });
  }
  const ferries = ferryRouteIds(routeRows);
  if (ferries.size > 0 && c.s.hasTable('trips')) {
    let index = 0;
    c.s.scan(
      'trips',
      ['trip_id', 'route_id', 'bikes_allowed'],
      ([tripId, routeId, bikes]) => {
        const p = bikeAllowanceProblem(routeId, bikes, ferries);
        if (p) {
          report('trips', { trip_id: tripId, bikes_allowed: bikes }, index, p);
        }
        index++;
      }
    );
  }
}

/**
 * Trips of a block that mixes route_types (`utils/trip-rules.ts`), on each
 * trips row of the block.
 */
function blockRouteTypes(c: Sweep): void {
  if (!c.has('trips') || !c.has('routes')) {
    return;
  }
  const file = GTFS_TABLES.TRIPS;
  const blocked: {
    index: number;
    trip: string;
    block: string;
    route: string;
  }[] = [];
  let index = 0;
  c.s.scan(
    'trips',
    ['trip_id', 'block_id', 'route_id'],
    ([trip, block, route]) => {
      if (block.trim() !== '') {
        blocked.push({ index, trip, block: block.trim(), route: route.trim() });
      }
      index++;
    }
  );
  if (blocked.length === 0) {
    return;
  }
  const routeTypes = new Map<string, string>();
  c.s.scan('routes', ['route_id', 'route_type'], ([route, type]) => {
    routeTypes.set(route.trim(), type.trim());
  });
  const blocks = inconsistentBlocks(
    blocked.map((b) => [b.block, b.route] as const),
    routeTypes
  );
  for (const { index, trip, block } of blocked) {
    const types = blocks.get(block);
    if (types) {
      const problem = blockRouteTypeProblem(block, types);
      c.push(
        problem.level,
        `Row ${index + 1}: ${problem.message}`,
        problem.code,
        file,
        index + 1,
        {
          file,
          id: rowId('trips', { trip_id: trip }),
          field: problem.field,
          value: block,
        }
      );
    }
  }
}

function routes(c: Sweep): void {
  const file = GTFS_TABLES.ROUTES;
  const rows = allRows(c.s, 'routes');
  if (rows.length === 0) {
    return;
  }
  rows.forEach((route, index) => {
    const rowNum = index + 1;
    if (!route.route_short_name && !route.route_long_name) {
      c.error(
        `Row ${rowNum}: Either route_short_name or route_long_name is required`,
        'route_both_short_and_long_name_missing',
        file,
        rowNum,
        {
          file: file,
          id: rowId('routes', route),
          field: 'route_short_name',
          value: route.route_short_name ?? '',
        }
      );
    }
  });
}

function* stops(c: Sweep): Pass {
  const file = GTFS_TABLES.STOPS;
  const rows = allRows(c.s, 'stops');
  if (rows.length === 0) {
    return;
  }
  // Lat/lon are only required for stops/platforms (0), stations (1) and
  // entrances/exits (2). Generic nodes (3) and boarding areas (4) may omit
  // them and inherit position from their parent_station. Missing coords are
  // accepted for any location_type as long as a coord-having ancestor exists;
  // otherwise an error (0/1/2) or a warning (3/4).
  const pathways = allRows(c.s, 'pathways');
  const resolveCoord = buildStopCoordResolver(
    rows as unknown as Stops[],
    pathways as unknown as Pathways[]
  );
  const byId = new Map<string, Row>();
  for (const row of rows) {
    const id = (row.stop_id ?? '').trim();
    if (id !== '' && !byId.has(id)) {
      byId.set(id, row);
    }
  }
  const elevatorStopIds = elevatorEndpoints(pathways);
  const stopTimeStopIds = c.values('stop_times', 'stop_id');
  for (let index = 0; index < rows.length; index++) {
    if (index > 0 && index % CONFIG.VALIDATE_CHUNK_ROWS === 0) {
      yield;
    }
    const stop = rows[index];
    const rowNum = index + 1;
    const id = stop.stop_id ?? '';
    const locType = (stop.location_type ?? '').trim() || '0';
    const coordRequiredByType =
      locType === '0' || locType === '1' || locType === '2';
    // Generic nodes (3) and boarding areas (4) may leave stop_name empty.
    if (coordRequiredByType && (stop.stop_name ?? '').trim() === '') {
      c.error(
        `Row ${rowNum}: stop_name is required for location_type=${locType}`,
        'missing_stop_name',
        file,
        rowNum,
        {
          file: file,
          id: rowId('stops', stop),
          field: 'stop_name',
          value: stop.stop_name ?? '',
        }
      );
    }

    if (!hasValidCoords(stop as unknown as Stops)) {
      const hasAncestorCoords = id !== '' && resolveCoord(id) !== null;
      if (coordRequiredByType && !hasAncestorCoords) {
        c.error(
          `Row ${rowNum}: stop_lat/stop_lon are required for location_type=${locType} (no coord-having parent_station)`,
          'stop_without_location',
          file,
          rowNum,
          {
            file: file,
            id: rowId('stops', stop),
            field: 'stop_lat',
            value: stop.stop_lat ?? '',
          }
        );
      } else if (coordRequiredByType) {
        c.warning(
          `Row ${rowNum}: stop_lat/stop_lon missing for location_type=${locType}; rendering via parent_station coords`,
          'missing_coords_inherited',
          file,
          rowNum,
          {
            file: file,
            id: rowId('stops', stop),
            field: 'stop_lat',
            value: stop.stop_lat ?? '',
          }
        );
      } else if (!hasAncestorCoords) {
        c.warning(
          `Row ${rowNum}: stop has no own coords and no coord-having parent_station, will not render`,
          'orphaned_stop',
          file,
          rowNum,
          { file, id: rowId('stops', stop), field: 'stop_lat', value: '' }
        );
      }
    }

    const parent = byId.get((stop.parent_station ?? '').trim());
    for (const problem of [
      ...stopHierarchyProblems(stop, parent),
      unexpectedStopTimeProblem(stop, stopTimeStopIds),
      missingLevelProblem(stop, elevatorStopIds),
    ]) {
      if (problem) {
        c.error(
          `Row ${rowNum}: ${problem.message}`,
          problem.code,
          file,
          rowNum,
          {
            file,
            id: rowId('stops', stop),
            field: problem.field,
            value: stop[problem.field] ?? '',
          }
        );
      }
    }
  }
}

/**
 * Stop warnings and infos (`utils/stop-rules.ts`): descriptions, distance to
 * the parent station, platforms without one, timezones and fare zones,
 * reported on the stops row.
 */
function stopAdvice(c: Sweep): void {
  const file = GTFS_TABLES.STOPS;
  const rows = allRows(c.s, 'stops');
  if (rows.length === 0) {
    return;
  }
  const byId = new Map<string, Row>();
  for (const row of rows) {
    const id = (row.stop_id ?? '').trim();
    if (id !== '' && !byId.has(id)) {
      byId.set(id, row);
    }
  }
  // Stops a trip of a zone-fared route calls at
  const zoneFaredStops = new Set<string>();
  const zoneRoutes = zoneFaredRoutes(allRows(c.s, 'fare_rules'));
  if (zoneRoutes.size > 0 && c.s.hasTable('trips') && c.has('stop_times')) {
    const tripRoutes = new Map<string, string>();
    c.s.scan('trips', ['trip_id', 'route_id'], ([trip, route]) => {
      tripRoutes.set(trip.trim(), route.trim());
    });
    c.s.forEachStopList((stops, tripIds) => {
      if (tripIds.some((id) => zoneRoutes.has(tripRoutes.get(id) ?? ''))) {
        for (const stop of stops) {
          zoneFaredStops.add(stop.stop_id);
        }
      }
    });
  }
  rows.forEach((stop, index) => {
    const parent = byId.get((stop.parent_station ?? '').trim());
    const report = (level: 'warning' | 'info', problem: RuleProblem) =>
      c.push(
        level,
        `Row ${index + 1}: ${problem.message}`,
        problem.code,
        file,
        index + 1,
        {
          file,
          id: rowId('stops', stop),
          field: problem.field,
          value: stop[problem.field] ?? '',
          ...(problem.text && { text: problem.text }),
        }
      );
    for (const problem of stopWarnings(stop, parent)) {
      report('warning', problem);
    }
    for (const problem of stopInfos(stop, parent, zoneFaredStops)) {
      report('info', problem);
    }
  });
}

// ─── stop_times ──────────────────────────────────────────────────────────────

/** An invalid or unclean time in the base patterns. */
interface TimeIssue {
  /** Trip index in the patterns. */
  t: number;
  /** Row offset within the trip. */
  k: number;
  field: string;
  value: string;
  /** arrival_time, when the issue is a departure_time before it. */
  arrival?: string;
  /** A time rule of the trip (`utils/trip-rules.ts`), reported as is. */
  rule?: RowProblem;
}

/** Progress of the one-time scan of a base's pattern times. */
interface TimeScan {
  next: number;
  issues: TimeIssue[];
  /** Stop list flags by pattern. */
  flags: Map<number, StopListFlags>;
}

/** The time rules' flags of pattern `pat`, from its shared columns. */
function patternFlags(p: Patterns, pat: number): StopListFlags {
  const cols = [
    'timepoint',
    'start_pickup_drop_off_window',
    'end_pickup_drop_off_window',
  ].map((name) => [name, p.rows.col(name)] as const);
  const rows: Row[] = [];
  for (let r = p.patStart[pat]; r < p.patStart[pat + 1]; r++) {
    const row: Row = {};
    for (const [name, col] of cols) {
      row[name] = col ? col.get(r) : '';
    }
    rows.push(row);
  }
  return stopListFlags(rows, p.header.includes('timepoint'));
}

const timeScans = new WeakMap<Patterns, TimeScan>();

/**
 * The bad times of every pattern trip, edited or not, scanned once per base.
 * Progress is kept across sweeps, so a restarted sweep picks the scan up
 * where the last one left it.
 */
function* baseTimeIssues(p: Patterns): Generator<void, TimeIssue[], void> {
  let scan = timeScans.get(p);
  if (!scan) {
    scan = { next: 0, issues: [], flags: new Map() };
    timeScans.set(p, scan);
  }
  const cols: [string, NonNullable<Patterns['arr']>][] = [];
  if (p.arr) {
    cols.push(['arrival_time', p.arr]);
  }
  if (p.dep) {
    cols.push(['departure_time', p.dep]);
  }
  let rows = 0;
  while (scan.next < p.tripCount) {
    const tr = scan.next;
    const start = p.tripTimeStart[tr];
    const len = p.tripLength(tr);
    for (let k = 0; k < len; k++) {
      for (const [field, col] of cols) {
        const value = col.get(start + k);
        if (
          value !== '' &&
          (parseGtfsTime(value.trim()) === null || UNCLEAN_VALUE.test(value))
        ) {
          scan.issues.push({ t: tr, k, field, value });
        }
      }
      if (p.arr && p.dep) {
        const arrival = p.arr.get(start + k);
        const departure = p.dep.get(start + k);
        if (timeRangeIssue(arrival, departure)) {
          scan.issues.push({
            t: tr,
            k,
            field: 'departure_time',
            value: departure,
            arrival,
          });
        }
      }
    }
    if (p.arr && p.dep) {
      const pat = p.tripPattern[tr];
      let flags = scan.flags.get(pat);
      if (!flags) {
        flags = patternFlags(p, pat);
        scan.flags.set(pat, flags);
      }
      const arr: string[] = [];
      const dep: string[] = [];
      for (let k = 0; k < len; k++) {
        arr.push(p.arr.get(start + k));
        dep.push(p.dep.get(start + k));
      }
      for (const rule of tripTimeProblems(arr, dep, flags)) {
        scan.issues.push({
          t: tr,
          k: rule.k,
          field: rule.field,
          value: rule.value,
          rule,
        });
      }
    }
    scan.next++;
    rows += len;
    if (rows >= CONFIG.VALIDATE_CHUNK_ROWS) {
      rows = 0;
      yield;
    }
  }
  return scan.issues;
}

/** Invalid-time and unclean-value issues of one time value. */
function timeIssues(field: string, value: string, out: RowIssue[]): void {
  if (value === '') {
    return;
  }
  if (parseGtfsTime(value.trim()) === null) {
    out.push({
      level: 'error',
      code: 'invalid_time',
      text: t('fieldRule.time', { field, value }),
      entity: { field, value },
    });
  }
  if (UNCLEAN_VALUE.test(value)) {
    out.push({
      level: 'warning',
      code: uncleanCode(value),
      text: `${field} ${JSON.stringify(value)} has surrounding whitespace or a control character`,
      entity: { field, value },
    });
  }
}

/** A trip or shape rule's problem as a row issue. */
function ruleIssue(rule: LeveledProblem, value: string): RowIssue {
  return {
    level: rule.level,
    code: rule.code,
    text: rule.message,
    entity: { field: rule.field, value },
  };
}

/** The start_and_end_range_out_of_order issue of a stop_time's times, if any. */
function timeRangeIssue(arrival: string, departure: string): RowIssue | null {
  const problem = fieldProblems(
    fileRules(STOP_TIMES)!,
    { arrival_time: arrival, departure_time: departure },
    TIME_FIELDS
  ).find((p) => p.code === 'start_and_end_range_out_of_order');
  return problem ? rowIssue(problem) : null;
}

const TIME_FIELDS = new Set(['arrival_time', 'departure_time']);
const TRIP_AND_TIMES = new Set(['trip_id', 'arrival_time', 'departure_time']);
const FLEX_PAIRS = ['2:1', '1:2'];

/**
 * Every stop_times rule: required fields, numbers and times, conditional
 * presence, foreign keys, zone references, whitespace and flex pairing.
 */
function* stopTimes(c: Sweep): Pass {
  const s = c.s;
  const file = STOP_TIMES;
  if (!c.has('stop_times')) {
    return;
  }
  const edited = new Set(s.editedTripIds());
  const allChecks = foreignKeyChecks(c, file);
  const tripCheck = allChecks.find((check) => check.field === 'trip_id');
  const checks = allChecks.filter((check) => check.field !== 'trip_id');

  const rules = fileRules(file)!;
  const sharedFields = new Set(
    [...rules.known].filter((field) => !TRIP_AND_TIMES.has(field))
  );

  const keyOf = (trip: string, seq: string): string =>
    rowId('stop_times', { trip_id: trip, stop_sequence: seq });
  const report = (issue: RowIssue, trip: string, seq: string): void => {
    const id = keyOf(trip, seq);
    c.push(
      issue.level,
      `Trip '${trip}' stop_sequence ${seq}: ${issue.text}`,
      issue.code,
      file,
      null,
      { file, id, ...issue.entity }
    );
  };

  /** The rules of one row that hold for every trip sharing its pattern. */
  const sharedIssues = (row: Row, out: RowIssue[], withFlex: boolean) => {
    for (const problem of fieldProblems(rules, row, sharedFields)) {
      out.push(rowIssue(problem));
    }
    if (withFlex) {
      conditionalIssue(row, out);
    }
    foreignKeyIssues(checks, row, out);
    const location = (row.location_id ?? '').trim();
    if (location !== '' && !c.zoneIds.has(location)) {
      out.push({
        level: 'error',
        code: 'foreign_key_violation',
        text: `location_id '${location}' not found in locations.geojson`,
        entity: { field: 'location_id', value: location },
      });
    }
    whitespaceIssues(row, out, TRIP_AND_TIMES);
  };

  /** The rules that read the trip_id or the times. */
  const tripIssues = (
    trip: string,
    row: Row,
    out: RowIssue[],
    withTimes: boolean
  ) => {
    for (const problem of fieldProblems(rules, { trip_id: trip }, TRIP_ID)) {
      out.push(rowIssue(problem));
    }
    if (trip.trim() !== '' && tripCheck && !tripCheck.known.has(trip)) {
      out.push({
        level: 'error',
        code: 'foreign_key_violation',
        text: `trip_id '${trip}' not found in ${tripCheck.targetNames}`,
        entity: { field: 'trip_id', value: trip },
      });
    }
    if (UNCLEAN_VALUE.test(trip)) {
      out.push({
        level: 'warning',
        code: uncleanCode(trip),
        text: `trip_id ${JSON.stringify(trip)} has surrounding whitespace or a control character`,
        entity: { field: 'trip_id', value: trip },
      });
    }
    if (withTimes) {
      for (const field of TIME_FIELDS) {
        timeIssues(field, row[field] ?? '', out);
      }
      const range = timeRangeIssue(
        row.arrival_time ?? '',
        row.departure_time ?? ''
      );
      if (range) {
        out.push(range);
      }
    }
  };

  // Flex pairing: which refs each stop list uses, and how often.
  type Candidate = { k: number; ref: string; pair: string };
  const refOf = (row: Row): string | null => {
    const group = (row.location_group_id ?? '').trim();
    if (group !== '') {
      return `location_group:${group}`;
    }
    const location = (row.location_id ?? '').trim();
    return location !== '' ? `location:${location}` : null;
  };
  const pairOf = (row: Row): string =>
    `${(row.pickup_type ?? '').trim()}:${(row.drop_off_type ?? '').trim()}`;
  const flexLists: {
    tripIds: string[];
    rows: Row[];
    refCounts: Map<string, number>;
    candidates: Candidate[];
  }[] = [];

  const lists: string[][] = [];
  s.forEachStopList((_stops, tripIds) => {
    lists.push(tripIds);
  });

  // The trip rules over each stop list (`utils/trip-rules.ts`).
  const tripsById = new Map<string, Row>();
  s.scan(
    'trips',
    ['trip_id', 'trip_headsign', 'shape_id'],
    ([trip_id, trip_headsign, shape_id]) => {
      tripsById.set(trip_id, { trip_id, trip_headsign, shape_id });
    }
  );
  const stopsById = new Map<string, Row>();
  for (const stop of allRows(s, 'stops')) {
    const id = (stop.stop_id ?? '').trim();
    if (id !== '' && !stopsById.has(id)) {
      stopsById.set(id, stop);
    }
  }
  const shapeSummaries = new Map<string, ShapeSummary | null>();
  const tripCtx: TripContext = {
    stops: stopsById,
    shape: (shapeId) => {
      let summary = shapeSummaries.get(shapeId);
      if (summary === undefined) {
        summary = shapeSummary(s.shapeCoords(shapeId), s.shapeDists(shapeId));
        shapeSummaries.set(shapeId, summary);
      }
      return summary;
    },
  };
  const hasTimepoint = s.columns('stop_times').includes('timepoint');

  const flexTrip = flexTripChecks(c);
  let done = 0;
  for (const tripIds of lists) {
    const isEdited = tripIds.length === 1 && edited.has(tripIds[0]);
    const rows = s.stopTimesForTrip(tripIds[0]);
    // A pickup/drop-off window makes the conditional rules read the times,
    // which differ per trip.
    const windowed = rows.some(
      (r) =>
        (r.start_pickup_drop_off_window ?? '') !== '' ||
        (r.end_pickup_drop_off_window ?? '') !== ''
    );
    const keys = new KeyTracker(rules);
    const shared = rows.map((row, k) => {
      const out: RowIssue[] = [];
      sharedIssues(row, out, !windowed);
      const duplicate = keys.check({ ...row, trip_id: tripIds[0] }, k + 1);
      if (duplicate) {
        out.push(rowIssue(duplicate));
      }
      return out;
    });
    for (const rule of stopListProblems(rows)) {
      shared[rule.k].push(ruleIssue(rule, rule.value));
    }
    const summary = summarizeStopList(rows, stopsById);

    const candidates: Candidate[] = [];
    const refCounts = new Map<string, number>();
    rows.forEach((row, k) => {
      const ref = refOf(row);
      if (ref === null) {
        return;
      }
      refCounts.set(ref, (refCounts.get(ref) ?? 0) + 1);
      const pair = pairOf(row);
      if (FLEX_PAIRS.includes(pair)) {
        candidates.push({ k, ref, pair });
      }
    });
    if (candidates.length > 0) {
      flexLists.push({ tripIds, rows, refCounts, candidates });
    }

    for (const trip of tripIds) {
      const tripRows = windowed ? s.stopTimesForTrip(trip) : rows;
      tripRows.forEach((row, k) => {
        const seq = row.stop_sequence ?? '';
        const out: RowIssue[] = [];
        tripIssues(trip, row, out, isEdited);
        if (windowed) {
          conditionalIssue(row, out);
        }
        for (const issue of shared[k]) {
          report(issue, trip, seq);
        }
        for (const issue of out) {
          report(issue, trip, seq);
        }
      });
      if (windowed) {
        flexTrip(trip, tripRows, report);
      }
      if (isEdited) {
        const times = tripTimeProblems(
          tripRows.map((r) => r.arrival_time ?? ''),
          tripRows.map((r) => r.departure_time ?? ''),
          stopListFlags(tripRows, hasTimepoint)
        );
        for (const rule of times) {
          report(
            ruleIssue(rule, rule.value),
            trip,
            tripRows[rule.k].stop_sequence ?? ''
          );
        }
      }
      const tripRow = tripsById.get(trip);
      if (tripRow) {
        for (const rule of tripProblems(tripRow, summary, tripCtx)) {
          c.push(
            rule.level,
            `Trip '${trip}': ${rule.message}`,
            rule.code,
            GTFS_TABLES.TRIPS,
            null,
            {
              file: GTFS_TABLES.TRIPS,
              id: rowId('trips', tripRow),
              field: rule.field,
              value: tripRow[rule.field] ?? '',
            }
          );
        }
      }
      done += rows.length;
      if (done >= CONFIG.VALIDATE_CHUNK_ROWS) {
        done = 0;
        yield;
      }
    }
  }

  // Times of the unedited trips, from the per-base scan.
  const p = s.patterns;
  if (p) {
    const issues = yield* baseTimeIssues(p);
    const refsOf = new Map<number, { stop_sequence: string }[]>();
    for (const issue of issues) {
      const trip = p.tripId(issue.t);
      if (edited.has(trip)) {
        continue;
      }
      const pat = p.tripPattern[issue.t];
      let refs = refsOf.get(pat);
      if (!refs) {
        refs = p.patternStopRefs(pat);
        refsOf.set(pat, refs);
      }
      const out: RowIssue[] = [];
      if (issue.rule) {
        out.push(ruleIssue(issue.rule, issue.value));
      } else if (issue.arrival !== undefined) {
        out.push(timeRangeIssue(issue.arrival, issue.value)!);
      } else {
        timeIssues(issue.field, issue.value, out);
      }
      for (const one of out) {
        report(one, trip, refs[issue.k].stop_sequence);
      }
    }
  }

  yield* flexPairing(c, flexLists, report);
}

/**
 * The flex rules over one trip with a pickup/drop-off window
 * (`flexTripProblems`), and a route that allows continuous stopping on such
 * a trip, reported once on the routes row. What they read is built on the
 * first call.
 */
function flexTripChecks(
  c: Sweep
): (
  trip: string,
  rows: Row[],
  report: (issue: RowIssue, trip: string, seq: string) => void
) => void {
  let state: {
    ctx: FlexTripContext;
    routeOfTrip: Map<string, string>;
    routes: Map<string, { row: Row; index: number }>;
  } | null = null;
  const reportedRoutes = new Set<string>();

  const setup = () => {
    const routeOfTrip = new Map<string, string>();
    c.s.scan('trips', ['trip_id', 'route_id'], ([trip, route]) => {
      routeOfTrip.set(trip, route.trim());
    });
    const routes = new Map<string, { row: Row; index: number }>();
    allRows(c.s, 'routes').forEach((row, index) => {
      routes.set((row.route_id ?? '').trim(), { row, index });
    });
    const features = new Map<string, GeoJSON.Feature>();
    for (const feature of c.zones) {
      const id = String(feature.id ?? '').trim();
      if (id !== '' && !features.has(id)) {
        features.set(id, feature);
      }
    }
    const areas = new Map<string, ZoneArea | null>();
    const areaOf = (id: string): ZoneArea | null => {
      if (!areas.has(id)) {
        const geometry = features.get(id)?.geometry as
          { type?: unknown; coordinates?: unknown } | null | undefined;
        const parsed =
          geometry?.type === 'Polygon' || geometry?.type === 'MultiPolygon'
            ? zoneArea(geometry)
            : null;
        areas.set(id, parsed && 'area' in parsed ? parsed.area : null);
      }
      return areas.get(id) ?? null;
    };
    const overlaps = new Map<string, boolean>();
    const ctx: FlexTripContext = {
      hasBookingRules: c.s.hasTable('booking_rules'),
      zonesOverlap: (a, b) => {
        const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
        let result = overlaps.get(key);
        if (result === undefined) {
          const areaA = areaOf(a);
          const areaB = areaOf(b);
          result = !!areaA && !!areaB && areasOverlap(areaA, areaB);
          overlaps.set(key, result);
        }
        return result;
      },
    };
    return { ctx, routeOfTrip, routes };
  };

  return (trip, rows, report) => {
    state ??= setup();
    for (const problem of flexTripProblems(rows, state.ctx)) {
      const row = rows[problem.index];
      report(
        {
          level: problem.level,
          code: problem.code,
          text: problem.message,
          entity: { field: problem.field, value: row[problem.field] ?? '' },
        },
        trip,
        row.stop_sequence ?? ''
      );
    }

    const routeId = state.routeOfTrip.get(trip) ?? '';
    const route = state.routes.get(routeId);
    if (!route || reportedRoutes.has(routeId)) {
      return;
    }
    const field = routeContinuousField(route.row);
    const hasWindow = rows.some(
      (r) =>
        (r.start_pickup_drop_off_window ?? '').trim() !== '' ||
        (r.end_pickup_drop_off_window ?? '').trim() !== ''
    );
    if (field === null || !hasWindow) {
      return;
    }
    reportedRoutes.add(routeId);
    const file = GTFS_TABLES.ROUTES;
    const value = route.row[field] ?? '';
    c.error(
      `Row ${route.index + 1}: ${t('flexRule.routeContinuous', { field, value, trip })}`,
      'forbidden_continuous_pickup_drop_off',
      file,
      route.index + 1,
      { file, id: rowId('routes', route.row), field, value }
    );
  };
}

function conditionalIssue(row: Row, out: RowIssue[]): void {
  const problem = flexStopTimeProblem(row);
  if (problem) {
    out.push({
      level: 'error',
      code: problem.code,
      text: problem.message,
      entity: { field: problem.field, value: row[problem.field] ?? '' },
    });
  }
}

/**
 * The documented on-demand shape serves a zone with a *pair* of stop_times on
 * one trip: the pickup record `(pickup_type=2, drop_off_type=1)` then the
 * drop-off record `(1,2)`. A trip carrying only one half is legal - a zone can
 * be pickup-only - so this is a warning, and only raised when the same route
 * pairs that same ref up on some other trip, which is what makes a lone half
 * look like an omission rather than a decision. Nothing is auto-created.
 */
function* flexPairing(
  c: Sweep,
  lists: {
    tripIds: string[];
    rows: Row[];
    refCounts: Map<string, number>;
    candidates: { k: number; ref: string; pair: string }[];
  }[],
  report: (issue: RowIssue, trip: string, seq: string) => void
): Pass {
  if (lists.length === 0) {
    return;
  }
  const routeOfTrip = new Map<string, string>();
  c.s.scan('trips', ['trip_id', 'route_id'], ([trip, route]) => {
    routeOfTrip.set(trip, route);
  });
  yield;
  // `route_id|ref` -> which halves of the pair the route uses anywhere.
  const halvesPerRoute = new Map<string, Set<string>>();
  for (const list of lists) {
    for (const trip of list.tripIds) {
      for (const { ref, pair } of list.candidates) {
        const key = `${routeOfTrip.get(trip) ?? ''}|${ref}`;
        const halves = halvesPerRoute.get(key) ?? new Set<string>();
        halves.add(pair);
        halvesPerRoute.set(key, halves);
      }
    }
  }
  for (const list of lists) {
    for (const trip of list.tripIds) {
      for (const { k, ref, pair } of list.candidates) {
        if ((list.refCounts.get(ref) ?? 0) !== 1) {
          continue;
        }
        const key = `${routeOfTrip.get(trip) ?? ''}|${ref}`;
        if ((halvesPerRoute.get(key)?.size ?? 0) < 2) {
          continue;
        }
        const missing = pair === '2:1' ? '(1, 2)' : '(2, 1)';
        report(
          {
            level: 'warning',
            code: 'unpaired_flex_row',
            text: `uses ${ref.replace(':', ' ')} once, with pickup_type/drop_off_type ${pair.replace(':', ', ')}. Other trips on this route pair it with a ${missing} row - did you mean to add one?`,
            entity: { field: 'pickup_type', value: pair },
          },
          trip,
          list.rows[k].stop_sequence ?? ''
        );
      }
    }
  }
}

// ─── shapes ──────────────────────────────────────────────────────────────────

/** Progress of the one-time scan of a base's shapes. */
interface ShapeScan {
  ids: string[];
  next: number;
  issues: { shapeId: string; seq: string; issue: RowIssue }[];
}

const shapeScans = new WeakMap<ShapeTable, ShapeScan>();

/**
 * The per-point rules of shapes.txt (`utils/field-rules.ts`), whitespace
 * included; `keys` tracks the shape's point sequences.
 */
function shapeRowIssues(
  row: Row,
  out: RowIssue[],
  keys: KeyTracker,
  line: number
): void {
  const rules = fileRules(SHAPES)!;
  for (const problem of fieldProblems(rules, row)) {
    out.push(rowIssue(problem));
  }
  const duplicate = keys.check(row, line);
  if (duplicate) {
    out.push(rowIssue(duplicate));
  }
  whitespaceIssues(row, out);
}

/** The rules over a shape's point sequence (`utils/shape-rules.ts`). */
function shapeRuleIssues(points: Row[]): { seq: string; issue: RowIssue }[] {
  return shapePointProblems(points).map((rule) => ({
    seq: points[rule.k].shape_pt_sequence ?? '',
    issue: ruleIssue(rule, rule.value),
  }));
}

/** Issues of every base shape, edited or not, scanned once per base. */
function* baseShapeIssues(sh: ShapeTable): Generator<void, ShapeScan, void> {
  let scan = shapeScans.get(sh);
  if (!scan) {
    scan = { ids: sh.shapeIds(), next: 0, issues: [] };
    shapeScans.set(sh, scan);
  }
  let rows = 0;
  while (scan.next < scan.ids.length) {
    const shapeId = scan.ids[scan.next];
    const keys = new KeyTracker(fileRules(SHAPES)!);
    const points = sh.shapeRows(shapeId);
    for (const [k, row] of points.entries()) {
      const out: RowIssue[] = [];
      shapeRowIssues(row, out, keys, k + 1);
      for (const issue of out) {
        scan.issues.push({ shapeId, seq: row.shape_pt_sequence ?? '', issue });
      }
      rows++;
    }
    for (const { seq, issue } of shapeRuleIssues(points)) {
      scan.issues.push({ shapeId, seq, issue });
    }
    scan.next++;
    if (rows >= CONFIG.VALIDATE_CHUNK_ROWS) {
      rows = 0;
      yield;
    }
  }
  return scan;
}

function* shapes(c: Sweep): Pass {
  const s = c.s;
  if (!c.has('shapes')) {
    return;
  }
  const file = SHAPES;
  const report = (issue: RowIssue, shapeId: string, seq: string) => {
    c.push(
      issue.level,
      `Shape '${shapeId}' point ${seq}: ${issue.text}`,
      issue.code,
      file,
      null,
      {
        file,
        id: rowId('shapes', { shape_id: shapeId, shape_pt_sequence: seq }),
        ...issue.entity,
      }
    );
  };
  const edited = s.editedShapeIds();
  const editedSet = new Set(edited);
  if (s.shapes) {
    const scan = yield* baseShapeIssues(s.shapes);
    for (const { shapeId, seq, issue } of scan.issues) {
      if (!editedSet.has(shapeId)) {
        report(issue, shapeId, seq);
      }
    }
  }
  for (const shapeId of edited) {
    const keys = new KeyTracker(fileRules(SHAPES)!);
    const points = s.shapeRows(shapeId);
    for (const [k, row] of points.entries()) {
      const out: RowIssue[] = [];
      shapeRowIssues(row, out, keys, k + 1);
      for (const issue of out) {
        report(issue, shapeId, row.shape_pt_sequence ?? '');
      }
    }
    for (const { seq, issue } of shapeRuleIssues(points)) {
      report(issue, shapeId, seq);
    }
  }
}

// ─── Other tables ────────────────────────────────────────────────────────────

/** Trips with no stop_times. */
function* references(c: Sweep): Pass {
  if (!c.s.hasTable('trips') || !c.has('stop_times')) {
    return;
  }
  const file = GTFS_TABLES.TRIPS;
  const ids: string[] = [];
  c.s.scan('trips', ['trip_id'], ([id]) => {
    ids.push(id);
  });
  for (let i = 0; i < ids.length; i++) {
    if (i > 0 && i % CONFIG.VALIDATE_CHUNK_ROWS === 0) {
      yield i / ids.length;
    }
    const id = ids[i];
    if (c.s.stopListKey(id) === null) {
      c.warning(`Trip '${id}' has no stop times`, 'unused_trip', file, null, {
        file,
        id,
        field: 'trip_id',
        value: id,
      });
    }
  }
}

/**
 * networks.txt and route_networks.txt are Conditionally Forbidden: the
 * reference forbids them when routes.txt carries a network_id column, since
 * the two forms would disagree about which routes are in which network.
 */
function networks(c: Sweep): void {
  if (!c.has('networks') && !c.has('route_networks')) {
    return;
  }
  const file = GTFS_TABLES.ROUTES;
  c.s.scan('routes', ['route_id', 'network_id'], ([routeId, networkId]) => {
    if (networkId.trim() !== '') {
      c.error(
        `Route '${routeId}' sets network_id '${networkId}', which is forbidden when networks.txt or route_networks.txt is present. The value is ignored and will not be exported.`,
        'route_networks_specified_in_more_than_one_file',
        file,
        null,
        { file, id: routeId, field: 'network_id', value: networkId }
      );
    }
  });
}

/**
 * Only stops (location_type 0) and stations (1) can belong to an area: an
 * entrance, a generic node or a boarding area is not somewhere a fare leg
 * begins or ends.
 */
function stopAreas(c: Sweep): void {
  const rows = allRows(c.s, 'stop_areas');
  if (rows.length === 0) {
    return;
  }
  const typeByStopId = new Map<string, number>();
  c.s.scan('stops', ['stop_id', 'location_type'], ([id, type]) => {
    typeByStopId.set(id, stopLocationType({ location_type: type }));
  });
  rows.forEach((row, index) => {
    const stopId = row.stop_id ?? '';
    const locationType = typeByStopId.get(stopId);
    if (
      locationType !== undefined &&
      locationType !== 0 &&
      locationType !== 1
    ) {
      c.error(
        `Row ${index + 1}: stop '${stopId}' has location_type ${locationType}, which cannot be assigned to an area`,
        'invalid_area_assignment',
        GTFS_TABLES.STOP_AREAS,
        index + 1,
        {
          file: GTFS_TABLES.STOP_AREAS,
          id: rowId('stop_areas', row),
          field: 'stop_id',
          value: row.stop_id ?? '',
        }
      );
    }
  });
}

/**
 * pathways.txt endpoints and the reachability of each station's locations
 * (`utils/pathway-rules.ts`). Endpoint problems are on the pathway row,
 * unreachable locations on their stops row.
 */
function pathways(c: Sweep): void {
  const rows = allRows(c.s, 'pathways');
  if (rows.length === 0) {
    return;
  }
  const file = GTFS_TABLES.PATHWAYS;
  const stopRows = allRows(c.s, 'stops');
  const stops = pathwayStops(stopRows);
  rows.forEach((row, index) => {
    for (const problem of [
      bidirectionalExitGateProblem(row),
      ...pathwayEndpointProblems(row, stops),
    ]) {
      if (problem) {
        c.error(
          `Row ${index + 1}: ${problem.message}`,
          problem.code,
          file,
          index + 1,
          {
            file,
            id: rowId('pathways', row),
            field: problem.field,
            value: row[problem.field] ?? '',
          }
        );
      }
    }
  });

  const rowNumbers = new Map<string, number>();
  stopRows.forEach((stop, index) => {
    const id = (stop.stop_id ?? '').trim();
    if (!rowNumbers.has(id)) {
      rowNumbers.set(id, index + 1);
    }
  });
  for (const u of unreachableLocations(stops, stopRows, rows)) {
    const problem = unreachableProblem(u);
    const rowNum = rowNumbers.get(u.stopId) ?? 0;
    const stop = stopRows[rowNum - 1];
    c.error(
      `Row ${rowNum}: ${problem.message}`,
      problem.code,
      GTFS_TABLES.STOPS,
      rowNum,
      {
        file: GTFS_TABLES.STOPS,
        id: rowId('stops', stop),
        field: problem.field,
        value: u.stopId,
      }
    );
  }

  // max_slope, loops and dangling generic nodes, as warnings
  rows.forEach((row, index) => {
    for (const problem of pathwayWarnings(row)) {
      c.warning(
        `Row ${index + 1}: ${problem.message}`,
        problem.code,
        file,
        index + 1,
        {
          file,
          id: rowId('pathways', row),
          field: problem.field,
          value: row[problem.field] ?? '',
        }
      );
    }
  });
  for (const node of danglingGenericNodes(stopRows, rows)) {
    const problem = danglingNodeProblem(node);
    const rowNum = rowNumbers.get(node.stopId) ?? 0;
    c.warning(
      `Row ${rowNum}: ${problem.message}`,
      problem.code,
      GTFS_TABLES.STOPS,
      rowNum,
      {
        file: GTFS_TABLES.STOPS,
        id: rowId('stops', stopRows[rowNum - 1]),
        field: problem.field,
        value: node.stopId,
      }
    );
  }
}

/**
 * transfers.txt stop types and trip references (`utils/transfer-rules.ts`),
 * reported on the transfer row.
 */
function transfers(c: Sweep): void {
  const rows = allRows(c.s, 'transfers');
  if (rows.length === 0) {
    return;
  }
  const file = GTFS_TABLES.TRANSFERS;
  const tripRoutes = new Map<string, string>();
  if (c.s.hasTable('trips')) {
    c.s.scan('trips', ['trip_id', 'route_id'], ([trip, route]) => {
      tripRoutes.set(trip.trim(), route.trim());
    });
  }
  const ctx: TransferContext = {
    ...transferStops(allRows(c.s, 'stops')),
    tripRoutes,
    tripStopIds: (tripId) => c.s.tripStops(tripId).map((st) => st.stop_id),
  };
  rows.forEach((row, index) => {
    for (const problem of transferProblems(row, ctx)) {
      c.error(
        `Row ${index + 1}: ${problem.message}`,
        problem.code,
        file,
        index + 1,
        {
          file,
          id: rowId('transfers', row),
          field: problem.field,
          value: row[problem.field] ?? '',
        }
      );
    }
  });

  // Distances, walking speed and in-seat transfers, as warnings and infos
  const routeTypes = new Map<string, string>();
  if (c.s.hasTable('routes')) {
    c.s.scan('routes', ['route_id', 'route_type'], ([route, type]) => {
      routeTypes.set(route.trim(), type.trim());
    });
  }
  rows.forEach((row, index) => {
    const report = (level: 'warning' | 'info', problem: RuleProblem) =>
      c.push(
        level,
        `Row ${index + 1}: ${problem.message}`,
        problem.code,
        file,
        index + 1,
        {
          file,
          id: rowId('transfers', row),
          field: problem.field,
          value: row[problem.field] ?? '',
          ...(problem.text && { text: problem.text }),
        }
      );
    for (const problem of transferWarnings(row, ctx, routeTypes)) {
      report('warning', problem);
    }
    for (const problem of transferInfos(row, ctx.stops)) {
      report('info', problem);
    }
  });
}

/**
 * The flex rules the generic sweeps cannot express: the locations.geojson
 * structure and features, and `location_group_id` and the zone ids sharing
 * one ID namespace with `stops.stop_id`. stop_times.location_id is checked
 * in the stop_times pass.
 */
function flexLocations(c: Sweep): void {
  const groups = allRows(c.s, 'location_groups');
  if (c.zoneRoot === null && groups.length === 0) {
    return;
  }
  const stopIds = new Set<string>();
  c.s.scan('stops', ['stop_id'], ([id]) => {
    if (id.trim() !== '') {
      stopIds.add(id.trim());
    }
  });

  const zoneFile = GTFS_TABLES.LOCATIONS_GEOJSON;
  for (const problem of geoJsonRootProblems(c.zoneRoot)) {
    c.push(
      problem.level,
      `locations.geojson: ${problem.message}`,
      problem.code,
      zoneFile,
      null,
      { file: zoneFile, id: '', field: problem.field, value: problem.value }
    );
  }
  c.zones.forEach((feature, index) => {
    const id = String(feature.id ?? '').trim();
    zoneFeature(c, feature, id, index + 1, stopIds);
  });

  if (groups.length === 0) {
    return;
  }
  const owners = new Map<string, string>();
  for (const id of stopIds) {
    owners.set(id, t('ids.ownerStop'));
  }
  for (const id of c.zoneIds) {
    owners.set(id, t('ids.ownerZone'));
  }
  const file = GTFS_TABLES.LOCATION_GROUPS;
  groups.forEach((row, index) => {
    const id = (row.location_group_id ?? '').trim();
    const problem = validateLocationGroupId(id, owners);
    if (problem) {
      c.error(
        `Row ${index + 1}: ${problem}`,
        'duplicate_geography_id',
        file,
        index + 1,
        {
          file,
          id: rowId('location_groups', row),
          field: 'location_group_id',
          value: id,
        }
      );
    }
  });
}

/**
 * The per-feature rules of locations.geojson (`zoneFeatureProblems`), a
 * Polygon or MultiPolygon geometry, and an id no stop has. A feature that
 * breaks any is kept, so this is what tells the user to fix it on the
 * zone's page.
 */
function zoneFeature(
  c: Sweep,
  feature: GeoJSON.Feature,
  id: string,
  featureNum: number,
  stopIds: ReadonlySet<string>
): void {
  const file = GTFS_TABLES.LOCATIONS_GEOJSON;
  const where = id !== '' ? `Zone '${id}'` : `Feature ${featureNum}`;
  const entity = { file, id: id || String(featureNum) };
  const problems = zoneFeatureProblems(feature);
  const report = (level: 'error' | 'info') => {
    for (const problem of problems.filter((p) => p.level === level)) {
      c.push(
        level,
        `${where}: ${problem.message}`,
        problem.code,
        file,
        featureNum,
        { ...entity, field: problem.field, value: problem.value }
      );
    }
  };
  report('error');
  if (stopIds.has(id)) {
    c.error(
      `${where}: ${t('ids.taken', { id, owner: t('ids.ownerStop') })}`,
      'duplicate_geography_id',
      file,
      featureNum,
      { ...entity, field: 'id', value: id }
    );
  }
  const geometry = feature.geometry as GeoJSON.Geometry | null | undefined;
  // A missing geometry or geometry type is a missing_required_element.
  if (
    geometry?.type !== undefined &&
    geometry.type !== 'Polygon' &&
    geometry.type !== 'MultiPolygon'
  ) {
    c.error(
      `${where}: geometry is ${String(geometry.type)}, must be a Polygon or MultiPolygon`,
      'unsupported_geometry_type',
      file,
      featureNum,
      { ...entity, field: 'geometry', value: String(geometry.type) }
    );
  }
  report('info');
}

/**
 * The row-level conditional-presence rules the fares and on-demand editors
 * enforce on every edit, applied to whatever the feed arrived with.
 * stop_times' rule runs in the stop_times pass.
 */
function* conditionalPresence(c: Sweep): Pass {
  const checks: [
    string,
    (row: Record<string, unknown>) => RuleProblem | null,
  ][] = [
    [GTFS_TABLES.TIMEFRAMES, timeframeProblem],
    [GTFS_TABLES.FARE_LEG_JOIN_RULES, fareLegJoinRuleProblem],
    [GTFS_TABLES.FARE_TRANSFER_RULES, fareTransferRuleProblem],
    [GTFS_TABLES.BOOKING_RULES, bookingRuleProblem],
    [GTFS_TABLES.FARE_TRANSFER_RULES, fareTransferCountProblem],
    [GTFS_TABLES.BOOKING_RULES, priorNoticeDurationProblem],
    [GTFS_TABLES.BOOKING_RULES, priorNoticeDayRangeProblem],
    [GTFS_TABLES.TRANSFERS, transferProblem],
  ];
  for (const [file, check] of checks) {
    yield* eachRow(c.s, tableOf(file), (row, index) => {
      const problem = check(row);
      if (problem) {
        c.error(
          `Row ${index + 1}: ${problem.message}`,
          problem.code,
          file,
          index + 1,
          {
            file: file,
            id: rowId(tableOf(file), row),
            field: problem.field,
            value: row[problem.field] ?? '',
          }
        );
      }
    });
  }
}

/**
 * Headway periods, judged by the same rules the timetable band enforces on
 * an edit. A dangling trip_id is left to the foreign key pass.
 */
function frequencies(c: Sweep): void {
  const rows = allRows(c.s, 'frequencies');
  if (rows.length === 0) {
    return;
  }
  const file = GTFS_TABLES.FREQUENCIES;
  const keyCounts = new Map<string, number>();
  for (const row of rows) {
    const key = frequencyPeriodKey(row);
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
  }
  // Periods per trip, earliest first. Duplicates are left out: two rows on
  // one key would otherwise report as overlapping each other.
  const byTrip = new Map<string, Row[]>();
  for (const row of rows) {
    const trip = (row.trip_id ?? '').trim();
    if (trip === '' || (keyCounts.get(frequencyPeriodKey(row)) ?? 0) > 1) {
      continue;
    }
    byTrip.set(trip, [...(byTrip.get(trip) ?? []), row]);
  }
  // An unparseable start_time sorts last rather than as 0, or a garbage row
  // would appear to overlap everything.
  const startOf = (row: Row): number =>
    TimeFormatter.timeToSeconds((row.start_time ?? '').trim()) ??
    Number.MAX_SAFE_INTEGER;
  for (const group of byTrip.values()) {
    group.sort((a, b) => startOf(a) - startOf(b));
  }

  rows.forEach((row, index) => {
    const line = index + 1;
    const id = frequencyPeriodKey(row);
    const at = (field: string): ValidationEntity => ({
      file,
      id,
      field,
      value: row[field] ?? '',
    });
    if ((keyCounts.get(id) ?? 0) > 1) {
      c.error(
        `Row ${line}: trip_id '${row.trip_id ?? ''}' has more than one headway period starting at '${row.start_time ?? ''}'. Only one of them is reachable in the timetable, so the duplicate has to be removed in the file.`,
        'duplicate_key',
        file,
        line,
        at('start_time')
      );
    }
    const problem = frequencyRowProblem(row);
    if (problem) {
      c.error(
        `Row ${line}: ${problem.message}`,
        problem.code,
        file,
        line,
        at(problem.field)
      );
      return;
    }
    // An overlapping pair is reported once, on the later-starting period.
    const group = byTrip.get((row.trip_id ?? '').trim()) ?? [];
    const position = group.indexOf(row);
    if (position > 0) {
      const overlap = frequencyRowProblem(row, group.slice(0, position));
      if (overlap?.code === 'overlapping_frequency') {
        c.error(
          `Row ${line}: ${overlap.message}`,
          overlap.code,
          file,
          line,
          at(overlap.field)
        );
      }
    }
    if (frequencyEndIsAmbiguous(row)) {
      c.warning(
        `Row ${line}: end_time '${row.end_time ?? ''}' lands exactly on a departure of this exact_times=1 period, so whether that last trip runs is ambiguous. end_time should fall between the last departure and the one after it.`,
        'frequency_end_ambiguous',
        file,
        line,
        at('end_time')
      );
    }
  });
}

/**
 * Where several rider categories are eligible for the same fare product,
 * exactly one of them must be the default.
 */
function riderCategoryDefaults(c: Sweep): void {
  const categories = allRows(c.s, 'rider_categories');
  if (categories.length === 0) {
    return;
  }
  const isDefault = new Map(
    categories.map((row) => [
      row.rider_category_id ?? '',
      (row.is_default_fare_category ?? '').trim() === '1',
    ])
  );
  const rowsByProduct = new Map<string, Row[]>();
  for (const product of allRows(c.s, 'fare_products')) {
    const productId = product.fare_product_id ?? '';
    const categoryId = (product.rider_category_id ?? '').trim();
    if (productId === '' || categoryId === '') {
      continue;
    }
    const rows = rowsByProduct.get(productId) ?? [];
    rows.push(product);
    rowsByProduct.set(productId, rows);
  }
  const file = GTFS_TABLES.FARE_PRODUCTS;
  for (const [productId, rows] of rowsByProduct) {
    const eligible = new Set(
      rows.map((row) => (row.rider_category_id ?? '').trim())
    );
    if (eligible.size < 2) {
      continue;
    }
    const defaults = [...eligible].filter((id) => isDefault.get(id) === true);
    if (defaults.length === 1) {
      continue;
    }
    // One instance per fare_products row naming one of the categories.
    for (const row of rows) {
      const categoryId = row.rider_category_id ?? '';
      c.error(
        `fare_product_id '${productId}' is eligible for ${eligible.size} rider categories but ${defaults.length} of them are marked is_default_fare_category=1; exactly one is required`,
        defaults.length > 1
          ? 'fare_product_with_multiple_default_rider_categories'
          : 'fare_product_without_default_rider_category',
        file,
        null,
        {
          file,
          id: rowId('fare_products', row),
          field: 'rider_category_id',
          value: categoryId,
        }
      );
    }
  }
}

/**
 * Fare media with the same name and type, and overlapping timeframes of one
 * group and service, each reported once on the later row.
 */
function fareDuplicates(c: Sweep): void {
  const media = allRows(c.s, 'fare_media');
  const mediaFile = GTFS_TABLES.FARE_MEDIA;
  for (const { index, first } of duplicateFareMedia(media)) {
    const row = media[index];
    const firstId = media[first].fare_media_id ?? '';
    c.warning(
      `Row ${index + 1}: ${t('fareRule.duplicateMedia', { first: firstId })}`,
      'duplicate_fare_media',
      mediaFile,
      index + 1,
      {
        file: mediaFile,
        id: rowId('fare_media', row),
        field: 'fare_media_name',
        value: row.fare_media_name ?? '',
      }
    );
  }

  const timeframes = allRows(c.s, 'timeframes');
  const timeframeFile = GTFS_TABLES.TIMEFRAMES;
  for (const { index, previous } of timeframeOverlaps(timeframes)) {
    const row = timeframes[index];
    const prev = timeframes[previous];
    c.error(
      `Row ${index + 1}: ${t('fareRule.timeframeOverlap', {
        start: row.start_time ?? '',
        end: prev.end_time ?? '',
        line: previous + 1,
      })}`,
      'timeframe_overlap',
      timeframeFile,
      index + 1,
      {
        file: timeframeFile,
        id: rowId('timeframes', row),
        field: 'start_time',
        value: row.start_time ?? '',
      }
    );
  }
}

/**
 * Every foreign key the spec declares on the ordinary tables (stop_times'
 * run in its own pass). A field naming two tables matches a value in either.
 * Empty values are skipped. The match is exact, never trimmed: an id with
 * stray whitespace points at nothing, and the whitespace pass names why.
 */
function* foreignKeys(c: Sweep): Pass {
  const files = new Set(GTFS_FOREIGN_KEYS.map((ref) => ref.file));
  for (const file of files) {
    if (file === STOP_TIMES) {
      continue;
    }
    if (file === SHAPES) {
      throw new Error(
        '[FeedValidator] foreign keys on shapes.txt are not checked'
      );
    }
    const table = tableOf(file);
    if (!c.has(table)) {
      continue;
    }
    const checks = foreignKeyChecks(c, file);
    if (checks.length === 0) {
      continue;
    }
    yield* eachRow(c.s, table, (row, index) => {
      const out: RowIssue[] = [];
      foreignKeyIssues(checks, row, out);
      for (const issue of out) {
        c.error(
          `Row ${index + 1}: ${issue.text}`,
          issue.code,
          file,
          index + 1,
          { file, id: rowId(table, row), ...issue.entity! }
        );
      }
    });
  }
}

/**
 * Translations that name nothing: a table that cannot be translated, a record
 * that no longer exists, a `field_value` no row holds any more, a field the
 * table does not have, or feed_info text in a feed without feed_info.
 */
function* translations(c: Sweep): Pass {
  const file = GTFS_TABLES.TRANSLATIONS;
  if (!c.has('translations')) {
    return;
  }
  const s = c.s;
  const tables = new Set(translatableTables());
  const fieldsByTable = new Map<string, Set<string>>();
  const recordsByTable = new Map<string, Set<string>>();

  const hasRecord = (
    table: string,
    ids: { id: string; sub?: string },
    recordId: string,
    recordSubId: string
  ): boolean => {
    const sub = ids.sub ? recordSubId : '';
    if (table === 'stop_times') {
      return s
        .tripStops(recordId)
        .some((row) => !ids.sub || row.stop_sequence === sub);
    }
    let records = recordsByTable.get(table);
    if (!records) {
      records = new Set();
      const target = records;
      const cols = ids.sub ? [ids.id, ids.sub] : [ids.id];
      if (s.hasTable(table)) {
        s.scan(table, cols, ([id, subValue]) => {
          target.add(`${id}\u0000${ids.sub ? subValue : ''}`);
        });
      }
      recordsByTable.set(table, records);
    }
    return records.has(`${recordId}\u0000${sub}`);
  };

  const fieldsOf = (table: string): Set<string> => {
    let fields = fieldsByTable.get(table);
    if (!fields) {
      const tableFile = `${table}.txt`;
      fields = new Set([
        ...Object.keys(GTFS_FIELD_SPECS[tableFile] ?? {}),
        ...s.columns(table),
        ...(c.extensionColumns[tableFile] ?? []),
      ]);
      fieldsByTable.set(table, fields);
    }
    return fields;
  };

  yield* eachRow(s, 'translations', (row, index) => {
    const rowNum = index + 1;
    const warn = (message: string, code: IssueCode, entityField: string) =>
      c.warning(`Row ${rowNum}: ${message}`, code, file, rowNum, {
        file,
        id: rowId('translations', row),
        field: entityField,
        value: row[entityField] ?? '',
      });
    const table = row.table_name ?? '';
    const named =
      tables.has(table) && fieldsOf(table).has(row.field_name ?? '');
    for (const problem of translationUnexpectedValues(
      row,
      named ? translationRecordFields(table) : undefined
    )) {
      c.error(`Row ${rowNum}: ${problem.message}`, problem.code, file, rowNum, {
        file,
        id: rowId('translations', row),
        field: problem.field,
        value: row[problem.field] ?? '',
      });
    }
    if (!tables.has(table)) {
      // An empty table_name is the required-field check's.
      if (table.trim() !== '') {
        warn(
          `table_name '${table}' is not a table translations can name`,
          'translation_unknown_table_name',
          'table_name'
        );
      }
      return;
    }
    const field = row.field_name ?? '';
    const recordId = row.record_id ?? '';
    const recordSubId = row.record_sub_id ?? '';
    const fieldValue = row.field_value ?? '';

    if (!fieldsOf(table).has(field)) {
      warn(
        `field_name '${field}' is not a field of ${table}`,
        'translation_unknown_field_name',
        'field_name'
      );
      return;
    }

    if (table === 'feed_info') {
      if (!c.has('feed_info')) {
        warn(
          `translates feed_info.${field}, but the feed has no feed_info`,
          'translation_foreign_key_violation',
          'table_name'
        );
      }
      return;
    }

    if (recordId !== '') {
      const ids = translationRecordFields(table);
      if (ids && !hasRecord(table, ids, recordId, recordSubId)) {
        const named = ids.sub ? `${recordId}, ${recordSubId}` : recordId;
        warn(
          `record_id '${named}' not found in ${table}.${ids.id}${ids.sub ? ` + ${ids.sub}` : ''}`,
          'translation_foreign_key_violation',
          'record_id'
        );
      }
      return;
    }

    if (fieldValue !== '' && !c.values(table, field).has(fieldValue)) {
      warn(
        `field_value '${fieldValue}' not found in ${table}.${field}`,
        'translation_unknown_field_value',
        'field_value'
      );
    }
  });
}

/**
 * Values carrying leading/trailing whitespace or an embedded control
 * character, across the ordinary tables (stop_times and shapes are checked
 * in their own passes). Invisible in every rendering, so they are reported
 * as their own issue, which gives the reference error they cause a cause.
 */
function* fieldWhitespace(c: Sweep): Pass {
  for (const file of Object.values(GTFS_TABLES)) {
    const table = tableOf(file);
    if (
      !file.endsWith('.txt') ||
      file === STOP_TIMES ||
      file === SHAPES ||
      !c.has(table)
    ) {
      continue;
    }
    yield* eachRow(c.s, table, (row, index) => {
      const out: RowIssue[] = [];
      whitespaceIssues(row, out);
      for (const issue of out) {
        c.warning(
          `Row ${index + 1}: ${issue.text}`,
          issue.code,
          file,
          index + 1,
          { file, id: rowId(table, row), ...issue.entity! }
        );
      }
    });
  }
}

/**
 * Codes a file's own pass already reports, which the generic field rules
 * leave to it: frequencies.txt periods (frequencies pass) and timeframes.txt
 * wall-clock times (conditionalPresence pass).
 */
const OWN_FIELD_RULES: Record<string, ReadonlySet<IssueCode>> = {
  'frequencies.txt': new Set<IssueCode>([
    'missing_required_field',
    'invalid_time',
    'invalid_integer',
    'number_out_of_range',
    'unexpected_enum_value',
    'start_and_end_range_equal',
    'start_and_end_range_out_of_order',
    'duplicate_key',
  ]),
  'timeframes.txt': new Set<IssueCode>(['invalid_time']),
};

/**
 * The spec-driven rules of every table (`utils/field-rules.ts`): the header,
 * then each row's fields and key. stop_times and shapes rows are checked in
 * their own passes. Also the locations.geojson points near 0, 0 or a pole.
 */
function* fieldValues(c: Sweep): Pass {
  c.zones.forEach((feature, index) => {
    zonePoints(c, feature, index + 1);
  });
  for (const file of Object.keys(GTFS_FIELD_SPECS)) {
    const rules = fileRules(file);
    const table = tableOf(file);
    if (!rules || !file.endsWith('.txt') || !c.s.hasTable(table)) {
      continue;
    }
    const columns = c.s.columns(table);
    for (const problem of headerProblems(rules, columns)) {
      c.push(problem.level, problem.message, problem.code, file, null, {
        file,
        id: '',
        field: problem.field,
        value: '',
      });
    }
    if (
      columns.length === 0 ||
      file === STOP_TIMES ||
      file === SHAPES ||
      !c.has(table)
    ) {
      continue;
    }
    const skip = OWN_FIELD_RULES[file];
    const keys = new KeyTracker(rules);
    const count = c.counts[table] ?? 0;
    yield* eachRow(c.s, table, (row, index) => {
      const line = index + 1;
      const problems = fieldProblems(rules, row);
      problems.push(...suggestedFieldProblems(file, row));
      const duplicate = keys.check(row, line);
      if (duplicate) {
        problems.push(duplicate);
      }
      // A single-row file: every row after the first is extra.
      if (rules.singleRow && index > 0) {
        problems.push({
          level: 'warning',
          code: 'more_than_one_entity',
          field: '',
          value: '',
          message: t('fieldRule.moreThanOne', { file, count }),
        });
      }
      for (const problem of problems) {
        if (skip?.has(problem.code)) {
          continue;
        }
        c.push(
          problem.level,
          `Row ${line}: ${problem.message}`,
          problem.code,
          file,
          line,
          {
            file,
            id: rowId(table, row),
            field: problem.field,
            value: problem.value,
          }
        );
      }
    });
  }
}

/** The first point of a zone near 0, 0 and the first near a pole. */
function zonePoints(c: Sweep, feature: GeoJSON.Feature, featureNum: number) {
  const geometry = feature.geometry as GeoJSON.Geometry | null | undefined;
  if (geometry?.type !== 'Polygon' && geometry?.type !== 'MultiPolygon') {
    return;
  }
  const file = GTFS_TABLES.LOCATIONS_GEOJSON;
  const id = String(feature.id ?? '').trim() || String(featureNum);
  const points =
    geometry.type === 'Polygon'
      ? geometry.coordinates.flat(1)
      : geometry.coordinates.flat(2);
  const origin = points.find(([lon, lat]) => isNearOrigin(lat, lon));
  const pole = points.find(([, lat]) => isNearPole(lat));
  for (const [code, point] of [
    ['point_near_origin', origin],
    ['point_near_pole', pole],
  ] as const) {
    if (!point) {
      continue;
    }
    const [lon, lat] = point;
    const at = { lat: String(lat), lon: String(lon) };
    c.error(
      `Zone '${id}': ${t(code === 'point_near_origin' ? 'fieldRule.nearOrigin' : 'fieldRule.nearPole', at)}`,
      code,
      file,
      featureNum,
      { file, id, field: 'geometry', value: `${lon}, ${lat}` }
    );
  }
}

/**
 * Language, timezone and currency values that no standard recognises: every
 * field the reference types as one of the three, in every table.
 */
function* constrainedCodes(c: Sweep): Pass {
  const checks: Record<
    string,
    { label: string; code: IssueCode; valid: (v: string) => boolean }
  > = {
    [GTFSFieldType.LanguageCode]: {
      label: 'a valid IETF BCP 47 language code',
      code: 'invalid_language_code',
      valid: isValidLanguageCode,
    },
    [GTFSFieldType.Timezone]: {
      label: 'a valid IANA timezone',
      code: 'invalid_timezone',
      valid: isValidTimezone,
    },
    [GTFSFieldType.CurrencyCode]: {
      label: 'a 3-letter ISO 4217 currency code',
      code: 'invalid_currency',
      valid: isValidCurrencyCode,
    },
  };
  for (const file of Object.values(GTFS_TABLES)) {
    const specs = GTFS_FIELD_SPECS[file];
    if (!specs) {
      continue;
    }
    const constrained = Object.entries(specs)
      .map(([field, spec]) => ({
        field,
        check: checks[mapGTFSTypeString(spec.type)],
      }))
      .filter((entry) => entry.check !== undefined);
    const table = tableOf(file);
    if (constrained.length === 0 || !c.has(table)) {
      continue;
    }
    if (file === STOP_TIMES || file === SHAPES) {
      throw new Error(`[FeedValidator] codes on ${file} are not checked`);
    }
    yield* eachRow(c.s, table, (row, index) => {
      for (const { field, check } of constrained) {
        const value = (row[field] ?? '').trim();
        if (value === '' || check.valid(value)) {
          continue;
        }
        c.warning(
          `Row ${index + 1}: ${field} '${value}' is not ${check.label}`,
          check.code,
          file,
          index + 1,
          { file, id: rowId(table, row), field, value }
        );
      }
    });
  }
}

/** Passes that walk large tables are generators; the rest run in one go. */
const PASSES: [string, (c: Sweep) => Pass | void][] = [
  ['requiredFiles', requiredFiles],
  ['unknownFiles', unknownFiles],
  ['agencies', agencies],
  ['agencyRules', agencyRules],
  ['routes', routes],
  ['routeRules', routeRules],
  ['blockRouteTypes', blockRouteTypes],
  ['stops', stops],
  ['stopAdvice', stopAdvice],
  ['stopTimes', stopTimes],
  ['shapes', shapes],
  ['networks', networks],
  ['stopAreas', stopAreas],
  ['pathways', pathways],
  ['transfers', transfers],
  ['flexLocations', flexLocations],
  ['frequencies', frequencies],
  ['conditionalPresence', conditionalPresence],
  ['riderCategoryDefaults', riderCategoryDefaults],
  ['fareDuplicates', fareDuplicates],
  ['foreignKeys', foreignKeys],
  ['translations', translations],
  ['fieldWhitespace', fieldWhitespace],
  ['fieldValues', fieldValues],
  ['constrainedCodes', constrainedCodes],
  ['references', references],
  ['shapeCleanup', shapeCleanup],
  ['routeTextContrast', routeTextContrast],
  ['unusedRows', unusedRows],
  ['redundantExceptions', redundantExceptions],
  ['feedInfoWindow', feedInfoWindow],
  ['serviceDates', serviceDates],
  ['duplicateShapes', duplicateShapes],
  ['duplicateServices', duplicateServices],
  ['duplicateStops', duplicateStops],
];

// ─── Cleanup ─────────────────────────────────────────────────────────────────

/** One scan of a base's shapes at one tolerance. */
interface SimplifyScan {
  ids: string[];
  next: number;
  /** Points of each shape, and how many the cleanup keeps. */
  counts: Map<string, [number, number]>;
}

/** Simplify scans of each base shape table, by tolerance in metres. */
const simplifiedCounts = new WeakMap<ShapeTable, Map<number, SimplifyScan>>();

/**
 * Points a shape keeps after simplifying at `toleranceM`. A shape with a point
 * that is not a number keeps all of them: its coordinates are an error to fix
 * first.
 */
function keptPoints(coords: Float64Array, toleranceM: number): number {
  const points: Array<[number, number]> = [];
  for (let i = 0; i < coords.length; i += 2) {
    if (!Number.isFinite(coords[i]) || !Number.isFinite(coords[i + 1])) {
      return coords.length / 2;
    }
    points.push([coords[i], coords[i + 1]]);
  }
  return simplifyIndices(points, toleranceM).length;
}

/** shape_simplifiable: shapes the simplifier would drop points from. */
function* shapeCleanup(c: Sweep): Pass {
  const s = c.s;
  const tolerance = c.shapeToleranceM;
  if (!c.has('shapes')) {
    return;
  }
  const report = (shapeId: string, points: number, kept: number) => {
    if (kept >= points) {
      return;
    }
    c.push(
      'info',
      `Shape '${shapeId}' keeps ${kept} of ${points} points within ${tolerance} m`,
      'shape_simplifiable',
      SHAPES,
      null,
      {
        file: SHAPES,
        id: shapeId,
        field: 'shape_id',
        value: String(points),
        cleanup: { after: String(kept) },
      }
    );
  };
  const edited = new Set(s.editedShapeIds());
  if (s.shapes) {
    const base = s.shapes;
    let scans = simplifiedCounts.get(base);
    if (!scans) {
      scans = new Map();
      simplifiedCounts.set(base, scans);
    }
    let scan = scans.get(tolerance);
    if (!scan) {
      scan = { ids: base.shapeIds(), next: 0, counts: new Map() };
      scans.set(tolerance, scan);
    }
    let points = 0;
    while (scan.next < scan.ids.length) {
      const coords = base.coords(scan.ids[scan.next]);
      scan.counts.set(scan.ids[scan.next], [
        coords.length / 2,
        keptPoints(coords, tolerance),
      ]);
      points += coords.length / 2;
      scan.next++;
      if (points >= CONFIG.VALIDATE_CHUNK_ROWS) {
        points = 0;
        yield scan.next / scan.ids.length;
      }
    }
    for (const shapeId of scan.ids) {
      if (!edited.has(shapeId)) {
        const [total, kept] = scan.counts.get(shapeId)!;
        report(shapeId, total, kept);
      }
    }
  }
  for (const shapeId of edited) {
    const coords = s.shapeCoords(shapeId);
    if (coords.length > 0) {
      report(shapeId, coords.length / 2, keptPoints(coords, tolerance));
    }
  }
}

/**
 * route_text_contrast: routes whose route_text_color is hard to read on their
 * route_color, both taken with the spec's defaults (white fill, black text).
 * The cleanup sets the text to black or white, whichever reads better. Colors
 * that are not six hex digits are left to the format check.
 */
function routeTextContrast(c: Sweep): void {
  for (const route of allRows(c.s, 'routes')) {
    const color = (route.route_color ?? '').trim();
    const text = (route.route_text_color ?? '').trim();
    if (color === '' && text === '') {
      continue;
    }
    const fill = color || 'FFFFFF';
    const ink = text || '000000';
    if (!isGtfsHexColor(fill) || !isGtfsHexColor(ink)) {
      continue;
    }
    const ratio = contrastRatio(fill, ink);
    if (ratio >= CONFIG.ROUTE_TEXT_MIN_CONTRAST) {
      continue;
    }
    const id = rowId('routes', route);
    c.push(
      'info',
      `Route '${id}' text ${ink} on ${fill} has contrast ${ratio.toFixed(1)}:1`,
      'route_text_contrast',
      GTFS_TABLES.ROUTES,
      null,
      {
        file: GTFS_TABLES.ROUTES,
        id,
        field: 'route_text_color',
        value: route.route_text_color ?? '',
        cleanup: { after: legibleTextColor(fill) },
      }
    );
  }
}

/**
 * Unused rows: shapes, services, routes, agencies, levels and stops no other
 * row refers to (`usageRefs`). Shapes report as unused_shape, stations as
 * unused_station, stops as stop_without_stop_time, the rest as unused_row. Only stops and stations count
 * (entrances, nodes and boarding areas belong to their station), and not a
 * stop whose zone_id fare_rules uses. A feed's only agency stays: routes may
 * leave agency_id blank. `cleanup.removes` is the rows of the entity's own
 * file the delete takes: a shape's points, a service's calendar row.
 */
function* unusedRows(c: Sweep): Pass {
  for (const target of UNUSED_TARGETS) {
    const { table, field } = target;
    const file = `${table}.txt`;
    const used = usageRefs(target).map((ref) => c.values(ref.table, ref.field));
    const isUsed = (id: string) => used.some((values) => values.has(id));
    const report = (id: string, removes: number, code: IssueCode) => {
      c.push(
        'info',
        `${file} row '${id}' is not used by any other row`,
        code,
        file,
        null,
        {
          file,
          id,
          field,
          value: id,
          cleanup: { after: '', removes },
        }
      );
    };

    if (table === 'shapes') {
      for (const id of c.values('shapes', 'shape_id')) {
        if (!isUsed(id)) {
          report(id, c.s.shapeCoords(id).length / 2, 'unused_shape');
        }
      }
    } else if (table === 'calendar') {
      const inCalendar = c.values('calendar', 'service_id');
      const ids = new Set([
        ...inCalendar,
        ...c.values('calendar_dates', 'service_id'),
      ]);
      for (const id of ids) {
        if (!isUsed(id)) {
          report(id, inCalendar.has(id) ? 1 : 0, 'unused_row');
        }
      }
    } else if (table === 'stops') {
      const fareZones = new Set([
        ...c.values('fare_rules', 'origin_id'),
        ...c.values('fare_rules', 'destination_id'),
        ...c.values('fare_rules', 'contains_id'),
      ]);
      for (const stop of allRows(c.s, 'stops')) {
        const id = stop.stop_id ?? '';
        const locType = (stop.location_type ?? '').trim() || '0';
        if (
          id === '' ||
          (locType !== '0' && locType !== '1') ||
          fareZones.has(stop.zone_id ?? '') ||
          isUsed(id)
        ) {
          continue;
        }
        report(
          id,
          1,
          locType === '1' ? 'unused_station' : 'stop_without_stop_time'
        );
      }
    } else {
      const rows = allRows(c.s, table);
      if (table === 'agency' && rows.length <= 1) {
        yield;
        continue;
      }
      for (const row of rows) {
        const id = row[field] ?? '';
        if (id !== '' && !isUsed(id)) {
          report(id, 1, 'unused_row');
        }
      }
    }
    yield;
  }
}

/**
 * redundant_exception: per service with a calendar row, the calendar_dates
 * rows that only repeat it (`isRedundantException`). `value` lists their
 * dates; `cleanup.removes` counts them. Services without a calendar row are
 * left alone: their calendar_dates are all they have.
 */
function* redundantExceptions(c: Sweep): Pass {
  const calendarRows = new Map<string, Row>();
  for (const row of allRows(c.s, 'calendar')) {
    calendarRows.set(row.service_id ?? '', row);
  }
  if (calendarRows.size === 0) {
    return;
  }
  const dates = new Map<string, string[]>();
  yield* eachRow(c.s, 'calendar_dates', (row) => {
    const sid = row.service_id ?? '';
    const calendar = calendarRows.get(sid);
    if (sid !== '' && calendar && isRedundantException(calendar, row)) {
      dates.set(sid, [...(dates.get(sid) ?? []), (row.date ?? '').trim()]);
    }
  });
  for (const sid of [...dates.keys()].sort()) {
    const list = dates.get(sid)!.sort();
    c.push(
      'info',
      `Service '${sid}' has ${list.length} calendar_dates rows that repeat its calendar`,
      'redundant_exception',
      GTFS_TABLES.CALENDAR,
      null,
      {
        file: GTFS_TABLES.CALENDAR,
        id: sid,
        field: 'service_id',
        value: list.join(' '),
        cleanup: { after: '', removes: list.length },
      }
    );
  }
}

/**
 * service_window_outside_feed_period: feed_start_date after the first date of the
 * service window, or feed_end_date before its last (`widenServiceWindow`). The
 * cleanup widens the date to the window's edge. A blank date covers any
 * window, and one that is not a date is left to the format check.
 */
function* feedInfoWindow(c: Sweep): Pass {
  const rows = allRows(c.s, 'feed_info');
  const dated = (field: string) =>
    rows.find((row) => (row[field] ?? '').trim() !== '');
  const startRow = dated('feed_start_date');
  const endRow = dated('feed_end_date');
  if (!startRow && !endRow) {
    return;
  }
  const window: ServiceWindow = {};
  for (const row of allRows(c.s, 'calendar')) {
    widenServiceWindow(window, 'calendar', row);
  }
  yield* eachRow(c.s, 'calendar_dates', (row) =>
    widenServiceWindow(window, 'calendar_dates', row)
  );
  const report = (
    field: 'feed_start_date' | 'feed_end_date',
    row: Row | undefined,
    edge: string | undefined,
    outside: (date: string) => boolean
  ) => {
    const value = (row?.[field] ?? '').trim();
    if (!row || !edge || !isValidDate(value) || !outside(value)) {
      return;
    }
    c.push(
      'info',
      `feed_info ${field} ${value}, services run ${field === 'feed_start_date' ? 'from' : 'until'} ${edge}`,
      'service_window_outside_feed_period',
      GTFS_TABLES.FEED_INFO,
      null,
      {
        file: GTFS_TABLES.FEED_INFO,
        id: rowId('feed_info', row),
        field,
        value: row[field] ?? '',
        cleanup: { after: edge },
      }
    );
  };
  report(
    'feed_start_date',
    startRow,
    window.start,
    (date) => date > window.start!
  );
  report('feed_end_date', endRow, window.end, (date) => date < window.end!);
}

/**
 * When services run and how feed_info frames them
 * (`utils/calendar-rules.ts`), relative to today's local date. Service
 * problems are on the service's calendar row, or its first calendar_dates
 * row when it has none; feed problems on the feed_info row.
 */
function* serviceDates(c: Sweep): Pass {
  const today = todayGtfsDate();
  const calFile = GTFS_TABLES.CALENDAR;
  const datesFile = GTFS_TABLES.CALENDAR_DATES;
  const calendarRows = allRows(c.s, 'calendar');
  const dateRows: Row[] = [];
  yield* eachRow(c.s, 'calendar_dates', (row) => {
    dateRows.push(row);
  });
  const runs = serviceRuns(calendarRows, dateRows);

  const calendarAt = new Map<string, number>();
  calendarRows.forEach((row, index) => {
    const id = (row.service_id ?? '').trim();
    if (!calendarAt.has(id)) {
      calendarAt.set(id, index);
    }
  });
  const datesAt = new Map<string, number>();
  dateRows.forEach((row, index) => {
    const id = (row.service_id ?? '').trim();
    if (!datesAt.has(id)) {
      datesAt.set(id, index);
    }
  });
  const report = (
    level: 'warning' | 'info',
    problem: RuleProblem,
    file: string,
    table: string,
    row: Row,
    index: number
  ) =>
    c.push(
      level,
      `Row ${index + 1}: ${problem.message}`,
      problem.code,
      file,
      index + 1,
      {
        file,
        id: rowId(table, row),
        field: problem.field,
        value: row[problem.field] ?? '',
      }
    );
  // A service's own row: calendar.txt, else its first calendar_dates row
  const reportService = (
    level: 'warning' | 'info',
    serviceId: string,
    problem: (inCalendar: boolean) => RuleProblem | null
  ) => {
    const calIndex = calendarAt.get(serviceId);
    const dateIndex = datesAt.get(serviceId);
    if (calIndex !== undefined) {
      const p = problem(true);
      if (p) {
        report(level, p, calFile, 'calendar', calendarRows[calIndex], calIndex);
      }
    } else if (dateIndex !== undefined) {
      const p = problem(false);
      if (p) {
        report(
          level,
          p,
          datesFile,
          'calendar_dates',
          dateRows[dateIndex],
          dateIndex
        );
      }
    }
  };

  // Warnings
  calendarRows.forEach((row, index) => {
    const problem = noActiveDayProblem(row);
    if (problem) {
      report('warning', problem, calFile, 'calendar', row, index);
    }
  });
  for (const service of expiredServices(
    runs,
    new Set(calendarAt.keys()),
    today
  )) {
    reportService('warning', service.serviceId, (inCalendar) =>
      expiredProblem(service, inCalendar ? 'end_date' : 'date')
    );
  }
  const feedInfos = allRows(c.s, 'feed_info');
  feedInfos.forEach((row, index) => {
    const problem = feedExpirationProblem(row, today);
    if (problem) {
      report(
        'warning',
        problem,
        GTFS_TABLES.FEED_INFO,
        'feed_info',
        row,
        index
      );
    }
  });

  // Infos
  const future = futureFeedProblem(feedInfos, today);
  if (future) {
    report(
      'info',
      future.problem,
      GTFS_TABLES.FEED_INFO,
      'feed_info',
      feedInfos[future.index],
      future.index
    );
  }
  const window = totalServiceWindow(runs, c.values('trips', 'service_id'));
  if (window) {
    reportService('info', window.firstService, (inCalendar) =>
      futureCalendarProblem(window, inCalendar ? 'start_date' : 'date', today)
    );
  }
  if (feedInfos.length > 0) {
    const problem = feedBeyondWindowProblem(feedInfos[0], window);
    if (problem) {
      report(
        'info',
        problem,
        GTFS_TABLES.FEED_INFO,
        'feed_info',
        feedInfos[0],
        0
      );
    }
  }
  calendarRows.forEach((row, index) => {
    const serviceRunsOf = runs.get((row.service_id ?? '').trim()) ?? [];
    for (const problem of [
      bigGapProblem(serviceRunsOf),
      extendsFarProblem(serviceRunsOf, today),
    ]) {
      if (problem) {
        report('info', problem, calFile, 'calendar', row, index);
      }
    }
  });
}

/**
 * One duplicate_shape or duplicate_service instance per set: the row kept, the
 * ids merged into it (`cleanup.members`) and the rows the merge deletes.
 */
function pushDuplicateSet(
  c: Sweep,
  code: IssueCode,
  file: string,
  field: string,
  set: DuplicateSet,
  removes: number
): void {
  c.push(
    'info',
    `${file} '${set.keep}' has ${set.members.length} identical copies: ${set.members.join(', ')}`,
    code,
    file,
    null,
    {
      file,
      id: set.keep,
      field,
      value: set.members.join(', '),
      cleanup: { after: set.keep, removes, members: set.members },
    }
  );
}

/**
 * duplicate_shape: shapes with the same points and shape_dist_traveled, in
 * sequence order. Shapes are bucketed by point count and a hash, then
 * compared exactly within a bucket.
 */
function* duplicateShapes(c: Sweep): Pass {
  const s = c.s;
  if (!c.has('shapes')) {
    return;
  }
  const buckets = new Map<string, string[]>();
  let points = 0;
  for (const id of s.shapeIds()) {
    const coords = s.shapeCoords(id);
    const key = `${coords.length}:${hashNumbers(coords, s.shapeDists(id))}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(id);
    } else {
      buckets.set(key, [id]);
    }
    points += coords.length / 2;
    if (points >= CONFIG.VALIDATE_CHUNK_ROWS) {
      points = 0;
      yield;
    }
  }
  const runs: string[][] = [];
  for (const ids of buckets.values()) {
    if (ids.length > 1) {
      runs.push(
        ...splitEqual(ids, (id) => [s.shapeCoords(id), s.shapeDists(id)])
      );
    }
  }
  for (const set of duplicateSets(runs)) {
    const removes = set.members.reduce(
      (sum, id) => sum + s.shapeCoords(id).length / 2,
      0
    );
    pushDuplicateSet(c, 'duplicate_shape', SHAPES, 'shape_id', set, removes);
  }
}

/**
 * duplicate_service: services with the same calendar row (days and range, or
 * none) and the same calendar_dates rows (`serviceSignature`), so they run on
 * the same dates. `cleanup.removes` counts the merged services' calendar_dates
 * rows.
 */
function* duplicateServices(c: Sweep): Pass {
  const calendars = new Map<string, Row>();
  for (const row of allRows(c.s, 'calendar')) {
    calendars.set(row.service_id ?? '', row);
  }
  const dates = new Map<string, Row[]>();
  yield* eachRow(c.s, 'calendar_dates', (row) => {
    const sid = row.service_id ?? '';
    const list = dates.get(sid);
    if (list) {
      list.push(row);
    } else {
      dates.set(sid, [row]);
    }
  });
  const bySignature = new Map<string, string[]>();
  for (const sid of new Set([...calendars.keys(), ...dates.keys()])) {
    if (sid === '') {
      continue;
    }
    const key = serviceSignature(calendars.get(sid), dates.get(sid) ?? []);
    const ids = bySignature.get(key);
    if (ids) {
      ids.push(sid);
    } else {
      bySignature.set(key, [sid]);
    }
  }
  for (const set of duplicateSets(bySignature.values())) {
    const removes = set.members.reduce(
      (sum, id) => sum + (dates.get(id)?.length ?? 0),
      0
    );
    pushDuplicateSet(
      c,
      'duplicate_service',
      GTFS_TABLES.CALENDAR,
      'service_id',
      set,
      removes
    );
  }
}

/**
 * duplicate_stop: stops with the same name, location_type, parent_station,
 * platform_code, stop_code and level_id within
 * `CONFIG.DUPLICATE_STOP_RADIUS_M` of the set's kept stop (`nearStopSets`).
 */
function* duplicateStops(c: Sweep): Pass {
  const stops: Row[] = [];
  yield* eachRow(c.s, GTFS_TABLES.STOPS, (row) => {
    stops.push(row);
  });
  const radius = CONFIG.DUPLICATE_STOP_RADIUS_M;
  for (const set of nearStopSets(stops, radius)) {
    c.push(
      'info',
      `stops.txt '${set.keep}' has ${set.members.length} stops with the same name within ${radius} m: ${set.members.join(', ')}`,
      'duplicate_stop',
      GTFS_TABLES.STOPS,
      null,
      {
        file: GTFS_TABLES.STOPS,
        id: set.keep,
        field: 'stop_id',
        value: set.members.join(', '),
        cleanup: {
          after: set.keep,
          removes: set.members.length,
          members: set.members,
        },
      }
    );
  }
}

/**
 * The whole sweep; yields where it is at each chunk boundary. A pass's share
 * only moves forward, as one that walks several tables restarts it per table.
 */
function* sweep(
  s: FeedStore,
  extensionColumns: Record<string, string[]>,
  shapeToleranceM: number
): Generator<SweepAt, ValidationResults, void> {
  const c = new Sweep(s, extensionColumns, shapeToleranceM);
  const timings: string[] = [];
  for (const [index, [name, pass]] of PASSES.entries()) {
    const t0 = performance.now();
    const g = pass(c);
    let share = 0;
    for (let r = g?.next(); r && !r.done; r = g!.next()) {
      share = Math.max(share, r.value ?? 0);
      yield { pass: name, progress: (index + share) / PASSES.length };
    }
    timings.push(`${name} ${Math.round(performance.now() - t0)}ms`);
    yield { pass: name, progress: (index + 1) / PASSES.length };
  }
  console.log(`[FeedValidator] passes: ${timings.join(', ')}`);
  return {
    errors: c.errors,
    warnings: c.warnings,
    info: c.info,
    summary: {
      isValid: c.errors.length === 0,
      errorCount: c.errors.length,
      warningCount: c.warnings.length,
      infoCount: c.info.length,
    },
  };
}

/**
 * `results` with shape_simplifiable re-run at `shapeToleranceM`: the other
 * passes do not read the tolerance. The new messages take the old ones' place
 * in the info list.
 */
function* resimplify(
  results: ValidationResults,
  s: FeedStore,
  extensionColumns: Record<string, string[]>,
  shapeToleranceM: number
): Generator<SweepAt, ValidationResults, void> {
  const c = new Sweep(s, extensionColumns, shapeToleranceM);
  const g = shapeCleanup(c);
  let share = 0;
  for (let r = g.next(); !r.done; r = g.next()) {
    share = Math.max(share, r.value ?? 0);
    yield { pass: 'shapeCleanup', progress: share };
  }
  const at = results.info.findIndex((m) => m.code === 'shape_simplifiable');
  const info = results.info.filter((m) => m.code !== 'shape_simplifiable');
  info.splice(at === -1 ? info.length : at, 0, ...c.info);
  return { ...results, info };
}

/**
 * Runs sweeps step by step and keeps the last result. `revision` changes
 * with every store change; a step on a new store or revision drops the sweep
 * in progress and starts over.
 */
export class FeedValidator {
  private job: {
    store: FeedStore;
    revision: number;
    shapeToleranceM: number;
    gen: Generator<SweepAt, ValidationResults, void>;
    t0: number;
  } | null = null;
  private last: {
    store: FeedStore;
    revision: number;
    shapeToleranceM: number;
    results: ValidationResults;
  } | null = null;

  step(
    store: FeedStore,
    revision: number,
    extensionColumns: Record<string, string[]>,
    shapeToleranceM: number
  ): ValidateStep {
    const last = this.last;
    const sameFeed =
      last !== null && last.store === store && last.revision === revision;
    if (sameFeed && last.shapeToleranceM === shapeToleranceM) {
      return { done: true, results: last.results };
    }
    if (
      !this.job ||
      this.job.store !== store ||
      this.job.revision !== revision ||
      this.job.shapeToleranceM !== shapeToleranceM
    ) {
      if (this.job) {
        console.log('[FeedValidator] feed changed mid-sweep, restarting');
      }
      if (sameFeed) {
        console.log(
          `[FeedValidator] shape tolerance ${last.shapeToleranceM} m -> ${shapeToleranceM} m, re-running shapeCleanup`
        );
      }
      this.job = {
        store,
        revision,
        shapeToleranceM,
        gen: sameFeed
          ? resimplify(last.results, store, extensionColumns, shapeToleranceM)
          : sweep(store, extensionColumns, shapeToleranceM),
        t0: performance.now(),
      };
    }
    const job = this.job;
    const until = performance.now() + CONFIG.VALIDATE_STEP_MS;
    try {
      for (;;) {
        const r = job.gen.next();
        if (r.done) {
          this.job = null;
          this.last = { store, revision, shapeToleranceM, results: r.value };
          console.log(
            `[FeedValidator] swept in ${Math.round(performance.now() - job.t0)}ms: ${r.value.errors.length} errors, ${r.value.warnings.length} warnings`
          );
          return { done: true, results: r.value };
        }
        if (performance.now() >= until) {
          return { done: false, ...r.value };
        }
      }
    } catch (err) {
      this.job = null;
      throw err;
    }
  }
}
