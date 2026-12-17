/**
 * A station's page lists the children it lost (ADR 0001: nothing hidden):
 * a removed stop counts as a child when its reference row named the station
 * as `parent_station`, and its row is struck and marked removed, never a
 * live stop row a click would open. The cache lists every removed entity of
 * a table with its reference row, and nothing while diff mode is off.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiffCounts, DiffEntity } from '../src/feed/feed-diff';
import type { DiffView } from '../src/modules/diff-controller';
import { STOP_REF_ROW } from '../src/utils/entity-references';
import {
  removedChildStops,
  renderRemovedStopRow,
} from '../src/utils/stop-diff';

function removed(key: string, reference: Record<string, string>): DiffEntity {
  return {
    key,
    kind: 'removed',
    changed: [],
    formatting: false,
    reference,
    live: null,
  };
}

const P1 = removed('P1', {
  stop_id: 'P1',
  stop_name: 'Platform 1',
  parent_station: 'ST',
  location_type: '0',
});
const P2 = removed('P2', { stop_id: 'P2', parent_station: 'OTHER' });
const CHANGED: DiffEntity = {
  key: 'P3',
  kind: 'changed',
  changed: ['stop_name'],
  formatting: false,
  reference: { stop_id: 'P3', parent_station: 'ST' },
  live: { stop_id: 'P3', parent_station: 'ST' },
};

describe('removedChildStops', () => {
  it('keeps removed stops whose reference parent is the stop', () => {
    expect(removedChildStops([P1, P2, CHANGED], 'ST')).toEqual([
      { key: 'P1', reference: P1.reference },
    ]);
  });
});

describe('renderRemovedStopRow', () => {
  it('strikes the reference label and marks it removed', () => {
    const html = renderRemovedStopRow({
      key: 'P1',
      reference: P1.reference as Record<string, string>,
    });
    expect(html).toContain('data-diff-removed="P1"');
    expect(html).toContain('data-diff-dot="removed"');
    expect(html).toMatch(/line-through[^>]*>.*Platform 1/);
    expect(html).not.toContain(STOP_REF_ROW);
  });
});

describe('loadRemovedDiff', () => {
  type PageDiff = typeof import('../src/modules/page-diff');
  let pd: PageDiff;
  const counts: DiffCounts = {
    added: 0,
    removed: 2,
    changed: 1,
    formatting: 0,
    renamed: 0,
    addedColumns: [],
    removedColumns: [],
  };
  const all = [P1, P2, CHANGED];

  function install(on: boolean) {
    const view: DiffView = {
      status: on ? 'on' : 'off',
      summary: on ? { stops: counts } : null,
      totals: null,
    };
    const feed = {
      diffList: vi.fn(async () => all),
      diffEntities: vi.fn(async (_t: string, keys: string[]) =>
        all.filter((e) => keys.includes(e.key))
      ),
      onEdit: () => () => {},
      onFeedReplaced: () => {},
    };
    pd.installPageDiff({ feed, diff: { view, onChange: () => {} } });
    return feed;
  }

  beforeEach(async () => {
    vi.resetModules();
    pd = await import('../src/modules/page-diff');
  });

  it('gives every removed entity with its reference row', async () => {
    const feed = install(true);
    const got = await pd.loadRemovedDiff('stops');
    expect(got.map((e) => e.key)).toEqual(['P1', 'P2']);
    expect(feed.diffEntities.mock.calls).toEqual([['stops', ['P1', 'P2']]]);
    expect(pd.entityDiff('stops', 'P1')?.kind).toBe('removed');
  });

  it('gives nothing while diff mode is off', async () => {
    const feed = install(false);
    expect(await pd.loadRemovedDiff('stops')).toEqual([]);
    expect(feed.diffList).not.toHaveBeenCalled();
  });
});
