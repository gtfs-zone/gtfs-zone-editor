/**
 * Diff mode: on or off, and the summary of what changed against the
 * reference feed (ADR 0001). Owns the map's Diff button, `diff=1` in the
 * hash and the banner at the top of the sidebar. Turning it on opens the
 * reference in the feed worker, turning it off closes it; the map layers and
 * the Changes list follow through `onChange`.
 */

import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import {
  formatCompactNumber,
  formatNumber,
} from 'gtfs-zone-web-common/i18n/fmt';
import type { EditorFeed } from '../feed/editor-feed';
import type { DiffCounts } from '../feed/feed-diff';
import { t } from '../i18n/messages';
import {
  DIFF_PARAM,
  diffInParams,
  diffLoadError,
  diffTotals,
  withDiffParam,
  type DiffTotals,
} from '../utils/diff-mode';
import type { PageStateManager } from './page-state-manager';

/**
 * `loading` covers waiting for a feed to open as well as the reference
 * loading; `on` means `summary` describes the open feed.
 */
export type DiffStatus = 'off' | 'loading' | 'on';

export interface DiffView {
  status: DiffStatus;
  /** Per table counts, store table names; null unless `on`. */
  summary: Readonly<Record<string, DiffCounts>> | null;
  /** Totals over `summary`; null unless `on`. */
  totals: DiffTotals | null;
}

export class DiffController {
  private status: DiffStatus = 'off';
  private summary: Record<string, DiffCounts> | null = null;
  private totals: DiffTotals | null = null;
  /** What the user asked for; `status` catches up in `reconcile`. */
  private desired: boolean;
  /** The feed generation the reference is open for; null when closed. */
  private openGeneration: number | null = null;
  private running: Promise<void> | null = null;
  private refreshing = false;
  private refreshAgain = false;
  private listeners = new Set<(view: DiffView) => void>();
  private button: HTMLButtonElement | null = null;
  private buttonWrap: HTMLElement | null = null;
  private badge: HTMLElement | null = null;
  private banner: HTMLElement | null = null;

  constructor(
    private feed: EditorFeed,
    private pageStateManager: PageStateManager
  ) {
    // Read before anything rewrites the hash, so a boot URL's `diff=1` is
    // kept through the restore.
    this.desired = diffInParams(
      new URLSearchParams(window.location.hash.slice(1))
    );
    this.pageStateManager.setFeedParams(
      withDiffParam(this.pageStateManager.getFeedParams(), this.desired),
      false
    );
    if (this.desired) {
      console.log('[DiffController] diff=1 in the boot hash');
    }
  }

  /** Bind the button and banner, and follow edits and feed swaps. */
  initialize(): void {
    this.button = document.getElementById(
      'diff-btn'
    ) as HTMLButtonElement | null;
    this.buttonWrap = document.getElementById('diff-btn-wrap');
    this.badge = document.getElementById('diff-badge');
    this.button?.addEventListener('click', () => void this.toggle());

    this.banner = document.createElement('div');
    this.banner.id = 'diff-banner';
    this.banner.className =
      'hidden flex-shrink-0 flex flex-wrap items-center gap-2 border-b border-base-300 bg-base-100 px-4 py-2 text-sm';
    const panelContent = document.getElementById('panel-content');
    panelContent?.parentElement?.insertBefore(this.banner, panelContent);

    this.feed.onEdit(() => {
      if (this.status === 'on') {
        void this.refreshSummary();
      }
    });
    // The old worker took its reference with it.
    this.feed.onFeedReplaced(() => {
      this.openGeneration = null;
      this.summary = null;
      this.totals = null;
      if (this.desired) {
        console.log('[DiffController] feed replaced, reopening the reference');
        this.setStatus('loading');
        void this.reconcile();
      } else {
        this.render();
      }
    });
    // A hand-edited address bar; diff mode's own writes replace the entry
    // and fire no hashchange.
    window.addEventListener('hashchange', () => {
      const wanted = diffInParams(
        new URLSearchParams(window.location.hash.slice(1))
      );
      if (wanted !== this.desired) {
        console.log(
          `[DiffController] hash asks for diff ${wanted ? 'on' : 'off'}`
        );
        void this.setEnabled(wanted);
      }
    });

    this.render();
    if (this.desired) {
      this.setStatus('loading');
      void this.reconcile();
    }
  }

  get enabled(): boolean {
    return this.status === 'on';
  }

  /** The current state, as `onChange` listeners receive it. */
  get view(): DiffView {
    return {
      status: this.status,
      summary: this.summary,
      totals: this.totals,
    };
  }

  /**
   * What the reference is, for display ("Comparing with ..."). The import is
   * the only reference for now.
   */
  get referenceLabel(): string {
    return t('diff.referenceImport');
  }

  /**
   * Called on every status change and after each summary refresh (an edit,
   * undo or redo while on). No unsubscribe: listeners are long-lived modules.
   */
  onChange(listener: (view: DiffView) => void): void {
    this.listeners.add(listener);
  }

  toggle(): Promise<void> {
    return this.setEnabled(!this.desired);
  }

  /**
   * Turn diff mode on or off. Resolves once the reference is open (or failed
   * to open, with diff mode back off) or closed.
   */
  setEnabled(on: boolean): Promise<void> {
    if (on !== this.desired) {
      console.log(`[DiffController] turning diff ${on ? 'on' : 'off'}`);
      this.desired = on;
      this.writeHash();
    }
    return this.reconcile();
  }

  /** Runs one open or close at a time until the status matches `desired`. */
  private reconcile(): Promise<void> {
    this.running ??= this.runReconcile().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async runReconcile(): Promise<void> {
    for (;;) {
      if (this.desired && this.openGeneration !== this.feed.feedGeneration) {
        if (!this.feed.isOpen) {
          console.log('[DiffController] waiting for a feed to open');
          this.setStatus('loading');
          return;
        }
        await this.open();
      } else if (!this.desired && this.status !== 'off') {
        await this.close();
      } else {
        return;
      }
    }
  }

  private async open(): Promise<void> {
    const generation = this.feed.feedGeneration;
    if (this.feed.persistence === 'session') {
      console.warn('[DiffController] session mode has no reference');
      this.fail(t('diff.sessionDisabled'));
      return;
    }
    this.setStatus('loading');
    let summary: Record<string, DiffCounts>;
    try {
      await this.feed.openReference();
      summary = await this.feed.diffSummary();
    } catch (err) {
      if (generation !== this.feed.feedGeneration) {
        console.log('[DiffController] feed replaced while opening; retrying');
        return;
      }
      console.error('[DiffController] reference did not load', err);
      const { reason, message } = diffLoadError(err);
      // EditorFeed already shows the sticky storage-full error.
      this.fail(reason === 'quota' ? null : message);
      return;
    }
    if (generation !== this.feed.feedGeneration) {
      console.log('[DiffController] feed replaced while opening; retrying');
      return;
    }
    this.openGeneration = generation;
    this.setSummary(summary);
    console.log(
      `[DiffController] on: ${this.totals?.total ?? 0} differences against ${this.referenceLabel}`
    );
    this.setStatus('on');
  }

  private async close(): Promise<void> {
    try {
      await this.feed.closeReference();
    } catch (err) {
      console.error('[DiffController] closing the reference failed', err);
    }
    this.openGeneration = null;
    this.summary = null;
    this.totals = null;
    console.log('[DiffController] off');
    this.setStatus('off');
  }

  /** Back off after a failed open, saying why unless already said. */
  private fail(message: string | null): void {
    this.desired = false;
    this.openGeneration = null;
    this.summary = null;
    this.totals = null;
    this.writeHash();
    this.setStatus('off');
    if (message) {
      notify.error(message);
    }
  }

  /** Refetch the counts after an edit; edits made meanwhile coalesce. */
  private async refreshSummary(): Promise<void> {
    if (this.refreshing) {
      this.refreshAgain = true;
      return;
    }
    this.refreshing = true;
    try {
      do {
        this.refreshAgain = false;
        const generation = this.openGeneration;
        const summary = await this.feed.diffSummary();
        if (
          this.status === 'on' &&
          generation === this.openGeneration &&
          generation === this.feed.feedGeneration
        ) {
          this.setSummary(summary);
          this.emit();
        }
      } while (this.refreshAgain && this.status === 'on');
    } catch (err) {
      console.error('[DiffController] summary refresh failed', err);
    } finally {
      this.refreshing = false;
    }
  }

  private setSummary(summary: Record<string, DiffCounts>): void {
    this.summary = summary;
    this.totals = diffTotals(summary);
  }

  private setStatus(status: DiffStatus): void {
    if (status === this.status) {
      return;
    }
    this.status = status;
    this.emit();
  }

  private emit(): void {
    this.render();
    const view = this.view;
    for (const listener of this.listeners) {
      try {
        listener(view);
      } catch (err) {
        console.error('[DiffController] change listener threw:', err);
      }
    }
  }

  /**
   * Replaces the entry: diff mode is a view setting, not a navigation. Only
   * the `diff` param is touched, since during boot the page state manager
   * does not yet hold the page the hash names.
   */
  private writeHash(): void {
    this.pageStateManager.setFeedParams(
      withDiffParam(this.pageStateManager.getFeedParams(), this.desired),
      false
    );
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (diffInParams(params) === this.desired) {
      return;
    }
    if (this.desired) {
      params.set(DIFF_PARAM, '1');
    } else {
      params.delete(DIFF_PARAM);
    }
    const hash = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      hash === ''
        ? window.location.pathname + window.location.search
        : `#${hash}`
    );
  }

  private render(): void {
    this.renderButton();
    this.renderBanner();
  }

  private renderButton(): void {
    if (!this.button) {
      return;
    }
    const session = this.feed.persistence === 'session';
    const on = this.status === 'on';
    this.button.disabled = session || this.status === 'loading';
    this.button.classList.toggle('btn-primary', on);
    this.button.setAttribute('aria-pressed', String(on));
    if (this.buttonWrap) {
      this.buttonWrap.title = session
        ? t('diff.sessionDisabled')
        : t(on ? 'diff.buttonTitleOn' : 'diff.buttonTitle');
    }
    if (this.badge) {
      const count = on ? (this.totals?.total ?? 0) : 0;
      this.badge.textContent = formatCompactNumber(count);
      this.badge.title = formatNumber(count);
      this.badge.classList.toggle('hidden', count === 0);
    }
  }

  private renderBanner(): void {
    const banner = this.banner;
    if (!banner) {
      return;
    }
    banner.classList.toggle('hidden', this.status === 'off');
    banner.replaceChildren();
    if (this.status === 'off') {
      return;
    }
    if (this.status === 'loading') {
      const spinner = document.createElement('span');
      spinner.className = 'loading loading-spinner loading-xs';
      const text = document.createElement('span');
      text.textContent = t('diff.loading');
      banner.append(spinner, text);
      return;
    }
    const title = document.createElement('span');
    title.className = 'font-medium';
    title.textContent = t('diff.comparingWith', { name: this.referenceLabel });
    banner.append(title);

    const totals = this.totals;
    if (!totals || totals.total === 0) {
      banner.append(badge(t('diff.noChanges'), 'badge-ghost'));
    } else {
      if (totals.added > 0) {
        banner.append(
          badge(t('diff.added', { count: totals.added }), 'badge-success')
        );
      }
      if (totals.changed > 0) {
        banner.append(
          badge(t('diff.changed', { count: totals.changed }), 'badge-warning')
        );
      }
      if (totals.removed > 0) {
        banner.append(
          badge(t('diff.removed', { count: totals.removed }), 'badge-error')
        );
      }
      if (totals.formatting > 0) {
        banner.append(
          badge(
            t('diff.formatting', { count: totals.formatting }),
            'badge-ghost'
          )
        );
      }
    }

    const exit = document.createElement('button');
    exit.className = 'btn btn-xs btn-ghost ml-auto';
    exit.textContent = t('diff.exit');
    exit.addEventListener('click', () => void this.setEnabled(false));
    banner.append(exit);
  }
}

function badge(text: string, color: string): HTMLElement {
  const el = document.createElement('span');
  el.className = `badge badge-sm ${color}`;
  el.textContent = text;
  return el;
}
