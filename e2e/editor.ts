/**
 * Editor steps for the screenshot specs, on top of the shared helpers in
 * gtfs-zone-web-common/testing: opening a feed, navigating by hash, waiting
 * for the map, and editing fields.
 */

import { expect, type Page, type TestInfo } from '@playwright/test';
import {
  loadFeedFile,
  preparePage,
  waitForMapIdle,
} from 'gtfs-zone-web-common/testing/helpers.js';

const MAP_PATH = 'gtfsEditor.mapController.map';

const HELP_PAGES = [
  'welcome',
  'getting-started',
  'shapes',
  'check',
  'fares',
  'on-demand',
];

/**
 * Seed the page, then open the app and load a feed zip through the boot load
 * modal. Each test gets a fresh context, so IndexedDB starts empty.
 */
export async function openFeed(
  page: Page,
  testInfo: TestInfo,
  zipPath: string
): Promise<void> {
  await preparePage(page, testInfo, { helpPages: HELP_PAGES });
  // Headless Chromium paints a blank copy of the scrolling search dropdown
  // over the map. The list is clipped at its max height anyway.
  await page.addInitScript(() => {
    const style = () => {
      const tag = document.createElement('style');
      tag.textContent = '#search-results { overflow-y: hidden !important; }';
      document.head.append(tag);
    };
    if (document.head) {
      style();
    } else {
      document.addEventListener('DOMContentLoaded', style);
    }
  });
  await page.goto('/');
  // Logged once the layers are in, just before the map fits to the feed.
  const mapReady = page.waitForEvent('console', {
    predicate: (msg) => msg.text() === 'Map update completed',
    timeout: 60_000,
  });
  await loadFeedFile(page, zipPath);
  await expect(page.locator('#export-btn')).toBeEnabled({ timeout: 60_000 });
  await mapReady;
  await waitForLoadingDone(page);
  await waitForCheckBadge(page);
  await settle(page);
  await clearToasts(page);
}

async function waitForLoadingDone(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const el = document.getElementById('global-loading-indicator');
    return !el || el.classList.contains('-translate-y-full');
  });
}

/**
 * Wait for the navbar Check badge to swap its spinner for the first result.
 * The spinner animates through SMIL in a mask image, which Playwright's
 * `animations: 'disabled'` does not freeze.
 */
async function waitForCheckBadge(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const badge = document.getElementById('check-count-badge');
      return !!badge && !badge.querySelector('.loading');
    },
    undefined,
    { timeout: 60_000 }
  );
}

/** Wait for the map to come to rest, then a pause for CSS transitions. */
export async function settle(page: Page, extraMs = 800): Promise<void> {
  await waitForMapIdle(page, MAP_PATH);
  await page.waitForTimeout(extraMs);
}

/** Navigate by hash, in the URLSearchParams format the app writes. */
export async function go(page: Page, hash: string): Promise<void> {
  await page.evaluate((h) => {
    window.location.hash = h;
  }, hash);
  // The page renders from IndexedDB before the camera flies, so let the
  // flight start before waiting for the map to come to rest.
  await page.waitForTimeout(600);
  await waitForLoadingDone(page);
  await settle(page);
  await waitForPageRendered(page);
}

/**
 * Wait until the sidebar holds the page the hash names. A big page (a station
 * with many platforms) can finish rendering after the map has come to rest.
 */
async function waitForPageRendered(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const editor = (window as any).gtfsEditor;
    const pageKey = (state: object | null) =>
      JSON.stringify({ ...state, modal: undefined });
    const rendered = editor.browseNavigation['lastRenderedPageState'];
    const wanted = editor.pageStateManager.urlToPageState(
      window.location.hash.slice(1)
    );
    return rendered !== null && pageKey(rendered) === pageKey(wanted);
  });
}

/** Fit the map to the whole network. */
export async function fitFeed(page: Page): Promise<void> {
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).gtfsEditor.mapController.focusFeed();
  });
  await settle(page);
}

/** Jump the map to a fixed view, no animation. */
export async function jumpTo(
  page: Page,
  center: [number, number],
  zoom: number
): Promise<void> {
  await page.evaluate(
    ({ center, zoom }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).gtfsEditor.mapController['map'].jumpTo({ center, zoom });
    },
    { center, zoom }
  );
  await settle(page);
}

/** Open an inline field on the current page and replace its value. */
export async function editField(
  page: Page,
  field: string,
  value: string,
  { commit = true }: { commit?: boolean } = {}
): Promise<void> {
  await page
    .locator(`.inline-editable-field[data-field="${field}"]`)
    .first()
    .click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(value, { delay: 20 });
  if (commit) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
  }
}

/** Remove notification toasts so they do not cover later steps. */
export async function clearToasts(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.querySelectorAll('.notification-item').forEach((e) => e.remove())
  );
}

/** Viewport pixel position of a lng/lat on the map. */
export async function projectToPage(
  page: Page,
  lngLat: [number, number]
): Promise<{ x: number; y: number }> {
  return page.evaluate((ll) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const map = (window as any).gtfsEditor.mapController['map'];
    const p = map.project(ll);
    const rect = map.getCanvas().getBoundingClientRect();
    return { x: rect.left + p.x, y: rect.top + p.y };
  }, lngLat);
}

/**
 * Scroll the timetable grid so its first stop row sits under the pinned trip
 * id row, and drop focus so no tooltip or focus ring shows.
 */
export async function scrollToStopRows(page: Page): Promise<void> {
  // A late re-render of the grid resets its scroll, so scroll on every poll
  // and finish once the row has stayed in place for three polls in a row.
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __stopRowsAligned?: number };
      const cell = document.querySelector(
        '[role=gridcell][data-stop-index="0"]'
      );
      const row = cell?.closest('tr');
      const scroller = row?.closest<HTMLElement>('.overflow-x-auto');
      const pinned = scroller?.querySelector('thead tr');
      if (!row || !scroller || !pinned) {
        w.__stopRowsAligned = 0;
        return false;
      }
      const offset =
        row.getBoundingClientRect().top - pinned.getBoundingClientRect().bottom;
      if (Math.abs(offset) > 1) {
        scroller.scrollTop += offset;
        w.__stopRowsAligned = 0;
        return false;
      }
      w.__stopRowsAligned = (w.__stopRowsAligned ?? 0) + 1;
      return w.__stopRowsAligned >= 3;
    },
    undefined,
    { polling: 200 }
  );
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur()
  );
  await page.waitForTimeout(300);
}
