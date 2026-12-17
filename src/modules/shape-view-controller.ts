/**
 * Browse page for one shape: the shapes.txt points sharing a shape_id.
 */

import { gtfsName } from 'gtfs-zone-web-common/gtfs/field';
import { GTFS_TABLES } from '../types/gtfs';
import type { Shapes } from '../types/gtfs-entities';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import {
  renderTrashIcon,
  renderUploadIcon,
} from 'gtfs-zone-web-common/ui/modal-utils';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import type { EditorFeed } from '../feed/editor-feed';
import type { ShapeSequence } from '../feed/feed-worker-api';
import type { Stops } from '../types/gtfs-entities';
import { routeColor } from 'gtfs-zone-web-common/gtfs/route-colors';
import {
  bindMoreButtons,
  renderMoreItems,
} from 'gtfs-zone-web-common/ui/more-list';
import { getRouteDisplay } from '../utils/entity-display';
import { buildBrouterUrl } from '../utils/brouter';
import { pageStateHref } from './page-state-manager';
import { timetableModalState } from '../types/page-state';
import { rowTitleIssueMarker } from './feed-issues';
import {
  attachGeojsonExchangeHandlers,
  pickFeatureById,
  renderGeojsonExchangeBlock,
} from './geojson-exchange';
import {
  deleteShape,
  pointsToShapeRows,
  readShapeRows,
  replaceShapeFromGpx,
  replaceShapeRows,
} from './shapes-manager';
import {
  navigateToHome,
  navigateToRoute,
  openTimetable,
} from './navigation-actions';
import { encodeGeojsonIoUrl } from '../utils/geojson-io';
import {
  shapeFeatureToPoints,
  shapeRowsToFeature,
} from '../utils/shape-geojson';
import { simplifyShapeRows } from '../utils/shape-simplify';
import { formatDistance, formatLength, getUnits } from '../utils/units';
import { getShapeTolerance } from '../utils/shape-tolerance';
import { t, tHtml } from '../i18n/messages';
import { diffEntries, entityDiff, loadDiff, pageDiffOn } from './page-diff';
import { renderRemovedEntity } from './removed-entity-view';
import { diffBadge, diffOldValueHtml } from '../utils/diff-field';
import { shapeDiffStats, shapeLength } from '../utils/shape-diff';
import type { DiffGroupEntity } from '../feed/feed-diff';

const SHAPE_PAGE = 'shape-page';
const DELETE_BTN = 'shape-delete-btn';
const GPX_BTN = 'shape-gpx-btn';
/** Trip ids shown per sequence before "... and N more". */
const TRIPS_SHOWN = 8;

/** The shape's diff entity, loaded; null when it is unchanged or diff is off. */
async function shapeDiff(shape_id: string): Promise<DiffGroupEntity | null> {
  if (!pageDiffOn()) {
    return null;
  }
  await loadDiff('shapes', [shape_id]);
  const entity = entityDiff('shapes', shape_id);
  return entity && 'pairs' in entity ? entity : null;
}

/** Rows added, removed and changed, each in its state's colour. */
function rowCountsHtml(entity: DiffGroupEntity): string {
  const { added, removed, changed, formatting } = entity.rows;
  const parts = [
    `<span class="text-success">${escapeHtml(t('diff.shapeRowsAdded', { count: formatNumber(added) }))}</span>`,
    `<span class="text-error">${escapeHtml(t('diff.shapeRowsRemoved', { count: formatNumber(removed) }))}</span>`,
    `<span class="text-warning">${escapeHtml(t('diff.shapeRowsChanged', { count: formatNumber(changed) }))}</span>`,
  ];
  if (formatting > 0) {
    parts.push(
      `<span class="opacity-70">${escapeHtml(t('diff.shapeRowsFormatting', { count: formatNumber(formatting) }))}</span>`
    );
  }
  return `<span class="inline-flex flex-wrap gap-x-2" data-diff-rows>${parts.join('')}</span>`;
}

export interface ShapeViewDependencies {
  feed: EditorFeed;
}

/** Scopes the exchange block's selectors to this shape. */
function exchangeId(shape_id: string): string {
  return `shape-page-${shape_id}`;
}

/** How many points carry shape_dist_traveled, as a sentence. */
function distTraveledLabel(rows: Shapes[]): string {
  const filled = rows.filter(
    (r) => String(r.shape_dist_traveled ?? '').trim() !== ''
  ).length;
  if (filled === 0) {
    return t('view.shapeDistNone');
  }
  return filled === rows.length
    ? t('view.shapeDistAll')
    : t('view.shapeDistSome', {
        count: formatNumber(filled),
        total: formatNumber(rows.length),
      });
}

/** Distinct non-empty values, in first-seen order. */
function distinct(values: string[]): string[] {
  return [...new Set(values.filter((v) => v !== ''))];
}

/** A link handled in place by `addEventListeners`, its href for new tabs. */
function navLink(
  href: string,
  label: string,
  data: Record<string, string>,
  cls = 'link link-hover'
): string {
  const attrs = Object.entries(data)
    .map(([k, v]) => ` data-${k}="${escapeHtml(v)}"`)
    .join('');
  return `<a class="${cls}" href="${escapeHtml(href)}" data-nav${attrs}>${label}</a>`;
}

/** One stop sequence: its routes, directions, headsigns, trips and BRouter link. */
function renderSequence(
  feed: EditorFeed,
  shape_id: string,
  sequence: ShapeSequence
): string {
  const routeIds = distinct(sequence.trips.map((trip) => trip.route_id));
  const routes = routeIds.map((route_id) => {
    const route = feed.byKey('routes', route_id);
    const display = getRouteDisplay(
      (route ?? { route_id }) as Record<string, string>
    );
    const dot = `<span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background-color: ${routeColor(route_id, route?.route_color)}"></span>`;
    return `<span class="inline-flex items-center gap-1">${dot}${navLink(
      pageStateHref({ type: 'route', route_id }),
      escapeHtml(display.primary),
      { route: route_id },
      'link link-hover font-medium'
    )}</span>`;
  });
  const directions = distinct(
    sequence.trips.map((trip) => trip.direction_id)
  ).map((id) => escapeHtml(t('shapes.direction', { id })));
  const headsigns = distinct(
    sequence.trips.map((trip) => trip.trip_headsign)
  ).map(escapeHtml);

  const stops = sequence.stop_ids
    .map((stop_id) => feed.byKey('stops', stop_id))
    .filter((stop) => stop !== null) as unknown as Stops[];
  const route = routeIds.length > 0 ? feed.byKey('routes', routeIds[0]) : null;
  const brouterUrl = buildBrouterUrl(stops, route?.route_type ?? '');
  const brouter = brouterUrl
    ? `<a href="${escapeHtml(brouterUrl)}" target="_blank" rel="noopener" class="btn btn-xs btn-outline" title="${escapeHtml(t('view.shapeBrouterText', { count: stops.length }))}">${t('view.shapeBrouter')}</a>`
    : `<button type="button" class="btn btn-xs btn-outline" disabled title="${escapeHtml(t('view.shapeBrouterDisabled'))}">${t('view.shapeBrouter')}</button>`;

  const trips = sequence.trips.map((trip) => {
    const label = escapeHtml(trip.trip_id);
    if (trip.route_id === '' || trip.service_id === '') {
      return `<li>${label}</li>`;
    }
    const href = pageStateHref({
      type: 'shape',
      shape_id,
      modal: timetableModalState(
        trip.route_id,
        trip.service_id,
        trip.direction_id,
        trip.trip_id
      ),
    });
    return `<li>${navLink(href, label, {
      route: trip.route_id,
      service: trip.service_id,
      direction: trip.direction_id,
      trip: trip.trip_id,
    })}</li>`;
  });

  const stopCount =
    sequence.stop_ids.length === 0
      ? tHtml('view.shapeNoStopTimes')
      : tHtml('count.stops', { count: sequence.stop_ids.length });

  return `
    <div class="card bg-base-100 shadow-lg">
      <div class="card-body p-4 space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              ${routes.join('')}
              ${directions.length > 0 ? `<span class="text-sm opacity-70">${directions.join(', ')}</span>` : ''}
            </div>
            ${headsigns.length > 0 ? `<div class="text-sm">${headsigns.join(', ')}</div>` : ''}
          </div>
          ${brouter}
        </div>
        <div class="flex flex-wrap gap-1">
          <div class="badge badge-outline badge-sm">${stopCount}</div>
          <div class="badge badge-outline badge-sm">${escapeHtml(t('count.trips', { count: sequence.trips.length }))}</div>
        </div>
        <ul class="flex flex-wrap gap-x-3 gap-y-1 font-mono text-sm">
          ${renderMoreItems(trips, TRIPS_SHOWN)}
        </ul>
      </div>
    </div>
  `;
}

export class ShapeViewController {
  private dependencies: ShapeViewDependencies;

  constructor(dependencies: ShapeViewDependencies) {
    this.dependencies = dependencies;
  }

  async renderShapeView(shape_id: string): Promise<string> {
    console.log('[ShapeViewController] Rendering shape view for:', shape_id);

    const feed = this.dependencies.feed;
    const [rows, sequences] = await Promise.all([
      readShapeRows(feed, shape_id),
      feed.shapeSequences(shape_id),
    ]);
    const tripCount = sequences.reduce((n, seq) => n + seq.trips.length, 0);
    if (rows.length === 0) {
      const entry = (await diffEntries('shapes'))?.get(shape_id);
      if (entry?.kind === 'removed') {
        console.log(
          `[ShapeViewController] ${shape_id} is removed in the diff, showing its removed page`
        );
        return renderRemovedEntity('shapes', shape_id);
      }
      return `
        <div class="alert alert-error m-4">
          <span>${t('view.shapeNotFound')}</span>
        </div>
      `;
    }

    // An added shape shows its badge only: every row of it is new.
    const diff = await shapeDiff(shape_id);
    const changed = diff?.kind === 'changed' ? shapeDiffStats(diff) : null;
    const units = getUnits();
    const lengthText = formatLength(shapeLength(rows), units);
    const oldLengthText = changed
      ? formatLength(changed.referenceLength, units)
      : lengthText;

    const tolerance = getShapeTolerance();
    const dropped =
      rows.length - simplifyShapeRows(rows, tolerance).rows.length;
    const feature = shapeRowsToFeature(shape_id, rows);
    const editUrl = await encodeGeojsonIoUrl({
      type: 'FeatureCollection',
      features: [feature],
    });

    const stat = (label: string, value: string, mono = true): string =>
      `<dt class="opacity-60">${label}</dt><dd class="${mono ? 'font-mono' : ''}">${value}</dd>`;

    return `
      <div class="p-4 space-y-4 ${SHAPE_PAGE}" data-shape-id="${escapeHtml(shape_id)}" data-diff-slot>
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="flex items-center gap-1">
              <h2 class="text-lg font-semibold">${escapeHtml(shape_id)}</h2>
              ${rowTitleIssueMarker(GTFS_TABLES.SHAPES, shape_id).marker}
              ${diff ? diffBadge(diff) : ''}
            </div>
            <div class="badge badge-sm badge-outline mt-1">${t('view.shape')}</div>
          </div>
          <div class="flex gap-2">
            <button type="button" class="btn btn-sm btn-outline ${GPX_BTN}">
              ${renderUploadIcon()}
              ${t('shapes.replaceGpx')}
            </button>
            <button type="button" class="btn btn-sm btn-error btn-outline ${DELETE_BTN}"
              title="${escapeHtml(t('shapes.deleteShape'))}">
              ${renderTrashIcon()}
            </button>
          </div>
        </div>
        <div class="card bg-base-100 shadow-lg">
          <div class="card-body p-4">
            <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              ${stat(
                t('shapes.colPoints'),
                formatNumber(rows.length) +
                  (changed && changed.referencePoints !== changed.livePoints
                    ? diffOldValueHtml(formatNumber(changed.referencePoints))
                    : '')
              )}
              ${changed && diff ? stat(t('diff.shapeRows'), rowCountsHtml(diff), false) : ''}
              ${stat(
                t('view.shapeLength'),
                escapeHtml(lengthText) +
                  (oldLengthText !== lengthText
                    ? diffOldValueHtml(oldLengthText)
                    : '')
              )}
              ${stat(t('view.shapeTrips'), formatNumber(tripCount))}
              ${stat(gtfsName('shape_dist_traveled'), escapeHtml(distTraveledLabel(rows)), false)}
              ${stat(
                t('view.shapeSimplifyDrops'),
                escapeHtml(
                  t('view.shapeDropsAt', {
                    points: t('shapes.points', { count: dropped }),
                    distance: formatDistance(tolerance, getUnits()),
                  })
                ),
                false
              )}
            </dl>
          </div>
        </div>
        <div class="card bg-base-100 shadow-lg">
          <div class="card-body p-4">
            ${renderGeojsonExchangeBlock({
              instanceId: exchangeId(shape_id),
              featureJson: JSON.stringify(feature, null, 2),
              editUrl,
              title: t('shapes.geometry'),
              saveLabel: t('shapes.saveGeometry'),
            })}
          </div>
        </div>
        <div class="space-y-4">
          <h2 class="text-lg font-semibold">${t('view.shapeSequences')}</h2>
          ${
            sequences.length === 0
              ? `<p class="text-sm opacity-70">${t('view.shapeNoTrips')}</p>`
              : sequences
                  .map((seq) => renderSequence(feed, shape_id, seq))
                  .join('')
          }
        </div>
      </div>
    `;
  }

  addEventListeners(container: HTMLElement): void {
    const page = container.querySelector<HTMLElement>(`.${SHAPE_PAGE}`);
    if (!page) {
      return;
    }
    const shape_id = page.dataset.shapeId ?? '';
    const feed = this.dependencies.feed;

    attachGeojsonExchangeHandlers(page, {
      instanceId: exchangeId(shape_id),
      logPrefix: `[ShapeViewController] shape ${shape_id}`,
      pick: (collection) => pickFeatureById(collection, shape_id),
      prepare: (f) => ({ ...f, id: shape_id }),
      onApply: async (edited) => {
        const points = shapeFeatureToPoints(edited);
        const before = (await readShapeRows(feed, shape_id)).length;
        await replaceShapeRows(
          feed,
          shape_id,
          pointsToShapeRows(shape_id, points),
          t('shapes.labelEdit', {
            id: shape_id,
            from: before,
            to: points.length,
          })
        );
        notify.success(t('shapes.updated', { id: shape_id }));
      },
    });

    bindMoreButtons(page);
    page.addEventListener('click', (event) => {
      const mouse = event as MouseEvent;
      if (
        mouse.button !== 0 ||
        mouse.ctrlKey ||
        mouse.metaKey ||
        mouse.shiftKey
      ) {
        return;
      }
      const link = (event.target as Element).closest<HTMLElement>(
        'a[data-nav]'
      );
      if (!link || !page.contains(link)) {
        return;
      }
      event.preventDefault();
      const { route, service, direction, trip } = link.dataset;
      if (route === undefined) {
        return;
      }
      void (service === undefined
        ? navigateToRoute(route)
        : openTimetable(
            route,
            service,
            direction || undefined,
            trip || undefined
          ));
    });

    page
      .querySelector<HTMLButtonElement>(`.${GPX_BTN}`)
      ?.addEventListener('click', () => {
        void replaceShapeFromGpx(feed, shape_id).then((replaced) => {
          if (replaced) {
            notify.success(t('shapes.updated', { id: shape_id }));
          }
        });
      });

    page
      .querySelector<HTMLButtonElement>(`.${DELETE_BTN}`)
      ?.addEventListener('click', () => {
        void deleteShape(feed, shape_id).then(async (deleted) => {
          if (deleted) {
            await navigateToHome();
          }
        });
      });
  }
}
