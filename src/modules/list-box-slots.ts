/**
 * List boxes for pages rendered as HTML strings.
 *
 * `slot` returns a placeholder during the render and records the box's
 * options; `mount` fills every placeholder once the page is in the DOM. A box
 * re-rendered under the same key keeps its search, rows and scroll: the
 * snapshot is taken in `slot`, while the old page is still attached. Row clicks
 * are delegated to the box, so rows a lazy list appends later work too.
 */

import {
  mountListBox,
  type ListBox,
  type ListBoxOptions,
  type ListBoxSnapshot,
} from 'gtfs-zone-web-common/ui/list-box';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';

/** Which rows of a box are clickable, and what a click does. */
export interface ListBoxClick {
  /** Selector of the clickable row element. */
  selector: string;
  onClick(row: HTMLElement): void;
}

interface PendingBox {
  options: ListBoxOptions<unknown>;
  click?: ListBoxClick;
  snapshot?: ListBoxSnapshot;
}

export class ListBoxSlots {
  private pending = new Map<string, PendingBox>();
  private mounted = new Map<string, ListBox>();

  /** A placeholder for a box; `key` names the list and its owner object. */
  slot<T>(
    key: string,
    options: ListBoxOptions<T>,
    click?: ListBoxClick
  ): string {
    this.pending.set(key, {
      options: options as ListBoxOptions<unknown>,
      click,
      snapshot: this.mounted.get(key)?.snapshot(),
    });
    return `<div data-list-box-slot="${escapeHtml(key)}"></div>`;
  }

  /** Mount the boxes rendered since the last call; drop the ones gone. */
  mount(container: HTMLElement): void {
    for (const box of this.mounted.values()) {
      box.destroy();
    }
    this.mounted.clear();
    for (const [key, { options, click, snapshot }] of this.pending) {
      const target = container.querySelector<HTMLElement>(
        `[data-list-box-slot="${CSS.escape(key)}"]`
      );
      if (!target) {
        continue;
      }
      if (click) {
        target.addEventListener('click', (event) => {
          const row = (event.target as Element).closest<HTMLElement>(
            click.selector
          );
          if (row && target.contains(row)) {
            click.onClick(row);
          }
        });
      }
      this.mounted.set(key, mountListBox(target, options, snapshot));
    }
    this.pending.clear();
  }
}
