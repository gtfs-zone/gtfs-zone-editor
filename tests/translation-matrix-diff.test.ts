/**
 * In diff mode the translations matrix hides no difference: a changed
 * translation shows its old text struck under the new one, an added one its
 * dot, and a removed one stays visible, struck and read-only, in the cell of
 * the row it named or, when that row is gone, in a ghost row after the live
 * ones.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import {
  buildRows,
  cellId,
  placeRemovedTranslations,
  readEntryTranslations,
  recordKey,
  renderMatrix,
  type MatrixDiff,
  type MatrixMode,
  type MatrixRow,
  type MatrixView,
  type SourceIndex,
  type TranslationEntry,
} from '../src/modules/translation-matrix';

const entry: TranslationEntry = {
  id: 'stops.stop_name',
  table: 'stops',
  file: 'stops.txt',
  fields: ['stop_name'],
};

function removedRow(fields: Record<string, string>): Record<string, string> {
  return {
    table_name: 'stops',
    field_name: 'stop_name',
    language: 'fr',
    translation: 'Gare',
    ...fields,
  };
}

const recordRows: MatrixRow[] = [
  {
    key: recordKey('S1', ''),
    original: 'Station',
    record: { id: 'S1', sub: '', label: '' },
  },
];

describe('placeRemovedTranslations', () => {
  it('puts a removed translation of a listed record in its cell', () => {
    const placed = placeRemovedTranslations(entry, 'record', recordRows, [
      removedRow({ record_id: 'S1' }),
    ]);
    expect(placed.ghosts).toEqual([]);
    expect(
      placed.cells.get(cellId(recordKey('S1', ''), 'fr'))?.translation
    ).toBe('Gare');
  });

  it('gives a removed record a ghost row with its reference text', () => {
    const placed = placeRemovedTranslations(
      entry,
      'record',
      recordRows,
      [
        removedRow({ record_id: 'S9' }),
        removedRow({ record_id: 'S9', language: 'de', translation: 'Bahnhof' }),
      ],
      (id) => (id === 'S9' ? { original: 'Old station', label: '' } : null)
    );
    expect(placed.ghosts).toEqual([
      {
        key: recordKey('S9', ''),
        original: 'Old station',
        record: { id: 'S9', sub: '', label: '' },
        ghost: true,
      },
    ]);
    expect(placed.cells.size).toBe(2);
  });

  it('shows only the kind of translation the mode lists', () => {
    const removed = [
      removedRow({ record_id: 'S1' }),
      removedRow({ field_value: 'Station' }),
    ];
    const valueRows: MatrixRow[] = [
      { key: 'Station', original: 'Station', usedBy: 1 },
    ];
    const byValue = placeRemovedTranslations(
      entry,
      'value',
      valueRows,
      removed
    );
    expect([...byValue.cells.keys()]).toEqual([cellId('Station', 'fr')]);
    const byRecord = placeRemovedTranslations(
      entry,
      'record',
      recordRows,
      removed
    );
    expect([...byRecord.cells.keys()]).toEqual([
      cellId(recordKey('S1', ''), 'fr'),
    ]);
  });

  it('skips translations of another table or field', () => {
    const placed = placeRemovedTranslations(entry, 'record', recordRows, [
      removedRow({ record_id: 'S1', field_name: 'tts_stop_name' }),
      removedRow({ record_id: 'R1', table_name: 'routes' }),
    ]);
    expect(placed.cells.size).toBe(0);
    expect(placed.ghosts).toEqual([]);
  });
});

function view(mode: MatrixMode, diff: MatrixDiff): MatrixView {
  const live = [
    {
      table_name: 'stops',
      field_name: 'stop_name',
      language: 'fr',
      record_id: 'S1',
      translation: 'Gare centrale',
    },
  ];
  const index: SourceIndex = {
    feedGeneration: 0,
    byValue: new Map([['Station', 1]]),
    nonEmpty: 1,
    records: [
      {
        id: 'S1',
        sub: '',
        key: recordKey('S1', ''),
        value: 'Station',
        label: '',
      },
    ],
    valueByRecord: null,
  };
  return {
    entry,
    mode,
    rows: buildRows(entry, mode, index, undefined),
    languages: ['de', 'fr'],
    pending: new Set(),
    feedLang: 'en',
    translations: readEntryTranslations(live, entry),
    overrides: new Map(),
    diff,
  };
}

const noDiff: MatrixDiff = {
  removed: { cells: new Map(), ghosts: [] },
  translation: () => null,
  source: () => null,
};

describe('renderMatrix in diff mode', () => {
  it('strikes the old translation under the changed one', () => {
    const html = renderMatrix(
      ...shown(
        view('record', {
          ...noDiff,
          translation: () => ({
            state: 'changed',
            formatting: false,
            old: 'Gare',
          }),
        })
      )
    );
    expect(html).toContain('data-diff-dot="changed"');
    expect(html).toContain('<span class="line-through opacity-60">Gare</span>');
    expect(html).toContain('Gare centrale');
  });

  it('marks an added translation with its dot only', () => {
    const html = renderMatrix(
      ...shown(
        view('record', {
          ...noDiff,
          translation: () => ({ state: 'added', formatting: false, old: null }),
        })
      )
    );
    expect(html).toContain('data-diff-dot="added"');
    expect(html).not.toContain('data-diff-old');
  });

  it('shows the source text old value of a by record row', () => {
    const html = renderMatrix(
      ...shown(
        view('record', {
          ...noDiff,
          source: () => ({
            state: 'changed',
            formatting: false,
            old: 'Old station',
            renamed: false,
          }),
        })
      )
    );
    expect(html).toContain(
      '<span class="line-through opacity-60">Old station</span>'
    );
  });

  it('draws a ghost row read-only, with its removed translation struck', () => {
    const ghost: MatrixRow = {
      key: recordKey('S9', ''),
      original: 'Old station',
      record: { id: 'S9', sub: '', label: '' },
      ghost: true,
    };
    const v = view('record', {
      ...noDiff,
      removed: {
        cells: new Map([
          [cellId(ghost.key, 'de'), removedRow({ translation: 'Bahnhof' })],
        ]),
        ghosts: [ghost],
      },
    });
    const html = renderMatrix(v, v.rows, [ghost]);
    const ghostRow = html.slice(html.indexOf('<tr data-diff-removed>'));
    expect(ghostRow).toContain('data-diff-dot="removed"');
    expect(ghostRow).toContain(
      '<span class="line-through opacity-60">Bahnhof</span>'
    );
    expect(ghostRow).not.toContain('data-tr-lang');
  });

  it('draws a removed translation in the empty cell of a live row', () => {
    const v = view('record', {
      ...noDiff,
      removed: {
        cells: new Map([
          [
            cellId(recordKey('S1', ''), 'de'),
            removedRow({ language: 'de', translation: 'Bahnhof' }),
          ],
        ]),
        ghosts: [],
      },
    });
    const html = renderMatrix(v, v.rows);
    expect(html).toMatch(
      /data-tr-lang="de"><div class="flex items-center gap-1" data-diff-removed>/
    );
  });
});

function shown(v: MatrixView): [MatrixView, MatrixRow[]] {
  return [v, v.rows];
}
