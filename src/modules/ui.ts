import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import { t as commonT } from 'gtfs-zone-web-common/i18n/messages';
import { showModal } from 'gtfs-zone-web-common/ui/modal-utils';
import { showLoadModal } from 'gtfs-zone-web-common/ui/load-modal';
import { showFilesModal } from './files-modal';
import type { FeedLibrary } from 'gtfs-zone-web-common/ui/load-modal';
import type { FeedSelection } from 'gtfs-zone-web-common/gtfs/feed-selection';
import { resolvedScheduledUrl } from 'gtfs-zone-web-common/gtfs/feed-selection';
import { navigateToHome, openModal } from './navigation-actions';
import { getPageStateManager } from './page-state-manager';
import type { NavigationEvent } from 'gtfs-zone-web-common/ui/page-state-manager';
import type { PageState } from '../types/page-state';
import { GTFS_TABLES } from '../types/gtfs';
import { MapMode, MapController } from './map-controller';
import {
  syncAutoZoomControl,
  wireAutoZoomControl,
} from 'gtfs-zone-web-common/map/auto-zoom';
import type { EditorFeed } from '../feed/editor-feed';
import { createEmptyFeed, loadFeed, restoreFeed } from '../feed/feed-loader';
import {
  deleteStoredFeed,
  listStoredFeeds,
  readActiveFeedState,
} from '../feed/feed-boot';
import { storedBytes } from '../feed/feed-log';
import { updateOp } from '../feed/patch-build';
import { GTFS_FILES } from '../types/gtfs';
import { ALL_GTFS_FILES } from './gtfs-file-registry';
import { getZoneFeatures } from './zone-store';
import { LoadCancelledError } from 'gtfs-zone-web-common/gtfs/feed-download';
import { Editor } from './editor';
import { BrowseNavigation } from './browse-navigation';
import { buildExportFilename } from '../utils/export-filename';
import { feedDisplayName } from '../utils/feed-name';
import { downloadBlob } from '../utils/download-blob';
import { feedProgressIndicator } from 'gtfs-zone-web-common/ui/progress-indicator';
import { runWhenIdle } from '../utils/run-when-idle';
import { renderIssueList } from 'gtfs-zone-web-common/ui/issue-list';
import {
  feedIssueListRow,
  feedIssuesNeedRefresh,
  getFeedIssueGroups,
  holdFeedIssuePassUntil,
  refreshFeedIssuesIfStale,
} from './feed-issues';
import { openCheck } from './check-modal';
import { showHelpPageOnce } from 'gtfs-zone-web-common/ui/help-modal';
import { GTFSSchemas } from '../types/gtfs';
import { generateFieldConfigsFromSchema } from '../utils/field-component';
import {
  closeDraft,
  openDraft,
  openFieldForEdit,
  readDraft,
  renderInlineEditableField,
} from '../utils/inline-editable-field';
import { flushInlineEdits } from '../utils/inline-edit';
import {
  fileOrigin,
  originLabel,
  overlayFileNames,
} from '../utils/spec-origin';
import { googleExtension } from 'gtfs-zone-web-common/gtfs/spec/extensions/google';
import { t, tHtml } from '../i18n/messages';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import { fileNameLink } from 'gtfs-zone-web-common/gtfs/field';
import { onPageDiffChanged, pageDiffSummary } from './page-diff';
import { diffDot } from '../utils/diff-field';
import {
  fileDiffDot,
  fileDiffKey,
  referenceOnlyFiles,
} from '../utils/files-diff';
import { isDiffFile } from '../feed/diff-files';

/** Row count of a table file, or line count of a non-spec entry. */
interface FileCounts {
  rows?: number;
  lines?: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showURLErrorModal(url: string, error: Error) {
  showModal({
    title: t('load.urlErrorTitle'),
    body: `
      <p><code class="break-all whitespace-pre-wrap">${escapeHtml(error.message)}</code></p>
      <p>${t('load.attemptedUrl', { link: `<a href="${url}" target="_blank" rel="noopener" class="link">${escapeHtml(url)}</a>` })}</p>
      <p class="text-sm text-base-content/60">${t('load.corsHint')}</p>
    `,
    enterAction: 0,
    escapeAction: 0,
    actions: [{ label: t('common.close'), onClick: () => {} }],
  });
}

/** The open feed's files, grouped as the Files list shows them. */
interface FileCategories {
  required: string[];
  optional: string[];
  extensions: string[];
  /** Non-spec entries, carried through as text. */
  additional: string[];
  /** Row count per table file. */
  rows: Map<string, number>;
}

async function categorizeFiles(feed: EditorFeed): Promise<FileCategories> {
  const counts = await feed.read('counts');
  const entries = await feed.fileNames();
  const rows = new Map(
    Object.entries(counts).map(([table, n]) => [`${table}.txt`, n])
  );
  const allFiles = [
    ...rows.keys(),
    ...entries.filter((f) => ALL_GTFS_FILES.includes(f)),
  ];
  const requiredFiles = GTFS_FILES.filter((f) => f.presence === 'Required').map(
    (f) => f.filename
  );
  const overlayFiles = new Set(overlayFileNames());
  return {
    required: allFiles.filter((f) => requiredFiles.includes(f)),
    optional: allFiles.filter(
      (f) =>
        !requiredFiles.includes(f) &&
        !overlayFiles.has(f) &&
        ALL_GTFS_FILES.includes(f)
    ),
    extensions: allFiles.filter(
      (f) => overlayFiles.has(f) && (rows.get(f) ?? 0) > 0
    ),
    additional: entries.filter((f) => !ALL_GTFS_FILES.includes(f)),
    rows,
  };
}

export class UIController {
  feed: EditorFeed | null;
  editor: Editor | null;
  mapController: MapController | null;
  browseNavigation: BrowseNavigation | null;
  /**
   * What the load modal last produced. Kept only so reopening the modal seeds
   * from it; the feed itself lives in IndexedDB, not here.
   */
  currentSelection: FeedSelection | null;
  /** Cancels a map update scheduled for a feed that has since been replaced. */
  private cancelPendingMapUpdate: (() => void) | null = null;
  /** Overlay files the user added to the Files list, for one feed generation. */
  /** The file the Files modal is showing, null on the list. */
  private shownFile: string | null = null;
  /** Files the Files list shows from the diff, being in the reference only. */
  private referenceOnly = new Set<string>();
  private addedExtensionFiles: { gen: number; files: Set<string> } = {
    gen: -1,
    files: new Set(),
  };

  constructor() {
    this.feed = null;
    this.editor = null;
    this.mapController = null;
    this.browseNavigation = null;
    this.currentSelection = null;
  }

  initialize(
    feed: EditorFeed,
    editor: Editor,
    mapController: MapController,
    browseNavigation: BrowseNavigation
  ) {
    this.feed = feed;
    this.editor = editor;
    this.mapController = mapController;
    this.browseNavigation = browseNavigation;
    this.setupEventListeners();
    this.setupMapCallbacks();
    // Boot paths other than a fresh load never touch the tool buttons, so the
    // persisted auto-zoom state has to be applied here.
    this.updateMapToolButtonState();
  }

  setupEventListeners() {
    // Load button: one modal covering examples, the published feed catalogs, a
    // hand-typed URL, and file upload.
    document.getElementById('load-btn')?.addEventListener('click', () => {
      void this.openLoadModal();
    });

    // File input
    document.getElementById('file-input')!.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement;
      if (target.files && target.files.length > 0) {
        const file = target.files[0];
        // Cleared either way, so picking the same file again fires `change`.
        target.value = '';
        void this.confirmReplaceFeed().then((ok) => {
          if (ok) {
            void this.loadGTFSFile(file);
          }
        });
      }
    });

    // Export button
    document.getElementById('export-btn')!.addEventListener('click', () => {
      this.exportGTFS();
    });

    // Pointer button
    document.getElementById('pointer-btn')?.addEventListener('click', () => {
      this.mapController?.setMapMode(MapMode.NAVIGATE);
      this.updateMapToolButtonState();
    });

    // Add Stop button
    document.getElementById('add-stop-btn')?.addEventListener('click', () => {
      this.toggleAddStopMode();
    });

    // Add Pathway button
    document
      .getElementById('add-pathway-btn')
      ?.addEventListener('click', () => {
        this.toggleAddPathwayMode();
      });

    // Auto-zoom toggle
    if (this.mapController) {
      wireAutoZoomControl(this.mapController.getAutoZoom());
    }

    // Breadcrumb navigation is now handled dynamically in renderBreadcrumbs()

    // Panel toggle buttons
    const toggleLeftBtn = document.getElementById('toggle-left-panel');
    if (toggleLeftBtn) {
      toggleLeftBtn.addEventListener('click', () => {
        this.toggleLeftPanel();
      });
    }

    const closeLeftBtn = document.getElementById('close-left-panel');
    if (closeLeftBtn) {
      closeLeftBtn.addEventListener('click', () => {
        this.hideLeftPanel();
      });
    }

    const closeRightBtn = document.getElementById('close-right-panel');
    if (closeRightBtn) {
      closeRightBtn.addEventListener('click', () => {
        this.hideRightPanel();
      });
    }

    // Files modal button
    document.getElementById('files-btn')?.addEventListener('click', () => {
      void openModal({ type: 'files' });
    });

    // Drag and drop
    const body = document.body;
    body.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    body.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const files = e.dataTransfer!.files;
      if (files.length > 0 && files[0].name.endsWith('.zip')) {
        const file = files[0];
        void this.confirmReplaceFeed().then((ok) => {
          if (ok) {
            void this.loadGTFSFile(file);
          }
        });
      }
    });
  }

  toggleLeftPanel() {
    const leftPanel = document.getElementById('left-panel');
    if (leftPanel) {
      leftPanel.classList.toggle('hidden');
    }
  }

  hideLeftPanel() {
    const leftPanel = document.getElementById('left-panel');
    if (leftPanel) {
      leftPanel.classList.add('hidden');
    }
  }

  hideRightPanel() {
    const rightPanel = document.getElementById('right-panel');
    if (rightPanel) {
      rightPanel.classList.add('hidden');
    }
  }

  /**
   * Build the map for the feed just loaded, off the load's critical path.
   *
   * The route build walks every shape point and every trip, so awaiting it
   * inline keeps the progress bar up long after the feed is usable. The page's
   * map focus is re-applied after it because updateMap clears it.
   *
   * The feed's first Check pass waits until the map is built and has drawn
   * (`idle`): both read from the one feed worker and share the main thread,
   * and the map is what the user is waiting to see.
   */
  private scheduleMapUpdate(): void {
    // A pending update belongs to the feed that scheduled it. Drop it rather
    // than let it wake up after the next feed has taken its place.
    this.cancelPendingMapUpdate?.();
    let mapDrawn!: () => void;
    holdFeedIssuePassUntil(
      new Promise<void>((resolve) => {
        mapDrawn = resolve;
      })
    );
    this.cancelPendingMapUpdate = runWhenIdle(() => {
      this.cancelPendingMapUpdate = null;
      performance.mark('gtfs:updateMap:start');
      this.mapController!.updateMap()
        .then(async () => {
          this.browseNavigation?.refocusMap();
          const m = performance.measure(
            'gtfs:updateMap',
            'gtfs:updateMap:start'
          );
          console.log(`[GTFS] updateMap: ${Math.round(m.duration)}ms`);
          await this.mapController!.whenIdle();
          const idle = performance.measure(
            'gtfs:mapIdle',
            'gtfs:updateMap:start'
          );
          console.log(`[GTFS] map idle: ${Math.round(idle.duration)}ms`);
        })
        .catch((error: unknown) =>
          notify.error(
            t('load.mapUpdateFailed', {
              message: error instanceof Error ? error.message : String(error),
            })
          )
        )
        .finally(() => mapDrawn());
    });
  }

  /**
   * Bring the UI onto the feed that was just installed.
   *
   * The one post-swap refresh: a file load, a URL load and the boot restore all
   * run it, so the three cannot drift apart. Boot passes `navigateHome: false`
   * because its page state comes from the URL and navigating home would discard
   * a deep link.
   */
  async refreshAfterFeedSwap(
    options: { navigateHome?: boolean } = {}
  ): Promise<void> {
    await this.updateFileList();

    this.scheduleMapUpdate();

    if (this.browseNavigation) {
      if (options.navigateHome) {
        await navigateToHome();
      }
      await this.browseNavigation.refresh();
    }

    this.updateMapToolButtonState();
  }

  /** `refresh: false` leaves the post-load refresh to the caller (boot). */
  async loadGTFSFile(file: File, { navigateHome = true, refresh = true } = {}) {
    try {
      console.log('Loading GTFS file:', file.name);

      console.time('[GTFS] loadGTFSFile total');

      // Validate file type
      if (!file.name.toLowerCase().endsWith('.zip')) {
        throw new Error(t('load.notZip'));
      }

      await loadFeed(this.feed!, { file }, file.name);
      const unknownFiles = (await categorizeFiles(this.feed!)).additional;
      if (unknownFiles.length > 0) {
        notify.warning(
          t('load.preservingUnknown', {
            count: unknownFiles.length,
            files: unknownFiles.join(', '),
          })
        );
      }

      if (refresh) {
        await this.refreshAfterFeedSwap({ navigateHome });
      }

      // Populate the file list without opening the Files modal
      this.showFileList();

      notify.success(t('load.loadedFile', { name: file.name }));

      console.timeEnd('[GTFS] loadGTFSFile total');
    } catch (error) {
      // A cancelled load leaves whatever feed was already loaded untouched.
      if (error instanceof LoadCancelledError) {
        notify.info(t('common.loadCancelled'));
        return;
      }
      console.error('Error loading GTFS file:', error);

      // Show error notification with helpful message
      const errorMessage = (error as Error).message
        ? t('load.fileFailedReason', { message: (error as Error).message })
        : t('load.fileFailed');

      notify.error(errorMessage, {
        actions: [
          {
            id: 'retry',
            label: t('load.tryAgain'),
            primary: true,
            handler: () => {
              document.getElementById('file-input')!.click();
            },
          },
        ],
      });
    }
  }

  /**
   * "Your feeds" for the load modal. `onDeleted` hears each delete; deleting
   * the open feed releases it first, and the caller opens another after.
   */
  private async feedLibrary(
    onDeleted: (id: string) => void
  ): Promise<FeedLibrary | undefined> {
    const feeds = await listStoredFeeds();
    if (feeds.length === 0) {
      return undefined;
    }
    const openId = this.feed?.feedId ?? null;
    return {
      feeds: feeds.map((s) => ({
        id: s.id,
        name: s.label,
        ...s.counts,
        edits: s.currentVersion,
        bytes: storedBytes(s) || undefined,
        lastOpened: s.lastOpened,
        active: s.id === openId,
        sourceUrl: s.sourceUrl ?? undefined,
        sourceModified: s.sourceModified ?? undefined,
      })),
      onDelete: async (id) => {
        if (id === this.feed?.feedId) {
          console.log(`[UIController] deleting the open feed ${id}`);
          this.feed.release();
        }
        await deleteStoredFeed(id);
        onDeleted(id);
      },
    };
  }

  private static linkedOffer(url: string) {
    return {
      label: t('load.linkedFeed'),
      scheduledUrl: url,
      canRetryWithCors: false,
    };
  }

  /**
   * The single entry point into a feed: "Your feeds", the catalog, a URL or
   * an upload. `initialUrl` is a `#load=` link, offered as the top card.
   * Otherwise the modal opens on whatever is currently loaded, so reopening
   * it is also how you edit a feed's URL.
   */
  async openLoadModal(initialUrl?: string) {
    const openId = this.feed?.feedId ?? null;
    let openDeleted = false;
    const result = await showLoadModal(
      initialUrl ? null : this.currentSelection,
      {
        realtime: false,
        library: await this.feedLibrary((id) => {
          openDeleted ||= id === openId;
        }),
        linkedWith: initialUrl
          ? UIController.linkedOffer(initialUrl)
          : undefined,
        extraActions: [
          {
            label: t('load.newEmpty'),
            className: 'btn-ghost',
            onClick: () => {
              void this.createNewFeed();
            },
          },
        ],
      }
    );

    if (result?.kind === 'offer') {
      throw new Error(`[UIController] unexpected load offer ${result.id}`);
    }
    if (result?.kind === 'stored') {
      if (result.id !== openId || openDeleted) {
        await this.switchToStoredFeed(result.id);
      }
    } else if (result && (await this.confirmReplaceFeed())) {
      await this.loadSelection(result.selection);
    } else if (openDeleted && !this.feed?.isOpen) {
      // The open feed is gone and nothing replaced it.
      await this.openFallbackFeed();
    }
  }

  /**
   * Open stored feed `id` in place of the current one. On a failure or a
   * cancel, the active feed is reopened, or an empty one started.
   */
  async switchToStoredFeed(id: string, { navigateHome = true } = {}) {
    try {
      await restoreFeed(this.feed!, id);
      await this.refreshAfterFeedSwap({ navigateHome });
      notify.success(t('load.openedStored', { name: this.feed!.label }));
    } catch (error) {
      if (error instanceof LoadCancelledError) {
        notify.info(t('common.loadCancelled'));
      } else {
        console.error(`[UIController] could not open stored feed ${id}`, error);
        notify.error(
          t('load.openStoredFailed', {
            message: error instanceof Error ? error.message : String(error),
          }),
          { autoHide: false }
        );
      }
      await this.openFallbackFeed();
    }
  }

  /** Reopen the active feed, or start an empty one when that fails. */
  private async openFallbackFeed() {
    try {
      if (await restoreFeed(this.feed!)) {
        await this.refreshAfterFeedSwap({ navigateHome: true });
        return;
      }
    } catch (error) {
      console.error('[UIController] could not reopen the active feed', error);
    }
    console.log(
      '[UIController] no feed to fall back to; starting an empty one'
    );
    await createEmptyFeed(this.feed!, t('load.newEmpty'));
    await this.refreshAfterFeedSwap({ navigateHome: true });
  }

  /**
   * The boot screen: the same modal, led by "Your feeds".
   *
   * Returns what the caller has to do next, because only boot knows how to
   * hydrate a stored feed. Cancelling falls back to the active feed when
   * there is one, and to a fresh empty feed when there is not: closing the
   * boot screen must never leave the app without a feed.
   *
   * `linkedUrl` is a `#load=` link, offered as the top card.
   */
  async openBootLoadModal(
    linkedUrl?: string
  ): Promise<{ stored: string } | 'empty' | 'loaded'> {
    const activeId = (await readActiveFeedState())?.id ?? null;
    const deleted = new Set<string>();
    let emptyChosen = false;
    const result = await showLoadModal(null, {
      realtime: false,
      library: await this.feedLibrary((id) => deleted.add(id)),
      linkedWith: linkedUrl ? UIController.linkedOffer(linkedUrl) : undefined,
      extraActions: [
        {
          label: t('load.newEmpty'),
          className: 'btn-ghost',
          onClick: () => {
            emptyChosen = true;
          },
        },
      ],
    });

    if (result?.kind === 'offer') {
      throw new Error(`[UIController] unexpected load offer ${result.id}`);
    }
    if (result?.kind === 'stored') {
      return { stored: result.id };
    }
    if (emptyChosen) {
      return 'empty';
    }
    if (result) {
      // Boot runs the one post-load refresh once the URL's page state is in.
      await this.loadSelection(result.selection, {
        navigateHome: false,
        refresh: false,
      });
      return 'loaded';
    }
    return activeId && !deleted.has(activeId) ? { stored: activeId } : 'empty';
  }

  /**
   * Load whichever half of a selection this app cares about: the schedule.
   * Boot passes `navigateHome: false` so a deep link in the URL survives.
   */
  async loadSelection(
    selection: FeedSelection,
    options: { navigateHome?: boolean; refresh?: boolean } = {}
  ) {
    this.currentSelection = selection;
    const src = selection.scheduled;
    if (!src) {
      return;
    }
    if (src.kind === 'file') {
      await this.loadGTFSFile(src.file, options);
    } else {
      // A catalog row's label is the feed's name; the form's own labels
      // ("Custom scheduled feed", "Linked feed") say nothing, so the URL
      // names those.
      const generic = [
        commonT('load.customScheduledLabel'),
        t('load.linkedFeed'),
      ].includes(src.label);
      await this.loadGTFSFromURL(resolvedScheduledUrl(src), {
        ...options,
        sourceUrl: src.url,
        label: generic ? src.url : src.label,
      });
    }
  }

  async loadGTFSFromURL(
    url: string,
    {
      navigateHome = true,
      refresh = true,
      sourceUrl = url,
      label = url,
    }: {
      navigateHome?: boolean;
      refresh?: boolean;
      sourceUrl?: string;
      label?: string;
    } = {}
  ) {
    try {
      console.log('Loading GTFS from URL:', url);

      await loadFeed(this.feed!, { url }, label, sourceUrl);
      const unknownFiles = (await categorizeFiles(this.feed!)).additional;
      if (unknownFiles.length > 0) {
        notify.warning(
          t('load.preservingUnknown', {
            count: unknownFiles.length,
            files: unknownFiles.join(', '),
          })
        );
      }

      if (refresh) {
        await this.refreshAfterFeedSwap({ navigateHome });
      }

      notify.success(t('load.loadedUrl'));
    } catch (error) {
      // A cancelled load leaves whatever feed was already loaded untouched.
      if (error instanceof LoadCancelledError) {
        notify.info(t('common.loadCancelled'));
        return;
      }
      console.error('Error loading GTFS from URL:', error);

      notify.error(t('load.urlErrorTitle'), {
        autoHide: false,
        actions: [
          {
            id: 'more-info',
            label: t('load.moreInfo'),
            handler: () => showURLErrorModal(url, error as Error),
          },
        ],
      });
    }
  }

  /**
   * The Files modal, opened by the modal router on `modal=files`. Shows the
   * file `modal_table` names, or the list without one, and follows the hash
   * while open so Back/Forward moves between a file and the list.
   *
   * The body is rebuilt on every open, so everything that hangs off it - the
   * list, the back button - is wired here rather than once at startup.
   */
  async openFilesModal(initialFile?: string): Promise<void> {
    const onNavigate = (event: NavigationEvent<PageState>) => {
      const next = event.to.modal;
      if (next?.type === 'files') {
        void this.showFilesView(next.table);
      }
    };
    getPageStateManager().addNavigationHandler(onNavigate);
    const unsubscribeDiff = onPageDiffChanged(() => {
      console.log('[UI] Files: diff changed, redrawing the list and file');
      void this.updateFileList();
      if (this.shownFile) {
        this.editor!.refreshDiff().catch((err: unknown) =>
          console.error('[UI] Files: redraw after diff failed:', err)
        );
      }
    });

    try {
      await showFilesModal({
        onMount: () => {
          void this.updateFileList();
          // Always open on the list, never a stale editor view from last time
          this.showFileList();

          document
            .getElementById('back-to-files')
            ?.addEventListener('click', () => {
              void this.navigateFiles();
            });

          if (initialFile) {
            void this.showFilesView(initialFile);
          }
        },
        // The DOM the editor points at is gone by now: flush pending row writes
        // and drop the Clusterize instance.
        onClose: () => this.editor!.closeEditor(),
      });
    } finally {
      getPageStateManager().removeNavigationHandler(onNavigate);
      unsubscribeDiff();
    }
  }

  /** Point the Files modal at a file, or at the list without one. */
  private async navigateFiles(fileName?: string): Promise<void> {
    await openModal({ type: 'files', ...(fileName && { table: fileName }) });
  }

  /**
   * Show what the hash names inside the open Files modal. A file that cannot
   * be opened falls back to the list, and the hash is rewritten to match.
   */
  private async showFilesView(fileName: string | undefined): Promise<void> {
    if (!fileName) {
      this.showFileList();
      return;
    }
    if (!(await this.isListedFile(fileName))) {
      console.warn(
        `[UI] Files: ${fileName} is not in the list, showing the list`
      );
      getPageStateManager().rewrite((state) =>
        state.modal?.type === 'files'
          ? { ...state, modal: { type: 'files' } }
          : null
      );
      this.showFileList();
      return;
    }
    if (this.shownFile === fileName) {
      return;
    }
    await this.openFile(fileName);
  }

  /** Whether the Files list shows the file, so a hash may name it. */
  private async isListedFile(fileName: string): Promise<boolean> {
    const summary = pageDiffSummary();
    if (summary && fileDiffKey(summary, fileName)) {
      return true;
    }
    const files = await categorizeFiles(this.feed!);
    if (overlayFileNames().includes(fileName)) {
      const gen = this.feed!.feedGeneration;
      const added =
        this.addedExtensionFiles.gen === gen &&
        this.addedExtensionFiles.files.has(fileName);
      return added || files.extensions.includes(fileName);
    }
    return [...files.required, ...files.optional, ...files.additional].includes(
      fileName
    );
  }

  async updateFileList(): Promise<void> {
    // Skipped while the Files modal is closed: a feed swap refreshes the list
    // too, and the list only exists inside the open modal.
    if (!document.getElementById('file-list') || !this.feed?.isOpen) {
      return;
    }
    const files = await categorizeFiles(this.feed);
    const { required, optional, extensions, additional } = files;
    this.addReferenceOnlyFiles(files);
    const lineCounts = new Map<string, number>();
    for (const fileName of additional) {
      if (this.referenceOnly.has(fileName)) {
        continue;
      }
      lineCounts.set(fileName, (await this.feed.fileLines(fileName)) ?? 0);
    }
    const fileList = document.getElementById('file-list');
    if (!fileList) {
      return;
    }
    fileList.innerHTML = '';
    const counts = (fileName: string) => ({
      rows: files.rows.get(fileName),
      lines: lineCounts.get(fileName),
    });

    // Create DaisyUI menu structure
    const menu = document.createElement('ul');
    menu.className = 'menu w-full';

    // Add required files section
    const requiredSection = document.createElement('li');
    const requiredHeader = document.createElement('div');
    requiredHeader.className = 'menu-title';
    requiredHeader.textContent = t('files.required');
    requiredSection.appendChild(requiredHeader);

    const requiredList = document.createElement('ul');
    required.forEach((fileName) => {
      this.addFileItem(requiredList, fileName, true, counts(fileName));
    });
    requiredSection.appendChild(requiredList);
    menu.appendChild(requiredSection);

    // Add optional files section
    const optionalSection = document.createElement('li');
    const optionalHeader = document.createElement('div');
    optionalHeader.className = 'menu-title';
    optionalHeader.textContent = t('files.optional');
    optionalSection.appendChild(optionalHeader);

    const optionalList = document.createElement('ul');
    optional.forEach((fileName) => {
      this.addFileItem(optionalList, fileName, false, counts(fileName));
    });
    optionalSection.appendChild(optionalList);
    menu.appendChild(optionalSection);

    menu.appendChild(this.extensionFilesSection(extensions, counts));

    // Non-spec files carried through from the imported ZIP, if any
    if (additional.length > 0) {
      const additionalSection = document.createElement('li');
      const additionalHeader = document.createElement('div');
      additionalHeader.className = 'menu-title';
      additionalHeader.textContent = t('files.additional');
      additionalSection.appendChild(additionalHeader);

      const additionalList = document.createElement('ul');
      additional.forEach((fileName) => {
        this.addFileItem(additionalList, fileName, false, counts(fileName));
      });
      additionalSection.appendChild(additionalList);
      menu.appendChild(additionalSection);
    }

    fileList.appendChild(menu);
  }

  /**
   * In diff mode, list the files found in the reference only under their
   * section, so they open to show what was there.
   */
  private addReferenceOnlyFiles(files: FileCategories): void {
    this.referenceOnly.clear();
    const summary = pageDiffSummary();
    if (!summary) {
      return;
    }
    const listed = new Set([
      ...files.required,
      ...files.optional,
      ...files.extensions,
      ...files.additional,
    ]);
    const overlay = new Set(overlayFileNames());
    for (const file of referenceOnlyFiles(summary, listed)) {
      this.referenceOnly.add(file);
      if (overlay.has(file)) {
        files.extensions.push(file);
      } else if (!ALL_GTFS_FILES.includes(file)) {
        files.additional.push(file);
      } else if (
        GTFS_FILES.some((f) => f.filename === file && f.presence === 'Required')
      ) {
        files.required.push(file);
      } else {
        files.optional.push(file);
      }
    }
  }

  /**
   * Overlay files: the ones holding rows or added this feed generation, then
   * an "Add" submenu offering the rest.
   */
  private extensionFilesSection(
    withRows: string[],
    counts: (fileName: string) => FileCounts
  ): HTMLElement {
    const gen = this.feed!.feedGeneration;
    if (this.addedExtensionFiles.gen !== gen) {
      this.addedExtensionFiles = { gen, files: new Set() };
    }
    const added = this.addedExtensionFiles.files;
    const all = overlayFileNames();
    const shown = all.filter((f) => withRows.includes(f) || added.has(f));
    const addable = all.filter((f) => !shown.includes(f));

    const section = document.createElement('li');
    const header = document.createElement('div');
    header.className = 'menu-title';
    header.textContent = t('files.extensions', {
      origin: originLabel(googleExtension.id),
    });
    section.appendChild(header);

    const list = document.createElement('ul');
    shown.forEach((fileName) => {
      this.addFileItem(list, fileName, false, counts(fileName));
    });

    if (addable.length > 0) {
      const addItem = document.createElement('li');
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.className = 'opacity-70';
      summary.textContent = t('files.addExtension');
      details.appendChild(summary);
      const addList = document.createElement('ul');
      addable.forEach((fileName) => {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.textContent = fileName;
        link.addEventListener('click', (event) => {
          event.preventDefault();
          added.add(fileName);
          console.log('[UI] extension file added to the Files list:', fileName);
          void this.updateFileList();
          void this.navigateFiles(fileName);
        });
        li.appendChild(link);
        addList.appendChild(li);
      });
      details.appendChild(addList);
      addItem.appendChild(details);
      list.appendChild(addItem);
    }

    section.appendChild(list);
    return section;
  }

  addFileItem(
    container: HTMLElement,
    fileName: string,
    isRequired: boolean,
    counts: FileCounts
  ) {
    const listItem = document.createElement('li');

    const link = document.createElement('a');
    link.className = `flex justify-between items-center ${isRequired ? 'file-required' : ''}`;

    const nameSpan = document.createElement('span');
    nameSpan.textContent = fileName;
    const origin = fileOrigin(fileName);
    if (origin) {
      const tag = document.createElement('span');
      tag.className = 'badge badge-ghost badge-xs ml-2 align-middle';
      tag.textContent = originLabel(origin);
      nameSpan.appendChild(tag);
    }
    link.appendChild(nameSpan);
    if (this.referenceOnly.has(fileName)) {
      nameSpan.classList.add('line-through', 'opacity-60');
    }
    const diff = this.fileDiffHtml(fileName);
    if (diff) {
      const diffSpan = document.createElement('span');
      diffSpan.className = 'ml-auto mr-2 flex items-center gap-1 text-xs';
      diffSpan.innerHTML = diff;
      link.appendChild(diffSpan);
    }

    // Passthrough files have no table, so count lines instead of records
    if (counts.lines !== undefined) {
      const lineSpan = document.createElement('span');
      lineSpan.className = 'badge badge-ghost badge-sm';
      lineSpan.textContent = t('files.lines', { count: counts.lines });
      link.appendChild(lineSpan);
    } else {
      const count =
        counts.rows ??
        (fileName === 'locations.geojson'
          ? getZoneFeatures(this.feed!).length
          : undefined);
      if (count !== undefined) {
        const countSpan = document.createElement('span');
        countSpan.className = 'badge badge-neutral badge-sm';
        countSpan.textContent = formatNumber(count);
        link.appendChild(countSpan);
      }
    }

    link.addEventListener('click', async (event) => {
      event.preventDefault();
      await this.navigateFiles(fileName);
    });

    listItem.appendChild(link);
    container.appendChild(listItem);
  }

  /**
   * A listed file's diff in diff mode: its dot, and for a table or
   * `locations.geojson` its counts by state. Null when it does not differ.
   */
  private fileDiffHtml(fileName: string): string | null {
    const summary = pageDiffSummary();
    const key = summary ? fileDiffKey(summary, fileName) : null;
    if (!summary || key === null) {
      return null;
    }
    const counts = summary[key];
    const { state, formatting } = fileDiffDot(counts);
    if (isDiffFile(key) && key !== GTFS_TABLES.LOCATIONS_GEOJSON) {
      return diffDot(state, formatting);
    }
    const tint = {
      added: 'text-success',
      changed: 'text-warning',
      removed: 'text-error',
    } as const;
    const parts = (['added', 'changed', 'removed'] as const)
      .filter((kind) => counts[kind] > 0)
      .map(
        (kind) =>
          `<span class="${tint[kind]}">${escapeHtml(t(`diff.${kind}`, { count: counts[kind] }))}</span>`
      );
    return `${diffDot(state, formatting)}${parts.join('<span class="opacity-50">,</span>')}`;
  }

  private async openFile(fileName: string) {
    // Show file editor view
    this.shownFile = fileName;
    await this.showFileEditor(fileName);

    // Update map if it's a spatial file
    if (fileName === GTFS_TABLES.STOPS || fileName === GTFS_TABLES.SHAPES) {
      this.mapController!.highlightFileData(fileName);
    }
  }

  // Method expected by Objects Navigation interface
  showFileInEditor(filename: string, rowId?: string): void {
    void openModal({ type: 'files', table: filename });

    console.log(
      `Opened ${filename} in editor${rowId ? ` for row ${rowId}` : ''}`
    );
  }

  showFileList() {
    this.shownFile = null;
    const listView = document.getElementById('file-list-view');
    const editorView = document.getElementById('file-editor-view');
    if (listView && editorView) {
      listView.classList.remove('hidden');
      editorView.classList.add('hidden');
    }

    // Drop the last-opened-file state so the list reads as a clean slate
    document
      .getElementById('file-list')
      ?.querySelectorAll('a.menu-active')
      .forEach((item) => item.classList.remove('menu-active'));

    const currentFileNameEl = document.getElementById('current-file-name');
    if (currentFileNameEl) {
      currentFileNameEl.textContent = t('common.none');
    }
  }

  async showFileEditor(fileName: string) {
    const listView = document.getElementById('file-list-view');
    const editorView = document.getElementById('file-editor-view');
    if (listView && editorView) {
      listView.classList.add('hidden');
      editorView.classList.remove('hidden');

      // Update file name display
      const currentFileNameEl = document.getElementById('current-file-name');
      if (currentFileNameEl) {
        currentFileNameEl.innerHTML = fileNameLink(fileName);
      }

      // Open file in editor
      await this.editor!.openFile(fileName);
    }
  }

  async createNewFeed() {
    if (!(await this.confirmReplaceFeed())) {
      return;
    }
    try {
      await createEmptyFeed(this.feed!, t('load.newEmpty'));
      this.editor!.clearEditor();
      await this.refreshAfterFeedSwap({ navigateHome: true });
      this.showFileList();

      notify.success(t('load.emptyCreated'));

      await showHelpPageOnce('getting-started', {
        continueLabel: t('help.new.start'),
      });
    } catch (error) {
      console.error('Error creating new GTFS feed:', error);
      notify.error(
        t('load.emptyFailed', { message: (error as Error).message })
      );
    }
  }

  /** Feed identity for the export filename: agency name, else feed publisher. */
  /**
   * Ask for a new feed_version when it still matches the imported one.
   *
   * Resolves true to go on with the export, false when cancelled. A feed with
   * no feed_info row exports without asking.
   */
  private async confirmFeedVersion(): Promise<boolean> {
    const feed = this.feed!;
    const feedInfo = feed.table('feed_info');
    if (feedInfo.length === 0) {
      return true;
    }
    const current = feedInfo[0].feed_version ?? '';
    const imported = feed.importFeedVersion;
    if (imported !== null && current !== imported) {
      return true;
    }

    const config = generateFieldConfigsFromSchema(
      GTFSSchemas[GTFS_TABLES.FEED_INFO],
      feedInfo[0],
      GTFS_TABLES.FEED_INFO
    ).find((c) => c.field === 'feed_version');
    if (!config) {
      throw new Error('[UI] feed_info has no feed_version field');
    }
    const draftId = 'export-feed-version';
    const errorId = 'export-feed-version-error';
    const field = await renderInlineEditableField({ ...config, draftId });
    openDraft(draftId, { feed_version: current });

    let proceed = false;
    const showError = (message: string) => {
      const el = document.getElementById(errorId);
      if (el) {
        el.textContent = message;
        el.classList.remove('hidden');
      }
    };
    await showModal({
      title: tHtml('export.versionTitle'),
      body: `
        <div class="space-y-3" data-export-feed-version>
          <p class="text-sm">${tHtml('export.versionBody')}</p>
          ${field}
          <p id="${errorId}" class="text-error text-sm hidden"></p>
        </div>
      `,
      enterAction: 0,
      escapeAction: 2,
      onMount: () => {
        const container = document.querySelector('[data-export-feed-version]');
        if (container) {
          openFieldForEdit(container, 'feed_version');
        }
      },
      actions: [
        {
          label: t('export.saveAndExport'),
          className: 'btn-primary',
          onClick: async () => {
            await flushInlineEdits();
            const draft = readDraft(draftId);
            if (draft.errors.feed_version) {
              showError(draft.errors.feed_version);
              return true;
            }
            const next = String(draft.values.feed_version ?? '');
            if (next === current) {
              showError(t('export.versionUnchanged'));
              return true;
            }
            await feed.apply([
              updateOp('feed_info', feedInfo[0], { feed_version: next }),
            ]);
            console.log(
              `[UI] Export: feed_version "${current}" -> "${next}", exporting`
            );
            proceed = true;
            return false;
          },
        },
        {
          label: t('export.anyway'),
          onClick: () => {
            console.log(
              `[UI] Export: feed_version "${current}" kept, exporting anyway`
            );
            proceed = true;
          },
        },
        {
          label: t('common.cancel'),
          className: 'btn-ghost',
          onClick: () => {
            console.log('[UI] Export: cancelled at the feed_version prompt');
          },
        },
      ],
    });
    closeDraft(draftId);
    return proceed;
  }

  /**
   * List the feed's errors before an export, with links into Check.
   *
   * Resolves true to go on with the export. Brings the issues up to date first
   * so the list describes the feed being exported. Export is never blocked:
   * "Export anyway" always goes on.
   */
  private async confirmExportErrors(): Promise<boolean> {
    if (feedIssuesNeedRefresh()) {
      feedProgressIndicator.startLoading('export', t('export.checking'));
      try {
        // A pass discarded because the feed moved on leaves the issues stale.
        do {
          await refreshFeedIssuesIfStale();
        } while (feedIssuesNeedRefresh());
      } finally {
        feedProgressIndicator.finishLoading('export');
      }
    }
    const rows = getFeedIssueGroups()
      .filter((group) => group.severity === 'error')
      .map(feedIssueListRow);
    const errors = rows.reduce((sum, row) => sum + row.count, 0);
    if (errors === 0) {
      return true;
    }

    // Widened by hand: TS cannot see the onClick closures assigning it.
    let choice = 'cancel' as 'export' | 'check' | 'cancel';
    let checkKey: string | undefined;
    await showModal({
      title: t('export.errorsTitle', { count: errors }),
      body: `
        <div class="space-y-3" data-export-errors>
          <p class="text-sm">${t('export.errorsBody')}</p>
          ${renderIssueList(rows)}
        </div>
      `,
      escapeAction: 2,
      onMount: (close) => {
        document
          .querySelector('[data-export-errors]')
          ?.addEventListener('click', (event) => {
            const row = (event.target as Element).closest<HTMLElement>(
              '[data-issue-open]'
            );
            if (row?.dataset.issueOpen) {
              choice = 'check';
              checkKey = row.dataset.issueOpen;
              close();
            }
          });
      },
      actions: [
        {
          label: t('export.anyway'),
          className: 'btn-warning',
          onClick: () => {
            choice = 'export';
          },
        },
        {
          label: t('check.open'),
          className: 'btn-primary',
          onClick: () => {
            choice = 'check';
          },
        },
        {
          label: t('common.cancel'),
          className: 'btn-ghost',
          onClick: () => {
            choice = 'cancel';
          },
        },
      ],
    });
    console.log(`[UIController] export with ${errors} errors: ${choice}`);
    if (choice === 'check') {
      openCheck(checkKey);
    }
    return choice === 'export';
  }

  /**
   * Ask before a load replaces a feed that has edits.
   *
   * Resolves true to go on with the load. Only in-session loads ask: at boot
   * the continue card already shows the edit count. "Export first" exports and
   * resolves false, so the load is started again once the copy is saved.
   */
  private async confirmReplaceFeed(): Promise<boolean> {
    // A stored feed keeps its edits when another is loaded; only a session
    // without storage loses them.
    const count =
      this.feed?.isOpen && this.feed.persistence === 'session'
        ? this.feed.version
        : 0;
    if (count === 0) {
      return true;
    }

    // Widened by hand: TS cannot see the onClick closures assigning it.
    let choice = 'cancel' as 'replace' | 'export' | 'cancel';
    await showModal({
      title: t('load.replaceTitle'),
      body: `<p class="text-sm">${t('load.replaceBody', { count })}</p>`,
      escapeAction: 2,
      actions: [
        {
          label: t('load.replaceConfirm'),
          className: 'btn-error',
          onClick: () => {
            choice = 'replace';
          },
        },
        {
          label: t('load.exportFirst'),
          className: 'btn-primary',
          onClick: () => {
            choice = 'export';
          },
        },
        {
          label: t('common.cancel'),
          className: 'btn-ghost',
          onClick: () => {
            choice = 'cancel';
          },
        },
      ],
    });
    console.log(`[UIController] replace feed: ${choice} (${count} edits)`);

    if (choice === 'export') {
      await this.exportGTFS();
    }
    return choice === 'replace';
  }

  async exportGTFS() {
    if (
      !this.feed?.isOpen ||
      !Object.values(await this.feed.read('counts')).some((n) => n > 0)
    ) {
      notify.warning(t('export.noData'));
      return;
    }

    // Save current file changes
    this.editor!.saveCurrentFileChanges();

    if (!(await this.confirmExportErrors())) {
      return;
    }
    if (!(await this.confirmFeedVersion())) {
      return;
    }

    console.log('[UIController] export started');
    const controller = new AbortController();
    feedProgressIndicator.startLoading('export', t('export.preparing'), {
      onCancel: () => controller.abort(),
    });
    try {
      const blob = await this.feed.exportZip({
        signal: controller.signal,
        onProgress: (p) =>
          feedProgressIndicator.updateProgress(
            'export',
            p.totalRows > 0 ? Math.min(100, (100 * p.rows) / p.totalRows) : 0,
            { html: tHtml('export.writing', { file: p.file }) }
          ),
      });
      downloadBlob(
        blob,
        buildExportFilename(this.feed ? feedDisplayName(this.feed) : undefined)
      );
      notify.success(t('export.done'));
      await showHelpPageOnce('publishing');
    } catch (error) {
      if (error instanceof LoadCancelledError) {
        notify.info(t('export.cancelled'));
        return;
      }
      console.error('Error exporting GTFS:', error);
      notify.error(t('export.failed', { message: (error as Error).message }));
    } finally {
      feedProgressIndicator.finishLoading('export');
    }
  }

  /**
   * Set up map controller callbacks
   */
  setupMapCallbacks() {
    if (this.mapController) {
      // Set up mode change callback to update UI
      this.mapController.setModeChangeCallback(() => {
        this.updateMapToolButtonState();
      });
      // Update pathway button when station expand state changes
      this.mapController.setCallbacks({
        onStationExpandChange: () => {
          this.updateMapToolButtonState();
        },
      });
    }
  }

  /**
   * Toggle add stop mode on the map
   */
  toggleAddStopMode() {
    if (!this.mapController) {
      console.warn('Map controller not initialized');
      return;
    }

    // Toggle the mode
    this.mapController.toggleAddStopMode();

    // Update button state
    this.updateMapToolButtonState();
  }

  /**
   * Toggle add pathway mode on the map
   */
  toggleAddPathwayMode() {
    if (!this.mapController) {
      console.warn('Map controller not initialized');
      return;
    }
    this.mapController.toggleAddPathwayMode();
    this.updateMapToolButtonState();
  }

  /**
   * Update the map tool button states based on current map mode
   */
  updateMapToolButtonState() {
    if (!this.mapController) {
      return;
    }
    const mode = this.mapController.getCurrentMode();
    const pointerBtn = document.getElementById('pointer-btn');
    const addStopBtn = document.getElementById('add-stop-btn');
    const addPathwayBtn = document.getElementById(
      'add-pathway-btn'
    ) as HTMLButtonElement | null;
    const addPathwayTooltip = document.getElementById('add-pathway-tooltip');
    pointerBtn?.classList.toggle('btn-primary', mode === MapMode.NAVIGATE);

    // Applies the persisted preference on boot as well as later toggles.
    syncAutoZoomControl(this.mapController.isAutoZoomEnabled());

    addStopBtn?.classList.toggle('btn-primary', mode === MapMode.ADD_STOP);
    if (addPathwayBtn) {
      const hasExpandedStation = !!this.mapController.getExpandedStationId();
      addPathwayBtn.disabled = !hasExpandedStation;
      addPathwayBtn.classList.toggle(
        'btn-primary',
        mode === MapMode.ADD_PATHWAY
      );
      if (addPathwayTooltip) {
        addPathwayTooltip.setAttribute(
          'title',
          mode === MapMode.ADD_PATHWAY
            ? t('shell.addPathwayActive')
            : hasExpandedStation
              ? t('shell.addPathway')
              : t('shell.addPathwayExpand')
        );
      }
    }
  }
}
