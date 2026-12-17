/**
 * The URL hash is the navigation state: a page state written to the hash reads
 * back unchanged, and a hash that names an incomplete modal drops the modal
 * with a warning rather than throwing.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#state-model
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageState } from '../src/types/page-state';
import { isPageState } from '../src/types/page-state';
import { pageStateCodec } from '../src/utils/page-state-codec';

/** Serialize to a hash string and parse it back, as a reload would. */
function roundTrip(state: PageState): PageState {
  const hash = pageStateCodec.toParams(state).toString();
  return pageStateCodec.fromParams(new URLSearchParams(hash));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('timetable modal in the hash', () => {
  it('round trips without a trip', () => {
    const state: PageState = {
      type: 'route',
      route_id: 'R1',
      modal: {
        type: 'timetable',
        route_id: 'R1',
        service_id: 'WK',
        direction_id: '0',
      },
    };
    expect(roundTrip(state)).toEqual(state);
    expect(pageStateCodec.toParams(state).has('modal_trip')).toBe(false);
  });

  it('round trips with a trip', () => {
    const state: PageState = {
      type: 'home',
      modal: {
        type: 'timetable',
        route_id: 'R1',
        service_id: 'WK',
        trip_id: 'T42',
      },
    };
    expect(pageStateCodec.toParams(state).get('modal_trip')).toBe('T42');
    expect(roundTrip(state)).toEqual(state);
    expect(isPageState(roundTrip(state))).toBe(true);
  });

  it('round trips ids that need encoding', () => {
    const state: PageState = {
      type: 'home',
      modal: {
        type: 'timetable',
        route_id: 'R 1&x',
        service_id: 'WK=1',
        direction_id: '1',
        trip_id: 'T#42 &?=',
      },
    };
    expect(roundTrip(state)).toEqual(state);
  });

  it('drops modal_trip with no modal_route, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const state = pageStateCodec.fromParams(
      new URLSearchParams('modal=timetable&modal_service=WK&modal_trip=T42')
    );
    expect(state).toEqual({ type: 'home' });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[PageStateManager]')
    );
  });
});

describe('isModalState on the timetable modal', () => {
  it('rejects a trip_id that is not a string', () => {
    expect(
      isPageState({
        type: 'home',
        modal: {
          type: 'timetable',
          route_id: 'R1',
          service_id: 'WK',
          trip_id: 42,
        },
      })
    ).toBe(false);
  });
});

describe('removed entity page in the hash', () => {
  it('round trips a composite key with its table', () => {
    const state: PageState = {
      type: 'removed',
      table: 'calendar_dates',
      key: 'WK:20260101',
    };
    expect(pageStateCodec.toParams(state).get('removed_key')).toBe(
      'WK:20260101'
    );
    expect(roundTrip(state)).toEqual(state);
    expect(isPageState(roundTrip(state))).toBe(true);
  });

  it('round trips an empty key under a modal', () => {
    const state: PageState = {
      type: 'removed',
      table: 'agency',
      key: '',
      modal: { type: 'check' },
    };
    expect(roundTrip(state)).toEqual(state);
  });

  it('needs both params', () => {
    expect(
      pageStateCodec.fromParams(new URLSearchParams('removed_table=stops'))
    ).toEqual({ type: 'home' });
  });

  it('rejects a removed state without a key', () => {
    expect(isPageState({ type: 'removed', table: 'stops' })).toBe(false);
  });
});
