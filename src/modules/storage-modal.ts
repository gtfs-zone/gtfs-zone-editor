/**
 * The Storage modal: what the export weighs and what this browser keeps.
 *
 * Level 1 lists two rows; a click opens that row's level 2, named in
 * `modal_table`, so Back/Forward moves between the levels. "Export size" opens every zip
 * entry with its rows, bytes and share of the zip, then what each cleanup
 * group would save (its deleted rows at that file's zipped bytes per row).
 * "Saved feeds" opens the feeds this browser stores with their sizes, the
 * origin's usage against its quota, and deletes the selected ones.
 *
 * The sizes come from a full export in the worker whose zip is dropped, run
 * once per feed version (`feedGeneration` plus the patch version) while the
 * modal is open. "Export
 * size" draws them as one segmented bar above its rows; each file row's
 * swatch is its segment's color.
 */

import { formatBytes } from 'gtfs-zone-web-common/gtfs/feed-download';
import { formatDate, formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import {
  renderIssueList,
  type IssueListRow,
} from 'gtfs-zone-web-common/ui/issue-list';
import {
  mountInstanceList,
  type InstanceListHandle,
  type InstanceListOptions,
  type IssueInstance,
} from 'gtfs-zone-web-common/ui/instance-list';
import { showModal } from 'gtfs-zone-web-common/ui/modal-utils';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import type { NavigationEvent } from 'gtfs-zone-web-common/ui/page-state-manager';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { storageEstimate } from 'gtfs-zone-web-common/util/storage';
import type { EditorFeed } from '../feed/editor-feed';
import type { ExportFileSize } from '../feed/feed-export';
import { deleteStoredFeed, listStoredFeeds } from '../feed/feed-boot';
import type { FeedState } from '../feed/feed-log';
import {
  feedIssueGroupLabel,
  feedIssueRemoves,
  getFeedIssueGroups,
  groupKey,
  onFeedIssuesPublished,
} from './feed-issues';
import { openCheck } from './check-modal';
import { openModal } from './navigation-actions';
import type { PageState } from '../types/page-state';
import { renderModalLoading } from '../utils/modal-loading';
import { t, tHtml } from '../i18n/messages';
import { htmlParts, htmlText } from '../utils/html-text';
import { getPageStateManager, pageStateHref } from './page-state-manager';

const STORAGE_KEYS = {
  export: 'export',
  feeds: 'feeds',
} as const;

function isStorageKey(key: string): boolean {
  return key === STORAGE_KEYS.export || key === STORAGE_KEYS.feeds;
}

const BODY_ID = 'storage-modal-body';

/** What the Storage modal shows, read when it opens. */
interface StorageSummary {
  files: ExportFileSize[];
  feeds: FeedState[];
  estimate: { usage: number; quota: number } | null;
}

/** The export sizes of one feed version, running or done. */
let exportSizes: { key: string; sizes: Promise<ExportFileSize[]> } | null =
  null;

function versionKey(feed: EditorFeed): string {
  return `${feed.feedGeneration}:${feed.version}`;
}

/** Each zip entry's size for the feed as it is, exported once per version. */
function currentExportSizes(feed: EditorFeed): Promise<ExportFileSize[]> {
  const key = versionKey(feed);
  if (exportSizes?.key !== key) {
    console.log(`[StorageModal] measuring the export at ${key}`);
    const sizes = feed.exportFileSizes();
    exportSizes = { key, sizes };
    // A failed run is not kept, so the next draw tries again.
    sizes.catch(() => {
      if (exportSizes?.sizes === sizes) {
        exportSizes = null;
      }
    });
  }
  return exportSizes.sizes;
}

/** Whether the export sizes for the feed as it is are already measured. */
function storageSummaryIsCurrent(
  feed: EditorFeed,
  summary: StorageSummary | null
): boolean {
  return summary !== null && exportSizes?.key === versionKey(feed);
}

/** Export sizes (once per version), saved feeds and the usage estimate. */
async function loadStorageSummary(feed: EditorFeed): Promise<StorageSummary> {
  const [files, feeds, estimate] = await Promise.all([
    currentExportSizes(feed),
    listStoredFeeds(),
    storageEstimate(),
  ]);
  return { files, feeds, estimate };
}

function zippedTotal(files: ExportFileSize[]): number {
  return files.reduce((sum, file) => sum + file.zipped, 0);
}

/** A cleanup group's saving: its deleted rows at the file's bytes per row. */
interface Saving {
  key: string;
  /** HTML, as the group's label. */
  label: string;
  file: string;
  rows: number;
  bytes: number;
}

function cleanupSavings(files: ExportFileSize[]): Saving[] {
  const byFile = new Map(files.map((file) => [file.file, file]));
  const savings: Saving[] = [];
  for (const group of getFeedIssueGroups()) {
    const removes = group.severity === 'info' && feedIssueRemoves(group);
    const file = removes && byFile.get(removes.file);
    if (!removes || removes.rows === 0 || !file || file.rows === 0) {
      continue;
    }
    savings.push({
      key: groupKey(group),
      label: feedIssueGroupLabel(group).label,
      file: removes.file,
      rows: removes.rows,
      bytes: Math.round((file.zipped / file.rows) * removes.rows),
    });
  }
  return savings.sort((a, b) => b.bytes - a.bytes);
}

/** The two rows of level 1. */
function storageListRows(summary: StorageSummary): IssueListRow[] {
  const saved = cleanupSavings(summary.files).reduce(
    (sum, saving) => sum + saving.bytes,
    0
  );
  return [
    {
      key: STORAGE_KEYS.export,
      severity: 'storage',
      labelHtml: escapeHtml(
        t('storage.export', {
          size: formatBytes(zippedTotal(summary.files)),
        })
      ),
      count: summary.files.length,
      whyHtml: escapeHtml(
        saved > 0
          ? t('storage.exportNoteSaves', { size: formatBytes(saved) })
          : t('storage.exportNote')
      ),
    },
    {
      key: STORAGE_KEYS.feeds,
      severity: 'storage',
      labelHtml: escapeHtml(
        summary.estimate
          ? t('storage.feedsUsage', {
              usage: formatBytes(summary.estimate.usage),
              quota: formatBytes(summary.estimate.quota),
            })
          : t('storage.feeds')
      ),
      count: summary.feeds.length,
      whyHtml: escapeHtml(t('storage.feedsNote')),
    },
  ];
}

/** A share of the zip, as a percentage. */
function share(part: number, whole: number): string {
  return formatNumber(whole === 0 ? 0 : part / whole, {
    style: 'percent',
    maximumFractionDigits: 0,
  });
}

/** Files drawn as their own segment, largest first. */
const CHART_SLOTS = 5;

/** A file under this share of the zip folds into "Other". */
const CHART_MIN_SHARE = 0.02;

/**
 * Categorical colors, light and dark steps (validated against the light and
 * dark surfaces); `light-dark()` follows the theme's `color-scheme`.
 */
const CHART_COLORS = [
  'light-dark(#257de0, #338ced)',
  'light-dark(#f47230, #e76624)',
  'light-dark(#00b894, #00a888)',
  'light-dark(#f2a600, #d28e05)',
  'light-dark(#ee7fac, #e24d8b)',
];
const CHART_OTHER = 'light-dark(#a3a3a3, #6b6b6b)';

/** Each file's segment color: the largest get a slot, the rest "Other". */
function chartColors(
  sorted: ExportFileSize[],
  total: number
): Map<string, string> {
  return new Map(
    sorted.map((file, index) => [
      file.file,
      index < CHART_SLOTS && total > 0 && file.zipped / total >= CHART_MIN_SHARE
        ? CHART_COLORS[index]
        : CHART_OTHER,
    ])
  );
}

/** The zip as one bar, a segment per slotted file and one for "Other". */
function exportSizeChart(
  sorted: ExportFileSize[],
  colors: Map<string, string>,
  total: number
): HTMLElement {
  const segments = sorted
    .filter((file) => colors.get(file.file) !== CHART_OTHER)
    .map((file) => ({
      color: colors.get(file.file)!,
      bytes: file.zipped,
      title: t('storage.chartSegment', {
        file: file.file,
        size: formatBytes(file.zipped),
        share: share(file.zipped, total),
      }),
    }));
  const others = sorted.filter((file) => colors.get(file.file) === CHART_OTHER);
  const otherBytes = zippedTotal(others);
  if (otherBytes > 0) {
    segments.push({
      color: CHART_OTHER,
      bytes: otherBytes,
      title: t('storage.chartOther', {
        count: others.length,
        size: formatBytes(otherBytes),
        share: share(otherBytes, total),
      }),
    });
  }
  const chart = document.createElement('div');
  chart.className = 'flex h-3 w-full gap-0.5 overflow-hidden rounded';
  chart.setAttribute('role', 'img');
  chart.setAttribute(
    'aria-label',
    segments.map((segment) => segment.title).join(', ')
  );
  chart.innerHTML = segments
    .map(
      (segment) =>
        `<div class="min-w-1" style="flex: ${segment.bytes} 1 0; background: ${segment.color}" title="${escapeHtml(segment.title)}"></div>`
    )
    .join('');
  return chart;
}

/** Level 2 of "Export size": the bar, the savings, then every entry, largest first. */
function exportSizeList(
  summary: StorageSummary,
  onOpenIssue: (key: string) => void
): InstanceListOptions {
  const total = zippedTotal(summary.files);
  const uncompressed = summary.files.reduce((sum, f) => sum + f.bytes, 0);
  const sorted = [...summary.files].sort((a, b) => b.zipped - a.zipped);
  const colors = chartColors(sorted, total);
  const files: IssueInstance[] = sorted.map((file) => ({
    id: `file:${file.file}`,
    label: file.file,
    file: true,
    ...(total > 0 && { swatch: colors.get(file.file) }),
    detail: [
      file.rows > 0 ? t('storage.rows', { count: file.rows }) : '',
      t('storage.fileSize', {
        zipped: formatBytes(file.zipped),
        share: share(file.zipped, total),
        bytes: formatBytes(file.bytes),
      }),
    ]
      .filter(Boolean)
      .join(' - '),
  }));
  const savings = cleanupSavings(summary.files);
  const saving: IssueInstance[] = savings.map((s) => ({
    id: `saves:${s.key}`,
    label: htmlText(s.label),
    detail: htmlParts(
      tHtml('storage.saves', {
        size: formatBytes(s.bytes),
        rows: formatNumber(s.rows),
        file: s.file,
      })
    ),
    href: pageStateHref({
      ...getPageStateManager().getPageState(),
      modal: { type: 'check', table: s.key },
    }),
  }));
  return {
    titleHtml: escapeHtml(t('storage.export', { size: formatBytes(total) })),
    severity: 'storage',
    whyHtml: escapeHtml(
      t('storage.exportWhy', {
        zipped: formatBytes(total),
        bytes: formatBytes(uncompressed),
      })
    ),
    ...(total > 0 && { controls: exportSizeChart(sorted, colors, total) }),
    instances: [...saving, ...files],
    onOpen: (instance) => {
      const saved = savings.find((s) => `saves:${s.key}` === instance.id);
      if (saved) {
        onOpenIssue(saved.key);
      }
    },
  };
}

/** One saved feed's size, edits and last opened date, as one line. */
function feedDetail(state: FeedState, open: boolean): string {
  return [
    open ? t('storage.feedOpen') : '',
    state.baseBytes > 0 ? formatBytes(state.baseBytes) : t('storage.notSaved'),
    t('storage.edits', { count: state.currentVersion }),
    t('storage.lastOpened', {
      date: formatDate(state.lastOpened, { dateStyle: 'medium' }),
    }),
  ]
    .filter(Boolean)
    .join(' - ');
}

/**
 * Level 2 of "Saved feeds": every stored feed, largest first. The open feed
 * cannot be selected; the others delete after a confirm. `onDeleted` runs
 * after a delete so the host can redraw.
 */
function savedFeedsList(
  summary: StorageSummary,
  openId: string | null,
  onDeleted: () => void
): InstanceListOptions {
  const feeds = [...summary.feeds].sort((a, b) => b.baseBytes - a.baseBytes);
  return {
    titleHtml: escapeHtml(t('storage.feeds')),
    severity: 'storage',
    whyHtml: escapeHtml(
      summary.estimate
        ? t('storage.feedsWhy', {
            usage: formatBytes(summary.estimate.usage),
            quota: formatBytes(summary.estimate.quota),
          })
        : t('storage.feedsNote')
    ),
    instances: feeds.map((state) => ({
      id: state.id,
      label: state.label,
      detail: feedDetail(state, state.id === openId),
      ...(state.id !== openId && {
        change: { text: t('storage.deleteChange') },
      }),
    })),
    actions: [
      {
        id: 'delete-feeds',
        label: t('storage.delete'),
        apply: (selected) =>
          t('storage.deleteApply', {
            feeds: t('storage.feedCount', { count: selected.length }),
          }),
        destructive: true,
      },
    ],
    onAction: async (_actionId, ids) => {
      const chosen = feeds.filter(
        (state) => ids.includes(state.id) && state.id !== openId
      );
      if (chosen.length > 0 && (await deleteFeeds(chosen))) {
        onDeleted();
      }
    },
  };
}

/** Confirm, then delete `feeds`. Resolves whether anything was deleted. */
async function deleteFeeds(feeds: FeedState[]): Promise<boolean> {
  const edited = feeds.filter((state) => state.currentVersion > 0).length;
  const count = t('storage.feedCount', { count: feeds.length });
  let confirmed = false;
  await showModal({
    title: escapeHtml(t('storage.deleteTitle', { feeds: count })),
    body: `<p class="text-sm">${escapeHtml(
      edited > 0
        ? t('storage.deleteBodyEdits', { count: edited })
        : t('storage.deleteBody')
    )}</p>`,
    actions: [
      { label: t('common.cancel'), className: 'btn-ghost', onClick: () => {} },
      {
        label: escapeHtml(t('storage.deleteApply', { feeds: count })),
        className: 'btn-error',
        onClick: () => {
          confirmed = true;
        },
      },
    ],
    escapeAction: 0,
    boxClassName: 'max-w-md',
  });
  if (!confirmed) {
    console.log('[StorageModal] delete cancelled');
    return false;
  }
  let deleted = 0;
  for (const state of feeds) {
    try {
      await deleteStoredFeed(state.id);
      deleted++;
    } catch (error) {
      console.error(`[StorageModal] deleting ${state.id} failed:`, error);
      notify.error(t('storage.deleteFailed', { name: state.label }));
    }
  }
  console.log(`[StorageModal] deleted ${deleted} of ${feeds.length} feed(s)`);
  if (deleted > 0) {
    notify.success(
      t('storage.deleted', {
        feeds: t('storage.feedCount', { count: deleted }),
      })
    );
  }
  return deleted > 0;
}

/** Open the Storage modal, on one row's level 2 when `key` is given. */
export function openStorage(key?: string): void {
  void openModal({ type: 'storage', ...(key && { table: key }) });
}

/**
 * The Storage modal, opened by the modal router on `modal=storage`.
 * `initialKey` is the row `modal_table` names, if any. Opening it starts the
 * export measure for the feed as it is.
 */
export async function showStorageModal(
  deps: { feed: EditorFeed },
  initialKey?: string
): Promise<void> {
  /** The row level 2 shows; undefined on level 1. */
  let openKey: string | undefined;
  let instanceList: InstanceListHandle | null = null;
  /** The last read; null until the first one lands. */
  let storage: StorageSummary | null = null;
  /** The read in flight, so draws share it. */
  let storageLoad: Promise<void> | null = null;
  /** The last read failed; shown until one succeeds. */
  let storageFailed = false;

  const body = (): HTMLElement | null => document.getElementById(BODY_ID);

  const dropInstanceList = (): void => {
    instanceList?.destroy();
    instanceList = null;
  };

  const renderPending = (root: HTMLElement): void => {
    root.innerHTML = storageFailed
      ? `<p class="text-error text-sm">${escapeHtml(t('page.loadFailed'))}</p>`
      : renderModalLoading();
  };

  const renderLevel1 = (root: HTMLElement): void => {
    dropInstanceList();
    if (!storage) {
      renderPending(root);
      return;
    }
    root.innerHTML = `<div class="flex-1 min-h-0 overflow-y-auto">${renderIssueList(storageListRows(storage))}</div>`;
  };

  const renderLevel2 = (root: HTMLElement, key: string): void => {
    dropInstanceList();
    if (!storage) {
      renderPending(root);
      return;
    }
    const options =
      key === STORAGE_KEYS.export
        ? exportSizeList(storage, (issue) => openCheck(issue))
        : savedFeedsList(storage, deps.feed.feedId, () => {
            // A read already in flight may predate the delete.
            void (storageLoad ?? Promise.resolve()).then(refresh);
          });
    root.innerHTML = `<div class="flex flex-col flex-1 min-h-0" data-storage-instances></div>`;
    instanceList = mountInstanceList(
      root.querySelector<HTMLElement>('[data-storage-instances]')!,
      { ...options, onBack: () => openStorage() }
    );
  };

  /** Draws the level `openKey` names from the last read. */
  const draw = (): void => {
    const root = body();
    if (!root) {
      return;
    }
    if (openKey === undefined) {
      renderLevel1(root);
    } else {
      renderLevel2(root, openKey);
    }
  };

  /** Read again (the export is measured once per feed version), then draw. */
  const refresh = (): Promise<void> => {
    storageLoad ??= loadStorageSummary(deps.feed)
      .then(
        (summary) => {
          storageFailed = false;
          return summary;
        },
        (error: unknown) => {
          // The last good read stays on screen; without one the error shows.
          console.error('[StorageModal] reading storage failed:', error);
          storageFailed = true;
          return storage;
        }
      )
      .then((summary) => {
        storage = summary;
        draw();
      })
      .finally(() => {
        storageLoad = null;
      });
    return storageLoad;
  };

  const show = (key: string | undefined): void => {
    if (key !== undefined && !isStorageKey(key)) {
      console.warn(`[StorageModal] no row ${key}, showing the list`);
    }
    openKey = key !== undefined && isStorageKey(key) ? key : undefined;
    console.log(`[StorageModal] showing ${openKey ?? 'the list'}`);
    draw();
    if (!storageSummaryIsCurrent(deps.feed, storage)) {
      void refresh();
    }
  };

  const onNavigate = (event: NavigationEvent<PageState>): void => {
    const modal = event.to.modal;
    if (modal?.type === 'storage' && modal.table !== openKey) {
      show(modal.table);
    }
  };

  // Savings follow the issues: a publish re-reads after an edit, or else
  // redraws the levels that show them (not Saved feeds, whose selection
  // would go).
  const onPublished = (): void => {
    if (!storageSummaryIsCurrent(deps.feed, storage)) {
      void refresh();
    } else if (openKey !== STORAGE_KEYS.feeds) {
      draw();
    }
  };

  const onClick = (event: Event): void => {
    const row = (event.target as Element).closest<HTMLElement>(
      '[data-issue-open]'
    );
    if (row?.dataset.issueOpen) {
      openStorage(row.dataset.issueOpen);
    }
  };

  getPageStateManager().addNavigationHandler(onNavigate);
  const unsubscribe = onFeedIssuesPublished(onPublished);
  try {
    await showModal({
      title: t('storage.title'),
      body: `<div id="${BODY_ID}" class="flex flex-col flex-1 min-h-0">${renderModalLoading()}</div>`,
      boxClassName: 'max-w-3xl h-[80vh]',
      bodyScroll: false,
      escapeAction: 0,
      actions: [{ label: t('common.close'), onClick: () => {} }],
      onMount: () => {
        body()?.addEventListener('click', onClick);
        show(initialKey);
      },
    });
  } finally {
    dropInstanceList();
    unsubscribe();
    getPageStateManager().removeNavigationHandler(onNavigate);
  }
}
