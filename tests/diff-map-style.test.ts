/**
 * Diff map layers: each state paints in its own colour and a formatting-only
 * change is fainter than a real one; every feature lands in exactly one of
 * the old, current and move layers, with a changed element's reference
 * geometry in the old one and a removed element's in the current one; a
 * click opens the live page of an added or changed stop, shape or trip from
 * any of its sides, and the read-only page of a removed one.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import type { ExpressionSpecification } from 'maplibre-gl';
import type { DiffFeatureProps, DiffGeometry } from '../src/feed/diff-geometry';
import {
  CURRENT_GEOMETRY_FILTER,
  FORMATTING_OPACITY,
  MOVE_FILTER,
  OLD_GEOMETRY_FILTER,
  diffClickTarget,
  diffColorExpression,
  diffLines,
  diffOpacityExpression,
  readDiffProps,
} from '../src/utils/diff-map-style';

/** Evaluates the expression operators the diff layers use. */
function evaluate(expr: unknown, props: DiffFeatureProps): unknown {
  if (!Array.isArray(expr)) {
    return expr;
  }
  const [op, ...args] = expr as [string, ...unknown[]];
  const at = (i: number): unknown => evaluate(args[i], props);
  switch (op) {
    case 'get':
      return (props as unknown as Record<string, unknown>)[args[0] as string];
    case '==':
      return at(0) === at(1);
    case '!=':
      return at(0) !== at(1);
    case 'all':
      return args.every((_, i) => at(i) === true);
    case 'any':
      return args.some((_, i) => at(i) === true);
    case 'case': {
      for (let i = 0; i + 1 < args.length; i += 2) {
        if (at(i) === true) {
          return at(i + 1);
        }
      }
      return at(args.length - 1);
    }
    case 'match': {
      const input = at(0);
      for (let i = 1; i + 1 < args.length; i += 2) {
        if (args[i] === input) {
          return at(i + 1);
        }
      }
      return at(args.length - 1);
    }
    default:
      throw new Error(`unsupported operator ${op}`);
  }
}

function props(over: Partial<DiffFeatureProps> = {}): DiffFeatureProps {
  return {
    table: 'stops',
    key: 'S1',
    state: 'changed',
    side: 'live',
    formatting: false,
    ...over,
  };
}

const COLORS = { added: '#0a0', changed: '#fa0', removed: '#a00' };

describe('diff colours', () => {
  it('paints each state in its own colour', () => {
    const expr = diffColorExpression(COLORS);
    for (const state of ['added', 'changed', 'removed'] as const) {
      expect(evaluate(expr, props({ state }))).toBe(COLORS[state]);
    }
  });

  it('fades a formatting-only change', () => {
    const expr = diffOpacityExpression(0.8);
    expect(evaluate(expr, props())).toBe(0.8);
    expect(evaluate(expr, props({ formatting: true }))).toBeCloseTo(
      0.8 * FORMATTING_OPACITY
    );
  });
});

describe('diff layer filters', () => {
  const layerOf = (p: DiffFeatureProps): string[] =>
    (
      [
        ['old', OLD_GEOMETRY_FILTER],
        ['current', CURRENT_GEOMETRY_FILTER],
        ['move', MOVE_FILTER],
      ] as [string, ExpressionSpecification][]
    )
      .filter(([, f]) => evaluate(f, p) === true)
      .map(([name]) => name);

  it.each([
    ['added', 'live', 'current'],
    ['changed', 'live', 'current'],
    ['changed', 'reference', 'old'],
    ['changed', 'move', 'move'],
    ['removed', 'reference', 'current'],
  ] as const)('%s %s goes in the %s layer only', (state, side, layer) => {
    expect(layerOf(props({ state, side }))).toEqual([layer]);
  });
});

describe('diff click targets', () => {
  it('opens the live stop page from either point of a moved stop', () => {
    for (const side of ['live', 'reference', 'move'] as const) {
      expect(diffClickTarget(props({ side }))).toEqual({
        kind: 'page',
        state: { type: 'stop', stop_id: 'S1' },
      });
    }
  });

  it('opens the shape page and the trip timetable', () => {
    expect(
      diffClickTarget(props({ table: 'shapes', key: 'SH1', state: 'added' }))
    ).toEqual({ kind: 'page', state: { type: 'shape', shape_id: 'SH1' } });
    expect(diffClickTarget(props({ table: 'trips', key: 'T1' }))).toEqual({
      kind: 'trip',
      trip_id: 'T1',
    });
  });

  it('opens a removed element on its read-only page', () => {
    expect(
      diffClickTarget(
        props({
          table: 'shapes',
          key: 'SH9',
          state: 'removed',
          side: 'reference',
        })
      )
    ).toEqual({
      kind: 'page',
      state: { type: 'removed', table: 'shapes', key: 'SH9' },
    });
  });
});

describe('diff feature properties', () => {
  it('reads back what the worker wrote', () => {
    const p = props({ renamedFrom: 'S0', formatting: true });
    expect(readDiffProps({ ...p })).toEqual(p);
  });

  it('rejects a feature that is not a diff feature', () => {
    expect(readDiffProps({ stop_id: 'S1' })).toBeNull();
    expect(readDiffProps(null)).toBeNull();
    expect(readDiffProps({ ...props(), state: 'unchanged' })).toBeNull();
  });
});

describe('diff lines', () => {
  it('draws shapes and stop lists together', () => {
    const line = (key: string, table: DiffFeatureProps['table']) => ({
      type: 'Feature' as const,
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [0, 0],
          [1, 1],
        ],
      },
      properties: props({ table, key }),
    });
    const geometry: DiffGeometry = {
      stops: { type: 'FeatureCollection', features: [] },
      shapes: { type: 'FeatureCollection', features: [line('SH1', 'shapes')] },
      stopLists: {
        type: 'FeatureCollection',
        features: [line('T1', 'trips')],
      },
    };
    expect(diffLines(geometry).features.map((f) => f.properties.key)).toEqual([
      'SH1',
      'T1',
    ]);
  });
});
