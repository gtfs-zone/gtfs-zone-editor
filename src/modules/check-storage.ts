/**
 * Check's Storage section: what the export weighs and what this browser keeps.
 *
 * Two rows under Storage in the issue list. "Export size" opens every zip
 * entry with its rows, bytes and share of the zip, then what each cleanup
 * group would save (its deleted rows at that file's zipped bytes per row).
 * "Saved feeds" opens the feeds this browser stores with their sizes, the
 * origin's usage against its quota, and deletes the selected ones.
 *
 * The sizes come from a full export in the worker whose zip is dropped, run
 * once per feed version (`feedGeneration` plus the patch version).
 */

import { formatBytes } from 'gtfs-zone-web-common/gtfs/feed-download';
import { formatDate, formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import type { IssueListRow } from 'gtfs-zone-web-common/ui/issue-list';
import type {
  InstanceListOptions,
  IssueInstance,
} from 'gtfs-zone-web-common/ui/instance-list';
import { showModal } from 'gtfs-zone-web-common/ui/modal-utils';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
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
} from './feed-issues';
import { t } from '../i18n/messages';
import { getPageStateManager, pageStateHref } from './page-state-manager';

export const STORAGE_KEYS = {
  export: 'storage:export',
  feeds: 'storage:feeds',
} as const;

export function isStorageKey(key: string): boolean {
  return key === STORAGE_KEYS.export || key === STORAGE_KEYS.feeds;
}

/** What the Storage section shows, read when Check draws it. */
export interface StorageSummary {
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
    console.log(`[CheckStorage] measuring the export at ${key}`);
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
export function storageSummaryIsCurrent(
  feed: EditorFeed,
  summary: StorageSummary | null
): boolean {
  return summary !== null && exportSizes?.key === versionKey(feed);
}

/** Export sizes (once per version), saved feeds and the usage estimate. */
export async function loadStorageSummary(
  feed: EditorFeed
): Promise<StorageSummary> {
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
  label: string;
  file: string;
  rows: number;
  bytes: number;
}

function cleanupSavings(files: ExportFileSize[]): Saving[] {
  const byFile = new Map(files.map((file) => [file.file, file]));
  const savings: Saving[] = [];
  for (const group of getFeedIssueGroups()) {
    const removes = group.severity === 'cleanup' && feedIssueRemoves(group);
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

/** The two Storage rows of the issue list. */
export function storageListRows(summary: StorageSummary): IssueListRow[] {
  const saved = cleanupSavings(summary.files).reduce(
    (sum, saving) => sum + saving.bytes,
    0
  );
  return [
    {
      key: STORAGE_KEYS.export,
      severity: 'storage',
      label: t('storage.export', {
        size: formatBytes(zippedTotal(summary.files)),
      }),
      count: summary.files.length,
      why:
        saved > 0
          ? t('storage.exportNoteSaves', { size: formatBytes(saved) })
          : t('storage.exportNote'),
    },
    {
      key: STORAGE_KEYS.feeds,
      severity: 'storage',
      label: summary.estimate
        ? t('storage.feedsUsage', {
            usage: formatBytes(summary.estimate.usage),
            quota: formatBytes(summary.estimate.quota),
          })
        : t('storage.feeds'),
      count: summary.feeds.length,
      why: t('storage.feedsNote'),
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

/** Level 2 of "Export size": every entry, largest first, then the savings. */
export function exportSizeList(
  summary: StorageSummary,
  onOpenIssue: (key: string) => void
): InstanceListOptions {
  const total = zippedTotal(summary.files);
  const uncompressed = summary.files.reduce((sum, f) => sum + f.bytes, 0);
  const files: IssueInstance[] = [...summary.files]
    .sort((a, b) => b.zipped - a.zipped)
    .map((file) => ({
      id: `file:${file.file}`,
      label: file.file,
      file: true,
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
    label: s.label,
    detail: t('storage.saves', {
      size: formatBytes(s.bytes),
      rows: formatNumber(s.rows),
      file: s.file,
    }),
    href: pageStateHref({
      ...getPageStateManager().getPageState(),
      modal: { type: 'check', table: s.key },
    }),
  }));
  return {
    title: t('storage.export', { size: formatBytes(total) }),
    severity: 'storage',
    why: t('storage.exportWhy', {
      zipped: formatBytes(total),
      bytes: formatBytes(uncompressed),
    }),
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
export function savedFeedsList(
  summary: StorageSummary,
  openId: string | null,
  onDeleted: () => void
): InstanceListOptions {
  const feeds = [...summary.feeds].sort((a, b) => b.baseBytes - a.baseBytes);
  return {
    title: t('storage.feeds'),
    severity: 'storage',
    why: summary.estimate
      ? t('storage.feedsWhy', {
          usage: formatBytes(summary.estimate.usage),
          quota: formatBytes(summary.estimate.quota),
        })
      : t('storage.feedsNote'),
    instances: feeds.map((state) => ({
      id: state.id,
      label: state.label,
      detail: feedDetail(state, state.id === openId),
      ...(state.id !== openId && {
        change: { text: t('storage.deleteChange') },
      }),
    })),
    actions: [
      { id: 'delete-feeds', label: t('storage.delete'), destructive: true },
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
        label: escapeHtml(t('storage.delete')),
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
    console.log('[CheckStorage] delete cancelled');
    return false;
  }
  let deleted = 0;
  for (const state of feeds) {
    try {
      await deleteStoredFeed(state.id);
      deleted++;
    } catch (error) {
      console.error(`[CheckStorage] deleting ${state.id} failed:`, error);
      notify.error(t('storage.deleteFailed', { name: state.label }));
    }
  }
  console.log(`[CheckStorage] deleted ${deleted} of ${feeds.length} feed(s)`);
  if (deleted > 0) {
    notify.success(
      t('storage.deleted', {
        feeds: t('storage.feedCount', { count: deleted }),
      })
    );
  }
  return deleted > 0;
}
