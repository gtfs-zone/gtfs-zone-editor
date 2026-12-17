/**
 * Pure styling and click rules for the diff map layers (ADR 0001): one
 * colour per state, the old geometry of a changed element under its new
 * one, formatting-only changes drawn faint, and what a click on a feature
 * opens.
 */

import type { ExpressionSpecification } from 'maplibre-gl';
import type { FeatureCollection, LineString, Point } from 'geojson';
import type { DiffFeatureProps, DiffGeometry } from '../feed/diff-geometry';
import type { DiffKind } from '../feed/feed-diff';
import type { PageState } from '../types/page-state';

/** DaisyUI tokens per state, and what to paint when one does not resolve. */
export const DIFF_STATE_TOKENS: Readonly<
  Record<DiffKind, { token: string; fallback: string }>
> = {
  added: { token: '--color-success', fallback: '#16a34a' },
  changed: { token: '--color-warning', fallback: '#d97706' },
  removed: { token: '--color-error', fallback: '#dc2626' },
};

/** Opacity of a formatting-only change, relative to a real one. */
export const FORMATTING_OPACITY = 0.4;

/** Paint colour of a feature by its `state`. */
export function diffColorExpression(
  colors: Readonly<Record<DiffKind, string>>
): ExpressionSpecification {
  return [
    'match',
    ['get', 'state'],
    'added',
    colors.added,
    'removed',
    colors.removed,
    colors.changed,
  ];
}

/** `full` for a real change, faded for a formatting-only one. */
export function diffOpacityExpression(full: number): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'formatting'], true],
    full * FORMATTING_OPACITY,
    full,
  ];
}

/**
 * The old geometry of a changed element, drawn dashed or hollow under the
 * new one. A removed element's reference geometry is its only geometry, so
 * it is drawn like any current one.
 */
export const OLD_GEOMETRY_FILTER: ExpressionSpecification = [
  'all',
  ['==', ['get', 'side'], 'reference'],
  ['!=', ['get', 'state'], 'removed'],
];

/** Geometry drawn solid: live, and removed elements from the reference. */
export const CURRENT_GEOMETRY_FILTER: ExpressionSpecification = [
  'any',
  ['==', ['get', 'side'], 'live'],
  ['==', ['get', 'state'], 'removed'],
];

export const MOVE_FILTER: ExpressionSpecification = [
  '==',
  ['get', 'side'],
  'move',
];

/** Shapes and stop lists share the line layers: both are a trip's path. */
export function diffLines(
  geometry: DiffGeometry
): FeatureCollection<LineString, DiffFeatureProps> {
  return {
    type: 'FeatureCollection',
    features: [...geometry.shapes.features, ...geometry.stopLists.features],
  };
}

export function emptyDiffCollection(): FeatureCollection<
  Point | LineString,
  DiffFeatureProps
> {
  return { type: 'FeatureCollection', features: [] };
}

/** What a click on a diff feature does. */
export type DiffClickTarget =
  | { kind: 'page'; state: PageState }
  /** The timetable that holds the trip; its route and service are looked up. */
  | { kind: 'trip'; trip_id: string }
  /** No live page: the element is only in the reference. */
  | { kind: 'removed'; table: DiffFeatureProps['table']; key: string };

/**
 * Where a click on a feature leads. Every side of an added or changed
 * element opens its live page (an old point included); a removed element has
 * none.
 */
export function diffClickTarget(props: DiffFeatureProps): DiffClickTarget {
  if (props.state === 'removed') {
    return { kind: 'removed', table: props.table, key: props.key };
  }
  switch (props.table) {
    case 'stops':
      return { kind: 'page', state: { type: 'stop', stop_id: props.key } };
    case 'shapes':
      return { kind: 'page', state: { type: 'shape', shape_id: props.key } };
    case 'trips':
      return { kind: 'trip', trip_id: props.key };
  }
}

/**
 * Feature properties as MapLibre hands them back from a query: GeoJSON
 * booleans survive, but anything else is checked rather than trusted.
 */
export function readDiffProps(
  raw: Record<string, unknown> | null | undefined
): DiffFeatureProps | null {
  if (!raw) {
    return null;
  }
  const { table, key, state, side, formatting } = raw;
  if (
    (table !== 'stops' && table !== 'shapes' && table !== 'trips') ||
    typeof key !== 'string' ||
    (state !== 'added' && state !== 'changed' && state !== 'removed') ||
    (side !== 'live' && side !== 'reference' && side !== 'move')
  ) {
    return null;
  }
  return {
    table,
    key,
    state,
    side,
    formatting: formatting === true,
    ...(typeof raw.renamedFrom === 'string' && {
      renamedFrom: raw.renamedFrom,
    }),
  };
}

/** Hit-test layers, stops before lines, as the normal layers rank them. */
export const DIFF_STOPS_CLICK_LAYER = 'diff-stops-clickarea';
export const DIFF_LINES_CLICK_LAYER = 'diff-lines-clickarea';
export const DIFF_CLICK_LAYERS = [
  DIFF_STOPS_CLICK_LAYER,
  DIFF_LINES_CLICK_LAYER,
] as const;
