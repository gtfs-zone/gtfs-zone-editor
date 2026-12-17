/**
 * The read-only page of an entity that is in the diff reference only (ADR
 * 0001): every reference field struck, and the rows that went with it (a
 * trip's stop_times, a shape's points, a service's calendar_dates). Read
 * from the diff each time it renders, so an undo that brings the entity
 * back turns it into a link to the live page.
 */

import { gtfsName } from 'gtfs-zone-web-common/gtfs/field';
import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type { EditorFeed } from '../feed/editor-feed';
import type { DiffEntity, DiffGroupEntity } from '../feed/feed-diff';
import { firstValue } from '../feed/patch-apply';
import { t, tHtml } from '../i18n/messages';
import { diffEntryPage, diffFileName } from '../utils/diff-changes';
import { diffBadge, diffOldValueHtml } from '../utils/diff-field';
import { isDiffFile, type DiffFileFeature } from '../feed/diff-files';
import { removedFeatureFields } from '../utils/zone-diff';
import type { DiffController } from './diff-controller';
import { openModal } from './navigation-actions';
import { getPageStateManager, pageStateHref } from './page-state-manager';
import { pageDiffOn } from './page-diff';

type Row = Readonly<Record<string, string>>;

interface RemovedEntityDeps {
  feed: Pick<
    EditorFeed,
    'diffEntity' | 'diffList' | 'diffEntities' | 'diffFileEntity' | 'byKeys'
  >;
  diff: Pick<DiffController, 'setEnabled'>;
}

/** Rows drawn per group table; a long shape would otherwise stall the page. */
const GROUP_ROW_LIMIT = 500;

/** Tables whose removed entity brings the rows of another table along. */
const COMPANIONS: Record<string, string> = {
  trips: 'stop_times',
  stop_times: 'trips',
};

/** The column of a group table that is the page's own key. */
const GROUP_ID: Record<string, string> = {
  stop_times: 'trip_id',
  shapes: 'shape_id',
};

let deps: RemovedEntityDeps | null = null;

/** Wire the page to the feed and diff mode. Call once, at startup. */
export function installRemovedEntityView(newDeps: RemovedEntityDeps): void {
  if (deps) {
    throw new Error('[RemovedEntityView] already installed');
  }
  deps = newDeps;
  document.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    if (target?.closest('[data-removed-diff-on]')) {
      console.log('[RemovedEntityView] turning diff mode on');
      void newDeps.diff.setEnabled(true);
      return;
    }
    const link = target?.closest<HTMLAnchorElement>(
      'a[data-removed-live], [data-diff-removed-list] a'
    );
    if (link) {
      // Following the bare href would drop the feed params, `diff=1` with them.
      event.preventDefault();
      const state = getPageStateManager().urlToPageState(
        link.getAttribute('href')!.replace(/^#/, '')
      );
      console.log(`[RemovedEntityView] opening the ${state.type} page`);
      if (state.modal?.type === 'timetable') {
        void openModal(state.modal);
      } else {
        void getPageStateManager().navigateTo(state);
      }
    }
  });
}

function requireDeps(): RemovedEntityDeps {
  if (!deps) {
    throw new Error('[RemovedEntityView] not installed');
  }
  return deps;
}

/** The page of `key` in `table`, as it was in the reference. */
export async function renderRemovedEntity(
  table: string,
  key: string
): Promise<string> {
  const { feed } = requireDeps();
  const file = diffFileName(table);
  // The slot makes the page redraw when diff mode or the diff changes.
  const open = (body: string) =>
    `<div class="p-4 space-y-4" data-diff-slot data-removed-page="${escapeHtml(table)}">${header(key, file)}${body}</div>`;

  if (!pageDiffOn()) {
    return open(`
      <div class="alert alert-info">
        <span>${tHtml('diff.removedPage.diffOff', { file })}</span>
        <button type="button" class="btn btn-sm" data-removed-diff-on>${escapeHtml(t('diff.removedPage.turnOn'))}</button>
      </div>`);
  }

  if (isDiffFile(table)) {
    const fileEntity = await feed.diffFileEntity(table, key);
    // A whole file opens in Files, which shows the reference.
    if (fileEntity?.kind !== 'removed' || fileEntity.part !== 'feature') {
      console.log(`[RemovedEntityView] ${table} ${key} is in the live feed`);
      return open(await backInLive(table, key, file));
    }
    return open(removedFeatureBody(fileEntity, file));
  }

  const entity = await feed.diffEntity(table, key);
  const companionTable = COMPANIONS[table];
  const companion = companionTable
    ? await feed.diffEntity(companionTable, key)
    : null;
  const removed = [entity, companion].filter(
    (e): e is DiffEntity | DiffGroupEntity => e?.kind === 'removed'
  );
  if (removed.length === 0) {
    console.log(`[RemovedEntityView] ${table} ${key} is in the live feed`);
    return open(await backInLive(table, key, file));
  }

  const sections: string[] = [];
  for (const [tbl, e] of [
    [table, entity],
    [companionTable, companion],
  ] as const) {
    if (!tbl || e?.kind !== 'removed') {
      continue;
    }
    if ('pairs' in e) {
      sections.push(
        groupSection(
          tbl,
          e.pairs.flatMap((p) => (p.reference ? [p.reference] : []))
        )
      );
    } else if (e.reference) {
      sections.push(fieldsSection(tbl, e.reference));
    }
  }
  if (table === 'calendar' && entity?.kind === 'removed') {
    const dates = await removedServiceDates(feed, key);
    if (dates.length > 0) {
      sections.push(groupSection('calendar_dates', dates, 'service_id'));
    }
  }
  return open(`
    <div class="alert alert-error alert-soft text-sm">
      <span>${tHtml('diff.removedPage.note', { file })}</span>
    </div>
    ${sections.join('')}`);
}

function header(key: string, file: string): string {
  return `
    <div>
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="text-lg font-semibold break-all">${escapeHtml(key || file)}</h2>
        ${diffBadge({ kind: 'removed', formatting: false })}
      </div>
      <div class="mt-1 text-sm opacity-70">${gtfsName(file)}</div>
    </div>`;
}

/** The entity is in live again (an undo, a re-import): point at its page. */
async function backInLive(
  table: string,
  key: string,
  file: string
): Promise<string> {
  const { feed } = requireDeps();
  const tripTable = table === 'trips' || table === 'stop_times';
  const trip = tripTable
    ? ((await feed.byKeys('trips', [key]))[0] ?? null)
    : null;
  const page = diffEntryPage(table, { kind: 'added', key }, trip);
  const link = page
    ? `<a href="${escapeHtml(pageStateHref(page))}" class="link link-primary" data-removed-live>${escapeHtml(t('diff.removedPage.openLive'))}</a>`
    : '';
  return `
    <div class="alert text-sm">
      <span>${tHtml('diff.removedPage.backInLive', { file })}</span>
      ${link}
    </div>`;
}

function card(title: string, body: string): string {
  return `
    <div class="card bg-base-100 shadow-lg">
      <div class="card-body p-4 space-y-2">
        <h3 class="font-semibold">${title}</h3>
        ${body}
      </div>
    </div>`;
}

/** A removed `locations.geojson` feature, every value struck. */
function removedFeatureBody(entity: DiffFileFeature, file: string): string {
  const items = entity.reference
    ? removedFeatureFields(entity.reference)
        .map(
          ({ column, text }) =>
            `<div><div class="text-xs opacity-70">${escapeHtml(column)}</div>${diffOldValueHtml(text)}</div>`
        )
        .join('')
    : '';
  return `
    <div class="alert alert-error alert-soft text-sm">
      <span>${tHtml('diff.removedPage.featureNote', { file })}</span>
    </div>
    ${card(gtfsName(file), `<div class="grid grid-cols-1 gap-2 sm:grid-cols-2" data-removed-fields="${escapeHtml(file)}">${items}</div>`)}`;
}

/** Every field the reference row gives a value, read-only and struck. */
function fieldsSection(table: string, row: Row): string {
  const fields = Object.keys(row).filter((field) => row[field] !== '');
  const items = fields
    .map(
      (field) =>
        `<div><div class="text-xs opacity-70">${gtfsName(field)}</div>${diffOldValueHtml(row[field])}</div>`
    )
    .join('');
  return card(
    gtfsName(diffFileName(table)),
    `<div class="grid grid-cols-1 gap-2 sm:grid-cols-2" data-removed-fields="${escapeHtml(table)}">${items}</div>`
  );
}

/**
 * Reference rows of a group as a struck table, without the column that names
 * the group (the page's own key) and without columns empty in every row.
 */
function groupSection(table: string, rows: Row[], idColumn?: string): string {
  const skip = idColumn ?? GROUP_ID[table];
  const columns: string[] = [];
  for (const row of rows) {
    for (const col of Object.keys(row)) {
      if (col !== skip && row[col] !== '' && !columns.includes(col)) {
        columns.push(col);
      }
    }
  }
  const shown = rows.slice(0, GROUP_ROW_LIMIT);
  const head = columns.map((col) => `<th>${gtfsName(col)}</th>`).join('');
  const body = shown
    .map(
      (row) =>
        `<tr>${columns.map((col) => `<td class="line-through opacity-60">${escapeHtml(row[col] ?? '')}</td>`).join('')}</tr>`
    )
    .join('');
  const more =
    rows.length > shown.length
      ? `<div class="text-xs opacity-70">${escapeHtml(
          t('diff.removedPage.moreRows', {
            shown: formatNumber(shown.length),
            total: formatNumber(rows.length),
          })
        )}</div>`
      : '';
  return card(
    `${gtfsName(diffFileName(table))} <span class="text-sm font-normal opacity-70">${escapeHtml(t('diff.removedPage.rows', { count: rows.length }))}</span>`,
    `<div class="overflow-x-auto"><table class="table table-xs" data-removed-rows="${escapeHtml(table)}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${more}`
  );
}

/** The reference calendar_dates of a removed service. */
async function removedServiceDates(
  feed: RemovedEntityDeps['feed'],
  service_id: string
): Promise<Row[]> {
  const keys = (
    await feed.diffList('calendar_dates', 0, Number.MAX_SAFE_INTEGER)
  )
    .filter(
      (entry) =>
        entry.kind === 'removed' &&
        firstValue('calendar_dates', entry.key, null) === service_id
    )
    .map((entry) => entry.key);
  if (keys.length === 0) {
    return [];
  }
  const entities = await feed.diffEntities('calendar_dates', keys);
  return entities.flatMap((e) =>
    'reference' in e && e.reference ? [e.reference] : []
  );
}
