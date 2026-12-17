import {
  showModal,
  renderScrollableTable,
  renderTrashIcon,
  renderUploadIcon,
  renderSimplifyIcon,
  renderRouteWaypointsIcon,
} from 'gtfs-zone-web-common/ui/modal-utils';
import { strFromU8, unzip, type Unzipped } from 'fflate';
import Papa from 'papaparse';
import { showOptionPickerModal } from './option-picker-modal';
import type { EditorFeed } from '../feed/editor-feed';
import { deleteOp, insertOp, updateOp } from '../feed/patch-build';
import type { Shapes } from '../types/gtfs-entities';
import { parseGPX } from '../utils/gpx-parser';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import {
  getRouteDisplay,
  getStopDisplay,
  renderOptionLabel,
} from '../utils/entity-display';
import { renderEntityChip } from '../utils/entity-references';
import { routeColor } from 'gtfs-zone-web-common/gtfs/route-colors';
import { navigateToShape, openTimetable } from './navigation-actions';
import { simplifyShapeRows } from '../utils/shape-simplify';
import { formatDistance, getUnits } from '../utils/units';
import { SIMPLIFY_LEVELS, shapeToleranceLevel } from '../utils/shape-tolerance';
import { openCheck } from './check-modal';
import { CLEANUP_KEYS } from './feed-issues';
import { encodeGeojsonIoUrl } from '../utils/geojson-io';
import {
  attachGeojsonExchangeHandlers,
  geojsonExchangeInput,
  pickFeatureById,
  pickLoneFeature,
  readIncomingFeature,
  renderGeojsonExchangeBlock,
  showGeojsonExchangeError,
} from './geojson-exchange';
import {
  shapeFeatureToPoints,
  shapeRowsToFeature,
} from '../utils/shape-geojson';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import { promptNewEntity } from './entity-form-modal';
import { firstFreeId } from '../utils/inline-entity-creator';
import { t, tHtml } from '../i18n/messages';
import { fillHtml } from '../utils/html-text';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import { CONFIG } from '../config';
import { renderModalLoading } from '../utils/modal-loading';
import {
  bindListSearch,
  mountLazyList,
  type LazyList,
} from 'gtfs-zone-web-common/ui/lazy-list';
import type { DiffEntry } from '../feed/feed-diff';
import { diffDot } from '../utils/diff-field';
import { diffEntries, onPageDiffChanged } from './page-diff';
import { getPageStateManager, pageStateHref } from './page-state-manager';

/** "Within 1 m of the original line." for a slider stop. */
function toleranceSentence(toleranceMetres: number): string {
  return t('shapes.within', {
    distance: formatDistance(toleranceMetres, getUnits()),
  });
}

/** One route/service/direction combination that uses a shape. */
interface TimetableUsage {
  route: Record<string, unknown>;
  service_id: string;
  direction_id: string;
}

/** Point and trip counts of one shape_id, known for every shape. */
interface ShapeUsage {
  pointCount: number;
  tripCount: number;
}

/** What a shape's row adds once it is on screen. */
interface ShapeRowDetail {
  timetables: TimetableUsage[];
  /** First and last stop of a representative trip. Absent when none is resolvable. */
  origin?: string;
  destination?: string;
}

/** The shapes list: every shape, sorted ids, and how many rows are drawn. */
interface ShapesView {
  shapes: Map<string, ShapeUsage>;
  ids: string[];
  /** Diff entries of the shapes that differ, while diff mode is on. */
  diff: ReadonlyMap<string, DiffEntry>;
}

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    let resolved = false;
    const done = (file: File | null) => {
      if (!resolved) {
        resolved = true;
        resolve(file);
      }
    };
    input.addEventListener('change', () => done(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => done(null));
    input.click();
  });
}

function pickShapeSourceFile(): Promise<File | null> {
  return pickFile('.gpx,.zip,.geojson,.json');
}

/** One shape found in an uploaded GTFS feed, with the trips that reference it. */
interface ZipShapeCandidate {
  shapeId: string;
  points: Shapes[];
  /** Distinct route/headsign/direction descriptions, one per referencing trip group. */
  usages: string[];
}

/**
 * Read one CSV out of an uploaded feed. Matches on the base name so a feed
 * zipped with a wrapping folder still resolves.
 */
function readZipCsv(zip: Unzipped, fileName: string): Record<string, string>[] {
  const entryName = Object.keys(zip).find((name) => {
    const base = name.split('/').pop() ?? name;
    return base.toLowerCase() === fileName && !name.endsWith('/');
  });
  if (!entryName) {
    return [];
  }
  const text = strFromU8(zip[entryName]);
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
  });
  if (parsed.errors.length > 0) {
    console.warn(
      `[ShapesManager] ${parsed.errors.length} CSV error(s) in ${fileName} of the uploaded feed`,
      parsed.errors[0]
    );
  }
  return parsed.data;
}

function toNumber(value: unknown): number {
  return parseFloat(String(value ?? ''));
}

/**
 * Parse shapes out of an uploaded GTFS zip without touching the current feed.
 *
 * Loading a feed replaces the open one, so this reads the three files it
 * needs directly. `trips.txt` and `routes.txt` are only read to label the
 * shapes; nothing from them is inserted.
 */
async function parseShapesFromZip(file: File): Promise<ZipShapeCandidate[]> {
  const wanted = new Set(['shapes.txt', 'routes.txt', 'trips.txt']);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const zip = await new Promise<Unzipped>((resolve, reject) =>
    unzip(
      bytes,
      {
        filter: (f) =>
          wanted.has((f.name.split('/').pop() ?? f.name).toLowerCase()),
      },
      (err, data) => (err ? reject(err) : resolve(data))
    )
  );
  const shapeRows = readZipCsv(zip, 'shapes.txt');
  if (shapeRows.length === 0) {
    throw new Error(t('shapes.noShapesTxt'));
  }

  const byShape = new Map<string, Shapes[]>();
  let skipped = 0;
  for (const row of shapeRows) {
    const shapeId = String(row.shape_id ?? '');
    const lat = toNumber(row.shape_pt_lat);
    const lon = toNumber(row.shape_pt_lon);
    if (shapeId === '' || isNaN(lat) || isNaN(lon)) {
      skipped++;
      continue;
    }
    const point: Shapes = {
      shape_id: shapeId,
      shape_pt_lat: lat,
      shape_pt_lon: lon,
      shape_pt_sequence: toNumber(row.shape_pt_sequence),
    };
    const dist = toNumber(row.shape_dist_traveled);
    if (!isNaN(dist)) {
      point.shape_dist_traveled = dist;
    }
    const points = byShape.get(shapeId);
    if (points) {
      points.push(point);
    } else {
      byShape.set(shapeId, [point]);
    }
  }
  if (skipped > 0) {
    console.warn(
      `[ShapesManager] skipped ${skipped} unusable shape point(s) in the uploaded feed`
    );
  }
  if (byShape.size === 0) {
    throw new Error(t('shapes.noUsablePoints'));
  }

  const routeById = new Map<string, Record<string, string>>();
  for (const route of readZipCsv(zip, 'routes.txt')) {
    routeById.set(String(route.route_id ?? ''), route);
  }

  const usagesByShape = new Map<string, Set<string>>();
  for (const trip of readZipCsv(zip, 'trips.txt')) {
    const shapeId = String(trip.shape_id ?? '');
    if (!byShape.has(shapeId)) {
      continue;
    }
    const routeId = String(trip.route_id ?? '');
    const route = routeById.get(routeId);
    const routeLabel = route
      ? renderOptionLabel(getRouteDisplay(route))
      : routeId;
    const headsign = String(trip.trip_headsign ?? '').trim();
    const direction = String(trip.direction_id ?? '').trim();
    const label = [
      routeLabel,
      headsign,
      direction === '' ? '' : t('shapes.direction', { id: direction }),
    ]
      .filter(Boolean)
      .join(' - ');
    let usages = usagesByShape.get(shapeId);
    if (!usages) {
      usages = new Set<string>();
      usagesByShape.set(shapeId, usages);
    }
    if (label !== '') {
      usages.add(label);
    }
  }

  return [...byShape.entries()]
    .map(([shapeId, points]) => ({
      shapeId,
      points: points.sort(
        (a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence)
      ),
      usages: [...(usagesByShape.get(shapeId) ?? [])],
    }))
    .sort((a, b) => a.shapeId.localeCompare(b.shapeId));
}

/**
 * Pick one shape out of an uploaded feed, labeled by the trips that use it.
 *
 * Opaque source ids (`34521`, `p_1_shp`) are unpickable on their own, so the
 * route/headsign context is the primary label and the id is the detail line.
 * The point count separates two candidates that share a route and headsign,
 * such as an express and a local variant.
 */
async function pickShapeFromCandidates(
  candidates: ZipShapeCandidate[]
): Promise<ZipShapeCandidate | null> {
  const picked = await showOptionPickerModal({
    title: t('shapes.importFromFeed'),
    placeholder: t('shapes.search'),
    options: candidates.map((c) => ({
      value: c.shapeId,
      primary: c.usages.length > 0 ? c.usages.join('; ') : c.shapeId,
      secondary: t('shapes.pts', { count: c.points.length }),
      detail: c.usages.length > 0 ? c.shapeId : undefined,
    })),
  });
  if (!picked) {
    return null;
  }
  return candidates.find((c) => c.shapeId === picked) ?? null;
}

/** Renumber an imported shape's points onto a new shape_id, 1..n. */
function renumberPoints(points: Shapes[], shapeId: string): Shapes[] {
  return points.map((p, i) => ({
    ...p,
    shape_id: shapeId,
    shape_pt_sequence: i + 1,
  }));
}

/** Turn `[lon, lat]` pairs into shape rows numbered 1..n. */
export function pointsToShapeRows(
  shapeId: string,
  points: Array<[number, number]>
): Shapes[] {
  return points.map(([lon, lat], i) => ({
    shape_id: shapeId,
    shape_pt_lat: lat,
    shape_pt_lon: lon,
    shape_pt_sequence: i + 1,
  }));
}

/** A source the user picked, resolved down to "how do I get shape rows from it". */
interface ShapeSource {
  kind: 'gpx' | 'gtfs' | 'geojson';
  /** Subheading for the naming modal: the filename, plus the source shape for a zip. */
  label: string;
  buildRows(shapeId: string): Promise<Shapes[]>;
}

/** Naming-modal title for a new shape, by where its points came from. */
const NEW_SHAPE_TITLES: Record<ShapeSource['kind'], string> = {
  gtfs: t('shapes.titleGtfs'),
  gpx: t('shapes.titleGpx'),
  geojson: t('shapes.titleGeojson'),
};

/** Title for the error modal shown when a source cannot be read. */
function sourceErrorTitle(kind: ShapeSource['kind']): string {
  if (kind === 'gtfs') {
    return t('shapes.errorGtfs');
  }
  return kind === 'geojson' ? t('shapes.errorGeojson') : t('shapes.errorGpx');
}

async function showSourceError(title: string, error: unknown): Promise<void> {
  await showModal({
    title,
    body: `<p>${escapeHtml(error instanceof Error ? error.message : String(error))}</p>`,
    escapeAction: 0,
    actions: [{ label: t('shapes.ok'), onClick: () => {} }],
  });
}

/** Ask whether the shape is coming from disk or from a paste. */
async function pickShapeSourceKind(): Promise<'file' | 'paste' | null> {
  let choice: 'file' | 'paste' | null = null;
  await showModal({
    title: t('shapes.addTitle'),
    body: `
      <p class="text-base-content/60 text-sm">
        ${t('shapes.addBody')}
      </p>
    `,
    escapeAction: 2,
    actions: [
      {
        label: t('shapes.chooseFile'),
        className: 'btn-primary',
        onClick: () => {
          choice = 'file';
        },
      },
      {
        label: t('shapes.paste'),
        onClick: () => {
          choice = 'paste';
        },
      },
      { label: t('common.cancel'), onClick: () => {} },
    ],
  });
  return choice;
}

/**
 * Ask whether an uploaded line replaces the trip's current shape or becomes a
 * new one.
 *
 * Only shown when the trip already has a resolvable shape: with no shape there
 * is nothing to replace, and the upload keeps its current click count. The
 * trip count is spelled out because replacing in place changes every trip
 * sharing the id, not just this one.
 */
async function pickShapeUploadTarget(
  shapeId: string,
  tripCount: number
): Promise<'replace' | 'new' | null> {
  let choice: 'replace' | 'new' | null = null;
  const usage = t('shapes.tripsWillChange', { count: tripCount });

  await showModal({
    title: t('shapes.replaceOrCreate'),
    body: `
      <div class="space-y-2">
        <p class="text-sm">
          ${t('shapes.tripUsesShape', { id: `<strong class="font-mono">${escapeHtml(shapeId)}</strong>` })}
        </p>
        <p class="text-base-content/60 text-sm">${escapeHtml(usage)}</p>
        <p class="text-base-content/60 text-sm">
          ${t('shapes.newLeavesOld')}
        </p>
      </div>
    `,
    escapeAction: 2,
    actions: [
      {
        label: t('shapes.replaceInPlace', { id: escapeHtml(shapeId) }),
        className: 'btn-primary',
        onClick: () => {
          choice = 'replace';
        },
      },
      {
        label: t('shapes.createNew'),
        onClick: () => {
          choice = 'new';
        },
      },
      { label: t('common.cancel'), onClick: () => {} },
    ],
  });
  return choice;
}

/**
 * Textarea and URL import for a pasted line, validated before the modal closes
 * so a bad paste can be fixed in place rather than re-opened.
 */
async function pickPastedShapePoints(): Promise<Array<
  [number, number]
> | null> {
  const instanceId = 'shape-paste';
  let result: Array<[number, number]> | null = null;

  await showModal({
    title: t('shapes.paste'),
    body: renderGeojsonExchangeBlock({
      instanceId,
      featureJson: '',
      placeholder:
        '{ "type": "Feature", "geometry": { "type": "LineString", ... } }',
      hint: t('shapes.pasteHint'),
      rows: 10,
    }),
    escapeAction: 1,
    actions: [
      {
        label: t('shapes.useLine'),
        className: 'btn-primary',
        onClick: async () => {
          const input = geojsonExchangeInput(document, instanceId);
          try {
            const feature = await readIncomingFeature(
              input?.value ?? '',
              pickLoneFeature
            );
            result = shapeFeatureToPoints(feature);
          } catch (error) {
            showGeojsonExchangeError(
              document,
              instanceId,
              error instanceof Error ? error.message : String(error)
            );
            return true;
          }
          return;
        },
      },
      { label: t('common.cancel'), onClick: () => {} },
    ],
    onMount: () => {
      attachGeojsonExchangeHandlers(document, {
        instanceId,
        logPrefix: '[ShapesManager] pasted shape',
        pick: pickLoneFeature,
      });
      geojsonExchangeInput(document, instanceId)?.focus();
    },
  });

  return result;
}

/**
 * Ask for a source and resolve it into a `ShapeSource`.
 *
 * A zip is a GTFS feed to import one shape out of, and needs a second pick to
 * say which one; a .geojson/.json file and a paste are read as a single line;
 * anything else is a GPX track. Every upload flow goes through here so all
 * three accept every kind. Returns null on any cancel, and shows its own error
 * modal when the source cannot be read.
 */
async function pickShapeSource(): Promise<ShapeSource | null> {
  const kind = await pickShapeSourceKind();
  if (!kind) {
    return null;
  }

  if (kind === 'paste') {
    const pasted = await pickPastedShapePoints();
    if (!pasted) {
      return null;
    }
    return {
      kind: 'geojson',
      label: t('shapes.pastedLabel', { count: pasted.length }),
      buildRows: (shapeId) =>
        Promise.resolve(pointsToShapeRows(shapeId, pasted)),
    };
  }

  const file = await pickShapeSourceFile();
  if (!file) {
    return null;
  }

  if (/\.(geojson|json)$/i.test(file.name)) {
    let points: Array<[number, number]>;
    try {
      points = shapeFeatureToPoints(
        await readIncomingFeature(await file.text(), pickLoneFeature)
      );
    } catch (e) {
      await showSourceError(t('shapes.errorGeojson'), e);
      return null;
    }
    return {
      kind: 'geojson',
      label: t('shapes.fileLabel', { name: file.name, count: points.length }),
      buildRows: (shapeId) =>
        Promise.resolve(pointsToShapeRows(shapeId, points)),
    };
  }

  if (!/\.zip$/i.test(file.name)) {
    return {
      kind: 'gpx',
      label: file.name,
      buildRows: (shapeId) => parseGPX(file, shapeId),
    };
  }

  let picked: ZipShapeCandidate | null;
  try {
    picked = await pickShapeFromCandidates(await parseShapesFromZip(file));
  } catch (e) {
    await showSourceError(t('shapes.errorGtfs'), e);
    return null;
  }
  if (!picked) {
    return null;
  }

  const source = picked;
  return {
    kind: 'gtfs',
    label: t('shapes.zipLabel', {
      name: file.name,
      id: source.shapeId,
      count: source.points.length,
    }),
    buildRows: (shapeId) =>
      Promise.resolve(renumberPoints(source.points, shapeId)),
  };
}

/**
 * Name a new shape and commit it.
 *
 * Shared by the shapes manager's "Upload shape" and the timetable's per-trip
 * upload: both show the same id input with the same validation, and differ
 * only in the title and in what they write once the rows are built. `commit`
 * owns the writes so each caller keeps its own patch shape.
 *
 * @returns the id that was created, or null if the user cancelled.
 */
async function promptNewShapeId(opts: {
  title: string;
  source: ShapeSource;
  existing: Map<string, ShapeUsage>;
  commit: (shapeId: string, rows: Shapes[]) => Promise<void>;
}): Promise<string | null> {
  const values = await promptNewEntity({
    title: opts.title,
    intro: `<p class="text-base-content/60 text-sm">${escapeHtml(opts.source.label)}</p>`,
    id: {
      table: 'shapes',
      keyField: 'shape_id',
      suggested: firstFreeId('shape', opts.existing.keys()),
      taken: async (id) =>
        opts.existing.has(id) ? t('shapes.idTaken', { id }) : null,
    },
    fields: [],
    validate: () => null,
    onCreate: async (v) => {
      // buildRows throws on a source the shape cannot be built from; the form
      // catches it and shows the message inline.
      const newRows = await opts.source.buildRows(v.shape_id);
      await opts.commit(v.shape_id, newRows);
    },
  });

  return values?.shape_id ?? null;
}

/**
 * Show the shared simplify tolerance slider and return the chosen level index,
 * or null if the user cancelled.
 *
 * No live map preview by design; the headline states the guarantee for the
 * current stop and `describe` supplies the point counts and the measured
 * deviation, which is enough to choose between them.
 */
async function pickSimplifyLevel(
  title: string,
  introHtml: string,
  describe: (index: number) => string
): Promise<number | null> {
  // Starts at the Check slider's tolerance.
  const startIndex = shapeToleranceLevel();
  let levelIndex = startIndex;
  let confirmed = false;

  await showModal({
    title,
    body: `
      <div class="space-y-4">
        ${introHtml}
        <fieldset class="fieldset">
          <input id="simplify-level" class="range range-primary w-full" type="range" min="0" max="${SIMPLIFY_LEVELS.length - 1}" step="1" value="${startIndex}" />
          <div class="flex justify-between text-xs text-base-content/60 px-1">
            ${SIMPLIFY_LEVELS.map((toleranceMetres) => `<span>${escapeHtml(formatDistance(toleranceMetres, getUnits()))}</span>`).join('')}
          </div>
        </fieldset>
        <p id="simplify-headline" class="text-sm font-medium">${escapeHtml(toleranceSentence(SIMPLIFY_LEVELS[startIndex]))}</p>
        <p id="simplify-result" class="text-sm whitespace-pre-line text-base-content/70">${escapeHtml(describe(startIndex))}</p>
      </div>
    `,
    escapeAction: 1,
    enterAction: 0,
    onMount: () => {
      const slider = document.getElementById(
        'simplify-level'
      ) as HTMLInputElement | null;
      const headline = document.getElementById('simplify-headline');
      const result = document.getElementById('simplify-result');
      slider?.addEventListener('input', () => {
        levelIndex = Number(slider.value);
        if (headline) {
          headline.textContent = toleranceSentence(SIMPLIFY_LEVELS[levelIndex]);
        }
        if (result) {
          result.textContent = describe(levelIndex);
        }
      });
    },
    actions: [
      {
        label: t('shapes.simplify'),
        className: 'btn-primary',
        onClick: () => {
          confirmed = true;
        },
      },
      { label: t('common.cancel'), onClick: () => {} },
    ],
  });

  return confirmed ? levelIndex : null;
}

function renderTimetableChip(usage: TimetableUsage): string {
  const route_id = String(usage.route.route_id ?? '');
  const routeLabel = renderOptionLabel(
    getRouteDisplay(usage.route as Record<string, string>)
  );
  const directionLabel = usage.direction_id
    ? t('shapes.direction', { id: usage.direction_id })
    : '';
  const label = [routeLabel, usage.service_id, directionLabel]
    .filter(Boolean)
    .join(' - ');
  return renderEntityChip({
    action: 'timetable',
    id: route_id,
    label,
    color: routeColor(route_id, usage.route.route_color as string | undefined),
    data: {
      'route-id': route_id,
      'service-id': usage.service_id,
      'direction-id': usage.direction_id,
    },
  });
}

/** "Origin to Destination" for one shape, or a muted placeholder. */
function renderEndpoints(detail: ShapeRowDetail): string {
  if (!detail.origin || !detail.destination) {
    return `<span class="text-base-content/40">${t('shapes.unknown')}</span>`;
  }
  return t('shapes.endpoints', {
    origin: escapeHtml(detail.origin),
    destination: escapeHtml(detail.destination),
  });
}

/** Ids of the shapes only the reference has, sorted. */
function removedIds(view: ShapesView): string[] {
  return [...view.diff]
    .filter(([id, e]) => e.kind === 'removed' && !view.shapes.has(id))
    .map(([id]) => id)
    .sort((a, b) => a.localeCompare(b));
}

function rowDiffDot(entry: DiffEntry | undefined): string {
  return entry ? diffDot(entry.kind, entry.formatting) : '';
}

/** A shape only the reference has: struck, read-only, opening its removed page. */
function renderRemovedRow(shapeId: string, entry: DiffEntry): string {
  const href = pageStateHref({
    type: 'removed',
    table: 'shapes',
    key: shapeId,
  });
  return `
    <tr data-shape-row="${escapeHtml(shapeId)}" data-diff-removed>
      <td class="font-mono text-sm break-all"><div class="flex items-center gap-1"><a class="link link-hover line-through opacity-60" href="${escapeHtml(href)}" data-action="open-removed" data-shape-id="${escapeHtml(shapeId)}">${escapeHtml(shapeId)}</a><span class="contents" data-shape-diff>${rowDiffDot(entry)}</span></div></td>
      <td class="line-through opacity-60">${formatNumber(entry.rows?.removed ?? 0)}</td>
      <td class="opacity-60">-</td>
      <td></td>
      <td></td>
      <td></td>
    </tr>`;
}

/** A row with its runs and timetables cells waiting on `fillRowDetails`. */
function renderRow(
  shapeId: string,
  usage: ShapeUsage,
  entry: DiffEntry | undefined
): string {
  const pending =
    '<span class="loading loading-spinner loading-xs opacity-50"></span>';
  return `
    <tr data-shape-row="${escapeHtml(shapeId)}">
      <td class="font-mono text-sm break-all"><div class="flex items-center gap-1"><a class="link link-hover" href="${escapeHtml(pageStateHref({ type: 'shape', shape_id: shapeId }))}" data-action="open" data-shape-id="${escapeHtml(shapeId)}">${escapeHtml(shapeId)}</a><span class="contents" data-shape-diff>${rowDiffDot(entry)}</span></div></td>
      <td>${formatNumber(usage.pointCount)}</td>
      <td>${formatNumber(usage.tripCount)}</td>
      <td class="text-sm" data-runs>${usage.tripCount > 0 ? pending : renderEndpoints({ timetables: [] })}</td>
      <td>
        <div class="max-w-xs flex flex-wrap gap-x-2 gap-y-1" data-timetables>${usage.tripCount > 0 ? pending : ''}</div>
      </td>
      <td>
        <div class="flex gap-1">
          <button class="btn btn-xs btn-ghost" data-action="replace" data-shape-id="${escapeHtml(shapeId)}" title="${t('shapes.replaceTip')}">${renderUploadIcon()}</button>
          <button class="btn btn-xs btn-ghost" data-action="geojson-io" data-shape-id="${escapeHtml(shapeId)}" title="${t('shapes.editGeojsonIo')}">${renderRouteWaypointsIcon()}</button>
          <button class="btn btn-xs btn-ghost" data-action="simplify" data-shape-id="${escapeHtml(shapeId)}" title="${t('shapes.simplifyShape')}">${renderSimplifyIcon()}</button>
          <button class="btn btn-xs btn-ghost text-error" data-action="delete" data-shape-id="${escapeHtml(shapeId)}" title="${t('shapes.deleteShape')}">${renderTrashIcon()}</button>
        </div>
      </td>
    </tr>`;
}

/** The panel with an empty table body for the lazy rows. */
function renderBody(view: ShapesView, needle: string): string {
  const uploadBtn = `<button class="btn btn-sm btn-primary" data-action="new">${renderUploadIcon()} ${t('shapes.upload')}</button>`;
  const helpText = `
    <p class="text-base-content/60 text-sm mb-4">
      ${t('shapes.help')}
    </p>
  `;

  if (view.ids.length === 0) {
    return `
      ${helpText}
      <p class="text-base-content/60 text-sm mb-4">${t('shapes.none')}</p>
      ${uploadBtn}
    `;
  }

  // The upload button sits below the scroll container so it stays reachable
  // with hundreds of shapes.
  const simplifyAllBtn = `<button class="btn btn-sm" data-action="simplify-all">${renderSimplifyIcon()} ${t('shapes.simplifyAll')}</button>`;

  return `
    ${helpText}
    <input type="search" class="input input-sm w-64 mb-2" data-shapes-search
      placeholder="${escapeHtml(t('shapes.search'))}" value="${escapeHtml(needle)}" />
    ${renderScrollableTable(
      [
        t('shapes.colId'),
        t('shapes.colPoints'),
        t('shapes.colTrips'),
        t('shapes.colRuns'),
        t('shapes.colTimetables'),
        t('shapes.colActions'),
      ],
      ''
    )}
    <div class="mt-4 flex gap-2">
      ${uploadBtn}
      ${simplifyAllBtn}
    </div>
  `;
}

/** One shape's rows, in shape_pt_sequence order. */
export async function readShapeRows(
  feed: EditorFeed,
  shapeId: string
): Promise<Shapes[]> {
  const rows = (await feed.read('shapeRows', shapeId)) as unknown as Shapes[];
  return rows.sort(
    (a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence)
  );
}

/**
 * Swap every row of `shapeId` for `newRows`, as one undo step.
 *
 * One batch with the deletes ordered first: the renumbered points reuse
 * the old composite keys, so no step may hold two rows on one key.
 */
export async function replaceShapeRows(
  feed: EditorFeed,
  shapeId: string,
  newRows: Shapes[],
  label: string
): Promise<void> {
  const toDelete = await readShapeRows(feed, shapeId);
  await feed.apply(
    [
      ...toDelete.map((r) => deleteOp('shapes', r)),
      ...newRows.map((r) => insertOp('shapes', r)),
    ],
    label
  );
  console.log(
    `[ShapesManager] Replaced shape ${shapeId}: ${toDelete.length} -> ${newRows.length} points`
  );
}

/**
 * Confirm, then delete a shape's points and clear shape_id on the trips using
 * it, as one patch. The confirm states the point and trip counts.
 *
 * @returns true once deleted, false on cancel.
 */
export async function deleteShape(
  feed: EditorFeed,
  shapeId: string
): Promise<boolean> {
  const [points, trips] = await Promise.all([
    readShapeRows(feed, shapeId),
    feed.where('trips', [{ col: 'shape_id', eq: shapeId }]),
  ]);
  const id = `<strong class="font-mono">${escapeHtml(shapeId)}</strong>`;
  const pointCount = t('shapes.points', { count: points.length });
  let confirmed = false;
  await showModal({
    title: t('shapes.deleteShape'),
    body: `<p>${
      trips.length === 0
        ? t('shapes.deleteBody', { id, points: pointCount })
        : fillHtml(
            tHtml('shapes.deleteBodyTrips', {
              points: pointCount,
              count: trips.length,
            }),
            { id }
          )
    }</p>`,
    enterAction: 0,
    escapeAction: 1,
    actions: [
      {
        label: t('common.delete'),
        className: 'btn-error',
        onClick: () => {
          confirmed = true;
        },
      },
      { label: t('common.cancel'), onClick: () => {} },
    ],
  });
  if (!confirmed) {
    return false;
  }

  await feed.apply(
    [
      ...trips.map((trip) => updateOp('trips', trip, { shape_id: '' })),
      ...points.map((r) => deleteOp('shapes', r)),
    ],
    trips.length === 0
      ? t('shapes.labelDelete', { id: shapeId })
      : t('shapes.labelDeleteTrips', {
          id: shapeId,
          trips: t('count.trips', { count: trips.length }),
        })
  );
  console.log(
    `[ShapesManager] Deleted shape ${shapeId} (${points.length} points), cleared shape_id on ${trips.length} trips`
  );
  return true;
}

/**
 * Pick a GPX file, confirm, then swap every point of `shapeId` for the
 * track's points as one patch. The confirm states the point counts and how
 * many trips use the shape.
 *
 * @returns true once replaced, false on cancel or an unreadable file.
 */
export async function replaceShapeFromGpx(
  feed: EditorFeed,
  shapeId: string
): Promise<boolean> {
  const file = await pickFile('.gpx');
  if (!file) {
    return false;
  }
  let newRows: Shapes[];
  try {
    newRows = await parseGPX(file, shapeId);
  } catch (e) {
    console.warn(`[ShapesManager] GPX ${file.name} unreadable:`, e);
    await showSourceError(t('shapes.errorGpx'), e);
    return false;
  }

  const [points, trips] = await Promise.all([
    readShapeRows(feed, shapeId),
    feed.where('trips', [{ col: 'shape_id', eq: shapeId }]),
  ]);
  const params = {
    id: `<strong class="font-mono">${escapeHtml(shapeId)}</strong>`,
    from: t('shapes.points', { count: points.length }),
    to: t('shapes.points', { count: newRows.length }),
    name: `<span class="font-mono">${escapeHtml(file.name)}</span>`,
  };
  let confirmed = false;
  await showModal({
    title: t('shapes.replaceGpx'),
    body: `<p>${
      trips.length === 0
        ? t('shapes.replaceGpxBody', params)
        : t('shapes.replaceGpxBodyTrips', { ...params, count: trips.length })
    }</p>`,
    escapeAction: 1,
    actions: [
      {
        label: t('shapes.replace'),
        className: 'btn-primary',
        onClick: () => {
          confirmed = true;
        },
      },
      { label: t('common.cancel'), onClick: () => {} },
    ],
  });
  if (!confirmed) {
    return false;
  }

  await replaceShapeRows(
    feed,
    shapeId,
    newRows,
    t('shapes.labelReplace', { id: shapeId, count: newRows.length })
  );
  return true;
}

export class ShapesManager {
  constructor(private readonly feed: EditorFeed) {}

  /**
   * Point and trip counts of every shape. Recomputed on every panel refresh,
   * so a new/replace/delete updates every column without reopening the modal.
   */
  private async getShapes(): Promise<Map<string, ShapeUsage>> {
    const map = new Map<string, ShapeUsage>();
    for (const [shapeId, usage] of Object.entries(
      await this.feed.shapeSummary()
    )) {
      map.set(shapeId, { pointCount: usage.points, tripCount: usage.trips });
    }
    return map;
  }

  /** Timetables and endpoints of the shapes on screen. */
  private async getRowDetails(
    ids: string[]
  ): Promise<Map<string, ShapeRowDetail>> {
    const map = new Map<string, ShapeRowDetail>();
    for (const [shapeId, detail] of Object.entries(
      await this.feed.shapeDetails(ids)
    )) {
      const first = detail.origin
        ? this.feed.byKey('stops', detail.origin)
        : null;
      const last = detail.destination
        ? this.feed.byKey('stops', detail.destination)
        : null;
      if (detail.timetables.length > 0 && (!first || !last)) {
        console.warn(
          `[ShapesManager] shape ${shapeId}: no origin and destination stop to name it by`
        );
      }
      map.set(shapeId, {
        timetables: detail.timetables.map(
          ([route_id, service_id, direction_id]) => ({
            route: this.feed.byKey('routes', route_id) ?? { route_id },
            service_id,
            direction_id,
          })
        ),
        ...(first &&
          last && {
            origin: renderOptionLabel(getStopDisplay(first)),
            destination: renderOptionLabel(getStopDisplay(last)),
          }),
      });
    }
    return map;
  }

  /** Fill the runs and timetables cells of the rows `ids` names. */
  private async fillRowDetails(
    panel: HTMLElement,
    ids: string[]
  ): Promise<void> {
    const used = ids.filter((id) =>
      panel.querySelector(
        `[data-shape-row="${CSS.escape(id)}"] [data-timetables] .loading`
      )
    );
    if (used.length === 0) {
      return;
    }
    const t0 = performance.now();
    const details = await this.getRowDetails(used);
    if (!panel.isConnected) {
      console.log('[ShapesManager] closed before row details landed, dropped');
      return;
    }
    for (const [shapeId, detail] of details) {
      const row = panel.querySelector(
        `[data-shape-row="${CSS.escape(shapeId)}"]`
      );
      const runs = row?.querySelector<HTMLElement>('[data-runs]');
      const chips = row?.querySelector<HTMLElement>('[data-timetables]');
      if (runs) {
        runs.innerHTML = renderEndpoints(detail);
      }
      if (chips) {
        chips.innerHTML = detail.timetables.map(renderTimetableChip).join('');
      }
    }
    console.log(
      `[ShapesManager] row details for ${used.length} shapes in ${Math.round(performance.now() - t0)}ms`
    );
  }

  async open(): Promise<void> {
    let view: ShapesView = { shapes: new Map(), ids: [], diff: new Map() };
    let refreshes = 0;
    let unsubscribe = (): void => {};
    let list: LazyList<string> | null = null;
    let needle = '';

    await showModal({
      title: t('shapes.title'),
      body: `<div id="shapes-panel">${renderModalLoading()}</div>`,
      escapeAction: 0,
      boxClassName: 'max-w-7xl w-11/12',
      actions: [{ label: t('common.close'), onClick: () => {} }],
      onMount: (close) => {
        const panel = document.getElementById('shapes-panel');
        if (!panel) {
          return;
        }

        /** Draw the panel and mount its lazy rows. */
        const renderPanel = (): void => {
          list?.destroy();
          list = null;
          panel.innerHTML = renderBody(view, needle);
          const tbody = panel.querySelector<HTMLElement>('tbody');
          if (!tbody) {
            return;
          }
          list = mountLazyList<string>(tbody, {
            name: 'shapes',
            items: view.ids,
            pageSize: CONFIG.MODAL_LIST_ROWS,
            renderPage: (slice) =>
              slice
                .map((id) => {
                  const usage = view.shapes.get(id);
                  const entry = view.diff.get(id);
                  if (usage) {
                    return renderRow(id, usage, entry);
                  }
                  return entry?.kind === 'removed'
                    ? renderRemovedRow(id, entry)
                    : '';
                })
                .join(''),
            afterAppend: (_nodes, slice) => this.fillRowDetails(panel, slice),
            match: (id, value) => id.toLowerCase().includes(value),
          });
          list.setNeedle(needle);
          const input = panel.querySelector<HTMLInputElement>(
            '[data-shapes-search]'
          );
          if (input) {
            bindListSearch(input, (value) => {
              needle = value;
              list?.setNeedle(value);
            });
          }
        };

        const refreshPanel = async () => {
          const t0 = performance.now();
          const at = ++refreshes;
          const [shapes, diff] = await Promise.all([
            this.getShapes(),
            diffEntries('shapes'),
          ]);
          if (!panel.isConnected) {
            console.log('[ShapesManager] closed before shapes landed, dropped');
            return;
          }
          if (at !== refreshes) {
            return;
          }
          const hadShapes = view.ids.length > 0;
          const removedBefore = removedIds(view).join('\n');
          view = { shapes, ids: [], diff: diff ?? new Map() };
          // Removed shapes follow the live ones, as in the editable tables.
          view.ids = [
            ...[...shapes.keys()].sort((a, b) => a.localeCompare(b)),
            ...removedIds(view),
          ];
          // Rows kept on screen keep their HTML, so their dots are redrawn.
          for (const slot of panel.querySelectorAll<HTMLElement>(
            '[data-shape-row] [data-shape-diff]'
          )) {
            const id =
              slot.closest<HTMLElement>('[data-shape-row]')?.dataset.shapeRow;
            slot.innerHTML = rowDiffDot(id ? view.diff.get(id) : undefined);
          }
          // A refresh after an edit keeps the rows on screen and the scroll,
          // unless a row turned between live and removed.
          if (
            list &&
            hadShapes &&
            view.ids.length > 0 &&
            removedIds(view).join('\n') === removedBefore
          ) {
            list.setItems(view.ids, { keep: true });
          } else {
            renderPanel();
          }
          console.log(
            `[ShapesManager] panel: ${view.ids.length} shapes in ${Math.round(performance.now() - t0)}ms`
          );
        };

        const onError = (error: unknown) => {
          console.error('[ShapesManager] panel load failed:', error);
          notify.error(error instanceof Error ? error.message : String(error));
        };

        panel.addEventListener('click', (e: Event) => {
          const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(
            '[data-action]'
          );
          if (!btn) {
            return;
          }

          const action = btn.dataset.action;
          const shapeId = btn.dataset.shapeId ?? '';

          if (action === 'delete' && shapeId) {
            void deleteShape(this.feed, shapeId).then(refreshPanel);
          } else if (action === 'replace' && shapeId) {
            void this.replaceShape(shapeId).then(refreshPanel);
          } else if (action === 'geojson-io' && shapeId) {
            void this.editShapeGeojson(shapeId).then(refreshPanel);
          } else if (action === 'simplify' && shapeId) {
            void this.simplifyShape(shapeId).then(refreshPanel);
          } else if (action === 'simplify-all') {
            openCheck(CLEANUP_KEYS.simplifyShapes);
          } else if (action === 'new') {
            void this.newShape(view.shapes).then(refreshPanel);
          } else if (action === 'open' && shapeId) {
            // The page state carries no modal, so the router closes this one.
            e.preventDefault();
            void navigateToShape(shapeId);
          } else if (action === 'open-removed' && shapeId) {
            e.preventDefault();
            // Navigating by state keeps the feed params, `diff=1` with them.
            void getPageStateManager().navigateTo({
              type: 'removed',
              table: 'shapes',
              key: shapeId,
            });
          } else if (action === 'timetable') {
            // Navigating behind an open modal would leave the timetable
            // hidden, so the modal goes first.
            close();
            void openTimetable(
              btn.dataset.routeId ?? '',
              btn.dataset.serviceId ?? '',
              btn.dataset.directionId || undefined
            );
          }
        });

        // Diff mode turning on or off, or its summary moving after an edit.
        unsubscribe = onPageDiffChanged(() => {
          refreshPanel().catch(onError);
        });

        refreshPanel().catch(onError);
      },
    });
    unsubscribe();
  }

  private async replaceShape(shapeId: string): Promise<void> {
    const source = await pickShapeSource();
    if (!source) {
      return;
    }

    // No naming modal: the id is fixed, and buildRows numbers the points onto
    // it 1..n, so the replacement is a drop-in for the existing rows.
    let newRows: Shapes[];
    try {
      newRows = await source.buildRows(shapeId);
    } catch (e) {
      await showSourceError(sourceErrorTitle(source.kind), e);
      return;
    }

    await replaceShapeRows(
      this.feed,
      shapeId,
      newRows,
      t('shapes.labelReplace', { id: shapeId, count: newRows.length })
    );
  }

  /**
   * Hand one shape to geojson.io as a LineString and take the edit back.
   *
   * The geojson.io link is built before the modal renders so the anchor is a
   * real user-initiated click: awaiting and then calling `window.open` would
   * trip the popup blocker.
   */
  private async editShapeGeojson(shapeId: string): Promise<void> {
    const rows = await readShapeRows(this.feed, shapeId);
    if (rows.length === 0) {
      await showModal({
        title: t('shapes.editGeojsonIo'),
        body: `<p>${t('shapes.noPoints', { id: `<strong class="font-mono">${escapeHtml(shapeId)}</strong>` })}</p>`,
        escapeAction: 0,
        actions: [{ label: t('shapes.ok'), onClick: () => {} }],
      });
      return;
    }

    const feature = shapeRowsToFeature(shapeId, rows);
    const editUrl = await encodeGeojsonIoUrl({
      type: 'FeatureCollection',
      features: [feature],
    });
    const instanceId = `shape-${shapeId}`;

    await showModal({
      title: t('shapes.editTitle', { id: escapeHtml(shapeId) }),
      body: renderGeojsonExchangeBlock({
        instanceId,
        featureJson: JSON.stringify(feature, null, 2),
        editUrl,
        title: t('shapes.geometry'),
        saveLabel: t('shapes.saveGeometry'),
        modalPrimary: true,
      }),
      escapeAction: 0,
      actions: [{ label: t('common.close'), onClick: () => {} }],
      onMount: (close) => {
        attachGeojsonExchangeHandlers(document, {
          instanceId,
          logPrefix: `[ShapesManager] shape ${shapeId}`,
          pick: (collection) => pickFeatureById(collection, shapeId),
          prepare: (f) => ({ ...f, id: shapeId }),
          onApply: async (edited) => {
            const points = shapeFeatureToPoints(edited);
            await replaceShapeRows(
              this.feed,
              shapeId,
              pointsToShapeRows(shapeId, points),
              t('shapes.labelEdit', {
                id: shapeId,
                from: rows.length,
                to: points.length,
              })
            );
            notify.success(t('shapes.updated', { id: shapeId }));
            close();
          },
        });
      },
    });
  }

  /**
   * Simplify one shape: pick a tolerance, then replace the shape's points with
   * the Douglas-Peucker survivors.
   *
   * The slider has no live map preview by design; the point count that each
   * setting would leave behind is enough to choose between them. Applying is
   * the same delete-old + insert-new dance as `replaceShape()`, but recorded as
   * one mixed batch (deletes first) so a single undo restores the shape.
   */
  private async simplifyShape(shapeId: string): Promise<void> {
    const rows = await readShapeRows(this.feed, shapeId);

    if (rows.length <= 2) {
      await showModal({
        title: t('shapes.simplifyShape'),
        body: `<p>${t('shapes.tooFew', {
          id: `<strong class="font-mono">${escapeHtml(shapeId)}</strong>`,
          points: t('shapes.points', { count: rows.length }),
        })}</p>`,
        escapeAction: 0,
        actions: [{ label: t('shapes.ok'), onClick: () => {} }],
      });
      return;
    }

    // One run per level up front, so moving the slider only swaps the readout.
    const previews = SIMPLIFY_LEVELS.map((toleranceMetres) =>
      simplifyShapeRows(rows, toleranceMetres)
    );

    const describe = (index: number) => {
      const { rows: keptRows, deviation } = previews[index];
      const removed = rows.length - keptRows.length;
      return [
        t('shapes.keeps', {
          kept: keptRows.length,
          total: rows.length,
          removed,
        }),
        t('shapes.deviation', {
          max: formatDistance(deviation.max, getUnits()),
          mean: formatDistance(deviation.mean, getUnits()),
        }),
      ].join('\n');
    };

    const levelIndex = await pickSimplifyLevel(
      t('shapes.simplifyShape'),
      `<p class="text-base-content/60 text-sm">
         ${t('shapes.hasPoints', { id: `<span class="font-mono">${escapeHtml(shapeId)}</span>`, count: rows.length })}
       </p>`,
      describe
    );
    if (levelIndex === null) {
      return;
    }

    const newRows = previews[levelIndex].rows;
    if (newRows.length === rows.length) {
      console.log(
        `[ShapesManager] Simplify left shape ${shapeId} unchanged (${rows.length} points)`
      );
      notify.info(t('shapes.simplifyUnchanged', { id: shapeId }));
      return;
    }

    await this.feed.apply(
      [
        ...rows.map((r) => deleteOp('shapes', r)),
        ...newRows.map((r) => insertOp('shapes', r)),
      ],
      t('shapes.labelSimplify', {
        id: shapeId,
        from: rows.length,
        to: newRows.length,
      })
    );
    console.log(
      `[ShapesManager] Simplified shape ${shapeId} from ${rows.length} to ${newRows.length} points at ${SIMPLIFY_LEVELS[levelIndex]}m`
    );
  }

  private async newShape(
    existingShapes: Map<string, ShapeUsage>
  ): Promise<void> {
    const source = await pickShapeSource();
    if (!source) {
      return;
    }

    await promptNewShapeId({
      title: NEW_SHAPE_TITLES[source.kind],
      source,
      existing: existingShapes,
      commit: async (shapeId, newRows) => {
        await this.feed.apply(
          newRows.map((r) => insertOp('shapes', r)),
          t('shapes.labelNew', { id: shapeId, count: newRows.length })
        );
        console.log(
          `[ShapesManager] Inserted new shape ${shapeId} (${newRows.length} points)`
        );
      },
    });
  }

  /**
   * The timetable's "Upload shape" button: pick a GPX file or a GTFS feed,
   * name a new shape, and assign it to one trip in the same step.
   *
   * Mirrors `newShape()` but also points the trip's `shape_id` at the result,
   * so the shape insert and the trip update go in one patch - one click,
   * one undo step.
   *
   * @returns the new shape_id, or null if the user cancelled at any point.
   */
  async uploadShapeForTrip(
    tripId: string,
    currentShapeId: string
  ): Promise<string | null> {
    const source = await pickShapeSource();
    if (!source) {
      return null;
    }

    const existing = await this.getShapes();
    const currentUsage = currentShapeId
      ? existing.get(currentShapeId)
      : undefined;

    if (currentUsage) {
      const target = await pickShapeUploadTarget(
        currentShapeId,
        currentUsage.tripCount
      );
      if (!target) {
        return null;
      }
      if (target === 'replace') {
        let newRows: Shapes[];
        try {
          newRows = await source.buildRows(currentShapeId);
        } catch (e) {
          await showSourceError(sourceErrorTitle(source.kind), e);
          return null;
        }
        // The id is unchanged, so no trips update: the delete-then-insert of
        // the points is the whole edit, and one undo takes it back.
        await replaceShapeRows(
          this.feed,
          currentShapeId,
          newRows,
          t('shapes.labelReplace', {
            id: currentShapeId,
            count: newRows.length,
          })
        );
        return currentShapeId;
      }
    }

    return promptNewShapeId({
      title: t('shapes.uploadForTrip'),
      source,
      existing,
      commit: async (shapeId, newRows) => {
        const [tripRow] = await this.feed.byKeys('trips', [tripId]);
        if (!tripRow) {
          console.warn(
            `[ShapesManager] trip ${tripId} not found; inserted shape ${shapeId} without assigning it`
          );
        }
        await this.feed.apply(
          [
            ...newRows.map((r) => insertOp('shapes', r)),
            tripRow ? updateOp('trips', tripRow, { shape_id: shapeId }) : null,
          ],
          t('shapes.labelUpload', {
            id: shapeId,
            trip: tripId,
            count: newRows.length,
          })
        );
        console.log(
          `[ShapesManager] Inserted shape ${shapeId} (${newRows.length} points) and assigned it to trip ${tripId}`
        );
      },
    });
  }
}
