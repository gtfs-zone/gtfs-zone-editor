/**
 * A station's page lists the children it lost (ADR 0001: nothing hidden):
 * a removed stop counts as a child when its reference row named the station
 * as `parent_station`, and its row is struck and marked removed, never a
 * live stop row a click would open.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 */

import { describe, expect, it } from 'vitest';
import type { DiffEntity } from '../src/feed/feed-diff';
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

describe('removedChildStops', () => {
  it('keeps removed stops whose reference parent is the stop', () => {
    const rows = [P1, P2].map((e) => ({ key: e.key, row: e.reference! }));
    expect(removedChildStops(rows, 'ST')).toEqual([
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
