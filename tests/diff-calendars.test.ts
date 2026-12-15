/**
 * Service dates for rename matching: a service's active days are its
 * calendar range on its weekdays, plus calendar_dates additions, minus
 * removals. Clipped to a shared window, two services with the same active
 * days hash equal and services with different days hash differently.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import {
  clip,
  dayOf,
  daysHash,
  serviceDates,
  serviceWindow,
} from '../src/feed/diff-calendars';
import { importZip, zipCsvs } from './feed-io';

const CAL_HEADER =
  'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date';

async function datesOf(calendar: string, calendarDates = '') {
  const store = (
    await importZip(
      zipCsvs({
        calendar: `${CAL_HEADER}\n${calendar}`,
        calendar_dates: `service_id,date,exception_type\n${calendarDates}`,
      })
    )
  ).store;
  return serviceDates(store);
}

/** YYYYMMDD dates to day numbers. */
const days = (...dates: string[]) => dates.map((d) => dayOf(d)!);

describe('serviceDates', () => {
  it('combines calendar weekdays with added and removed exceptions', async () => {
    // 20260105 is a Monday.
    const dates = await datesOf(
      'WD,1,1,1,1,1,0,0,20260105,20260111\n',
      'WD,20260107,2\nWD,20260110,1\nX,20260120,1\nWD,20260201,2\n'
    );
    expect([...dates.get('WD')!]).toEqual(
      days('20260105', '20260106', '20260108', '20260109', '20260110')
    );
    expect([...dates.get('X')!]).toEqual(days('20260120'));
  });

  it('skips rows with invalid dates', async () => {
    const dates = await datesOf('WD,1,1,1,1,1,1,1,2026-01-05,20260111\n');
    expect([...dates.get('WD')!]).toEqual([]);
    expect(dayOf('20261340')).toBe(dayOf('20270209'));
    expect(dayOf('2026010')).toBeNull();
  });
});

describe('serviceWindow and clip', () => {
  it('spans the first to the last active day and clips to it', async () => {
    const dates = await datesOf(
      'A,1,0,0,0,0,0,0,20260105,20260131\nB,0,0,0,0,1,0,0,20260101,20260116\n'
    );
    const window = serviceWindow(dates)!;
    expect(window).toEqual({
      start: dayOf('20260102'),
      end: dayOf('20260126'),
    });
    expect([
      ...clip(dates.get('A')!, window.start, dayOf('20260115')!),
    ]).toEqual(days('20260105', '20260112'));
    expect([...clip(dates.get('B')!, dayOf('20260110')!, window.end)]).toEqual(
      days('20260116')
    );
    expect(serviceWindow(new Map())).toBeNull();
  });
});

describe('daysHash', () => {
  it('is equal for the same days in a shared window and differs otherwise', async () => {
    const ref = await datesOf(
      'YEAR,1,1,1,1,1,0,0,20260101,20261231\nMOTH,1,1,1,1,0,0,0,20260101,20261231\n'
    );
    const live = await datesOf('JAN,1,1,1,1,1,0,0,20260105,20260131\n');
    const a = serviceWindow(ref)!;
    const b = serviceWindow(live)!;
    const start = Math.max(a.start, b.start);
    const end = Math.min(a.end, b.end);
    const sig = (d: Int32Array) => daysHash(clip(d, start, end));

    expect(sig(ref.get('YEAR')!)).toBe(sig(live.get('JAN')!));
    expect(sig(ref.get('MOTH')!)).not.toBe(sig(live.get('JAN')!));
    expect(daysHash(ref.get('YEAR')!)).not.toBe(daysHash(live.get('JAN')!));
  });
});
