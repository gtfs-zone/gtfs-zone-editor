/**
 * Page State Manager
 *
 * The editor's subclass of `gtfs-zone-web-common`'s generic
 * `PageStateManager`. The shared class owns the current state and the hash;
 * what is the editor's own is here: its hash codec (`utils/page-state-codec`),
 * the inline-edit flush before every navigation, the same-page guard,
 * breadcrumbs resolved against IndexedDB, and the validated boot restore.
 */

import {
  PageStateManager as SharedPageStateManager,
  homeWithModal,
} from 'gtfs-zone-web-common/ui/page-state-manager';
import { PageState, StateValidator, isPageState } from '../types/page-state';
import { pageStateCodec } from '../utils/page-state-codec';
import { BreadcrumbItem } from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import { flushInlineEdits, hasLiveEditor } from '../utils/inline-edit';
import { followRenameInState } from '../utils/follow-rename';

/** A page state as an anchor's `#...` href. */
export function pageStateHref(state: PageState): string {
  return `#${pageStateCodec.toParams(state).toString()}`;
}

export interface PageStateManagerOptions {
  enableUrlSync?: boolean;
}

/**
 * PageStateManager - Single source of truth for navigation state
 */
export class PageStateManager extends SharedPageStateManager<
  PageState,
  BreadcrumbItem<PageState>
> {
  private validator: StateValidator | null = null;
  private readonly urlSync: boolean;

  constructor(options: PageStateManagerOptions = {}) {
    super({
      codec: pageStateCodec,
      ...options,
    });
    this.urlSync = options.enableUrlSync ?? false;
  }

  /**
   * Set the async validator used to check whether a restored page state still
   * refers to an existing object.  Returns false to fall back to home.
   */
  override setStateValidator(fn: StateValidator): void {
    this.validator = fn;
    super.setStateValidator(fn);
  }

  /**
   * Update the current page state
   * Triggers navigation event and updates browser history/URL if configured
   */
  override async setPageState(newState: PageState): Promise<void> {
    if (!isPageState(newState)) {
      throw new Error('Invalid page state provided');
    }

    // Before the already-on-this-page guard: leaving a page with an editor
    // open has to write what is in it first, and this is the single funnel
    // every navigation lands in - navigateTo, the back handler, clearModal.
    if (hasLiveEditor()) {
      console.log('[PageStateManager] flushing live edit before navigation');
    }
    await flushInlineEdits();

    // Navigating to the page we are already on is a no-op: every handler
    // re-renders, and re-rendering the current page from here would throw away
    // scroll and focus for nothing. Guarded on the hash too, so a boot URL
    // carrying extra params (?load=) still gets rewritten.
    if (
      this.urlSync &&
      typeof window !== 'undefined' &&
      JSON.stringify(this.getPageState()) === JSON.stringify(newState) &&
      this.buildHash(newState) === window.location.hash.slice(1)
    ) {
      console.log(
        `[PageStateManager] already on ${newState.type}, skipping navigation`
      );
      return;
    }

    super.setPageState(newState);
  }

  /**
   * Re-point the current state at the same object under a new ID.
   *
   * Not a navigation: the user did not move, the object was renamed under
   * them. So no history entry, no navigation handlers, and no inline-edit
   * flush - this runs inside a patch emit, where a flush would record a
   * second patch. The re-render is the one the patch event already triggers.
   *
   * Returns true when the current page moved.
   */
  followRename(keyField: string, from: string, to: string): boolean {
    const moved = this.rewrite((state) =>
      followRenameInState(state, keyField, from, to)
    );
    if (moved) {
      console.log(
        `[PageStateManager] following rename ${keyField} "${from}" to "${to}"`
      );
    }
    return moved;
  }

  /**
   * Navigate to a specific page state (convenience method)
   */
  async navigateTo(pageState: PageState): Promise<void> {
    await this.setPageState(pageState);
  }

  /**
   * Initialize from URL hash (call this on page load).
   * Validates the parsed state; falls back to home if the object doesn't exist.
   * Sets the state without dispatching navigation events.
   */
  async initializeFromURL(): Promise<void> {
    if (typeof window === 'undefined') {
      return;
    }

    const candidate = this.pendingStateFromURL();

    if (
      candidate.type !== 'home' &&
      this.validator &&
      !(await this.validator(candidate))
    ) {
      console.warn(
        '[PageStateManager] initializeFromURL: object not found in current feed, falling back to home'
      );
      // The modal survives: it does not depend on the object that is missing.
      this.adoptState(homeWithModal(candidate));
      return;
    }

    this.adoptState(candidate);
    console.log(
      '[PageStateManager] initializeFromURL: restored state',
      candidate
    );
  }

  /**
   * Drop the modal from the current state, leaving the page beneath it.
   * Flushes inline edits first, since the shared close bypasses
   * `setPageState`.
   */
  override async clearModal(): Promise<void> {
    await flushInlineEdits();
    await super.clearModal();
  }
}

/**
 * Default singleton instance for convenience
 */
let defaultInstance: PageStateManager | null = null;

/**
 * Get or create the default PageStateManager instance
 */
export function getPageStateManager(): PageStateManager {
  if (!defaultInstance) {
    defaultInstance = new PageStateManager();
  }
  return defaultInstance;
}

/**
 * Initialize the default PageStateManager instance with custom config
 */
export function initPageStateManager(
  options: PageStateManagerOptions = {}
): PageStateManager {
  defaultInstance = new PageStateManager(options);
  return defaultInstance;
}
