/**
 * A shape page reads both sides of a changed shape off its diff entity: the
 * point counts and lengths of the reference and live lines, in sequence
 * order, with the entity's row counts as they are.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import type { DiffGroupEntity } from '../src/feed/feed-diff';
import { shapeDiffStats, shapeLength } from '../src/utils/shape-diff';

function pt(seq: number, lat: number, lon: number): Record<string, string> {
  return {
    shape_id: 'S',
    shape_pt_sequence: String(seq),
    shape_pt_lat: String(lat),
    shape_pt_lon: String(lon),
  };
}

describe('shapeLength', () => {
  it('is zero for one point or none', () => {
    expect(shapeLength([])).toBe(0);
    expect(shapeLength([pt(1, 0, 0)])).toBe(0);
  });

  it('sums consecutive legs', () => {
    const leg = shapeLength([pt(1, 0, 0), pt(2, 0, 0.01)]);
    expect(leg).toBeGreaterThan(1100);
    expect(leg).toBeLessThan(1120);
    expect(
      shapeLength([pt(1, 0, 0), pt(2, 0, 0.01), pt(3, 0, 0.02)])
    ).toBeCloseTo(2 * leg, 6);
  });
});

describe('shapeDiffStats', () => {
  it('reads each side off the pairs', () => {
    const entity: DiffGroupEntity = {
      key: 'S',
      kind: 'changed',
      changed: ['shape_pt_lon'],
      formatting: false,
      rows: { added: 1, removed: 0, changed: 1, formatting: 0 },
      pairs: [
        {
          kind: 'unchanged',
          reference: pt(1, 0, 0),
          live: pt(1, 0, 0),
          changed: [],
          formatting: false,
        },
        {
          kind: 'changed',
          reference: pt(2, 0, 0.01),
          live: pt(2, 0, 0.02),
          changed: ['shape_pt_lon'],
          formatting: false,
        },
        {
          kind: 'added',
          reference: null,
          live: pt(3, 0, 0.03),
          changed: [],
          formatting: false,
        },
      ],
    };
    const stats = shapeDiffStats(entity);
    expect(stats.rows).toEqual(entity.rows);
    expect(stats.referencePoints).toBe(2);
    expect(stats.livePoints).toBe(3);
    expect(stats.referenceLength).toBeCloseTo(
      shapeLength([pt(1, 0, 0), pt(2, 0, 0.01)]),
      6
    );
    expect(stats.liveLength).toBeCloseTo(
      shapeLength([pt(1, 0, 0), pt(3, 0, 0.03)]),
      6
    );
  });
});
