/**
 * The Changes list: while diff mode is on and the home page is shown, a
 * sidebar section under the diff banner listing what differs from the
 * reference, in Check's two levels. Level 1 has one row per file with its
 * counts (`ui/issue-list`); a click opens level 2, that file's entries
 * (`ui/instance-list`), each linked to its page. Entries are fetched a page
 * at a time from the feed worker, so a large table is never read whole.
 *
 * Lives outside `#panel-content`, so the home page's own re-render on every
 * edit does not drop the open file or its loaded pages.
 */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { gtfsName } from 'gtfs-zone-web-common/gtfs/field';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import {
  renderIssueList,
  type IssueListRow,
} from 'gtfs-zone-web-common/ui/issue-list';
import {
  mountInstanceList,
  type InstanceListHandle,
  type InstancePart,
  type IssueInstance,
} from 'gtfs-zone-web-common/ui/instance-list';
import type { EditorFeed } from '../feed/editor-feed';
import type { DiffEntry } from '../feed/feed-diff';
import { t } from '../i18n/messages';
import {
  diffEntryLabel,
  diffEntryPage,
  diffEntryTripId,
  diffFileName,
  diffFileRows,
  type DiffFileRow,
} from '../utils/diff-changes';
import type { DiffController, DiffView } from './diff-controller';
import { openModal } from './navigation-actions';
import { pageStateHref, type PageStateManager } from './page-state-manager';

/** Entries fetched from the worker per page. */
const ENTRY_PAGE_SIZE = 500;

type ListedEntry = DiffEntry & { key: string };

/** The map's colours of the three states (ADR 0001), as row swatches. */
const KIND_SWATCH: Record<DiffEntry['kind'], string> = {
  added: 'var(--color-success)',
  changed: 'var(--color-warning)',
  removed: 'var(--color-error)',
};

const KIND_TEXT: Record<DiffEntry['kind'], string> = {
  added: 'text-success',
  changed: 'text-warning',
  removed: 'text-error',
};

export class DiffChangesList {
  private root: HTMLElement | null = null;
  private view: DiffView;
  private onHome = false;
  /** The file level 2 shows; null on level 1. */
  private openTable: string | null = null;
  private entries: ListedEntry[] = [];
  private trips = new Map<string, Record<string, unknown> | null>();
  private instanceList: InstanceListHandle | null = null;
  private loadMoreEl: HTMLElement | null = null;
  /** Bumped on every load and close, so an overtaken fetch is dropped. */
  private loadGeneration = 0;

  constructor(
    private feed: EditorFeed,
    private diffController: DiffController,
    private pageStateManager: PageStateManager
  ) {
    this.view = diffController.view;
  }

  initialize(): void {
    this.root = document.createElement('section');
    this.root.id = 'diff-changes';
    this.root.className =
      'hidden flex-shrink-0 flex flex-col gap-2 border-b border-base-300 bg-base-100 px-4 py-2';
    this.root.addEventListener('click', (event) => {
      const open = (event.target as Element).closest<HTMLElement>(
        '[data-issue-open]'
      );
      if (open?.dataset.issueOpen) {
        this.openFile(open.dataset.issueOpen);
      }
    });
    const panelContent = document.getElementById('panel-content');
    panelContent?.parentElement?.insertBefore(this.root, panelContent);

    this.onHome = this.pageStateManager.getPageState().type === 'home';
    this.pageStateManager.addNavigationHandler((event) => {
      const onHome = event.to.type === 'home';
      if (onHome !== this.onHome) {
        this.onHome = onHome;
        this.updateVisibility();
      }
    });
    this.diffController.onChange((view) => {
      const was = this.view.status;
      this.view = view;
      if (view.status !== 'on') {
        this.closeFile();
      } else if (was !== 'on') {
        console.log('[DiffChangesList] diff on, listing the changed files');
      }
      this.updateVisibility();
      if (view.status === 'on') {
        this.refresh();
      }
    });
    this.updateVisibility();
  }

  private updateVisibility(): void {
    this.root?.classList.toggle(
      'hidden',
      !(this.view.status === 'on' && this.onHome)
    );
  }

  /** Redraw the open level from the latest summary. */
  private refresh(): void {
    if (this.openTable === null) {
      this.renderFiles();
      return;
    }
    if (this.fileRow(this.openTable) === null) {
      console.log(
        `[DiffChangesList] ${diffFileName(this.openTable)} no longer differs, back to the files`
      );
      this.closeFile();
      this.renderFiles();
      return;
    }
    void this.reloadEntries();
  }

  private fileRow(table: string): DiffFileRow | null {
    return (
      diffFileRows(this.view.summary ?? {}).find(
        (row) => row.table === table
      ) ?? null
    );
  }

  private renderFiles(): void {
    const root = this.root;
    if (!root) {
      return;
    }
    this.setLevel(1);
    const rows = diffFileRows(this.view.summary ?? {});
    const listRows: IssueListRow[] = rows.map((row) => ({
      key: row.table,
      severity: 'storage',
      labelHtml: gtfsName(row.file),
      count: row.total,
      whyHtml: fileCountsHtml(row),
    }));
    root.innerHTML = `
      <h2 class="text-sm font-semibold">${escapeHtml(t('diffChanges.title'))}</h2>
      ${renderIssueList(listRows, { empty: t('diff.noChanges') })}
      ${columnOnlyFiles(rows)}
    `;
  }

  /**
   * Level 1 is as tall as its rows, up to half the panel; level 2 takes half
   * the panel so the instance list's own scroller has a height to fill.
   */
  private setLevel(level: 1 | 2): void {
    const root = this.root;
    if (!root) {
      return;
    }
    root.classList.toggle('max-h-[50%]', level === 1);
    root.classList.toggle('overflow-y-auto', level === 1);
    root.classList.toggle('h-1/2', level === 2);
    root.classList.toggle('min-h-0', level === 2);
  }

  private openFile(table: string): void {
    const root = this.root;
    if (!root) {
      return;
    }
    console.log(`[DiffChangesList] opening ${diffFileName(table)}`);
    this.closeFile();
    this.openTable = table;
    this.setLevel(2);
    root.innerHTML = '<div class="min-h-0 flex-1" data-diff-instances></div>';
    this.loadMoreEl = document.createElement('div');
    this.loadMoreEl.className = 'flex items-center gap-2 text-xs opacity-80';
    this.instanceList = mountInstanceList(
      root.querySelector<HTMLElement>('[data-diff-instances]')!,
      {
        titleHtml: gtfsName(diffFileName(table)),
        severity: 'storage',
        instances: [],
        controls: this.loadMoreEl,
        onBack: () => {
          this.closeFile();
          this.renderFiles();
        },
        onOpen: (_instance, href) => this.navigate(href),
      }
    );
    void this.reloadEntries();
  }

  private closeFile(): void {
    this.instanceList?.destroy();
    this.instanceList = null;
    this.loadMoreEl = null;
    this.openTable = null;
    this.entries = [];
    this.trips.clear();
    this.loadGeneration++;
  }

  /** Refetch as many entries as were loaded, at least one page. */
  private async reloadEntries(): Promise<void> {
    const table = this.openTable;
    if (table === null) {
      return;
    }
    const generation = ++this.loadGeneration;
    const want = Math.max(ENTRY_PAGE_SIZE, this.entries.length);
    try {
      const entries = await this.fetchEntries(table, 0, want, generation);
      if (entries === null) {
        return;
      }
      this.entries = entries;
      // An edit may have moved a trip to another route or service.
      this.trips.clear();
      await this.drawEntries(table, generation);
    } catch (err) {
      this.loadFailed(table, err);
    }
  }

  private async loadMore(): Promise<void> {
    const table = this.openTable;
    if (table === null) {
      return;
    }
    const generation = ++this.loadGeneration;
    try {
      const more = await this.fetchEntries(
        table,
        this.entries.length,
        ENTRY_PAGE_SIZE,
        generation
      );
      if (more === null) {
        return;
      }
      this.entries = [...this.entries, ...more];
      await this.drawEntries(table, generation);
    } catch (err) {
      this.loadFailed(table, err);
    }
  }

  /** Entries from the worker; null when a newer load or a close overtook it. */
  private async fetchEntries(
    table: string,
    offset: number,
    limit: number,
    generation: number
  ): Promise<ListedEntry[] | null> {
    if (!this.diffController.enabled) {
      return null;
    }
    const entries = await this.feed.diffList(table, offset, limit);
    if (generation !== this.loadGeneration) {
      return null;
    }
    console.log(
      `[DiffChangesList] ${diffFileName(table)}: ${entries.length} entries from ${offset}`
    );
    return entries;
  }

  private async drawEntries(table: string, generation: number): Promise<void> {
    const missing = [
      ...new Set(
        this.entries
          .map((entry) => diffEntryTripId(table, entry))
          .filter((id): id is string => id !== null && !this.trips.has(id))
      ),
    ];
    if (missing.length > 0) {
      const rows = await this.feed.byKeys('trips', missing);
      if (generation !== this.loadGeneration) {
        return;
      }
      missing.forEach((id, i) => this.trips.set(id, rows[i] ?? null));
    }
    this.instanceList?.setInstances(
      this.entries.map((entry) => this.instanceOf(table, entry))
    );
    this.renderLoadMore(table);
  }

  private instanceOf(table: string, entry: ListedEntry): IssueInstance {
    const tripId = diffEntryTripId(table, entry);
    const page = diffEntryPage(
      table,
      entry,
      tripId === null ? null : (this.trips.get(tripId) ?? null)
    );
    return {
      id: entry.key,
      label: diffEntryLabel(table, entry.key),
      swatch: KIND_SWATCH[entry.kind],
      detail: entryDetail(entry),
      ...(page && { href: pageStateHref(page) }),
    };
  }

  private renderLoadMore(table: string): void {
    const el = this.loadMoreEl;
    if (!el) {
      return;
    }
    const total = this.fileRow(table)?.total ?? this.entries.length;
    el.replaceChildren();
    if (this.entries.length >= total) {
      return;
    }
    const text = document.createElement('span');
    text.textContent = t('diffChanges.shown', {
      shown: formatNumber(this.entries.length),
      total: formatNumber(total),
    });
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-xs btn-ghost';
    button.textContent = t('diffChanges.loadMore');
    button.addEventListener('click', () => {
      button.disabled = true;
      void this.loadMore();
    });
    el.append(text, button);
  }

  private loadFailed(table: string, err: unknown): void {
    console.error(
      `[DiffChangesList] listing ${diffFileName(table)} failed`,
      err
    );
    if (this.loadMoreEl) {
      this.loadMoreEl.textContent = t('diffChanges.loadFailed', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Follow an entry's link. A timetable opens over the current page, as
   * Check's instance links do.
   */
  private navigate(href: string): void {
    const state = this.pageStateManager.urlToPageState(href.replace(/^#/, ''));
    console.log(`[DiffChangesList] opening ${href}`);
    if (state.modal?.type === 'timetable') {
      void openModal(state.modal);
      return;
    }
    void this.pageStateManager.navigateTo(state);
  }
}

/** A file's counts by state, tinted like the map, and its column changes. */
function fileCountsHtml(row: DiffFileRow): string {
  const { counts } = row;
  const parts: string[] = [];
  for (const kind of ['added', 'changed', 'removed'] as const) {
    if (counts[kind] > 0) {
      parts.push(
        `<span class="${KIND_TEXT[kind]}">${escapeHtml(t(`diff.${kind}`, { count: counts[kind] }))}</span>`
      );
    }
  }
  if (counts.formatting > 0) {
    parts.push(escapeHtml(t('diff.formatting', { count: counts.formatting })));
  }
  const columns = (label: string, names: string[]): string =>
    names.length === 0
      ? ''
      : `<span class="block">${escapeHtml(label)}${names.map(gtfsName).join(', ')}</span>`;
  return (
    parts.join(', ') +
    columns(t('diffChanges.addedColumns'), counts.addedColumns) +
    columns(t('diffChanges.removedColumns'), counts.removedColumns)
  );
}

/**
 * Files whose only difference is a column added or removed: the issue list
 * leaves rows with no count out, so they are listed under it.
 */
function columnOnlyFiles(rows: DiffFileRow[]): string {
  const only = rows.filter((row) => row.total === 0);
  if (only.length === 0) {
    return '';
  }
  return `<ul class="space-y-0.5">${only
    .map(
      (row) =>
        `<li class="px-2 py-1"><span class="block text-sm">${gtfsName(row.file)}</span><span class="block text-xs opacity-60">${fileCountsHtml(row)}</span></li>`
    )
    .join('')}</ul>`;
}

/** An entry's line: its state, rename, columns and row counts. */
function entryDetail(entry: ListedEntry): InstancePart[] {
  const parts: InstancePart[] = [
    entry.kind === 'removed'
      ? t('diffChanges.removed')
      : t(entry.kind === 'added' ? 'diffChanges.added' : 'diffChanges.changed'),
  ];
  if (entry.renamedFrom !== undefined) {
    parts.push(', ', t('diffChanges.renamedFrom', { id: entry.renamedFrom }));
  }
  if (entry.changed.length > 0) {
    parts.push(', ', t('diffChanges.columns'));
    entry.changed.forEach((col, i) => {
      if (i > 0) {
        parts.push(', ');
      }
      parts.push({ name: col });
    });
  }
  if (entry.formatting) {
    parts.push(', ', t('diffChanges.formattingOnly'));
  }
  if (entry.rows) {
    parts.push(
      ', ',
      t('diffChanges.rows', {
        added: formatNumber(entry.rows.added),
        changed: formatNumber(entry.rows.changed),
        removed: formatNumber(entry.rows.removed),
      })
    );
  }
  return parts;
}
