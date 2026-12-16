/**
 * The Check modal: every feed issue in one place, in two levels.
 *
 * Level 1 lists the issue groups in one list, by severity (`ui/issue-list`); a click opens
 * level 2, that group's instances (`ui/instance-list`), where the group's
 * actions run on the selected instances only. The open group lives in
 * `modal_table` and an optional row in `modal_row` (an entity page's issue
 * marker opens its whole group scrolled to that row, selected), so
 * Back/Forward moves between the levels. The modal follows
 * every publish of the issues, so a fix drops its rows and the counts update.
 *
 * Until the loaded feed's first pass publishes, level 1 shows that pass's
 * progress; later passes show only a thin bar above the last result.
 *
 * Also owns the navbar Check badge (open errors plus warnings, a spinner until
 * the first result).
 */

import {
  renderCloseIcon,
  showModal,
} from 'gtfs-zone-web-common/ui/modal-utils';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type { NavigationEvent } from 'gtfs-zone-web-common/ui/page-state-manager';
import { NAVBAR_BADGE_CLASS } from 'gtfs-zone-web-common/ui/navbar-actions';
import {
  setIssueNavbarBadge,
  renderIssueList,
} from 'gtfs-zone-web-common/ui/issue-list';
import {
  mountInstanceList,
  type InstanceListHandle,
} from 'gtfs-zone-web-common/ui/instance-list';
import type { EditableTableDeps } from './editable-table';
import {
  feedIssueInstances,
  feedIssueGroupLabel,
  feedIssueListRow,
  feedIssueRule,
  feedIssuePassGateOpen,
  feedIssuesFromLoadedFeed,
  feedIssuesNeedRefresh,
  getFeedIssueGroup,
  getFeedIssueGroups,
  getFeedIssuePassProgress,
  getIssueAction,
  getIssueActions,
  groupKey,
  onFeedIssuePassProgress,
  onFeedIssuesPublished,
  refreshFeedIssuesIfStale,
  type IssueGroup,
} from './feed-issues';
import {
  onDeepValidationChange,
  renderDeepControls,
  runDeepValidation,
} from './check-deep';
import { openModal } from './navigation-actions';
import { getPageStateManager } from './page-state-manager';
import type { PageState } from '../types/page-state';
import { renderModalLoading } from '../utils/modal-loading';
import { formatDistance, getUnits } from '../utils/units';
import {
  SIMPLIFY_LEVELS,
  getShapeTolerance,
  setShapeTolerance,
  shapeToleranceLevel,
} from '../utils/shape-tolerance';
import { t, tHtml } from '../i18n/messages';

const BODY_ID = 'check-modal-body';

/**
 * Where Check was when an instance link took the user to its page: the issue,
 * the row scope, the list's filter, selection and chosen fix, and how far it
 * was scrolled.
 * Kept in memory across navigation; the "Back to Check" chip in the sidebar
 * reopens Check there.
 */
interface CheckReturn {
  key: string;
  row?: string;
  needle: string;
  selected: string[];
  action?: string;
  /** Rows drawn when it was left, so the scroll position can be reached. */
  rows: number;
  scrollTop: number;
}

let checkReturn: CheckReturn | null = null;

/** The return the next level 2 draw restores, set by the chip. */
let pendingRestore: CheckReturn | null = null;

/** The "Back to Check" chip, or nothing when there is no Check to return to. */
export function renderBackToCheckChip(): string {
  if (!checkReturn) {
    return '';
  }
  return `
    <div class="px-2 pt-2" data-back-to-check>
      <div class="flex items-center gap-1">
        <button type="button" class="btn btn-xs btn-outline flex-1 justify-start" data-back-to-check-open>${escapeHtml(t('check.back'))}</button>
        <button type="button" class="btn btn-xs btn-ghost btn-square" data-back-to-check-dismiss aria-label="${escapeHtml(t('common.close'))}" title="${escapeHtml(t('common.close'))}">${renderCloseIcon('h-3 w-3')}</button>
      </div>
    </div>`;
}

/** Forget the Check to return to, and take its chip off the page. */
export function clearCheckReturn(): void {
  if (checkReturn) {
    console.log(`[CheckModal] dropping the return to ${checkReturn.key}`);
  }
  checkReturn = null;
  for (const chip of document.querySelectorAll('[data-back-to-check]')) {
    chip.remove();
  }
}

/** Reopen Check where the user left it for an instance's page. */
function returnToCheck(): void {
  const back = checkReturn;
  if (!back) {
    return;
  }
  console.log(
    `[CheckModal] back to ${back.key}${back.row === undefined ? '' : ` for row ${back.row}`}`
  );
  pendingRestore = back;
  clearCheckReturn();
  openCheck(back.key, back.row);
}

/**
 * Open the Check modal, on one group's instances when `key` is given, and on
 * that group's instances for one row when `row` is too.
 */
export function openCheck(key?: string, row?: string): void {
  void openModal({
    type: 'check',
    ...(key && { table: key }),
    ...(key && row !== undefined && { row }),
  });
}

/**
 * Open Check from the issue markers the entity pages and the timetable carry
 * (`data-check-issue`, `data-check-row`).
 */
export function initCheckLinks(): void {
  document.addEventListener('click', (event) => {
    const target = event.target as Element;
    if (target.closest('[data-back-to-check-open]')) {
      returnToCheck();
    } else if (target.closest('[data-back-to-check-dismiss]')) {
      clearCheckReturn();
    }
  });
  document.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element).closest<HTMLElement>(
        '[data-check-issue]'
      );
      if (!link?.dataset.checkIssue) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      console.log(
        `[CheckModal] opening ${link.dataset.checkIssue} for row ${link.dataset.checkRow ?? '(all)'}`
      );
      openCheck(link.dataset.checkIssue, link.dataset.checkRow);
      // Capture phase, so a host's own click handler (a timetable cell, a field
      // box) does not also act on the marker.
    },
    true
  );
}

/**
 * Follow an instance's link. Navigating away closes the modal; a timetable
 * link opens the timetable over the current page instead.
 */
function navigateToHref(href: string): void {
  const state = getPageStateManager().urlToPageState(href.replace(/^#/, ''));
  console.log(`[CheckModal] opening ${href}`);
  if (state.modal?.type === 'timetable') {
    void openModal(state.modal);
    return;
  }
  void getPageStateManager().navigateTo(state);
}

const CHECK_BADGE_ID = 'check-count-badge';

/**
 * Set the navbar badge: a spinner until the loaded feed's first result, then
 * red with errors open, amber with warnings only.
 */
function updateCheckBadge(): void {
  if (!feedIssuesFromLoadedFeed()) {
    const el = document.getElementById(CHECK_BADGE_ID);
    if (el) {
      el.className = `${NAVBAR_BADGE_CLASS} badge-ghost`;
      el.innerHTML = '<span class="loading loading-spinner loading-xs"></span>';
      el.title = t('check.pass.starting');
    }
    return;
  }
  setIssueNavbarBadge(
    CHECK_BADGE_ID,
    getFeedIssueGroups().map(feedIssueListRow)
  );
}

/** Keep the navbar badge on the last published issues. */
export function initCheckBadge(): void {
  onFeedIssuesPublished(updateCheckBadge);
  onFeedIssuePassProgress(updateCheckBadge);
  updateCheckBadge();
}

/**
 * The pass's progress: before the loaded feed's first result, a bar with the
 * pass name (or "Waiting for the map" while the map holds passes); after it, a
 * thin bar while a pass runs, else an empty placeholder.
 */
function renderPassProgress(): string {
  const progress = getFeedIssuePassProgress();
  const value = Math.round((progress?.value ?? 0) * 100);
  if (feedIssuesFromLoadedFeed()) {
    return progress && !progress.waiting
      ? `<progress class="progress progress-primary w-full h-1 block mb-2" value="${value}" max="100" data-check-progress></progress>`
      : '<div class="hidden" data-check-progress></div>';
  }
  let text: string;
  if (progress?.waiting) {
    text = t('check.pass.waiting');
  } else if (progress?.pass) {
    text = t('check.pass.running', {
      pass: t(`check.pass.${progress.pass}` as 'check.pass.routes'),
    });
  } else {
    text = t('check.pass.starting');
  }
  return `
    <div class="flex flex-col gap-1 py-6" data-check-progress>
      <progress class="progress progress-primary w-full" value="${value}" max="100"></progress>
      <p class="text-xs opacity-60">${escapeHtml(text)}</p>
    </div>`;
}

/**
 * shape_simplifiable's tolerance slider and the note that states it. Moving it
 * updates the note; releasing it stores the stop and re-runs the check, whose
 * publish re-lists the open group.
 */
function shapeToleranceControls(): HTMLElement {
  const note = (metres: number): string =>
    tHtml('issues.shapesSimplifyNote', {
      distance: formatDistance(metres, getUnits()),
    });
  const el = document.createElement('div');
  el.className = 'flex flex-col gap-1';
  el.innerHTML = `
    <p class="text-xs opacity-60" data-tolerance-note>${note(getShapeTolerance())}</p>
    <label class="text-xs font-medium" for="check-shape-tolerance">${escapeHtml(t('issues.simplifyTolerance'))}</label>
    <input id="check-shape-tolerance" class="range range-primary range-xs w-full" type="range" min="0" max="${SIMPLIFY_LEVELS.length - 1}" step="1" value="${shapeToleranceLevel()}" />
    <div class="flex justify-between text-xs text-base-content/60 px-1">
      ${SIMPLIFY_LEVELS.map((metres) => `<span>${escapeHtml(formatDistance(metres, getUnits()))}</span>`).join('')}
    </div>
  `;
  const slider = el.querySelector<HTMLInputElement>('input')!;
  const noteEl = el.querySelector<HTMLElement>('[data-tolerance-note]')!;
  const chosen = (): number => SIMPLIFY_LEVELS[Number(slider.value)];
  slider.addEventListener('input', () => {
    noteEl.innerHTML = note(chosen());
  });
  slider.addEventListener('change', () => {
    const metres = chosen();
    if (metres === getShapeTolerance()) {
      return;
    }
    setShapeTolerance(metres);
    slider.disabled = true;
    noteEl.innerHTML = tHtml('issues.simplifyChecking', {
      distance: formatDistance(metres, getUnits()),
    });
    refreshFeedIssuesIfStale()
      .catch((error: unknown) => {
        console.error('[CheckModal] shape tolerance re-check failed:', error);
        notify.error(t('page.loadFailed'));
      })
      .finally(() => {
        slider.disabled = false;
        // Back to the stored stop, which a failed pass may not match.
        slider.value = String(shapeToleranceLevel());
        noteEl.innerHTML = note(getShapeTolerance());
      });
  });
  return el;
}

/**
 * Confirm and run one action on the selected instances of one group. Re-reads
 * the group first, so the count in the confirm and the rows the action touches
 * are those of the feed as it is now; ids no longer present, and instances the
 * fix no longer previews a change for, are skipped.
 */
async function runCheckAction(
  key: string,
  actionId: string,
  ids: string[],
  deps: EditableTableDeps
): Promise<void> {
  await refreshFeedIssuesIfStale();
  const group = getFeedIssueGroup(key);
  const action = group && getIssueAction(group, actionId);
  if (!group || !action) {
    console.warn(`[CheckModal] ${actionId} on ${key}: issue or action is gone`);
    notify.warning(t('issues.gone'));
    return;
  }
  const wanted = new Set(ids);
  const items = feedIssueInstances(group).filter(
    (item) =>
      item.entity && item.instance.change && wanted.has(item.instance.id)
  );
  const entities = items.map((item) => item.entity!);
  if (entities.length === 0) {
    console.warn(`[CheckModal] ${actionId} on ${key}: selection is gone`);
    notify.warning(t('issues.gone'));
    return;
  }

  const applyText = action.apply(items.map((item) => item.instance));
  let confirmed = false;
  await showModal({
    title: t('issues.confirmTitle', { label: escapeHtml(applyText) }),
    body: `<p>${action.confirm(entities)}</p>`,
    actions: [
      { label: t('common.cancel'), className: 'btn-ghost', onClick: () => {} },
      {
        label: escapeHtml(applyText),
        className: action.destructive ? 'btn-error' : 'btn-primary',
        onClick: () => {
          confirmed = true;
        },
      },
    ],
    escapeAction: 0,
    enterAction: 1,
    boxClassName: 'max-w-md',
  });
  if (!confirmed) {
    console.log(`[CheckModal] ${actionId} on ${key} cancelled`);
    return;
  }

  console.log(
    `[CheckModal] running ${actionId} on ${key} (${entities.length} of ${group.entities.length})`
  );
  try {
    notify.success(await action.run(entities, deps));
  } catch (error) {
    console.error(`[CheckModal] ${actionId} on ${key} failed:`, error);
    notify.error(t('check.actionFailed', { label: action.label }));
    return;
  }
  // The patch moved the feed version: the re-check publishes, and the open
  // list follows the publish.
  await refreshFeedIssuesIfStale();
}

/**
 * The Check modal, opened by the modal router on `modal=check`. `initialKey`
 * is the group `modal_table` names, if any, and `initialRow` the row
 * `modal_row` reveals in it.
 */
export async function showCheckModal(
  deps: EditableTableDeps,
  initialKey?: string,
  initialRow?: string
): Promise<void> {
  /** The group level 2 shows; undefined on level 1. */
  let openKey: string | undefined;
  /** The row level 2 opened on; undefined when opened from level 1. */
  let openRow: string | undefined;
  let instanceList: InstanceListHandle | null = null;
  /** Re-reads the open group's instances after a publish (level 2 only). */
  let refreshItems: (() => void) | null = null;

  const body = (): HTMLElement | null => document.getElementById(BODY_ID);

  const dropInstanceList = (): void => {
    instanceList?.destroy();
    instanceList = null;
  };

  /**
   * Level 1: the pass's progress and the deeper validation stay put above the
   * issue list, which scrolls on its own. A publish redraws only the list, so
   * its scroll position holds.
   */
  const renderLevel1 = (root: HTMLElement): void => {
    const list = renderIssueList(getFeedIssueGroups().map(feedIssueListRow));
    const existing = root.querySelector('[data-check-issues]');
    if (existing) {
      existing.innerHTML = list;
      return;
    }
    // Opaque, so Chrome scrolls it on the compositor at 1x DPI.
    root.innerHTML = `
      ${renderPassProgress()}
      ${renderDeepControls(deps.feed)}
      <div class="flex-1 min-h-0 overflow-y-auto bg-base-100" data-check-issues>${list}</div>
    `;
  };

  const renderLevel2 = (
    root: HTMLElement,
    group: IssueGroup,
    row: string | undefined
  ): void => {
    const key = groupKey(group);
    const { label, note } = feedIssueGroupLabel(group);
    const items = feedIssueInstances(group);
    const rule = feedIssueRule(group.code);
    const restore =
      pendingRestore?.key === key && pendingRestore.row === row
        ? pendingRestore
        : null;
    pendingRestore = null;
    // The row's instances: the first is scrolled to, the fixable ones are
    // selected. A restore brings back its own scroll and selection instead.
    const ofRow =
      row === undefined || restore
        ? []
        : items.filter((item) => item.entity?.id === row);
    if (row !== undefined && !restore && ofRow.length === 0) {
      console.warn(`[CheckModal] row ${row} has no instance in ${key}`);
    }
    root.innerHTML = `<div class="flex flex-col flex-1 min-h-0" data-check-instances></div>`;
    instanceList = mountInstanceList(
      root.querySelector<HTMLElement>('[data-check-instances]')!,
      {
        titleHtml: label,
        severity: group.severity,
        ...(group.code === 'shape_simplifiable'
          ? { controls: shapeToleranceControls() }
          : { whyHtml: note }),
        ...(rule && { rule }),
        instances: items.map((item) => item.instance),
        ...(restore && {
          initial: {
            needle: restore.needle,
            selected: restore.selected,
            action: restore.action,
          },
          initialRows: restore.rows,
        }),
        ...(ofRow.length > 0 && {
          initial: {
            selected: ofRow
              .filter((item) => item.instance.change !== undefined)
              .map((item) => item.instance.id),
          },
          reveal: ofRow[0].instance.id,
        }),
        actions: getIssueActions(group).map((action) => ({
          id: action.id,
          label: action.label,
          apply: action.apply,
          destructive: action.destructive,
        })),
        onBack: () => openCheck(),
        onOpen: (_instance, href) => {
          const listRoot = root.querySelector<HTMLElement>(
            '[data-check-instances]'
          );
          const scroller = listRoot?.querySelector(
            '[data-instance-list]'
          )?.parentElement;
          const state = instanceList?.state();
          checkReturn = {
            key,
            row,
            needle: state?.needle ?? '',
            selected: state?.selected ?? [],
            action: state?.action,
            rows:
              listRoot?.querySelectorAll('[data-instance-list] > li').length ??
              0,
            scrollTop: scroller?.scrollTop ?? 0,
          };
          navigateToHref(href);
        },
        onAction: (actionId, ids) => runCheckAction(key, actionId, ids, deps),
      }
    );
    if (restore && restore.scrollTop > 0) {
      // After the lazy list has drawn the restored rows.
      requestAnimationFrame(() => {
        const scroller = root.querySelector(
          '[data-instance-list]'
        )?.parentElement;
        if (scroller) {
          scroller.scrollTop = restore.scrollTop;
        }
      });
    }
    // Re-labels the open list from each publish, keeping the selection.
    refreshItems = () => {
      const fresh = getFeedIssueGroup(key);
      instanceList?.setInstances(
        fresh ? feedIssueInstances(fresh).map((item) => item.instance) : []
      );
    };
  };

  /** Draws the level `key` and `row` name, from the last published issues. */
  const show = (key: string | undefined, row: string | undefined): void => {
    const root = body();
    if (!root) {
      return;
    }
    dropInstanceList();
    refreshItems = null;
    const group = key === undefined ? undefined : getFeedIssueGroup(key);
    if (key !== undefined && !group) {
      console.warn(`[CheckModal] no issue ${key}, showing the list`);
    }
    openKey = group ? key : undefined;
    openRow = group ? row : undefined;
    console.log(
      `[CheckModal] showing ${openKey ?? 'the issue list'}${openRow === undefined ? '' : ` for row ${openRow}`}`
    );
    if (group) {
      renderLevel2(root, group, openRow);
    } else {
      renderLevel1(root);
    }
  };

  /**
   * Draws from the last result while a pass catches up with edits, and
   * follows its publish. Before the loaded feed's first result it shows that
   * pass's progress, waits for the map to release passes, then draws.
   */
  const showWhenCurrent = async (
    key: string | undefined,
    row: string | undefined
  ): Promise<void> => {
    const fromLoadedFeed = feedIssuesFromLoadedFeed();
    const root = body();
    if (fromLoadedFeed) {
      show(key, row);
    } else if (root) {
      dropInstanceList();
      root.innerHTML = renderPassProgress();
      await feedIssuePassGateOpen();
    }
    // A pass discarded because the feed moved on leaves the issues stale.
    while (body() && feedIssuesNeedRefresh()) {
      await refreshFeedIssuesIfStale();
    }
    if (!fromLoadedFeed && body()) {
      show(key, row);
    }
  };

  const onNavigate = (event: NavigationEvent<PageState>): void => {
    const modal = event.to.modal;
    if (
      modal?.type === 'check' &&
      (modal.table !== openKey || modal.row !== openRow)
    ) {
      show(modal.table, modal.row);
    }
  };

  const onPublished = (): void => {
    if (openKey === undefined) {
      const root = body();
      if (root) {
        renderLevel1(root);
      }
    } else {
      refreshItems?.();
    }
  };

  /** Redraws the pass's progress in place, where the level shows it. */
  const onPassProgress = (): void => {
    const el = body()?.querySelector('[data-check-progress]');
    if (el) {
      el.outerHTML = renderPassProgress();
    }
  };

  /** Redraws the deeper validation's controls in place on level 1. */
  const onDeepChange = (): void => {
    const el = body()?.querySelector('[data-check-deep]');
    if (el) {
      el.outerHTML = renderDeepControls(deps.feed);
    }
  };

  const onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-check-deep-run]')) {
      runDeepValidation(deps.feed).catch((error: unknown) => {
        console.error('[CheckModal] deeper validation failed:', error);
        notify.error(t('check.deep.failed'));
      });
      return;
    }
    const row = target.closest<HTMLElement>('[data-issue-open]');
    if (row?.dataset.issueOpen) {
      openCheck(row.dataset.issueOpen);
    }
  };

  getPageStateManager().addNavigationHandler(onNavigate);
  const unsubscribe = onFeedIssuesPublished(onPublished);
  const unsubscribeDeep = onDeepValidationChange(onDeepChange);
  const unsubscribeProgress = onFeedIssuePassProgress(onPassProgress);
  try {
    await showModal({
      title: t('check.title'),
      body: `<div id="${BODY_ID}" class="flex flex-col flex-1 min-h-0">${renderModalLoading()}</div>`,
      boxClassName: 'max-w-3xl h-[80vh]',
      bodyScroll: false,
      escapeAction: 0,
      actions: [{ label: t('common.close'), onClick: () => {} }],
      onMount: () => {
        body()?.addEventListener('click', onClick);
        void showWhenCurrent(initialKey, initialRow).catch((error: unknown) => {
          console.error('[CheckModal] check failed:', error);
          const root = body();
          if (root) {
            root.innerHTML = `<p class="text-error text-sm">${escapeHtml(t('page.loadFailed'))}</p>`;
          }
        });
      },
    });
  } finally {
    dropInstanceList();
    unsubscribe();
    unsubscribeDeep();
    unsubscribeProgress();
    getPageStateManager().removeNavigationHandler(onNavigate);
  }
}
