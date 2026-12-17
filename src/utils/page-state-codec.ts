/**
 * The editor's hash codec: its ten page variants and the routed content modal
 * on top, as URL search params. Kept free of the DOM so it can be tested alone.
 */

import type { PageStateCodec } from 'gtfs-zone-web-common/ui/page-state-manager';
import {
  PageState,
  ModalState,
  ModalType,
  PaneModalType,
  MODAL_TYPES,
  isPageState,
} from '../types/page-state';

/**
 * Read the modal dimension out of a parsed hash.  An unknown modal name is
 * dropped rather than throwing: the hash is user-editable.
 */
function parseModalParams(params: URLSearchParams): ModalState | null {
  const type = params.get('modal');
  if (type === null) {
    return null;
  }
  if (!MODAL_TYPES.includes(type as ModalType)) {
    console.warn(`[PageStateManager] unknown modal in hash: ${type}`);
    return null;
  }
  if (type === 'timetable') {
    const route_id = params.get('modal_route');
    const service_id = params.get('modal_service');
    if (route_id === null || service_id === null) {
      console.warn(
        '[PageStateManager] timetable modal in hash is missing route or service'
      );
      return null;
    }
    const direction_id = params.get('modal_direction');
    const trip_id = params.get('modal_trip');
    return {
      type: 'timetable',
      route_id,
      service_id,
      ...(direction_id !== null && { direction_id }),
      ...(trip_id !== null && { trip_id }),
    };
  }
  const table = params.get('modal_table');
  const row = params.get('modal_row');
  return {
    type: type as PaneModalType,
    ...(table !== null && { table }),
    ...(row !== null && { row }),
  };
}

export const pageStateCodec: PageStateCodec<PageState> = {
  isPageState,

  /** Returns empty params for home state (clears the hash). */
  toParams(pageState) {
    const params = new URLSearchParams();

    switch (pageState.type) {
      case 'agency':
        params.set('agency', pageState.agency_id);
        break;

      case 'route':
        params.set('route', pageState.route_id);
        break;

      case 'stop':
        params.set('stop', pageState.stop_id);
        break;

      case 'service':
        params.set('service', pageState.service_id);
        break;

      case 'pathway':
        params.set('pathway', pageState.pathway_id);
        break;

      case 'zone':
        params.set('zone', pageState.location_id);
        break;

      case 'location_group':
        params.set('location_group', pageState.location_group_id);
        break;

      case 'shape':
        params.set('shape', pageState.shape_id);
        break;

      // Two params, since a composite key holds `:` and a table could not be
      // split back off it.
      case 'removed':
        params.set('removed_table', pageState.table);
        params.set('removed_key', pageState.key);
        break;

      default:
        break;
    }

    // The modal rides on top of whatever page is beneath it, home included.
    // Its own params are prefixed so they cannot collide with the page's: a
    // timetable modal over a service page carries two different service ids.
    const modal = pageState.modal;
    if (modal) {
      params.set('modal', modal.type);
      if (modal.type === 'timetable') {
        params.set('modal_route', modal.route_id);
        params.set('modal_service', modal.service_id);
        if (modal.direction_id) {
          params.set('modal_direction', modal.direction_id);
        }
        if (modal.trip_id !== undefined) {
          params.set('modal_trip', modal.trip_id);
        }
      } else {
        if (modal.table) {
          params.set('modal_table', modal.table);
        }
        if (modal.row !== undefined) {
          params.set('modal_row', modal.row);
        }
      }
    }

    return params;
  },

  /**
   * Priority: removed -> stop -> pathway -> zone -> location_group -> shape -> service (no
   * route) -> route -> agency -> home. The `load=` command param is not page
   * state and is ignored with every other unknown param.
   */
  fromParams(params) {
    const modal = parseModalParams(params);
    const withModal = (state: PageState): PageState =>
      modal ? { ...state, modal } : state;

    const removedTable = params.get('removed_table');
    const removedKey = params.get('removed_key');
    if (removedTable !== null && removedKey !== null) {
      return withModal({
        type: 'removed',
        table: removedTable,
        key: removedKey,
      });
    }

    if (params.has('stop')) {
      return withModal({ type: 'stop', stop_id: params.get('stop')! });
    }

    if (params.has('pathway')) {
      return withModal({ type: 'pathway', pathway_id: params.get('pathway')! });
    }

    if (params.has('zone')) {
      return withModal({ type: 'zone', location_id: params.get('zone')! });
    }

    if (params.has('location_group')) {
      return withModal({
        type: 'location_group',
        location_group_id: params.get('location_group')!,
      });
    }

    if (params.has('shape')) {
      return withModal({ type: 'shape', shape_id: params.get('shape')! });
    }

    if (params.has('service') && !params.has('route')) {
      return withModal({ type: 'service', service_id: params.get('service')! });
    }

    if (params.has('route')) {
      return withModal({ type: 'route', route_id: params.get('route')! });
    }

    if (params.has('agency')) {
      return withModal({ type: 'agency', agency_id: params.get('agency')! });
    }

    return withModal({ type: 'home' });
  },
};
