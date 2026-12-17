/**
 * The diff of the rows an open page shows, for its fields to read
 * synchronously while they render (ADR 0001). A page awaits `loadDiff` for
 * its rows, then each field asks `fieldDiff`. Cleared whenever diff mode
 * changes (on, off, or a summary refresh after an edit) and when the feed is
 * replaced; listeners of `onPageDiffChanged` then redraw.
 *
 * Tables are store names (`stops`, not `stops.txt`), keys the diff's entry
 * keys, which for a keyed table are `generateCompositeKeyFromRecord`.
 */

import { getNaturalKeyField } from 'gtfs-zone-web-common/gtfs/spec/primary-keys';
import type { Row } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { sameValueFor } from '../feed/diff-cells';
import { removedDiffKeys } from '../utils/diff-table';
import { WHOLE_FILE, type DiffFileFeature } from '../feed/diff-files';
import type { EditorFeed } from '../feed/editor-feed';
import type {
  DiffCounts,
  DiffEntity,
  DiffEntry,
  DiffGroupEntity,
} from '../feed/feed-diff';
import type { DiffController } from './diff-controller';

export interface PageDiffDeps {
  feed: Pick<
    EditorFeed,
    'diffList' | 'diffEntities' | 'diffFileEntity' | 'onEdit' | 'onFeedReplaced'
  >;
  diff: Pick<DiffController, 'onChange' | 'view'>;
}

/** How one field of a live row differs from the reference. */
export interface FieldDiff {
  /**
   * `columnAdded`: the column has values in live only and this row gives it
   * one, so there is no old value to show.
   */
  state: 'changed' | 'columnAdded';
  /** Only formatting differs (`08:00:00` against `8:00:00`). */
  formatting: boolean;
  /** The reference value, raw; null for `columnAdded`. */
  old: string | null;
  /** The field is the row's id and the row was renamed from `old`. */
  renamed: boolean;
}

let deps: PageDiffDeps | null = null;
/** Bumps on every clear, so a load that spans one drops its result. */
let epoch = 0;
/** Whether the last change seen had diff mode on. */
let wasOn = false;
const entryLists = new Map<string, Promise<Map<string, DiffEntry>>>();
const entities = new Map<string, DiffEntity | DiffGroupEntity>();
const features = new Map<string, Promise<DiffFileFeature | null>>();
const listeners = new Set<() => void>();

function entityId(table: string, key: string): string {
  return `${table}\u0000${key}`;
}

/** Wire the cache to the feed and diff mode. Call once, at startup. */
export function installPageDiff(newDeps: PageDiffDeps): void {
  if (deps) {
    throw new Error('[PageDiff] already installed');
  }
  deps = newDeps;
  wasOn = newDeps.diff.view.status === 'on';
  newDeps.diff.onChange((view) => {
    const on = view.status === 'on';
    if (!on && !wasOn) {
      return;
    }
    wasOn = on;
    clear('diff mode changed');
    emit();
  });
  // The worker updates its diff before the edit resolves, so the edit's own
  // redraw can read fresh entities instead of the ones from before it.
  newDeps.feed.onEdit(() => clear(null));
  newDeps.feed.onFeedReplaced(() => clear('feed replaced'));
}

/** True while diff mode is on and pages should show the diff. */
export function pageDiffOn(): boolean {
  return deps?.diff.view.status === 'on';
}

function clear(reason: string | null): void {
  epoch++;
  entryLists.clear();
  entities.clear();
  features.clear();
  if (reason) {
    console.log(`[PageDiff] cleared: ${reason}`);
  }
}

function emit(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch (err) {
      console.error('[PageDiff] change listener threw:', err);
    }
  }
}

/**
 * Run `listener` after every clear that should redraw what shows the diff;
 * returns the unsubscribe.
 */
export function onPageDiffChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The table's entries, listed once per clear. Null while diff mode is off,
 * when the table does not differ, or when a clear overtook the listing.
 */
export async function diffEntries(
  table: string
): Promise<ReadonlyMap<string, DiffEntry> | null> {
  if (!deps || !pageDiffOn() || !deps.diff.view.summary?.[table]) {
    return null;
  }
  const feed = deps.feed;
  const at = epoch;
  let list = entryLists.get(table);
  if (!list) {
    list = feed
      .diffList(table, 0, Number.MAX_SAFE_INTEGER)
      .then((entries) => new Map(entries.map((e) => [e.key, e])));
    entryLists.set(table, list);
    // A failed list is dropped so the next load asks again.
    list.catch(() => {
      if (entryLists.get(table) === list) {
        entryLists.delete(table);
      }
    });
  }
  const listed = await list;
  return at === epoch ? listed : null;
}

/** Every differing table's and file's counts while diff mode is on. */
export function pageDiffSummary(): Readonly<Record<string, DiffCounts>> | null {
  return pageDiffOn() ? (deps?.diff.view.summary ?? null) : null;
}

/** The table's counts and one-sided columns while diff mode is on. */
export function tableDiffCounts(table: string): DiffCounts | null {
  return pageDiffOn() ? (deps?.diff.view.summary?.[table] ?? null) : null;
}

/**
 * Fetch the diff of `keys` in `table` into the cache, so `entityDiff` and
 * `fieldDiff` can answer for them. Does nothing while diff mode is off. The
 * table's entry keys are listed once per clear; only keys among them are
 * fetched, in one call.
 */
export async function loadDiff(table: string, keys: string[]): Promise<void> {
  const at = epoch;
  const listed = await diffEntries(table);
  if (!deps || !listed || at !== epoch) {
    return;
  }
  const wanted = [
    ...new Set(
      keys.filter((k) => listed.has(k) && !entities.has(entityId(table, k)))
    ),
  ];
  if (wanted.length === 0) {
    return;
  }
  const found = await deps.feed.diffEntities(table, wanted);
  if (at !== epoch) {
    return;
  }
  for (const entity of found) {
    entities.set(entityId(table, entity.key), entity);
  }
}

/**
 * Every removed entity of `table` with its reference row, from one fetch per
 * clear; empty while diff mode is off. Not for stop_times or shapes, whose
 * entities are whole trips and shapes rather than rows.
 */
export async function removedEntities(
  table: string
): Promise<Array<{ key: string; row: Row }>> {
  if (table === 'stop_times' || table === 'shapes') {
    throw new Error(`[PageDiff] removedEntities does not take ${table}`);
  }
  const at = epoch;
  const listed = await diffEntries(table);
  if (!listed || at !== epoch) {
    return [];
  }
  const keys = removedDiffKeys(listed);
  await loadDiff(table, keys);
  if (at !== epoch) {
    return [];
  }
  return keys.flatMap((key) => {
    const entity = entityDiff(table, key);
    return entity && 'reference' in entity && entity.reference
      ? [{ key, row: entity.reference }]
      : [];
  });
}

/**
 * One feature of non-table file `name` (`locations.geojson`) on both sides,
 * fetched once per clear; null while diff mode is off, when the feature does
 * not differ, or when a clear overtook the fetch.
 */
export async function loadFeatureDiff(
  name: string,
  key: string
): Promise<DiffFileFeature | null> {
  const at = epoch;
  const listed = await diffEntries(name);
  if (!deps || !listed?.has(key) || key === WHOLE_FILE || at !== epoch) {
    return null;
  }
  const id = entityId(name, key);
  let found = features.get(id);
  if (!found) {
    const fetched = deps.feed
      .diffFileEntity(name, key)
      .then((e) => (e?.part === 'feature' ? e : null));
    found = fetched;
    features.set(id, fetched);
    // A failed fetch is dropped so the next load asks again.
    fetched.catch(() => {
      if (features.get(id) === fetched) {
        features.delete(id);
      }
    });
  }
  const feature = await found;
  return at === epoch ? feature : null;
}

/** Every removed feature of non-table file `name`, with its reference side. */
export async function removedFeatures(
  name: string
): Promise<DiffFileFeature[]> {
  const at = epoch;
  const listed = await diffEntries(name);
  if (!listed || at !== epoch) {
    return [];
  }
  const keys = removedDiffKeys(listed).filter((k) => k !== WHOLE_FILE);
  const found = await Promise.all(keys.map((k) => loadFeatureDiff(name, k)));
  return at === epoch
    ? found.filter(
        (f): f is DiffFileFeature => f !== null && f.reference !== null
      )
    : [];
}

/** A loaded row's diff; null when it is unchanged or was not loaded. */
export function entityDiff(
  table: string,
  key: string
): DiffEntity | DiffGroupEntity | null {
  return entities.get(entityId(table, key)) ?? null;
}

/**
 * How `field` of a loaded, changed row differs; null when it does not, or
 * when the row is added (its title says so, not every field) or removed.
 */
export function fieldDiff(
  table: string,
  key: string,
  field: string
): FieldDiff | null {
  const entity = entityDiff(table, key);
  if (
    !entity ||
    entity.kind !== 'changed' ||
    !('reference' in entity) ||
    !entity.changed.includes(field)
  ) {
    return null;
  }
  const old = entity.reference?.[field] ?? '';
  const now = entity.live?.[field] ?? '';
  const addedColumns = deps?.diff.view.summary?.[table]?.addedColumns ?? [];
  if (old === '' && addedColumns.includes(field)) {
    return {
      state: 'columnAdded',
      formatting: false,
      old: null,
      renamed: false,
    };
  }
  return {
    state: 'changed',
    formatting:
      entity.formatting || (sameValueFor(table, field)?.(old, now) ?? false),
    old,
    renamed:
      entity.renamedFrom !== undefined && getNaturalKeyField(table) === field,
  };
}
