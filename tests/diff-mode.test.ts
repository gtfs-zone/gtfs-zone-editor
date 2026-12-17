/**
 * Diff mode state: `diff=1` rides in the feed half of the hash and survives a
 * round trip next to any page state, the summary totals add up every table,
 * and a reference that did not load is named by why (full disk, out of
 * memory, anything else).
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import { PageStateManager } from 'gtfs-zone-web-common/ui/page-state-manager';
import type { DiffCounts } from '../src/feed/feed-diff';
import { MEMORY_MESSAGE, QUOTA_MESSAGE } from '../src/feed/quota';
import { t } from '../src/i18n/messages';
import type { PageState } from '../src/types/page-state';
import { pageStateCodec } from '../src/utils/page-state-codec';
import {
  diffInParams,
  diffLoadError,
  diffTotals,
  withDiffParam,
} from '../src/utils/diff-mode';

/** The full hash for a state with diff mode on or off, read back. */
function roundTrip(
  state: PageState,
  on: boolean
): { state: PageState; diff: boolean } {
  const manager = new PageStateManager<PageState>({ codec: pageStateCodec });
  manager.setFeedParams(withDiffParam(manager.getFeedParams(), on), false);
  const params = new URLSearchParams(manager.buildHash(state));
  return {
    state: pageStateCodec.fromParams(params),
    diff: diffInParams(params),
  };
}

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

describe('diff=1 in the hash', () => {
  it('round trips on home', () => {
    const home: PageState = { type: 'home' };
    expect(roundTrip(home, true)).toEqual({ state: home, diff: true });
  });

  it('round trips beside a page and a modal', () => {
    const state: PageState = {
      type: 'stop',
      stop_id: 'S1',
      modal: { type: 'check', table: 'stops.txt' },
    };
    expect(roundTrip(state, true)).toEqual({ state, diff: true });
  });

  it('is absent when diff mode is off', () => {
    const state: PageState = { type: 'route', route_id: 'R1' };
    expect(roundTrip(state, false)).toEqual({ state, diff: false });
  });

  it('keeps the other feed params when toggled', () => {
    const on = withDiffParam({ other: 'x' }, true);
    expect(on).toEqual({ other: 'x', diff: '1' });
    expect(withDiffParam(on, false)).toEqual({ other: 'x' });
  });

  it('reads only diff=1 as on', () => {
    expect(diffInParams(new URLSearchParams('diff=0'))).toBe(false);
    expect(diffInParams(new URLSearchParams('diff='))).toBe(false);
    expect(diffInParams(new URLSearchParams(''))).toBe(false);
  });
});

describe('diffTotals', () => {
  it('adds every table', () => {
    const totals = diffTotals({
      stops: counts({ added: 2, changed: 3, formatting: 1 }),
      trips: counts({ removed: 4, changed: 1, renamed: 1 }),
      stop_times: counts({ changed: 5 }),
    });
    expect(totals).toEqual({
      added: 2,
      removed: 4,
      changed: 9,
      formatting: 1,
      total: 15,
    });
  });

  it('is zero for an empty summary', () => {
    expect(diffTotals({}).total).toBe(0);
  });
});

describe('diffLoadError', () => {
  it('names a full disk', () => {
    const err = new Error(QUOTA_MESSAGE);
    expect(diffLoadError(err)).toEqual({
      reason: 'quota',
      message: t('parse.quotaFull'),
    });
  });

  it('names out of memory, from the worker or as a RangeError', () => {
    const memory = { reason: 'memory', message: t('diff.outOfMemory') };
    expect(diffLoadError(new Error(MEMORY_MESSAGE))).toEqual(memory);
    expect(diffLoadError(new RangeError('Invalid array length'))).toEqual(
      memory
    );
  });

  it('passes anything else through', () => {
    expect(diffLoadError(new Error('boom'))).toEqual({
      reason: 'other',
      message: t('diff.loadFailed', { message: 'boom' }),
    });
  });
});
