/**
 * The diff on the map (ADR 0001): while diff mode is on, a veil dims the
 * basemap and the normal feed layers, and the stops, shapes and stop lists
 * that differ from the reference are drawn above it in their state's colour.
 * The old point or line of a changed element sits under the new one,
 * hollow or dashed; a formatting-only change is drawn faint.
 */

import { Popup, type Map as MapLibreMap } from 'maplibre-gl';
import type { GeoJSONSource, LngLat } from 'maplibre-gl';
import {
  clearThemeColorCache,
  resolveThemeColor,
} from 'gtfs-zone-web-common/util/theme-color';
import type { DiffGeometry, DiffFeatureProps } from '../feed/diff-geometry';
import type { EditorFeed } from '../feed/editor-feed';
import type { DiffKind } from '../feed/feed-diff';
import { t } from '../i18n/messages';
import {
  CURRENT_GEOMETRY_FILTER,
  DIFF_LINES_CLICK_LAYER,
  DIFF_STATE_TOKENS,
  DIFF_STOPS_CLICK_LAYER,
  MOVE_FILTER,
  OLD_GEOMETRY_FILTER,
  diffClickTarget,
  diffColorExpression,
  diffLines,
  diffOpacityExpression,
  emptyDiffCollection,
} from '../utils/diff-map-style';
import type { DiffController, DiffView } from './diff-controller';
import { openTimetable } from './navigation-actions';
import type { PageStateManager } from './page-state-manager';

const STOPS_SOURCE = 'diff-stops';
const LINES_SOURCE = 'diff-lines';

const VEIL_LAYER = 'diff-veil';
const LINES_OLD_LAYER = 'diff-lines-old';
const LINES_CASING_LAYER = 'diff-lines-casing';
const LINES_LAYER = 'diff-lines';
const MOVE_LAYER = 'diff-stops-move';
const STOPS_OLD_LAYER = 'diff-stops-old';
const STOPS_LAYER = 'diff-stops';

/** Bottom to top; every one sits above all the normal layers. */
const LAYER_ORDER = [
  VEIL_LAYER,
  LINES_OLD_LAYER,
  LINES_CASING_LAYER,
  LINES_LAYER,
  DIFF_LINES_CLICK_LAYER,
  MOVE_LAYER,
  STOPS_OLD_LAYER,
  STOPS_LAYER,
  DIFF_STOPS_CLICK_LAYER,
];

const VEIL_OPACITY = 0.55;

export class DiffLayers {
  private geometry: DiffGeometry | null = null;
  /** Bumped per request and on every status change, so late results drop. */
  private seq = 0;
  private fetching = false;
  private fetchAgain = false;
  private on = false;
  private popup: Popup | null = null;

  constructor(
    private map: MapLibreMap,
    private feed: EditorFeed,
    private pageStateManager: PageStateManager
  ) {
    // Layers added after ours (a focused shape, transfer edges, a basemap
    // swap's re-add) would land above the veil; put ours back on top, and
    // back at all after a style swap dropped them.
    this.map.on('idle', () => this.restack());
  }

  attach(diff: DiffController): void {
    diff.onChange((view) => this.follow(view));
    this.follow(diff.view);
  }

  private follow(view: DiffView): void {
    if (view.status !== 'on') {
      if (this.on || this.geometry) {
        console.log(`[DiffLayers] diff ${view.status}, clearing the layers`);
      }
      this.on = false;
      this.seq++;
      this.geometry = null;
      this.remove();
      return;
    }
    this.on = true;
    void this.refresh();
  }

  /** Fetch the geometry, coalescing calls that land while one runs. */
  private async refresh(): Promise<void> {
    if (this.fetching) {
      this.fetchAgain = true;
      return;
    }
    this.fetching = true;
    try {
      do {
        this.fetchAgain = false;
        const seq = ++this.seq;
        let geometry: DiffGeometry;
        try {
          geometry = await this.feed.diffGeometry();
        } catch (err) {
          if (seq === this.seq && this.on) {
            console.error('[DiffLayers] diff geometry failed', err);
          }
          continue;
        }
        if (seq !== this.seq || !this.on) {
          continue;
        }
        this.geometry = geometry;
        this.draw();
      } while (this.fetchAgain && this.on);
    } finally {
      this.fetching = false;
    }
  }

  private colors(): Record<DiffKind, string> {
    const out = {} as Record<DiffKind, string>;
    for (const state of Object.keys(DIFF_STATE_TOKENS) as DiffKind[]) {
      const { token, fallback } = DIFF_STATE_TOKENS[state];
      out[state] = resolveThemeColor(token, fallback);
    }
    return out;
  }

  private base(): string {
    return resolveThemeColor('--color-base-100', '#ffffff');
  }

  private draw(): void {
    if (!this.geometry || !this.map.isStyleLoaded()) {
      return;
    }
    this.ensureLayers();
    const stops = this.map.getSource<GeoJSONSource>(STOPS_SOURCE);
    const lines = this.map.getSource<GeoJSONSource>(LINES_SOURCE);
    stops?.setData(this.geometry.stops);
    lines?.setData(diffLines(this.geometry));
    console.log(
      `[DiffLayers] drew ${this.geometry.stops.features.length} stop and ${
        this.geometry.shapes.features.length +
        this.geometry.stopLists.features.length
      } line features`
    );
  }

  private ensureLayers(): void {
    const map = this.map;
    for (const id of [STOPS_SOURCE, LINES_SOURCE]) {
      if (!map.getSource(id)) {
        map.addSource(id, { type: 'geojson', data: emptyDiffCollection() });
      }
    }
    if (map.getLayer(VEIL_LAYER)) {
      return;
    }
    const color = diffColorExpression(this.colors());
    const base = this.base();

    map.addLayer({
      id: VEIL_LAYER,
      type: 'background',
      paint: { 'background-color': base, 'background-opacity': VEIL_OPACITY },
    });
    map.addLayer({
      id: LINES_OLD_LAYER,
      type: 'line',
      source: LINES_SOURCE,
      filter: OLD_GEOMETRY_FILTER,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': color,
        'line-width': 3,
        'line-dasharray': [2, 2],
        'line-opacity': diffOpacityExpression(0.7),
      },
    });
    map.addLayer({
      id: LINES_CASING_LAYER,
      type: 'line',
      source: LINES_SOURCE,
      filter: CURRENT_GEOMETRY_FILTER,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': base,
        'line-width': 7,
        'line-opacity': diffOpacityExpression(0.9),
      },
    });
    map.addLayer({
      id: LINES_LAYER,
      type: 'line',
      source: LINES_SOURCE,
      filter: CURRENT_GEOMETRY_FILTER,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': color,
        'line-width': 4,
        'line-opacity': diffOpacityExpression(1),
      },
    });
    map.addLayer({
      id: DIFF_LINES_CLICK_LAYER,
      type: 'line',
      source: LINES_SOURCE,
      paint: { 'line-color': '#000000', 'line-width': 14, 'line-opacity': 0 },
    });
    map.addLayer({
      id: MOVE_LAYER,
      type: 'line',
      source: STOPS_SOURCE,
      filter: MOVE_FILTER,
      paint: {
        'line-color': color,
        'line-width': 2,
        'line-dasharray': [1, 1.5],
        'line-opacity': diffOpacityExpression(0.9),
      },
    });
    map.addLayer({
      id: STOPS_OLD_LAYER,
      type: 'circle',
      source: STOPS_SOURCE,
      filter: ['all', ['==', ['geometry-type'], 'Point'], OLD_GEOMETRY_FILTER],
      paint: {
        'circle-radius': 5,
        'circle-color': base,
        'circle-stroke-color': color,
        'circle-stroke-width': 2,
        'circle-opacity': diffOpacityExpression(1),
        'circle-stroke-opacity': diffOpacityExpression(0.8),
      },
    });
    map.addLayer({
      id: STOPS_LAYER,
      type: 'circle',
      source: STOPS_SOURCE,
      filter: [
        'all',
        ['==', ['geometry-type'], 'Point'],
        CURRENT_GEOMETRY_FILTER,
      ],
      paint: {
        'circle-radius': 6,
        'circle-color': color,
        'circle-stroke-color': base,
        'circle-stroke-width': 1.5,
        'circle-opacity': diffOpacityExpression(1),
        'circle-stroke-opacity': diffOpacityExpression(1),
      },
    });
    map.addLayer({
      id: DIFF_STOPS_CLICK_LAYER,
      type: 'circle',
      source: STOPS_SOURCE,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 10, 'circle-opacity': 0 },
    });
    console.log('[DiffLayers] layers added');
  }

  /** Keep the diff layers above everything else, re-adding them if gone. */
  private restack(): void {
    if (!this.on || !this.geometry) {
      return;
    }
    if (!this.map.getLayer(VEIL_LAYER)) {
      this.draw();
      return;
    }
    const order = this.map.getLayersOrder();
    const top = order.slice(order.length - LAYER_ORDER.length);
    if (top.every((id, i) => id === LAYER_ORDER[i])) {
      return;
    }
    for (const id of LAYER_ORDER) {
      this.map.moveLayer(id);
    }
  }

  private remove(): void {
    this.popup?.remove();
    for (const id of [...LAYER_ORDER].reverse()) {
      if (this.map.getLayer(id)) {
        this.map.removeLayer(id);
      }
    }
    for (const id of [STOPS_SOURCE, LINES_SOURCE]) {
      if (this.map.getSource(id)) {
        this.map.removeSource(id);
      }
    }
  }

  /** Repaint with the new theme's colours. */
  refreshColors(): void {
    clearThemeColorCache();
    if (!this.map.getLayer(VEIL_LAYER)) {
      return;
    }
    const color = diffColorExpression(this.colors());
    const base = this.base();
    this.map.setPaintProperty(VEIL_LAYER, 'background-color', base);
    for (const id of [LINES_OLD_LAYER, LINES_LAYER, MOVE_LAYER]) {
      this.map.setPaintProperty(id, 'line-color', color);
    }
    this.map.setPaintProperty(LINES_CASING_LAYER, 'line-color', base);
    this.map.setPaintProperty(STOPS_OLD_LAYER, 'circle-color', base);
    this.map.setPaintProperty(STOPS_OLD_LAYER, 'circle-stroke-color', color);
    this.map.setPaintProperty(STOPS_LAYER, 'circle-color', color);
    this.map.setPaintProperty(STOPS_LAYER, 'circle-stroke-color', base);
  }

  /** Open what a clicked diff feature names. */
  async open(props: DiffFeatureProps, at: LngLat): Promise<void> {
    const target = diffClickTarget(props);
    console.log(
      `[DiffLayers] clicked ${props.state} ${props.table} ${props.key}`
    );
    this.popup?.remove();
    switch (target.kind) {
      case 'page':
        await this.pageStateManager.setPageState(target.state);
        return;
      case 'trip': {
        const [trip] = await this.feed.byKeys('trips', [target.trip_id]);
        if (!trip?.route_id || !trip.service_id) {
          console.warn(
            `[DiffLayers] trip ${target.trip_id} has no route or service`
          );
          return;
        }
        await openTimetable(
          trip.route_id,
          trip.service_id,
          trip.direction_id,
          target.trip_id
        );
        return;
      }
      case 'removed':
        this.popup = new Popup({ closeButton: false, maxWidth: '240px' })
          .setLngLat(at)
          .setText(t(`diff.mapRemoved.${target.table}`, { id: target.key }))
          .addTo(this.map);
        return;
    }
  }
}
