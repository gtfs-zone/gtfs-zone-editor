/**
 * Timetable Modal
 *
 * The timetable is a modal, not a page: it takes the screen over so a wide
 * grid has room, and closing it returns to whatever page the user opened it
 * from.
 *
 * Two things keep it in sync while it is open, neither of which reopens it:
 * - a navigation handler, for the selector bar repointing it at another route,
 *   service or direction, or the hash naming another trip (the router leaves
 *   a modal of the same type alone);
 * - a patch handler, for every recorded edit, since the browse panel behind
 *   the modal no longer renders the timetable.
 *
 * Both funnel into `refreshCurrentTimetable`, which replaces `#schedule-view`
 * in place and carries the scroll position, the open cell editor and the grid
 * selection across the rebuild.
 */

import type { ScheduleController } from './schedule-controller';
import type { EditorFeed } from '../feed/editor-feed';
import type { NavigationEvent } from 'gtfs-zone-web-common/ui/page-state-manager';
import { PageState, TimetableModalState } from '../types/page-state';
import { getPageStateManager } from './page-state-manager';
import { showModal } from 'gtfs-zone-web-common/ui/modal-utils';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import { t } from '../i18n/messages';
import {
  dropTripInState,
  resolveTripTarget,
  timetableNavigation,
} from '../utils/timetable-trip';

export interface TimetableModalDeps {
  scheduleController: ScheduleController;
  feed: EditorFeed;
}

/** Room for a wide grid: the modal is the timetable, not a dialog about it. */
const BOX_CLASS = 'max-w-none w-[98vw] h-[95vh] max-h-none';

/**
 * Point `modal` at the timetable its trip runs in, warning when the trip is
 * missing or elsewhere, and rewrite the hash (no history entry) when that
 * changed the state. The result names a trip only when it is to be focused.
 */
async function resolveHashTrip(
  feed: EditorFeed,
  modal: TimetableModalState
): Promise<TimetableModalState> {
  if (modal.trip_id === undefined) {
    return modal;
  }
  const [trip] = await feed.byKeys('trips', [modal.trip_id]);
  const { state, warning } = resolveTripTarget(modal, trip ?? null);
  if (warning) {
    console.warn(
      `[TimetableModal] ${warning.key} for trip ${warning.params.trip}`,
      state
    );
    notify.warning(t(warning.key, warning.params));
  }
  if (JSON.stringify(state) !== JSON.stringify(modal)) {
    getPageStateManager().rewrite((current) =>
      current.modal?.type === 'timetable' ? { ...current, modal: state } : null
    );
  }
  return state;
}

/**
 * Drop `modal_trip` from the hash (no history entry) when an edit that
 * wrote `trips` left the feed without the trip it names.
 */
async function dropDeletedHashTrip(
  feed: EditorFeed,
  tables: string[]
): Promise<void> {
  const modal = getPageStateManager().getPageState().modal;
  if (
    modal?.type !== 'timetable' ||
    modal.trip_id === undefined ||
    !tables.includes('trips')
  ) {
    return;
  }
  const trip_id = modal.trip_id;
  const [trip] = await feed.byKeys('trips', [trip_id]);
  if (trip) {
    return;
  }
  const dropped = getPageStateManager().rewrite((state) =>
    dropTripInState(state, trip_id)
  );
  if (dropped) {
    console.log(`[TimetableModal] trip ${trip_id} deleted, dropped from hash`);
  }
}

/**
 * Open the timetable modal and resolve once it closes.
 *
 * Resolves immediately, without opening anything, when the feed has no
 * timetable to show; the router then clears the modal out of the hash.
 */
export async function showTimetableModal(
  deps: TimetableModalDeps,
  modal: TimetableModalState
): Promise<void> {
  const { scheduleController, feed } = deps;

  const resolved = await resolveHashTrip(feed, modal);
  const target = await scheduleController.resolveTimetableTarget(resolved);
  if (!target) {
    notify.warning(t('tt.noTrips'));
    return;
  }
  // Scrolled to by applyTimetableSelection in onMount.
  scheduleController.pendingTripFocus = resolved.trip_id ?? null;

  const body = await scheduleController.renderSchedule(
    target.route_id,
    target.service_id,
    target.direction_id
  );

  const rebuild = (next?: TimetableModalState) => {
    // Scrolled to by applyTimetableSelection after the rebuild.
    scheduleController.pendingTripFocus = next?.trip_id ?? null;
    scheduleController
      .refreshCurrentTimetable(
        next && {
          route_id: next.route_id,
          service_id: next.service_id,
          ...(next.direction_id !== undefined && {
            direction_id: next.direction_id,
          }),
        }
      )
      .catch((e: unknown) =>
        console.error('[TimetableModal] rebuild failed:', e)
      );
  };

  // A hash change that keeps the modal open: the selector bar, a link, or a
  // back/forward step. Another timetable rebuilds; another trip in the one
  // shown is focused in place.
  let closed = false;
  let navigationSeq = 0;
  const followNavigation = async (next: TimetableModalState) => {
    const seq = ++navigationSeq;
    const target = await resolveHashTrip(feed, next);
    if (closed || seq !== navigationSeq) {
      return;
    }
    const action = timetableNavigation(
      scheduleController.shownTimetable(),
      target
    );
    console.log(`[TimetableModal] navigation: ${action.kind}`, target);
    if (action.kind === 'rebuild') {
      rebuild(target);
    } else if (action.kind === 'focus') {
      scheduleController.focusTrip(action.trip_id);
    }
  };
  const onNavigate = (event: NavigationEvent<PageState>) => {
    const next = event.to.modal;
    if (next?.type === 'timetable') {
      followNavigation(next).catch((e: unknown) =>
        console.error('[TimetableModal] following navigation failed:', e)
      );
    }
  };
  getPageStateManager().addNavigationHandler(onNavigate);

  const offEdit = feed.onEdit((e) => {
    rebuild();
    dropDeletedHashTrip(feed, e.tables).catch((err: unknown) =>
      console.error('[TimetableModal] dropping deleted trip failed:', err)
    );
  });

  try {
    await showModal({
      title: t('tt.title'),
      body,
      actions: [{ label: t('common.close'), onClick: () => {} }],
      escapeAction: 0,
      boxClassName: BOX_CLASS,
      onMount: () => scheduleController.applyTimetableSelection(),
    });
  } finally {
    closed = true;
    scheduleController.closeStopTimePopover();
    getPageStateManager().removeNavigationHandler(onNavigate);
    offEdit();
  }
}
