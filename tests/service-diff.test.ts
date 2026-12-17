/**
 * A service's timeline marks every day it runs on now and not in the
 * reference, and every day it ran on and no longer does (ADR 0001: nothing
 * hidden), whether a calendar range, a weekday or a calendar_dates exception
 * moved it. The reference side is the live rows with each differing row
 * swapped for its reference row; a renamed service finds the rows it lost
 * under its old id.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiffCounts, DiffEntity } from '../src/feed/feed-diff';
import type { DiffView } from '../src/modules/diff-controller';
import type { ServiceDataMap } from '../src/modules/service-timeline';

type Timeline = typeof import('../src/modules/service-timeline');

const WEEKDAYS = {
  monday: '1',
  tuesday: '1',
  wednesday: '1',
  thursday: '1',
  friday: '1',
  saturday: '0',
  sunday: '0',
};

const COUNTS: DiffCounts = {
  added: 0,
  removed: 0,
  changed: 1,
  formatting: 0,
  renamed: 0,
  addedColumns: [],
  removedColumns: [],
};

const ENTITIES: Record<string, Record<string, DiffEntity>> = {
  calendar: {
    WK: {
      key: 'WK',
      kind: 'changed',
      changed: ['end_date'],
      formatting: false,
      reference: {
        service_id: 'WK',
        ...WEEKDAYS,
        start_date: '20260101',
        end_date: '20260131',
      },
      live: {
        service_id: 'WK',
        ...WEEKDAYS,
        start_date: '20260101',
        end_date: '20260115',
      },
    },
  },
  calendar_dates: {
    'WK:20260105': {
      key: 'WK:20260105',
      kind: 'removed',
      changed: [],
      formatting: false,
      reference: { service_id: 'WK', date: '20260105', exception_type: '2' },
      live: null,
    },
    'WK:20260110': {
      key: 'WK:20260110',
      kind: 'added',
      changed: [],
      formatting: false,
      reference: null,
      live: { service_id: 'WK', date: '20260110', exception_type: '1' },
    },
    NEWID: {
      key: 'NEWID',
      kind: 'changed',
      changed: ['service_id'],
      formatting: false,
      renamedFrom: 'OLDID',
      reference: { service_id: 'OLDID' },
      live: { service_id: 'NEWID' },
    },
    'OLDID:20260107': {
      key: 'OLDID:20260107',
      kind: 'removed',
      changed: [],
      formatting: false,
      reference: { service_id: 'OLDID', date: '20260107', exception_type: '1' },
      live: null,
    },
  },
};

function install(tl: Timeline, pd: typeof import('../src/modules/page-diff')) {
  const view: DiffView = {
    status: 'on',
    summary: { calendar: COUNTS, calendar_dates: COUNTS },
    totals: null,
  };
  pd.installPageDiff({
    feed: {
      diffList: vi.fn(async (table: string) =>
        Object.values(ENTITIES[table] ?? {}).map(
          ({ key, kind, changed, formatting, renamedFrom }) => ({
            key,
            kind,
            changed,
            formatting,
            renamedFrom,
          })
        )
      ),
      diffEntities: vi.fn(async (table: string, keys: string[]) =>
        keys.flatMap((k) => ENTITIES[table]?.[k] ?? [])
      ),
      diffFileEntity: vi.fn(async () => null),
      onEdit: () => () => {},
      onFeedReplaced: () => {},
    },
    diff: { view, onChange: () => {} },
  });
  return tl;
}

let tl: Timeline;

beforeEach(async () => {
  vi.resetModules();
  const pd = await import('../src/modules/page-diff');
  tl = install(await import('../src/modules/service-timeline'), pd);
});

function service(
  calendar: Record<string, unknown> | null,
  exceptions: Record<string, unknown>[]
) {
  return { calendar, exceptions, color: '#000000', label: '' };
}

describe('service run days', () => {
  it('reads weekdays in range, then exceptions, the first of a date winning', () => {
    const days = tl.serviceRunDays(
      { ...WEEKDAYS, start_date: '20260101', end_date: '20260106' },
      [
        { date: '20260102', exception_type: '2' },
        { date: '20260103', exception_type: '1' },
        { date: '20260103', exception_type: '2' },
      ]
    );
    expect([...days].sort()).toEqual([
      '20260101',
      '20260103',
      '20260105',
      '20260106',
    ]);
  });

  it('gives no calendar days for a malformed range', () => {
    expect(
      tl.serviceRunDays({ ...WEEKDAYS, start_date: '2026-01-01' }, []).size
    ).toBe(0);
  });

  it('reads the service of a calendar_dates key', () => {
    expect(tl.calendarDateKeyService('A:B:20260101#2')).toBe('A:B');
    expect(tl.calendarDateKeyService('BARE')).toBe('BARE');
  });
});

describe('loadServiceDiffs', () => {
  it('marks days gained and lost from the range and the exceptions', async () => {
    const data: ServiceDataMap = new Map([
      [
        'WK',
        service(ENTITIES.calendar.WK.live, [
          ENTITIES.calendar_dates['WK:20260110'].live!,
        ]),
      ],
      [
        'SAME',
        service(
          { ...WEEKDAYS, start_date: '20260101', end_date: '20260102' },
          []
        ),
      ],
    ]);
    await tl.loadServiceDiffs(data);
    expect(data.get('SAME')?.diff).toBeUndefined();
    expect(data.get('WK')?.diff).toEqual({
      kind: 'changed',
      formatting: false,
      renamedFrom: undefined,
      runs: ['20260105', '20260110'],
      stopped: [
        '20260116',
        '20260119',
        '20260120',
        '20260121',
        '20260122',
        '20260123',
        '20260126',
        '20260127',
        '20260128',
        '20260129',
        '20260130',
      ],
    });
  });

  it('finds the rows a renamed service lost under its old id', async () => {
    const data: ServiceDataMap = new Map([['NEWID', service(null, [])]]);
    await tl.loadServiceDiffs(data);
    expect(data.get('NEWID')?.diff).toMatchObject({
      kind: 'changed',
      renamedFrom: 'OLDID',
      runs: [],
      stopped: ['20260107'],
    });
  });

  it('widens a timeline span to the days a service no longer runs on', async () => {
    const data: ServiceDataMap = new Map([['NEWID', service(null, [])]]);
    expect(tl.timelineSpan(data)).toBeNull();
    await tl.loadServiceDiffs(data);
    const span = tl.timelineSpan(data)!;
    expect(span.minTs).toBe(Date.UTC(2026, 0, 7));
    expect(span.maxTs).toBe(Date.UTC(2026, 0, 7));
  });

  it('bounds the reference days from the differing rows', async () => {
    expect(await tl.referenceDayBounds()).toEqual({
      first: '20260101',
      last: '20260131',
    });
  });
});
