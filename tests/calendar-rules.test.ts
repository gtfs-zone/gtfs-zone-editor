// SPDX-FileCopyrightText: 2021 Jarvus Innovations LLC
// SPDX-FileCopyrightText: 2021-2026 MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * Calendar rules: a service runs on some weekday, has not ended, has no
 * long pause and does not reach years ahead; feed_info's dates are not
 * about to expire, not in the future and not far beyond the services; some
 * service runs by today. Each is reported under the validator notice for
 * the rule, with `today` passed in. Cases follow the validator's own tests
 * (ServiceHasNoActiveDayOfTheWeekValidatorTest, ExpiredCalendarValidatorTest,
 * FeedExpirationDateValidatorTest, FeedValidTodayValidatorTest,
 * FeedServiceWindowValidatorTest, ServiceSpreadValidatorTest).
 * docs/validation-coverage.md maps each notice.
 * https://gtfs.org/documentation/schedule/reference/#calendartxt
 */

import { describe, expect, it } from 'vitest';
import {
  bigGapProblem,
  dayDate,
  dayNumber,
  expiredServices,
  extendsFarProblem,
  feedBeyondWindowProblem,
  feedExpirationProblem,
  futureCalendarProblem,
  futureFeedProblem,
  noActiveDayProblem,
  serviceRuns,
  totalServiceWindow,
} from '../src/utils/calendar-rules';

type Row = Record<string, string>;

const calendar = (
  service_id: string,
  start_date: string,
  end_date: string,
  days = '1111111'
): Row => {
  const names = [
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday',
  ];
  return {
    service_id,
    start_date,
    end_date,
    ...Object.fromEntries(names.map((name, i) => [name, days[i]])),
  };
};

const exception = (service_id: string, date: string, type: '1' | '2'): Row => ({
  service_id,
  date,
  exception_type: type,
});

const plus = (date: string, days: number) => dayDate(dayNumber(date)! + days);

describe('serviceRuns', () => {
  it('turns weekdays and exceptions into runs of days', () => {
    // 2021-01-04 is a Monday
    const runs = serviceRuns(
      [calendar('s1', '20210104', '20210110', '1110100')],
      [exception('s1', '20210107', '1'), exception('s1', '20210106', '2')]
    );
    expect(runs.get('s1')!.map(([a, b]) => [dayDate(a), dayDate(b)])).toEqual([
      ['20210104', '20210105'],
      ['20210107', '20210108'],
    ]);
  });

  it('skips a calendar row that runs backwards', () => {
    expect(serviceRuns([calendar('s1', '20210105', '20210104')], [])).toEqual(
      new Map()
    );
  });
});

describe('noActiveDayProblem', () => {
  it('reports a calendar row with every weekday 0', () => {
    expect(
      noActiveDayProblem(calendar('s1', '20210101', '20211231', '0000000'))
        ?.code
    ).toBe('service_has_no_active_day_of_the_week');
  });

  it('accepts a row with one active day', () => {
    expect(
      noActiveDayProblem(calendar('s1', '20210101', '20211231', '0000001'))
    ).toBeNull();
  });
});

describe('expiredServices', () => {
  const TODAY = '20210101';
  const expired = (calendarRows: Row[], dates: Row[] = []) =>
    expiredServices(
      serviceRuns(calendarRows, dates),
      new Set(calendarRows.map((row) => row.service_id)),
      TODAY
    ).map((service) => service.serviceId);

  it('reports a calendar that ended yesterday, not today or tomorrow', () => {
    expect(expired([calendar('s1', '20201201', plus(TODAY, -1))])).toEqual([
      's1',
    ]);
    expect(expired([calendar('s1', '20201201', TODAY)])).toEqual([]);
    expect(expired([calendar('s1', '20201201', plus(TODAY, 1))])).toEqual([]);
  });

  it('follows added and removed dates', () => {
    expect(
      expired(
        [calendar('s1', '20201201', plus(TODAY, -1))],
        [exception('s1', TODAY, '1')]
      )
    ).toEqual([]);
    expect(
      expired(
        [calendar('s1', '20201201', TODAY)],
        [exception('s1', TODAY, '2')]
      )
    ).toEqual(['s1']);
  });

  it('skips a calendar with no days', () => {
    expect(
      expired([calendar('s1', '20201201', '20201231', '0000000')])
    ).toEqual([]);
  });

  it('reports calendar_dates services only when every service has ended', () => {
    const past = [exception('a', '20201201', '1')];
    expect(expired([], past)).toEqual(['a']);
    expect(expired([], [...past, exception('b', TODAY, '1')])).toEqual([]);
    expect(expired([calendar('s1', '20200101', '20201231')], past)).toEqual([
      's1',
    ]);
  });
});

describe('feedExpirationProblem', () => {
  const TODAY = '20210125';
  const code = (days: number) =>
    feedExpirationProblem({ feed_end_date: plus(TODAY, days) }, TODAY)?.code;

  it('reports an end within 7 days, or in the past', () => {
    expect(code(6)).toBe('feed_expiration_date7_days');
    expect(code(-1)).toBe('feed_expiration_date7_days');
  });

  it('reports an end from 7 to 29 days out as 30 days', () => {
    expect(code(7)).toBe('feed_expiration_date30_days');
    expect(code(29)).toBe('feed_expiration_date30_days');
  });

  it('accepts an end 30 days out, or none', () => {
    expect(code(30)).toBeUndefined();
    expect(feedExpirationProblem({}, TODAY)).toBeNull();
  });
});

describe('futureFeedProblem', () => {
  const TODAY = '20240115';

  it('reports the earliest feed_start_date when it is after today', () => {
    expect(
      futureFeedProblem(
        [{ feed_start_date: '20240120' }, { feed_start_date: '20240116' }],
        TODAY
      )?.index
    ).toBe(1);
  });

  it('accepts a feed starting today or earlier', () => {
    expect(futureFeedProblem([{ feed_start_date: TODAY }], TODAY)).toBeNull();
    expect(
      futureFeedProblem(
        [{ feed_start_date: '20240120' }, { feed_start_date: '20240101' }],
        TODAY
      )
    ).toBeNull();
  });
});

describe('feed service window', () => {
  const TODAY = '20240115';
  const window = (rows: Row[], dates: Row[] = [], tripServices?: string[]) =>
    totalServiceWindow(
      serviceRuns(rows, dates),
      tripServices ?? rows.map((row) => row.service_id)
    );

  it('reports when every service trips use starts after today', () => {
    const w = window([
      calendar('s1', '20240120', '20240131'),
      calendar('s2', '20240116', '20240131'),
    ]);
    expect(w?.firstService).toBe('s2');
    expect(futureCalendarProblem(w, 'start_date', TODAY)?.code).toBe(
      'future_calendar'
    );
  });

  it('accepts a service that starts today or earlier', () => {
    expect(
      futureCalendarProblem(
        window([calendar('s1', TODAY, '20240131')]),
        'start_date',
        TODAY
      )
    ).toBeNull();
    expect(
      futureCalendarProblem(
        window([
          calendar('s1', '20240101', '20240131'),
          calendar('s2', '20240120', '20240131'),
        ]),
        'start_date',
        TODAY
      )
    ).toBeNull();
  });

  it('reads calendar_dates-only services and ignores services trips do not use', () => {
    const w = window([], [exception('s1', '20240120', '1')], ['s1']);
    expect(futureCalendarProblem(w, 'date', TODAY)?.code).toBe(
      'future_calendar'
    );
    expect(window([calendar('s1', '20240101', '20240131')], [], [])).toBeNull();
  });

  it('reports feed dates more than 14 days past the services', () => {
    const early = window([calendar('s1', '20240115', '20240131')]);
    expect(
      feedBeyondWindowProblem(
        { feed_start_date: '20231231', feed_end_date: '20240131' },
        early
      )?.field
    ).toBe('feed_start_date');
    const late = window([calendar('s1', '20240101', '20240115')]);
    expect(
      feedBeyondWindowProblem(
        { feed_start_date: '20240101', feed_end_date: '20240201' },
        late
      )?.field
    ).toBe('feed_end_date');
  });

  it('accepts feed dates at the threshold or missing', () => {
    const w = window([calendar('s1', '20240115', '20240131')]);
    expect(
      feedBeyondWindowProblem(
        { feed_start_date: '20240101', feed_end_date: '20240214' },
        w
      )
    ).toBeNull();
    expect(
      feedBeyondWindowProblem({ feed_start_date: '20230101' }, w)
    ).toBeNull();
  });
});

describe('service spread', () => {
  const removals = (from: number, to: number) => {
    const out: Row[] = [];
    for (let d = from; d <= to; d++) {
      out.push(exception('s1', `202401${String(d).padStart(2, '0')}`, '2'));
    }
    return out;
  };
  const runsOf = (dates: Row[]) =>
    serviceRuns([calendar('s1', '20240101', '20240131')], dates).get('s1')!;

  it('accepts a 13-day gap and reports a 14-day one', () => {
    expect(bigGapProblem(runsOf(removals(11, 23)))).toBeNull();
    expect(bigGapProblem(runsOf(removals(11, 24)))?.code).toBe(
      'big_gap_in_service'
    );
  });

  it('accepts continuous service', () => {
    expect(bigGapProblem(runsOf([]))).toBeNull();
  });

  it('reports a service running more than two years ahead', () => {
    const TODAY = '20240101';
    expect(
      extendsFarProblem(
        serviceRuns([calendar('s1', TODAY, '20260201')], []).get('s1')!,
        TODAY
      )?.code
    ).toBe('service_extends_far_in_the_future');
    expect(
      extendsFarProblem(
        serviceRuns([calendar('s1', TODAY, plus(TODAY, 730))], []).get('s1')!,
        TODAY
      )
    ).toBeNull();
  });
});
