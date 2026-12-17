/**
 * The diff pieces of on-demand zones and location groups that do not read
 * the cache: a `locations.geojson` feature's values as text, and the struck
 * row a removed zone or member is listed with (ADR 0001).
 */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type { DiffEntry } from '../feed/feed-diff';
import { t } from '../i18n/messages';
import { pageStateHref } from '../modules/page-state-manager';
import { diffEntryPage } from './diff-changes';
import { diffDot, diffOldValueHtml } from './diff-field';

/** The zone properties the zone page shows as fields. */
export const ZONE_FIELD_PROPERTIES = ['stop_name', 'stop_desc'];

/** Number of positions anywhere in a GeoJSON coordinates array. */
function positionCount(coordinates: unknown): number {
  if (!Array.isArray(coordinates)) {
    return 0;
  }
  if (coordinates.length > 0 && typeof coordinates[0] === 'number') {
    return 1;
  }
  return coordinates.reduce<number>((n, c) => n + positionCount(c), 0);
}

/** A geometry as its type and point count, since its JSON is too long to show. */
export function geometrySummary(
  geometry: GeoJSON.Geometry | null | undefined
): string {
  if (!geometry) {
    return t('diff.zone.noGeometry');
  }
  const coordinates =
    'coordinates' in geometry
      ? geometry.coordinates
      : geometry.geometries.map((g) =>
          'coordinates' in g ? g.coordinates : []
        );
  return t('diff.zone.geometryPoints', {
    type: geometry.type,
    count: positionCount(coordinates),
  });
}

/**
 * The text of one diff column of a feature: `geometry` as its summary, a
 * property as its value, any other member as JSON. A property wins over a
 * member of the same name, as the feature's columns list members first.
 */
export function featureValueText(
  feature: GeoJSON.Feature | null,
  column: string
): string {
  if (!feature) {
    return '';
  }
  if (column === 'geometry') {
    return geometrySummary(feature.geometry);
  }
  const properties = (feature.properties ?? {}) as Record<string, unknown>;
  const value = Object.hasOwn(properties, column)
    ? properties[column]
    : (feature as unknown as Record<string, unknown>)[column];
  if (value === undefined || value === null) {
    return '';
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/**
 * The columns of a removed feature to show, each with its text: every
 * property with a value, then the geometry.
 */
export function removedFeatureFields(
  feature: GeoJSON.Feature
): Array<{ column: string; text: string }> {
  const properties = Object.keys(feature.properties ?? {});
  return [...properties, 'geometry']
    .map((column) => ({ column, text: featureValueText(feature, column) }))
    .filter(({ text }) => text !== '');
}

/**
 * The dot and struck reference value of a changed feature column; `withLive`
 * adds the live value after it, for a column the page shows nowhere else.
 */
export function featureFieldDiff(
  entity: Pick<DiffEntry, 'kind' | 'changed'> & {
    reference: GeoJSON.Feature | null;
    live: GeoJSON.Feature | null;
  },
  column: string,
  withLive = false
): { dot: string; old: string } | null {
  if (entity.kind !== 'changed' || !entity.changed.includes(column)) {
    return null;
  }
  const now = withLive ? featureValueText(entity.live, column) : undefined;
  return {
    dot: diffDot('changed', false),
    old: diffOldValueHtml(featureValueText(entity.reference, column), { now }),
  };
}

/**
 * A removed entity listed on another page, struck, linking to its read-only
 * page. The page's click handler follows `data-diff-removed` links through
 * the page state, so `diff=1` is kept.
 */
export function renderRemovedLinkRow(
  table: string,
  key: string,
  labelHtml: string
): string {
  const page = diffEntryPage(table, { kind: 'removed', key }, null);
  const body = `${diffDot('removed', false)}<span class="flex-1 min-w-0 line-through opacity-60">${labelHtml}</span>`;
  const rowClass = 'flex items-center gap-3 p-3 rounded-lg';
  return page
    ? `<a class="${rowClass} hover:bg-base-200" href="${escapeHtml(pageStateHref(page))}" data-diff-removed="${escapeHtml(key)}">${body}</a>`
    : `<div class="${rowClass}" data-diff-removed="${escapeHtml(key)}">${body}</div>`;
}
