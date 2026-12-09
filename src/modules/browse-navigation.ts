/**
 * Browse Navigation Module
 * Handles the hierarchical navigation UI for Browse mode
 * Uses PageStateManager for state management and breadcrumb navigation
 */

import { PageState } from '../types/page-state';
import { getPageStateManager } from './page-state-manager';
import {
  BreadcrumbItem,
  pageTitle,
  renderBreadcrumbTrail,
} from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import { APP_NAME } from './breadcrumbs';
import {
  navigateToAgency,
  navigateToRoute,
  navigateToStop,
  navigateToService,
  navigateToPathway,
  openTimetable,
  getCurrentPageState,
} from './navigation-actions';
import {
  PageContentRenderer,
  ContentRendererDependencies,
} from './page-content-renderer';
import type { EditorFeed } from '../feed/editor-feed';
import { followRenameInState } from '../utils/follow-rename';
import { t } from '../i18n/messages';
import { renderBackToCheckChip } from './check-modal';

/** The page beneath any modal, as a comparable string. */
function pageKey(state: PageState): string {
  return JSON.stringify({ ...state, modal: undefined });
}

export class BrowseNavigation {
  private mapController: {
    highlightStop: (stop_id: string) => void;
    highlightPathway: (pathway_id: string) => void;
    highlightZone: (location_id: string) => void;
    highlightLocationGroup: (location_group_id: string) => void;
    highlightShape: (shape_id: string) => void;
    hoverStop: (stop_id: string | null) => void;
    hoverTransfer: (
      edge: { from_stop_id: string; to_stop_id: string } | null
    ) => void;
    clearHighlights: () => void;
    highlightRoute: (route_id: string) => void;
    fitToRoutes: (route_ids: string[]) => void;
    focusRoute: (route_id: string) => void;
    focusStop: (stop_id: string) => void;
    clearFocus: () => void;
    setRouteSelectCallback: (callback: (route_id: string) => void) => void;
    setStopSelectCallback: (callback: (stop_id: string) => void) => void;
    refreshStops: () => void;
    refreshZones: () => void;
    focusFeed: () => void;
    highlightAgencyRoutes: (agency_id: string) => void;
  };
  public uiController: {
    showFileInEditor: (filename: string, rowId?: string) => void;
  } | null = null; // Will be set after initialization
  public serviceDaysController: {
    renderServiceEditor: (service_id: string) => Promise<string>;
  } | null = null; // Will be set after initialization
  public searchQuery: string = '';
  private container: HTMLElement | null = null;
  private isLoading: boolean = false;
  private lastRenderedPageState: PageState | null = null;
  private contentRenderer: PageContentRenderer | null = null;

  constructor(
    private readonly feed: EditorFeed,
    mapController: {
      highlightStop: (stop_id: string) => void;
      highlightPathway: (pathway_id: string) => void;
      highlightZone: (location_id: string) => void;
      highlightLocationGroup: (location_group_id: string) => void;
      highlightShape: (shape_id: string) => void;
      hoverStop: (stop_id: string | null) => void;
      hoverTransfer: (
        edge: { from_stop_id: string; to_stop_id: string } | null
      ) => void;
      clearHighlights: () => void;
      highlightRoute: (route_id: string) => void;
      fitToRoutes: (route_ids: string[]) => void;
      focusRoute: (route_id: string) => void;
      focusStop: (stop_id: string) => void;
      clearFocus: () => void;
      setRouteSelectCallback: (callback: (route_id: string) => void) => void;
      setStopSelectCallback: (callback: (stop_id: string) => void) => void;
      refreshStops: () => void;
      refreshZones: () => void;
      focusFeed: () => void;
      highlightAgencyRoutes: (agency_id: string) => void;
    },
    serviceDaysController?: {
      renderServiceEditor: (service_id: string) => Promise<string>;
    }
  ) {
    this.mapController = mapController;
    this.serviceDaysController = serviceDaysController ?? null;
  }

  initialize(containerId: string): void {
    this.container = document.getElementById(containerId);
    if (!this.container) {
      console.error(`Browse navigation container ${containerId} not found`);
      return;
    }

    // Initialize content renderer
    this.initializeContentRenderer();

    // Breadcrumb navigation. Delegated to the container, which survives every
    // render (render() only replaces its innerHTML), so this is attached once
    // here rather than in attachEventListeners(): re-attaching it per render
    // stacked up duplicate handlers, and since the handler itself navigates,
    // one crumb click then fanned out into one full re-render per handler.
    this.container.addEventListener('click', async (e) => {
      const link = (e.target as HTMLElement).closest('[data-nav]');
      if (!(link instanceof HTMLElement)) {
        return;
      }
      e.preventDefault();
      try {
        const state = JSON.parse(link.dataset.nav || '') as PageState;
        await getPageStateManager().navigateTo(state);
      } catch (error) {
        console.warn('[BrowseNavigation] bad data-nav payload:', error);
      }
    });

    // Set up bidirectional communication with map
    this.setupMapCallbacks();

    // A modal rides on top of the page, so opening or closing one leaves the
    // panel as it is.
    getPageStateManager().addNavigationHandler(({ from, to }) => {
      if (pageKey(from) === pageKey(to)) {
        console.log(
          `[BrowseNavigation] modal change only on ${to.type}, panel kept`
        );
        return;
      }
      void this.render();
    });

    this.render();
  }

  private initializeContentRenderer(): void {
    const dependencies: ContentRendererDependencies = {
      feed: this.feed,
      serviceDaysController: this.serviceDaysController || {
        renderServiceEditor: () =>
          Promise.resolve(`<div>${t('browse.serviceEditorMissing')}</div>`),
      },
      mapController: {
        highlightRoute: (route_id: string) =>
          this.mapController.highlightRoute?.(route_id),
        highlightStop: (stop_id: string) =>
          this.mapController.highlightStop(stop_id),
        highlightPathway: (pathway_id: string) =>
          this.mapController.highlightPathway(pathway_id),
        highlightZone: (location_id: string) =>
          this.mapController.highlightZone(location_id),
        highlightLocationGroup: (location_group_id: string) =>
          this.mapController.highlightLocationGroup(location_group_id),
        highlightShape: (shape_id: string) =>
          this.mapController.highlightShape(shape_id),
        hoverStop: (stop_id: string | null) =>
          this.mapController.hoverStop(stop_id),
        hoverTransfer: (
          edge: { from_stop_id: string; to_stop_id: string } | null
        ) => this.mapController.hoverTransfer(edge),
        clearHighlights: () => this.mapController.clearHighlights(),
        focusOnAgency: (agency_id: string) =>
          this.highlightAgencyOnMap(agency_id),
        refreshStops: () => this.mapController.refreshStops(),
        refreshZones: () => this.mapController.refreshZones(),
        focusFeed: () => this.mapController.focusFeed(),
      },
      onAgencyClick: (agency_id: string) => navigateToAgency(agency_id),
      onRouteClick: (route_id: string) => navigateToRoute(route_id),
      onStopClick: (stop_id: string) => navigateToStop(stop_id),
      onServiceClick: (service_id: string) => navigateToService(service_id),
      onPathwayClick: (pathway_id: string) => navigateToPathway(pathway_id),
      onTimetableClick: (
        route_id: string,
        service_id: string,
        direction_id?: string
      ) => openTimetable(route_id, service_id, direction_id),
      onEntityCreated: () => this.render(),
    };

    this.contentRenderer = new PageContentRenderer(dependencies);
  }

  setupMapCallbacks(): void {
    // Map clicks now use PageStateManager directly
    // No more direct tab manipulation - PageStateManager handles navigation
    // Tab switching should be handled by a navigation event listener at the app level

    console.log(
      'Browse: Map callbacks set up to use PageStateManager navigation'
    );
  }

  async render(): Promise<void> {
    if (!this.container || !this.contentRenderer) {
      return;
    }

    if (this.isLoading) {
      this.renderLoadingState();
      return;
    }

    try {
      // Capture scroll position before rebuild
      const contentDiv = this.container.querySelector<HTMLElement>('.content');
      const savedScrollTop = contentDiv?.scrollTop ?? 0;
      // A page with a `.scroll-rows` region scrolls there instead.
      const savedRowsScrollTop =
        contentDiv?.querySelector('.scroll-rows')?.scrollTop ?? 0;

      // Capture focus before rebuild. An edit committed on blur re-renders the
      // page while the user is already clicking the next field, so without this
      // the rebuild drops focus on whatever they just moved to. Only elements
      // carrying an id can be found again afterwards.
      const savedFocus = this.captureFocus();

      // Get current page state from PageStateManager
      const pageState = getCurrentPageState();

      const isSamePage =
        this.lastRenderedPageState !== null &&
        pageKey(this.lastRenderedPageState) === pageKey(pageState);

      // Get breadcrumbs from PageStateManager
      const breadcrumbs = getPageStateManager().getBreadcrumbs();
      document.title = pageTitle(breadcrumbs, APP_NAME);

      // Render page content
      const pageContent = await this.contentRenderer.renderPage(pageState);

      // Navigating away mid-render (an edit re-renders the current page, the
      // user clicks elsewhere before it resolves) leaves this holding the old
      // page's HTML. Drop it: the navigation kicked off its own render.
      if (pageKey(getCurrentPageState()) !== pageKey(pageState)) {
        console.log(
          `[BrowseNavigation] stale render for ${pageState.type}, discarding`
        );
        return;
      }

      const domStart = performance.now();
      this.container.innerHTML = `
        <div class="browse-navigation h-full flex flex-col">
          ${this.renderBreadcrumbs(breadcrumbs)}
          ${renderBackToCheckChip()}
          <div class="content scroll-host flex-1 min-h-0 overflow-y-auto">
            ${pageContent}
          </div>
        </div>
      `;

      this.attachEventListeners();
      console.log(
        `[BrowseNavigation] rendered ${pageState.type}: dom=${Math.round(
          performance.now() - domStart
        )}ms`
      );

      this.lastRenderedPageState = pageState;
      if (isSamePage) {
        const newContent =
          this.container.querySelector<HTMLElement>('.content');
        if (newContent && savedScrollTop > 0) {
          newContent.scrollTop = savedScrollTop;
        }
        if (newContent && savedRowsScrollTop > 0) {
          // After the region's lazy rows have been drawn back in.
          requestAnimationFrame(() => {
            const rows = newContent.querySelector('.scroll-rows');
            if (rows) {
              rows.scrollTop = savedRowsScrollTop;
            }
          });
        }
        this.restoreFocus(savedFocus);
      }
    } catch (error) {
      console.error('Error rendering browse navigation:', error);
      this.renderErrorState();
    }
  }

  /**
   * The focused element inside the panel, as something the rebuilt DOM can be
   * searched for. Returns null when nothing in the panel has focus, or when the
   * focused element has no id to find it by.
   */
  private captureFocus(): { id: string; selectionStart: number | null } | null {
    const active = document.activeElement;
    if (
      !(active instanceof HTMLElement) ||
      !active.id ||
      !this.container?.contains(active)
    ) {
      return null;
    }
    // Only text-like inputs expose a caret; date and number inputs throw.
    let selectionStart: number | null = null;
    if (active instanceof HTMLInputElement) {
      try {
        selectionStart = active.selectionStart;
      } catch {
        selectionStart = null;
      }
    }
    return { id: active.id, selectionStart };
  }

  private restoreFocus(
    saved: { id: string; selectionStart: number | null } | null
  ): void {
    if (!saved) {
      return;
    }
    const el = this.container?.querySelector<HTMLElement>(
      `#${CSS.escape(saved.id)}`
    );
    if (!el) {
      return;
    }
    el.focus();
    if (saved.selectionStart !== null && el instanceof HTMLInputElement) {
      try {
        el.setSelectionRange(saved.selectionStart, saved.selectionStart);
      } catch {
        // Input type does not support a selection range; focus alone is enough.
      }
    }
  }

  renderLoadingState(): void {
    if (!this.container) {
      return;
    }

    this.container.innerHTML = `
      <div class="browse-navigation h-full flex flex-col">
        ${this.renderBreadcrumbs([])}
        <div class="content flex-1 flex items-center justify-center">
          <div class="text-center">
            <div class="loading loading-spinner loading-lg mb-4"></div>
            <div class="text-sm opacity-60">Loading...</div>
          </div>
        </div>
      </div>
    `;

    this.attachEventListeners();
  }

  renderErrorState(): void {
    if (!this.container) {
      return;
    }

    this.container.innerHTML = `
      <div class="browse-navigation h-full flex flex-col">
        ${this.renderBreadcrumbs([])}
        <div class="content flex-1 flex items-center justify-center">
          <div class="text-center">
            <div class="text-4xl mb-4"></div>
            <div class="text-lg mb-2">${t('browse.errorTitle')}</div>
            <div class="text-sm opacity-60">${t('browse.errorHint')}</div>
          </div>
        </div>
      </div>
    `;

    this.attachEventListeners();
  }

  renderBreadcrumbs(breadcrumbs: BreadcrumbItem<PageState>[]): string {
    if (breadcrumbs.length === 0) {
      return '';
    }

    const trail = renderBreadcrumbTrail(breadcrumbs, (state) => {
      const hash = getPageStateManager().pageStateToURL(state);
      return hash ? `#${hash}` : '#';
    });

    return `
      <div class="p-3 border-b border-base-300 bg-base-200">
        ${trail}
      </div>
    `;
  }

  attachEventListeners() {
    if (!this.container) {
      return;
    }

    // Add event listeners from content renderer for agency/route/service cards.
    // These bind to elements inside the container, which the render replaced,
    // so they have to be re-attached. The breadcrumb listener does not: it is
    // delegated to the container itself and attached once in initialize().
    if (this.contentRenderer) {
      this.contentRenderer.addEventListeners(this.container);
    }
  }

  // Map highlighting methods
  highlightAgencyOnMap(agency_id: string) {
    this.mapController?.highlightAgencyRoutes(agency_id);
  }

  highlightRouteOnMap(route_id: string) {
    if (this.mapController && this.mapController.focusRoute) {
      // Use new focus method instead of old highlight method
      this.mapController.focusRoute(route_id);
    }
  }

  highlightStopOnMap(stop_id: string) {
    if (this.mapController && this.mapController.highlightStop) {
      this.mapController.highlightStop(stop_id);
    }
  }

  escapeHtml(text: string) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  async refresh() {
    await this.render();
  }

  /** Point the map at the current page again without re-rendering it. */
  refocusMap(): void {
    const pageState = getCurrentPageState();
    try {
      this.contentRenderer?.focusMap(pageState);
    } catch (error) {
      console.error(
        `[BrowseNavigation] map focus failed for ${pageState.type}:`,
        error
      );
    }
  }

  /**
   * Take the last rendered state with a renamed ID.
   *
   * Without this the next render sees a page state that no longer matches and
   * treats it as a different page, throwing away the scroll position and the
   * focus the user is meant to keep across a rename.
   */
  followRename(keyField: string, from: string, to: string): void {
    if (!this.lastRenderedPageState) {
      return;
    }
    const next = followRenameInState(
      this.lastRenderedPageState,
      keyField,
      from,
      to
    );
    if (next) {
      this.lastRenderedPageState = next;
    }
  }
}
