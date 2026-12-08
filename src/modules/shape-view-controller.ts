/**
 * Browse page for one shape: the shapes.txt points sharing a shape_id.
 */

import { GTFS_TABLES } from '../types/gtfs';
import type { Shapes } from '../types/gtfs-entities';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { renderTrashIcon } from 'gtfs-zone-web-common/ui/modal-utils';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import { formatDistance as formatMetric } from 'gtfs-zone-web-common/i18n/fmt';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import { getLocale } from 'gtfs-zone-web-common/i18n/index';
import { metres } from 'gtfs-zone-web-common/gtfs/store/along-shape';
import type { EditorFeed } from '../feed/editor-feed';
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
  replaceShapeRows,
} from './shapes-manager';
import { navigateToHome } from './navigation-actions';
import { encodeGeojsonIoUrl } from '../utils/geojson-io';
import {
  shapeFeatureToPoints,
  shapeRowsToFeature,
} from '../utils/shape-geojson';
import { formatDistance, simplifyShapeRows } from '../utils/shape-simplify';
import { getShapeTolerance } from '../utils/shape-tolerance';
import { t } from '../i18n/messages';

const SHAPE_PAGE = 'shape-page';
const DELETE_BTN = 'shape-delete-btn';

export interface ShapeViewDependencies {
  feed: EditorFeed;
}

/** Scopes the exchange block's selectors to this shape. */
function exchangeId(shape_id: string): string {
  return `shape-page-${shape_id}`;
}

/** Miles in English, metres or kilometres elsewhere. */
function formatLength(lengthMetres: number): string {
  return getLocale() === 'en'
    ? formatNumber(lengthMetres / 1609.344, {
        style: 'unit',
        unit: 'mile',
        maximumFractionDigits: 1,
      })
    : formatMetric(lengthMetres);
}

/** Sum of the haversine distances between consecutive points. */
function shapeLength(rows: Shapes[]): number {
  let total = 0;
  for (let i = 1; i < rows.length; i++) {
    total += metres(
      [Number(rows[i - 1].shape_pt_lon), Number(rows[i - 1].shape_pt_lat)],
      [Number(rows[i].shape_pt_lon), Number(rows[i].shape_pt_lat)]
    );
  }
  return total;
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

export class ShapeViewController {
  private dependencies: ShapeViewDependencies;

  constructor(dependencies: ShapeViewDependencies) {
    this.dependencies = dependencies;
  }

  async renderShapeView(shape_id: string): Promise<string> {
    console.log('[ShapeViewController] Rendering shape view for:', shape_id);

    const feed = this.dependencies.feed;
    const [rows, trips] = await Promise.all([
      readShapeRows(feed, shape_id),
      feed.where('trips', [{ col: 'shape_id', eq: shape_id }]),
    ]);
    if (rows.length === 0) {
      return `
        <div class="alert alert-error m-4">
          <span>${t('view.shapeNotFound')}</span>
        </div>
      `;
    }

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
      <div class="p-4 space-y-4 ${SHAPE_PAGE}" data-shape-id="${escapeHtml(shape_id)}">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="flex items-center gap-1">
              <h2 class="text-lg font-semibold">${escapeHtml(shape_id)}</h2>
              ${rowTitleIssueMarker(GTFS_TABLES.SHAPES, shape_id).marker}
            </div>
            <div class="badge badge-sm badge-outline mt-1">${t('view.shape')}</div>
          </div>
          <button type="button" class="btn btn-sm btn-error btn-outline ${DELETE_BTN}"
            title="${escapeHtml(t('shapes.deleteShape'))}">
            ${renderTrashIcon()}
          </button>
        </div>
        <div class="card bg-base-100 shadow-lg">
          <div class="card-body p-4">
            <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              ${stat(t('shapes.colPoints'), formatNumber(rows.length))}
              ${stat(t('view.shapeLength'), escapeHtml(formatLength(shapeLength(rows))))}
              ${stat(t('view.shapeTrips'), formatNumber(trips.length))}
              ${stat('<span class="font-mono">shape_dist_traveled</span>', escapeHtml(distTraveledLabel(rows)), false)}
              ${stat(
                t('view.shapeSimplifyDrops'),
                escapeHtml(
                  t('view.shapeDropsAt', {
                    points: t('shapes.points', { count: dropped }),
                    distance: formatDistance(tolerance),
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
