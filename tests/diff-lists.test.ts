/**
 * The home, agency and route lists mark each row that differs and hide no
 * difference (ADR 0001): a route's service is changed when any of its trips
 * or their times differ, or a trip left it; added only when the reference
 * ran none of the route's trips there; services the route no longer runs are
 * listed apart, struck, as are removed rows.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n/messages';
import {
  entryDot,
  renderRemovedList,
  routeServiceDiff,
  withDiffDot,
  type RouteTripDiff,
} from '../src/utils/diff-lists';

const changed = { kind: 'changed', formatting: false } as const;
const added = { kind: 'added', formatting: false } as const;

function trips(...pairs: [string, string][]) {
  return pairs.map(([trip_id, service_id]) => ({ trip_id, service_id }));
}

describe('routeServiceDiff', () => {
  it('marks nothing for unchanged trips', () => {
    const { marks, gone } = routeServiceDiff(
      trips(['T1', 'WK']),
      new Map(),
      []
    );
    expect(marks.size).toBe(0);
    expect(gone.size).toBe(0);
  });

  it('marks a service changed by a trip row or its stop_times', () => {
    const diffs = new Map<string, RouteTripDiff>([
      ['T1', { trip: changed }],
      ['T3', { stopTimes: changed }],
    ]);
    const { marks } = routeServiceDiff(
      trips(['T1', 'WK'], ['T2', 'SA'], ['T3', 'SU']),
      diffs,
      []
    );
    expect(marks.get('WK')).toEqual({ kind: 'changed', formatting: false });
    expect(marks.has('SA')).toBe(false);
    expect(marks.get('SU')?.kind).toBe('changed');
  });

  it('keeps formatting only when every change in the service is', () => {
    const fmt = { kind: 'changed', formatting: true } as const;
    const { marks } = routeServiceDiff(
      trips(['T1', 'WK'], ['T2', 'WK'], ['T3', 'SA']),
      new Map<string, RouteTripDiff>([
        ['T1', { trip: fmt }],
        ['T2', { stopTimes: changed }],
        ['T3', { stopTimes: fmt }],
      ]),
      []
    );
    expect(marks.get('WK')?.formatting).toBe(false);
    expect(marks.get('SA')?.formatting).toBe(true);
  });

  it('marks a service added only when all its trips are new', () => {
    const { marks } = routeServiceDiff(
      trips(['T1', 'NEW'], ['T2', 'WK'], ['T3', 'WK']),
      new Map<string, RouteTripDiff>([
        ['T1', { trip: added, stopTimes: added }],
        ['T2', { trip: added }],
      ]),
      []
    );
    expect(marks.get('NEW')?.kind).toBe('added');
    expect(marks.get('WK')?.kind).toBe('changed');
  });

  it('marks a service changed when a trip left it', () => {
    const { marks, gone } = routeServiceDiff(
      trips(['T1', 'WK']),
      new Map<string, RouteTripDiff>([['T1', { trip: added }]]),
      [{ trip_id: 'T0', service_id: 'WK' }]
    );
    expect(marks.get('WK')?.kind).toBe('changed');
    expect(gone.size).toBe(0);
  });

  it('lists services the route no longer runs, with their trip counts', () => {
    const { gone } = routeServiceDiff(trips(['T1', 'WK']), new Map(), [
      { trip_id: 'T8', service_id: 'OLD' },
      { trip_id: 'T9', service_id: 'OLD' },
    ]);
    expect([...gone]).toEqual([['OLD', 2]]);
  });
});

describe('list pieces', () => {
  it('dots a row only when it has an entry', () => {
    expect(entryDot(undefined)).toBe('');
    expect(entryDot(added)).toContain('status-success');
    expect(withDiffDot('<a>row</a>', '')).toBe('<a>row</a>');
    expect(withDiffDot('<a>row</a>', entryDot(changed))).toContain(
      'status-warning'
    );
  });

  it('strikes removed rows, linking only those with a page', () => {
    expect(renderRemovedList([])).toBe('');
    const html = renderRemovedList([
      { label: 'Gone', page: { type: 'removed', table: 'agency', key: 'A' } },
      { label: 'Also gone', page: null },
    ]);
    expect(html).toContain(t('diff.removed', { count: 2 }));
    expect(html).toContain('line-through');
    expect(html).toMatch(/href="#[^"]*removed[^"]*"/);
    expect(html.match(/<a /g)).toHaveLength(1);
  });
});
