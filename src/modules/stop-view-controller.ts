/**
 * Stop View Controller
 *
 * Comprehensive stop view implementation with inline editing and transit network relationships.
 * Provides a single-column layout showing stop properties and timetable relationships.
 */

import type { Routes, Stops, Pathways } from '../types/gtfs';
import type { EditorFeed } from '../feed/editor-feed';
import { renderInlineEntityFields } from '../utils/inline-editable-field';
import { GTFS_TABLES } from '../types/gtfs';
import {
  getRouteDisplay,
  getStopDisplay,
  renderCardLabel,
  renderOptionLabel,
} from '../utils/entity-display';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { routeColor } from 'gtfs-zone-web-common/gtfs/route-colors';
import {
  filterServiceDataMap,
  loadServiceData,
  renderServiceTimeline,
  type ServiceDataMap,
} from './service-timeline';
import { pathwayModeLabel } from '../utils/pathway-modes';
import { renderTrashIcon } from 'gtfs-zone-web-common/ui/modal-utils';
import {
  renderPathwayReference,
  renderStopReference,
  STOP_REF_ROW,
} from '../utils/entity-references';
import { collectDescendantStops } from '../utils/stop-hierarchy';
import type { ListBoxSlots } from './list-box-slots';
import { renderStopAreasField } from '../utils/stop-areas-field';
import {
  renderEditableTable,
  installEditableTableHandlers,
  type EditableTableConfig,
  type EditableTableDeps,
} from './editable-table';
import { openModal } from './navigation-actions';
import { specStoreName } from '../utils/spec-field-edit';
import { validateTransferRow } from '../utils/fares-rules';
import { t } from '../i18n/messages';
import { entityDiff, loadDiff, pageDiffOn, removedEntities } from './page-diff';
import { getPageStateManager } from './page-state-manager';
import { diffBadge, diffDot } from '../utils/diff-field';
import {
  removedChildStops,
  renderRemovedStopRow,
  type RemovedStop,
} from '../utils/stop-diff';
import {
  removedPathwaysAt,
  renderRemovedPathwayRow,
  type RemovedPathway,
} from '../utils/pathway-diff';

/** How many `via` stop names are spelled out before collapsing to "+N more". */
const MAX_VIA_LABELS = 3;

/** Editable-table instance id for the stop page's transfers section. */
const TRANSFERS_INSTANCE = 'stop-transfers';

/** Trip-to-trip transfer types: they name trips, not stops. */
const LINKED_TRIP_TYPES = new Set([4, 5]);

function locationTypeOf(stop: { location_type?: string | number }): number {
  return parseInt(String(stop.location_type ?? '0'), 10) || 0;
}

interface TimetableKey {
  route_id: string;
  service_id: string;
  /**
   * Descendant stops whose stop_times produced this timetable, when the page's
   * stop is a station. Empty when the stop itself carries the stop_times.
   */
  viaStops: Stops[];
  /** Trips of this route/service that actually call at this stop. */
  tripCount: number;
}

interface StopRelations {
  routes: Routes[];
  timetableKeys: TimetableKey[];
}

export interface StopViewDependencies {
  feed: EditorFeed;
  onStopClick?: (stop_id: string) => void;
  /** Light a stop on the map from a hovered row. Null clears. */
  onStopHover?: (stop_id: string | null) => void;
  /** Light one transfer edge on the map from a hovered row. Null clears. */
  onTransferHover?: (
    edge: { from_stop_id: string; to_stop_id: string } | null
  ) => void;
  onPathwayClick?: (pathway_id: string) => void;
  onDeleteStop: (stop_id: string) => Promise<void>;
  /** A transfer was added or removed: re-render the page. */
  onTransfersChanged?: () => void;
  listBoxes: ListBoxSlots;
}

export class StopViewController {
  private dependencies: StopViewDependencies;
  private currentStopId: string | null = null;
  private deleteListenerAbortController: AbortController | null = null;

  constructor(dependencies: StopViewDependencies) {
    this.dependencies = dependencies;
  }

  async renderStopView(stop_id: string): Promise<string> {
    this.currentStopId = stop_id;
    console.log('StopViewController: Rendering stop view for:', stop_id);

    try {
      const stop = await this.getStopData(stop_id);
      if (!stop) {
        return this.renderError(t('view.stopNotFound'));
      }

      const locationType = parseInt(stop.location_type ?? '0', 10) || 0;
      const isStation = locationType === 1;

      const { routes, timetableKeys } = await this.fetchStopRelations(stop_id);

      // Loaded over the whole feed so a service keeps the same timeline color
      // here as on the home and route pages; scoped per route below.
      let serviceData: ServiceDataMap = new Map();
      if (timetableKeys.length > 0) {
        serviceData = await loadServiceData(
          this.dependencies.feed,
          timetableKeys.map((k) => k.service_id)
        );
      }

      const [childStops, connectedPathways, removedStops, removedPathways] =
        await Promise.all([
          isStation
            ? this.getChildStops(stop_id)
            : Promise.resolve([] as Stops[]),
          !isStation
            ? this.getConnectedPathways(stop_id)
            : Promise.resolve({ out: [] as Pathways[], in: [] as Pathways[] }),
          // Only stations and platforms list children.
          isStation || locationType === 0
            ? removedEntities('stops')
            : Promise.resolve([]),
          !isStation ? removedEntities('pathways') : Promise.resolve([]),
        ]);
      const removedChildren = removedChildStops(removedStops, stop_id);
      const removedOut = removedPathwaysAt(removedPathways, stop_id, 'to');
      const removedIn = removedPathwaysAt(removedPathways, stop_id, 'from');
      await Promise.all([
        loadDiff(
          'stops',
          childStops.map((s) => String(s.stop_id))
        ),
        loadDiff(
          'routes',
          routes.map((r) => String(r.route_id))
        ),
        loadDiff('pathways', [
          ...connectedPathways.out.map((p) => String(p.pathway_id)),
          ...connectedPathways.in.map((p) => String(p.pathway_id)),
        ]),
      ]);

      // Build other-stop lookup and optional boarding-areas section for non-stations
      let boardingAreasHtml = '';
      const otherStopLookup = new Map<string, Stops>();
      if (!isStation) {
        const { out, in: inPathways } = connectedPathways as {
          out: Pathways[];
          in: Pathways[];
        };
        const otherStopIds = new Set<string>();
        for (const p of [
          ...out,
          ...inPathways,
          ...[...removedOut, ...removedIn].map((r) => r.reference),
        ]) {
          otherStopIds.add(String(p.from_stop_id));
          otherStopIds.add(String(p.to_stop_id));
        }
        otherStopIds.delete(stop_id);
        for (const sid of otherStopIds) {
          const row = this.dependencies.feed.byKey('stops', sid);
          if (row) {
            otherStopLookup.set(sid, row);
          }
        }
        if (locationType === 0) {
          boardingAreasHtml = await this.renderBoardingAreasSection(
            stop_id,
            removedChildren
          );
        }
      }

      const { out: outPathways, in: inPathways } = connectedPathways as {
        out: Pathways[];
        in: Pathways[];
      };

      const html = `
        <div class="p-4 space-y-4">
          ${await this.renderStopProperties(stop)}
          ${isStation ? this.renderChildStopsSections(stop_id, childStops as Stops[], removedChildren) : ''}
          ${!isStation ? boardingAreasHtml : ''}
          ${!isStation ? this.renderPathwaySection(t('view.pathwaysOut'), outPathways, removedOut, 'to', otherStopLookup) : ''}
          ${!isStation ? this.renderPathwaySection(t('view.pathwaysIn'), inPathways, removedIn, 'from', otherStopLookup) : ''}
          ${await this.renderTransfersSection(stop_id)}
          ${this.renderTimetablesSection(timetableKeys, routes, serviceData)}
        </div>
      `;
      console.log('Stop view HTML length:', html.length);
      return html;
    } catch (error) {
      console.error('Error rendering stop view:', error);
      return this.renderError(t('view.stopFailed'));
    }
  }

  private async renderStopProperties(stop: Stops): Promise<string> {
    const fieldsHtml = await renderInlineEntityFields(
      GTFS_TABLES.STOPS,
      stop as Record<string, string | number | undefined>,
      this.currentStopId ?? ''
    );
    // Area membership lives in stop_areas.txt, not on the stop, and a platform
    // may inherit it from its station, so it is not an ordinary property row.
    const areasHtml = renderStopAreasField(
      stop as unknown as Record<string, unknown>
    );
    // The fields above loaded this stop's diff.
    const entity = pageDiffOn()
      ? entityDiff('stops', String(stop.stop_id))
      : null;
    const badge = entity ? diffBadge(entity) : '';

    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between gap-2 min-w-0">
          <div class="flex items-center gap-2 min-w-0">
            <h2 class="text-lg font-semibold truncate">${renderCardLabel(getStopDisplay(stop as unknown as Record<string, string>))}</h2>
            ${badge}
          </div>
          <button class="btn btn-sm btn-error btn-outline delete-stop-btn shrink-0" data-stop-id="${stop.stop_id}" title="${t('common.delete')}">${renderTrashIcon()}</button>
        </div>
        <div class="card bg-base-100 shadow-lg">
          <div class="card-body p-4">
            <div class="max-w-md space-y-3">
              ${fieldsHtml}
              ${areasHtml}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderTimetablesSection(
    timetableKeys: TimetableKey[],
    routes: Routes[],
    serviceData: ServiceDataMap
  ): string {
    if (timetableKeys.length === 0) {
      return `
        <div class="space-y-4">
          <h2 class="text-lg font-semibold">${t('view.timetables')}</h2>
          <div class="card bg-base-100 shadow-lg">
            <div class="card-body p-4">
              <div class="text-center py-6 space-y-3">
                <p class="opacity-70">
                  ${t('view.stopNoTimetable')}
                </p>
                <button type="button" class="btn btn-sm btn-primary open-timetable-browser-btn">
                  ${t('view.openTimetableBrowser')}
                </button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    const routeById = new Map(routes.map((r) => [String(r.route_id), r]));

    // One timeline per route: a timeline carries a single route context, and
    // the stop is typically served by several routes.
    const byRoute = new Map<
      string,
      {
        service_ids: string[];
        viaStops: Map<string, Stops>;
        tripCounts: Map<string, number>;
      }
    >();
    for (const { route_id, service_id, viaStops, tripCount } of timetableKeys) {
      let entry = byRoute.get(route_id);
      if (!entry) {
        entry = {
          service_ids: [],
          viaStops: new Map(),
          tripCounts: new Map(),
        };
        byRoute.set(route_id, entry);
      }
      entry.service_ids.push(service_id);
      // Counted over trips calling at this stop, not the whole route.
      entry.tripCounts.set(
        service_id,
        (entry.tripCounts.get(service_id) ?? 0) + tripCount
      );
      for (const stop of viaStops) {
        entry.viaStops.set(String(stop.stop_id), stop);
      }
    }

    const sections = [...byRoute.entries()]
      .map(([route_id, { service_ids, viaStops, tripCounts }]) => {
        const route = (routeById.get(route_id) ?? { route_id }) as Record<
          string,
          unknown
        >;
        const color = routeColor(
          route_id,
          route.route_color as string | undefined
        );
        const via = [...viaStops.values()];
        const viaLine =
          via.length > 0
            ? `<div class="text-xs opacity-60 truncate">via ${escapeHtml(
                via
                  .slice(0, MAX_VIA_LABELS)
                  .map((s) =>
                    renderOptionLabel(
                      getStopDisplay(s as Record<string, string>)
                    )
                  )
                  .join(', ')
              )}${via.length > MAX_VIA_LABELS ? t('view.viaMore', { count: via.length - MAX_VIA_LABELS }) : ''}</div>`
            : '';

        return `
          <div class="space-y-1">
            <div class="route-card flex items-center gap-2 min-w-0 w-fit max-w-full px-1 -mx-1 rounded cursor-pointer hover:bg-base-200 hover:underline" data-route-id="${escapeHtml(route_id)}" title="${t('view.openRoute')}">
              <div class="w-3 h-3 rounded-full flex-shrink-0" style="background-color: ${color}"></div>
              <span class="font-medium truncate">${renderCardLabel(getRouteDisplay(route as Record<string, string>))}</span>
              ${this.diffDotOf('routes', route_id)}
            </div>
            ${viaLine}
            ${renderServiceTimeline(filterServiceDataMap(serviceData, service_ids), { route_id, tripCounts })}
          </div>
        `;
      })
      .join('');

    return `
      <div class="space-y-4">
        <h2 class="text-lg font-semibold">${t('view.timetables')}</h2>
        <div class="card bg-base-100 shadow-lg">
          <div class="card-body p-4">
            <div class="space-y-4">
              ${sections}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private async getChildStops(station_id: string): Promise<Stops[]> {
    return this.dependencies.feed
      .table('stops')
      .filter((s) => s.parent_station === station_id);
  }

  private async getConnectedPathways(
    stop_id: string
  ): Promise<{ out: Pathways[]; in: Pathways[] }> {
    const pathways = this.dependencies.feed.table('pathways');
    return {
      out: pathways.filter((p) => p.from_stop_id === stop_id),
      in: pathways.filter((p) => p.to_stop_id === stop_id),
    };
  }

  private renderPathwaySection(
    title: string,
    pathways: Pathways[],
    removed: RemovedPathway[],
    direction: 'to' | 'from',
    otherStopLookup: Map<string, Stops>
  ): string {
    if (pathways.length === 0 && removed.length === 0) {
      return '';
    }
    const rows = pathways
      .map((p) => {
        const otherStopId =
          direction === 'to' ? String(p.to_stop_id) : String(p.from_stop_id);
        const modeLabel = pathwayModeLabel(Number(p.pathway_mode) || 0);
        const otherStop = otherStopLookup.get(otherStopId) as
          Record<string, unknown> | undefined;
        return renderPathwayReference(p as unknown as Record<string, unknown>, {
          modeLabel,
          otherStop,
          otherStopId,
          direction,
          viewStopButton: true,
          marker: this.diffDotOf('pathways', String(p.pathway_id)),
        });
      })
      .join('');
    const gone = removed
      .map((r) => {
        const otherStopId =
          direction === 'to'
            ? r.reference.to_stop_id
            : r.reference.from_stop_id;
        return renderRemovedPathwayRow(
          r,
          direction,
          otherStopLookup.get(String(otherStopId)) as
            Record<string, unknown> | undefined
        );
      })
      .join('');
    return `
      <div class="space-y-2">
        <h3 class="text-base font-semibold">${title}</h3>
        <div class="card bg-base-100 shadow-lg">
          <div class="card-body p-4">
            <div class="space-y-1">${rows}${gone}</div>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * The transfers naming this stop, editable in place.
   *
   * Shown for stations too: a transfer on a station applies to all of its child
   * stops, so it is as much a property of the station as of a platform. Types 4
   * and 5 are left out because they link two trips rather than two stops; they
   * are counted in the note so the section does not look empty by accident.
   */
  private async renderTransfersSection(stop_id: string): Promise<string> {
    const feed = this.dependencies.feed;
    const deps: EditableTableDeps = { feed };

    const table = specStoreName(GTFS_TABLES.TRANSFERS);
    const [fromRows, toRows] = await Promise.all([
      feed.where(table, [{ col: 'from_stop_id', eq: stop_id }]),
      feed.where(table, [{ col: 'to_stop_id', eq: stop_id }]),
    ]);
    // A transfer from the stop to itself comes back from both queries.
    const naming = [
      ...fromRows,
      ...toRows.filter((row) => String(row.from_stop_id ?? '') !== stop_id),
    ];
    const rows = naming.filter(
      (row) => !LINKED_TRIP_TYPES.has(Number(row.transfer_type ?? 0) || 0)
    );
    const linkedTripCount = naming.length - rows.length;

    const config: EditableTableConfig = {
      instanceId: TRANSFERS_INSTANCE,
      tableName: GTFS_TABLES.TRANSFERS,
      rows,
      deps,
      emptyMessage: t('view.noTransfers'),
      columnOverrides: {
        from_stop_id: { widthClass: 'min-w-48' },
        to_stop_id: { widthClass: 'min-w-48' },
      },
      validateRow: validateTransferRow,
      // Hovering a row lights the stop at the other end and its edge, the same
      // read as hovering a stop in the timetable's stop column.
      diffRemovedFilter: (r) =>
        (r.from_stop_id === stop_id || r.to_stop_id === stop_id) &&
        !LINKED_TRIP_TYPES.has(Number(r.transfer_type ?? 0) || 0),
      onRowHover: (row) => {
        if (!row) {
          this.dependencies.onStopHover?.(null);
          this.dependencies.onTransferHover?.(null);
          return;
        }
        const from = String(row.from_stop_id ?? '');
        const to = String(row.to_stop_id ?? '');
        this.dependencies.onStopHover?.(from === stop_id ? to : from);
        this.dependencies.onTransferHover?.({
          from_stop_id: from,
          to_stop_id: to,
        });
      },
      onInsert: () => this.dependencies.onTransfersChanged?.(),
      onDelete: () => this.dependencies.onTransfersChanged?.(),
      onRowsChanged: () => this.dependencies.onTransfersChanged?.(),
    };
    // The rows the pointer could be over are about to be replaced, and a
    // removed row never fires pointerout, so drop the highlight it was holding.
    this.dependencies.onStopHover?.(null);
    this.dependencies.onTransferHover?.(null);

    // Re-registered on every render of a stop page, so the handlers always hold
    // the rows on screen. The instance outlives the page, but its cells do not.
    installEditableTableHandlers(config);

    const linkedNote =
      linkedTripCount > 0
        ? `<p class="text-xs opacity-60">${t('view.inSeatNote', { count: linkedTripCount })}</p>`
        : '';

    return `
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-lg font-semibold">${t('view.transfers')}</h2>
          <button class="btn btn-xs btn-outline manage-transfers-btn">${t('view.manageTransfers')}</button>
        </div>
        <div class="card bg-base-100 shadow-lg">
          <div class="card-body p-4 space-y-2">
            ${await renderEditableTable(config)}
            ${linkedNote}
          </div>
        </div>
      </div>
    `;
  }

  private async renderBoardingAreasSection(
    platformId: string,
    removedChildren: RemovedStop[]
  ): Promise<string> {
    try {
      const boardingAreas = this.dependencies.feed
        .table('stops')
        .filter(
          (s) =>
            s.parent_station === platformId &&
            (parseInt(s.location_type ?? '0', 10) || 0) === 4
        );
      const removed = removedChildren.filter(
        (s) => locationTypeOf(s.reference) === 4
      );
      if (boardingAreas.length === 0 && removed.length === 0) {
        return '';
      }
      await loadDiff(
        'stops',
        boardingAreas.map((s) => String(s.stop_id))
      );
      return `
        <div class="space-y-2">
          <h3 class="text-base font-semibold">${t('view.boardingAreas')}</h3>
          <div class="card bg-base-100 shadow-lg">
            <div class="card-body p-4">
              ${this.stopList(`boarding-areas:${platformId}`, boardingAreas, removed)}
            </div>
          </div>
        </div>
      `;
    } catch {
      return '';
    }
  }

  private groupChildrenByLocationType<T>(
    children: T[],
    locationType: (child: T) => number
  ): {
    entrances: T[];
    platforms: T[];
    genericNodes: T[];
  } {
    const entrances: T[] = [];
    const platforms: T[] = [];
    const genericNodes: T[] = [];
    for (const child of children) {
      const locType = locationType(child);
      if (locType === 2) {
        entrances.push(child);
      } else if (locType === 0) {
        platforms.push(child);
      } else if (locType === 3) {
        genericNodes.push(child);
      }
      // locType === 4 (boarding areas) silently skipped, they belong under platforms
    }
    return { entrances, platforms, genericNodes };
  }

  /** A list box of stop rows; a row click opens that stop. */
  private stopListBox(key: string, stops: Stops[]): string {
    return this.dependencies.listBoxes.slot(
      key,
      {
        name: key,
        items: stops,
        row: (stop) =>
          `<li>${renderStopReference(stop as unknown as Record<string, unknown>, { marker: this.diffDotOf('stops', String(stop.stop_id)) })}</li>`,
        searchText: (stop) =>
          [stop.stop_name, stop.stop_code, stop.stop_id].join(' '),
        empty: t('view.noChildStops'),
      },
      {
        selector: `.${STOP_REF_ROW}`,
        onClick: (row) => {
          const stop_id = row.dataset.stopId;
          if (stop_id) {
            this.dependencies.onStopClick?.(stop_id);
          }
        },
      }
    );
  }

  /**
   * The live stops as a list box, then the removed ones, struck, from the
   * reference. A list with only removed stops shows no empty list box.
   */
  private stopList(
    key: string,
    stops: Stops[],
    removed: RemovedStop[]
  ): string {
    const live = stops.length > 0 ? this.stopListBox(key, stops) : '';
    const gone =
      removed.length > 0
        ? `<ul class="space-y-1">${removed.map(renderRemovedStopRow).join('')}</ul>`
        : '';
    return live + gone;
  }

  /** The diff dot of a loaded row, or nothing when it is unchanged. */
  private diffDotOf(table: string, key: string): string {
    if (!pageDiffOn()) {
      return '';
    }
    const entity = entityDiff(table, key);
    return entity ? diffDot(entity.kind, entity.formatting) : '';
  }

  private renderTypedChildSection(
    key: string,
    title: string,
    children: Stops[],
    removed: RemovedStop[]
  ): string {
    if (children.length === 0 && removed.length === 0) {
      return '';
    }
    return `
      <div class="space-y-2">
        <h3 class="text-base font-semibold">${title}</h3>
        <div class="card bg-base-100 shadow-lg">
          <div class="card-body p-4">
            ${this.stopList(key, children, removed)}
          </div>
        </div>
      </div>
    `;
  }

  private renderChildStopsSections(
    stop_id: string,
    children: Stops[],
    removedChildren: RemovedStop[]
  ): string {
    const { entrances, platforms, genericNodes } =
      this.groupChildrenByLocationType(children, locationTypeOf);
    const removed = this.groupChildrenByLocationType(removedChildren, (s) =>
      locationTypeOf(s.reference)
    );
    const sections = [
      this.renderTypedChildSection(
        `entrances:${stop_id}`,
        t('view.entrances'),
        entrances,
        removed.entrances
      ),
      this.renderTypedChildSection(
        `platforms:${stop_id}`,
        t('view.platforms'),
        platforms,
        removed.platforms
      ),
      this.renderTypedChildSection(
        `generic-nodes:${stop_id}`,
        t('view.genericNodes'),
        genericNodes,
        removed.genericNodes
      ),
    ]
      .filter(Boolean)
      .join('');

    if (!sections) {
      return `
        <div class="space-y-4">
          <h2 class="text-lg font-semibold">${t('view.childStops')}</h2>
          <div class="card bg-base-100 shadow-lg">
            <div class="card-body p-4">
              <div class="text-center py-4 opacity-70">${t('view.noChildStops')}</div>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="space-y-4">
        <h2 class="text-lg font-semibold">${t('view.childStops')}</h2>
        ${sections}
      </div>
    `;
  }

  private async getStopData(stop_id: string): Promise<Stops | null> {
    return this.dependencies.feed.byKey('stops', stop_id);
  }

  private async fetchStopRelations(stop_id: string): Promise<StopRelations> {
    const feed = this.dependencies.feed;
    try {
      // A station carries no stop_times of its own, so the lookup has to run
      // over its whole platform subtree or it looks like nothing serves it.
      const hierarchy = collectDescendantStops(feed, stop_id);
      const stopById = new Map(hierarchy.map((s) => [String(s.stop_id), s]));
      const lookupIds = stopById.has(stop_id)
        ? Array.from(stopById.keys())
        : [stop_id, ...stopById.keys()];

      // trip_id -> the descendant stop ids that put it here, so a station's
      // rows can say which platform they came from.
      const viaIdsByTrip = new Map<string, Set<string>>();
      for (const id of lookupIds) {
        for (const trip_id of await feed.read('tripsAtStop', id)) {
          let via = viaIdsByTrip.get(trip_id);
          if (!via) {
            via = new Set();
            viaIdsByTrip.set(trip_id, via);
          }
          if (id !== stop_id) {
            via.add(id);
          }
        }
      }

      if (viaIdsByTrip.size === 0) {
        return { routes: [], timetableKeys: [] };
      }

      const relevantTrips = await feed.where('trips', [
        { col: 'trip_id', in: [...viaIdsByTrip.keys()] },
      ]);

      const routeIdSet = new Set(relevantTrips.map((trip) => trip.route_id));
      const byKey = new Map<
        string,
        { key: TimetableKey; viaIds: Set<string> }
      >();
      for (const trip of relevantTrips) {
        const key = `${trip.route_id}||${trip.service_id}`;
        let entry = byKey.get(key);
        if (!entry) {
          entry = {
            key: {
              route_id: trip.route_id,
              service_id: trip.service_id,
              viaStops: [],
              tripCount: 0,
            },
            viaIds: new Set(),
          };
          byKey.set(key, entry);
        }
        entry.key.tripCount++;
        for (const id of viaIdsByTrip.get(String(trip.trip_id)) ?? []) {
          entry.viaIds.add(id);
        }
      }

      const timetableKeys: TimetableKey[] = [];
      for (const { key, viaIds } of byKey.values()) {
        key.viaStops = Array.from(viaIds)
          .map((id) => stopById.get(id))
          .filter((s): s is Stops => s !== undefined);
        timetableKeys.push(key);
      }

      const routes = feed
        .table('routes')
        .filter((route) => routeIdSet.has(route.route_id));

      return { routes, timetableKeys };
    } catch (error) {
      console.error('Error fetching stop relations:', error);
      return { routes: [], timetableKeys: [] };
    }
  }

  addEventListeners(container: HTMLElement): void {
    // Delete stop button, use event delegation so clicks on the SVG child
    // element are caught correctly. Use an AbortController to prevent the
    // listener from accumulating across re-renders of the same container.
    if (this.deleteListenerAbortController) {
      this.deleteListenerAbortController.abort();
    }
    this.deleteListenerAbortController = new AbortController();
    container.addEventListener(
      'click',
      async (e) => {
        const btn = (e.target as Element).closest('.delete-stop-btn');
        if (btn) {
          console.log('[StopViewController] Delete button clicked');
          const stop_id = btn.getAttribute('data-stop-id');
          console.log('[StopViewController] stop_id from button:', stop_id);
          if (stop_id) {
            await this.dependencies.onDeleteStop(stop_id);
          }
          return;
        }

        const manageTransfers = (e.target as Element).closest(
          '.manage-transfers-btn'
        );
        if (manageTransfers) {
          await openModal(
            { type: 'transfers' },
            {
              focusStopId: this.currentStopId ?? undefined,
              onClosed: () => this.dependencies.onTransfersChanged?.(),
            }
          );
          return;
        }

        const removedLink = (e.target as Element).closest<HTMLAnchorElement>(
          'a[data-diff-removed]'
        );
        if (removedLink) {
          // Following the bare href would drop the feed params, `diff=1` with them.
          e.preventDefault();
          const manager = getPageStateManager();
          const state = manager.urlToPageState(
            removedLink.getAttribute('href')!.replace(/^#/, '')
          );
          console.log(
            `[StopViewController] opening removed entity ${removedLink.dataset.diffRemoved}`
          );
          await manager.navigateTo(state);
          return;
        }

        if ((e.target as Element).closest('.open-timetable-browser-btn')) {
          console.log('[StopViewController] Opening timetable browser');
          await openModal({ type: 'timetables' });
          return;
        }
      },
      { signal: this.deleteListenerAbortController.signal }
    );
  }

  private renderError(message: string): string {
    return `
      <div class="alert alert-error m-4">
        <svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>${message}</span>
      </div>
    `;
  }
}
