/**
 * Redundant exceptions: the REDUNDANT_EXCEPTION cleanup only flags
 * calendar_dates rows whose deletion leaves the service's running dates
 * unchanged.
 * https://gtfs.org/documentation/schedule/reference/#calendar_datestxt
 */

import { describe, expect, it } from 'vitest';
import {
  calendarRunsOn,
  isRedundantException,
} from '../src/utils/redundant-exceptions';

// Weekdays only, all of January 2026 (Jan 1 is a Thursday).
const weekdays = {
  service_id: 'WK',
  monday: '1',
  tuesday: '1',
  wednesday: '1',
  thursday: '1',
  friday: '1',
  saturday: '0',
  sunday: '0',
  start_date: '20260101',
  end_date: '20260131',
};

const exception = (date: string, type: string) => ({
  service_id: 'WK',
  date,
  exception_type: type,
});

describe('calendarRunsOn', () => {
  it('runs on a weekday in range and not on a weekend', () => {
    expect(calendarRunsOn(weekdays, '20260101')).toBe(true);
    expect(calendarRunsOn(weekdays, '20260103')).toBe(false);
  });

  it('includes both range ends and nothing past them', () => {
    expect(calendarRunsOn(weekdays, '20260130')).toBe(true);
    expect(
      calendarRunsOn({ ...weekdays, end_date: '20260130' }, '20260130')
    ).toBe(true);
    expect(calendarRunsOn(weekdays, '20251231')).toBe(false);
    expect(calendarRunsOn(weekdays, '20260202')).toBe(false);
  });

  it('is undefined when a date is not a GTFS date', () => {
    expect(calendarRunsOn(weekdays, '2026-01-01')).toBeUndefined();
    expect(
      calendarRunsOn({ ...weekdays, end_date: '' }, '20260101')
    ).toBeUndefined();
  });
});

describe('isRedundantException', () => {
  it('flags an addition on a date the calendar runs', () => {
    expect(isRedundantException(weekdays, exception('20260105', '1'))).toBe(
      true
    );
  });

  it('flags a removal on a date the calendar does not run', () => {
    expect(isRedundantException(weekdays, exception('20260103', '2'))).toBe(
      true
    );
    expect(isRedundantException(weekdays, exception('20260210', '2'))).toBe(
      true
    );
  });

  it('keeps exceptions that change the running dates', () => {
    expect(isRedundantException(weekdays, exception('20260103', '1'))).toBe(
      false
    );
    expect(isRedundantException(weekdays, exception('20260105', '2'))).toBe(
      false
    );
  });

  it('keeps rows with an unknown exception_type or date', () => {
    expect(isRedundantException(weekdays, exception('20260105', '3'))).toBe(
      false
    );
    expect(isRedundantException(weekdays, exception('', '1'))).toBe(false);
  });
});
