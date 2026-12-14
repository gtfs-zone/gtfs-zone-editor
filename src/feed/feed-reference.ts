/**
 * The diff reference (runs in the feed worker): the reference file loaded as
 * a second, read-only store next to the live one, while diff mode is on.
 *
 * Opening an open reference and closing a closed one log and do nothing, so
 * a diff toggle can repeat either. The worker is the feed's lifetime: a new
 * feed gets a new worker, so a reference never outlives its feed.
 */

import type { FeedStore } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { loadBaseFile } from 'gtfs-zone-web-common/gtfs/store/opfs-base';

/** FeedStore members that write. The reference store throws on each. */
const WRITES = [
  'sinkFor',
  'addFile',
  'finish',
  'ensureTable',
  'insertRow',
  'updateRow',
  'deleteRow',
  'setTripStopTimes',
  'setShape',
  'setFile',
  'fold',
] as const;

/** The reads of a FeedStore: what diffing against the reference may call. */
export type ReferenceStore = Omit<FeedStore, (typeof WRITES)[number]>;

/** `store` behind a proxy whose writes and property sets throw. */
function readOnly(store: FeedStore, name: string): ReferenceStore {
  const writes = new Set<PropertyKey>(WRITES);
  const refuse = (what: PropertyKey): never => {
    throw new Error(
      `[FeedReference] ${String(what)} on the reference ${name}: it is read-only`
    );
  };
  return new Proxy(store, {
    get(target, prop, receiver) {
      if (writes.has(prop)) {
        return () => refuse(prop);
      }
      return Reflect.get(target, prop, receiver);
    },
    set: (_target, prop) => refuse(prop),
    defineProperty: (_target, prop) => refuse(prop),
    deleteProperty: (_target, prop) => refuse(prop),
  });
}

export class FeedReference {
  private loaded: { name: string; store: ReferenceStore } | null = null;

  /** True while a reference store is loaded. */
  get isOpen(): boolean {
    return this.loaded !== null;
  }

  /** The loaded reference store; throws when none is open. */
  store(): ReferenceStore {
    if (!this.loaded) {
      throw new Error('[FeedReference] no reference open; call openReference');
    }
    return this.loaded.store;
  }

  /**
   * Load reference file `name`. Nothing is kept until the whole file has
   * loaded, so a failed load leaves no store behind.
   */
  async open(name: string): Promise<ReferenceStore> {
    if (this.loaded) {
      if (this.loaded.name !== name) {
        throw new Error(
          `[FeedReference] ${this.loaded.name} is open; close it before opening ${name}`
        );
      }
      console.log(`[FeedReference] ${name} is already open`);
      return this.loaded.store;
    }
    const t0 = performance.now();
    const { store } = await loadBaseFile(name);
    this.loaded = { name, store: readOnly(store, name) };
    console.log(
      `[FeedReference] opened ${name} in ${Math.round(performance.now() - t0)}ms`
    );
    return this.loaded.store;
  }

  /** Drop the reference store. */
  close(): void {
    if (!this.loaded) {
      console.log('[FeedReference] no reference open; nothing to close');
      return;
    }
    console.log(`[FeedReference] closed ${this.loaded.name}`);
    this.loaded = null;
  }
}
