/**
 * Rule problems: the shared row rules report under the validator notice for
 * the rule they break, and order a pickup/drop-off window by time, not by
 * string. docs/validation-coverage.md maps each notice.
 * https://gtfs-validator.mobilitydata.org/rules.html
 */

import { describe, expect, it } from 'vitest';
import {
  bookingRuleProblem,
  flexStopTimeProblem,
} from '../src/utils/flex-rules';
import { fareTransferRuleProblem } from '../src/utils/fares-rules';
import { frequencyRowProblem } from '../src/utils/frequency-rules';

const windowed = {
  location_id: 'zone',
  pickup_type: '2',
  drop_off_type: '1',
};

describe('flexStopTimeProblem', () => {
  it('orders an unpadded window start by time', () => {
    expect(
      flexStopTimeProblem({
        ...windowed,
        start_pickup_drop_off_window: '9:00:00',
        end_pickup_drop_off_window: '10:00:00',
      })
    ).toBeNull();
  });

  it('reports a window that ends before it starts', () => {
    expect(
      flexStopTimeProblem({
        ...windowed,
        start_pickup_drop_off_window: '10:00:00',
        end_pickup_drop_off_window: '9:00:00',
      })?.code
    ).toBe('invalid_pickup_drop_off_window');
  });

  it('reports a location without a window', () => {
    expect(flexStopTimeProblem({ location_id: 'zone' })?.code).toBe(
      'missing_pickup_or_drop_off_window'
    );
  });
});

describe('bookingRuleProblem', () => {
  it('names the forbidding booking type', () => {
    const forbidden = (booking_type: string) =>
      bookingRuleProblem({
        booking_type,
        prior_notice_duration_min: booking_type === '1' ? '30' : '',
        prior_notice_last_day: booking_type === '2' ? '1' : '',
        prior_notice_last_time: booking_type === '2' ? '17:00:00' : '',
        prior_notice_service_id: 'weekdays',
      })?.code;
    expect(forbidden('0')).toBe('forbidden_real_time_booking_field_value');
    expect(forbidden('1')).toBe('forbidden_same_day_booking_field_value');
    expect(forbidden('2')).toBeUndefined();
  });

  it('tells a missing start time from a stray one', () => {
    const base = {
      booking_type: '2',
      prior_notice_last_day: '1',
      prior_notice_last_time: '17:00:00',
    };
    expect(
      bookingRuleProblem({ ...base, prior_notice_start_day: '7' })?.code
    ).toBe('missing_prior_notice_start_time');
    expect(
      bookingRuleProblem({ ...base, prior_notice_start_time: '08:00:00' })?.code
    ).toBe('forbidden_prior_notice_start_time');
  });
});

describe('fareTransferRuleProblem', () => {
  it('names the half that is missing', () => {
    expect(fareTransferRuleProblem({ duration_limit: '60' })?.code).toBe(
      'fare_transfer_rule_duration_limit_without_type'
    );
    expect(fareTransferRuleProblem({ duration_limit_type: '1' })?.code).toBe(
      'fare_transfer_rule_duration_limit_type_without_duration_limit'
    );
  });
});

describe('frequencyRowProblem', () => {
  const period = {
    trip_id: 't',
    start_time: '06:00:00',
    end_time: '09:00:00',
    headway_secs: '600',
  };

  it('tells an empty range from a reversed one', () => {
    expect(frequencyRowProblem({ ...period, end_time: '06:00:00' })?.code).toBe(
      'start_and_end_range_equal'
    );
    expect(frequencyRowProblem({ ...period, end_time: '05:00:00' })?.code).toBe(
      'start_and_end_range_out_of_order'
    );
  });

  it('reports an overlap as overlapping_frequency', () => {
    expect(
      frequencyRowProblem(period, [
        { ...period, start_time: '08:00:00', end_time: '10:00:00' },
      ])?.code
    ).toBe('overlapping_frequency');
  });
});
