/**
 * A `locations.geojson` feature shows its diff per column (ADR 0001): a
 * property as its value, the geometry as its type and point count, any other
 * member as JSON; a changed column gets a dot and its reference value struck,
 * an added or unchanged one nothing, and a removed zone shows every property
 * it had and its geometry.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n/messages';
import {
  featureFieldDiff,
  featureValueText,
  geometrySummary,
  removedFeatureFields,
} from '../src/utils/zone-diff';

const square: GeoJSON.Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ],
  ],
};

function zone(
  properties: Record<string, unknown>,
  geometry: GeoJSON.Geometry | null = square
): GeoJSON.Feature {
  return {
    type: 'Feature',
    id: 'Z1',
    properties,
    geometry: geometry as GeoJSON.Geometry,
  };
}

describe('geometrySummary', () => {
  it('gives the type and point count', () => {
    expect(geometrySummary(square)).toBe(
      t('diff.zone.geometryPoints', { type: 'Polygon', count: 4 })
    );
    expect(
      geometrySummary({
        type: 'MultiPolygon',
        coordinates: [square.coordinates, square.coordinates],
      })
    ).toBe(t('diff.zone.geometryPoints', { type: 'MultiPolygon', count: 8 }));
  });

  it('says when there is none', () => {
    expect(geometrySummary(null)).toBe(t('diff.zone.noGeometry'));
  });
});

describe('featureValueText', () => {
  it('reads properties, then other members as JSON', () => {
    const f: GeoJSON.Feature = {
      ...zone({ stop_name: 'North', n: 3 }),
      bbox: [0, 0, 1, 1],
    };
    expect(featureValueText(f, 'stop_name')).toBe('North');
    expect(featureValueText(f, 'n')).toBe('3');
    expect(featureValueText(f, 'bbox')).toBe('[0,0,1,1]');
    expect(featureValueText(f, 'stop_desc')).toBe('');
    expect(featureValueText(null, 'stop_name')).toBe('');
  });
});

describe('removedFeatureFields', () => {
  it('lists every property with a value, then the geometry', () => {
    expect(
      removedFeatureFields(zone({ stop_name: 'North', stop_desc: '' }))
    ).toEqual([
      { column: 'stop_name', text: 'North' },
      { column: 'geometry', text: geometrySummary(square) },
    ]);
  });
});

describe('featureFieldDiff', () => {
  const entity = {
    kind: 'changed' as const,
    changed: ['stop_name'],
    reference: zone({ stop_name: 'Old <b>' }),
    live: zone({ stop_name: 'New' }),
  };

  it('marks a changed column with its old value, escaped', () => {
    const diff = featureFieldDiff(entity, 'stop_name');
    expect(diff?.dot).toContain('status-warning');
    expect(diff?.old).toContain('Old &lt;b&gt;');
    expect(diff?.old).not.toContain('New');
    expect(featureFieldDiff(entity, 'stop_name', true)?.old).toContain('New');
  });

  it('marks nothing on an unchanged column or an added zone', () => {
    expect(featureFieldDiff(entity, 'stop_desc')).toBeNull();
    expect(
      featureFieldDiff(
        { ...entity, kind: 'added', reference: null },
        'stop_name'
      )
    ).toBeNull();
  });
});
