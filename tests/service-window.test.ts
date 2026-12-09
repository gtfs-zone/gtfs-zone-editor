/**
 * Service window: the service_window_outside_feed_period cleanup widens
 * feed_info dates to the span calendar ranges and calendar_dates additions
 * cover, so it never narrows them past a date a service runs.
 * https://gtfs.org/documentation/schedule/reference/#feed_infotxt
 */

import { describe, expect, it } from 'vitest';
import { serviceWindow } from '../src/utils/service-window';

const calendar = (start: string, end: string, monday = '1') => ({
  service_id: 'S',
  monday,
  tuesday: '0',
  wednesday: '0',
  thursday: '0',
  friday: '0',
  saturday: '0',
  sunday: '0',
  start_date: start,
  end_date: end,
});

const exception = (date: string, type: string) => ({
  service_id: 'S',
  date,
  exception_type: type,
});

describe('serviceWindow', () => {
  it('spans every calendar range', () => {
    expect(
      serviceWindow(
        [calendar('20260105', '20260301'), calendar('20260201', '20260601')],
        []
      )
    ).toEqual({ start: '20260105', end: '20260601' });
  });

  it('widens by additions but not removals', () => {
    expect(
      serviceWindow(
        [calendar('20260105', '20260301')],
        [exception('20260101', '1'), exception('20261231', '2')]
      )
    ).toEqual({ start: '20260101', end: '20260301' });
  });

  it('skips calendar rows that run on no weekday or have a reversed range', () => {
    expect(
      serviceWindow(
        [
          calendar('20250101', '20271231', '0'),
          calendar('20260301', '20260101'),
          calendar('20260105', '20260301'),
        ],
        []
      )
    ).toEqual({ start: '20260105', end: '20260301' });
  });

  it('skips values that are not dates', () => {
    expect(
      serviceWindow(
        [calendar('2026-01-05', '20260301')],
        [exception('soon', '1')]
      )
    ).toEqual({});
  });
});
