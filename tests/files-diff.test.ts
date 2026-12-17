/**
 * The Files modal shows each file's diff from the summary: a file finds its
 * row by file name or store name, its dot says added or removed only when
 * every entry is, and files in the reference only are still listed.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#diff-core
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import type { DiffCounts } from '../src/feed/feed-diff';
import {
  fileDiffDot,
  fileDiffKey,
  referenceOnlyFiles,
} from '../src/utils/files-diff';

function counts(partial: Partial<DiffCounts>): DiffCounts {
  return {
    added: 0,
    removed: 0,
    changed: 0,
    formatting: 0,
    renamed: 0,
    addedColumns: [],
    removedColumns: [],
    ...partial,
  };
}

describe('fileDiffKey', () => {
  const summary = {
    stops: counts({ changed: 1 }),
    'notes.txt': counts({ changed: 1 }),
  };
  it('reads tables by store name and other files by file name', () => {
    expect(fileDiffKey(summary, 'stops.txt')).toBe('stops');
    expect(fileDiffKey(summary, 'notes.txt')).toBe('notes.txt');
    expect(fileDiffKey(summary, 'routes.txt')).toBe(null);
  });
});

describe('fileDiffDot', () => {
  it('is added or removed only when every entry is', () => {
    expect(fileDiffDot(counts({ added: 1 })).state).toBe('added');
    expect(fileDiffDot(counts({ removed: 3 })).state).toBe('removed');
    expect(fileDiffDot(counts({ added: 1, removed: 1 })).state).toBe('changed');
    expect(
      fileDiffDot(counts({ added: 1, addedColumns: ['stop_code'] })).state
    ).toBe('changed');
  });

  it('is formatting only when every entry is', () => {
    expect(fileDiffDot(counts({ changed: 2, formatting: 2 }))).toEqual({
      state: 'changed',
      formatting: true,
    });
    expect(fileDiffDot(counts({ changed: 2, formatting: 1 })).formatting).toBe(
      false
    );
    expect(
      fileDiffDot(counts({ changed: 1, formatting: 1, added: 1 })).formatting
    ).toBe(false);
  });
});

describe('referenceOnlyFiles', () => {
  it('lists summary files the list leaves out, by file name', () => {
    const summary = {
      stops: counts({ changed: 1 }),
      fare_rules: counts({ removed: 2 }),
      'old.md': counts({ removed: 1 }),
    };
    expect(referenceOnlyFiles(summary, new Set(['stops.txt']))).toEqual([
      'fare_rules.txt',
      'old.md',
    ]);
  });
});
