/**
 * A stop's page lists the pathways it lost (ADR 0001: nothing hidden): a
 * removed pathway counts as outgoing when its reference row left from the
 * stop and as incoming when it arrived there, and its row is struck, marked
 * removed and links to the removed page, never a live pathway row a click
 * would open.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 */

import { describe, expect, it } from 'vitest';
import { PATHWAY_REF_ROW } from '../src/utils/entity-references';
import {
  removedPathwaysAt,
  renderRemovedPathwayRow,
} from '../src/utils/pathway-diff';

const PW1 = {
  key: 'PW1',
  row: {
    pathway_id: 'PW1',
    from_stop_id: 'A',
    to_stop_id: 'B',
    pathway_mode: '2',
  },
};
const PW2 = {
  key: 'PW2',
  row: { pathway_id: 'PW2', from_stop_id: 'B', to_stop_id: 'C' },
};

describe('removedPathwaysAt', () => {
  it('splits removed pathways by the end that was the stop', () => {
    expect(removedPathwaysAt([PW1, PW2], 'B', 'to')).toEqual([
      { key: 'PW2', reference: PW2.row },
    ]);
    expect(removedPathwaysAt([PW1, PW2], 'B', 'from')).toEqual([
      { key: 'PW1', reference: PW1.row },
    ]);
    expect(removedPathwaysAt([PW1, PW2], 'D', 'to')).toEqual([]);
  });
});

describe('renderRemovedPathwayRow', () => {
  it('strikes the pathway, names the far end and links the removed page', () => {
    const html = renderRemovedPathwayRow(
      { key: 'PW1', reference: PW1.row },
      'to',
      undefined
    );
    expect(html).toContain('data-diff-removed="PW1"');
    expect(html).toContain('data-diff-dot="removed"');
    expect(html).toMatch(/line-through[^>]*>[^<]*B</);
    expect(html).toContain('removed_table=pathways');
    expect(html).not.toContain(PATHWAY_REF_ROW);
  });

  it('labels the far end with its live stop when it still exists', () => {
    const html = renderRemovedPathwayRow(
      { key: 'PW1', reference: PW1.row },
      'from',
      { stop_id: 'A', stop_name: 'Main hall' }
    );
    expect(html).toContain('Main hall');
  });
});
