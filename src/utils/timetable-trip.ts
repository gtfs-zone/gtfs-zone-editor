import {
  timetableModalState,
  type PageState,
  type TimetableModalState,
} from '../types/page-state';

/** The `trips.txt` fields that place a trip in a timetable. */
interface TripPlacement {
  route_id?: string;
  service_id?: string;
  direction_id?: string;
}

/** What to open for a timetable modal state that names a trip. */
export interface TripTarget {
  /** State to open; carries `trip_id` only when the trip is to be focused. */
  state: TimetableModalState;
  warning?: {
    key: 'tt.tripNotFound' | 'tt.tripNotInRoute';
    params: { trip: string };
  };
}

/**
 * Resolve the timetable to open for `modal` given the row of its `trip_id`
 * (null when the feed has no such trip).
 *
 * - No trip named: `modal` as is.
 * - Trip missing: `modal` without the trip, warning `tt.tripNotFound`.
 * - No direction in `modal`: takes the trip's `direction_id` (empty is none).
 * - Trip on another route, service or direction: the trip's own timetable,
 *   warning `tt.tripNotInRoute`.
 */
export function resolveTripTarget(
  modal: TimetableModalState,
  trip: TripPlacement | null
): TripTarget {
  const { trip_id } = modal;
  if (trip_id === undefined) {
    return { state: modal };
  }
  if (!trip) {
    return {
      state: timetableModalState(
        modal.route_id,
        modal.service_id,
        modal.direction_id
      ),
      warning: { key: 'tt.tripNotFound', params: { trip: trip_id } },
    };
  }

  const route_id = trip.route_id ?? '';
  const service_id = trip.service_id ?? '';
  const direction_id = trip.direction_id ?? '';
  const state = timetableModalState(
    route_id,
    service_id,
    direction_id,
    trip_id
  );
  const elsewhere =
    route_id !== modal.route_id ||
    service_id !== modal.service_id ||
    (modal.direction_id !== undefined && modal.direction_id !== direction_id);
  return elsewhere
    ? {
        state,
        warning: { key: 'tt.tripNotInRoute', params: { trip: trip_id } },
      }
    : { state };
}

/** Geometry for scrolling a trip column into view, all in pixels. */
export interface TripColumnScrollInput {
  /** Column's left edge in the scroll container's content. */
  columnLeft: number;
  columnWidth: number;
  /** Sticky label column covering the container's left edge. */
  frozenWidth: number;
  /** Container's visible width (clientWidth). */
  viewportWidth: number;
  /** scrollWidth - clientWidth. */
  maxScrollLeft: number;
}

/**
 * scrollLeft that centres the column in the area right of the frozen label
 * column, clamped to [0, maxScrollLeft]. A column wider than that area gets
 * its left edge placed just past the frozen column.
 */
export function tripColumnScrollLeft({
  columnLeft,
  columnWidth,
  frozenWidth,
  viewportWidth,
  maxScrollLeft,
}: TripColumnScrollInput): number {
  const visibleWidth = viewportWidth - frozenWidth;
  const target =
    columnWidth >= visibleWidth
      ? columnLeft - frozenWidth
      : columnLeft + columnWidth / 2 - frozenWidth - visibleWidth / 2;
  return Math.min(Math.max(target, 0), Math.max(maxScrollLeft, 0));
}

/** Rect and scroll readings for placing an element in a scroll container. */
export interface ContentLeftInput {
  /** getBoundingClientRect().left of the element. */
  elementRectLeft: number;
  /** getBoundingClientRect().left of the scroll container. */
  containerRectLeft: number;
  /** Container's left border width (clientLeft). */
  containerClientLeft: number;
  containerScrollLeft: number;
  /** Rendered width over layout width, below 1 while a transform shrinks it. */
  scale: number;
}

/**
 * Element's left edge in the scroll container's content, in layout pixels:
 * the rect distance undone from any transform scale, less the border, plus
 * what is already scrolled.
 */
export function contentLeft({
  elementRectLeft,
  containerRectLeft,
  containerClientLeft,
  containerScrollLeft,
  scale,
}: ContentLeftInput): number {
  return (
    (elementRectLeft - containerRectLeft) / scale -
    containerClientLeft +
    containerScrollLeft
  );
}

/**
 * The same page state with `trip_id` dropped from its timetable modal, or
 * null when the modal does not name that trip.
 */
export function dropTripInState(
  state: PageState,
  trip_id: string
): PageState | null {
  const modal = state.modal;
  if (modal?.type !== 'timetable' || modal.trip_id !== trip_id) {
    return null;
  }
  return {
    ...state,
    modal: timetableModalState(
      modal.route_id,
      modal.service_id,
      modal.direction_id
    ),
  };
}

/** The route, service and direction a timetable shows. */
interface TimetableKey {
  route_id: string;
  service_id: string;
  direction_id?: string;
}

/** What an open timetable modal does for a hash change. */
export type TimetableNavigation =
  { kind: 'rebuild' } | { kind: 'focus'; trip_id: string } | { kind: 'none' };

/**
 * How the open timetable modal follows a navigation to `next`, given the
 * timetable it shows (null when none).
 *
 * - Same route, service and direction: focus `next.trip_id` in place, or
 *   nothing when it names no trip.
 * - Anything else, including `next` naming no direction: rebuild.
 */
export function timetableNavigation(
  shown: TimetableKey | null,
  next: TimetableModalState
): TimetableNavigation {
  const same =
    shown !== null &&
    next.direction_id !== undefined &&
    shown.route_id === next.route_id &&
    shown.service_id === next.service_id &&
    shown.direction_id === next.direction_id;
  if (!same) {
    return { kind: 'rebuild' };
  }
  return next.trip_id === undefined
    ? { kind: 'none' }
    : { kind: 'focus', trip_id: next.trip_id };
}
