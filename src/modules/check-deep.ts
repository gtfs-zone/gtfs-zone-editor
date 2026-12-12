/**
 * "Run deeper validation" in the Check modal: runs the heavy rules in the
 * feed worker step by step (`validateDeepStep`), shows their progress, then
 * re-publishes the issues, which the worker now returns with the deep
 * results added. The run count is part of the issues' staleness key, so a
 * finished run makes the published issues stale.
 */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type { EditorFeed } from '../feed/editor-feed';
import { yieldToEventLoop } from '../utils/async-yield';
import { t } from '../i18n/messages';
import { refreshFeedIssuesIfStale } from './feed-issues';

/** Finished runs, for the issues' staleness key. */
let runs = 0;

/** The run in flight, if any. */
let running: Promise<void> | null = null;

/** What the running step reported: rule and overall progress (0 to 1). */
let progress: { rule: string; value: number } | null = null;

/** The last finished run's issue count, and the feed it ran on. */
let last: { generation: number; issues: number } | null = null;

const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Finished deep runs; part of the feed issues' staleness key. */
export function deepRunCount(): number {
  return runs;
}

/** Run `listener` on every progress change; returns the unsubscribe. */
export function onDeepValidationChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function run(feed: EditorFeed): Promise<void> {
  const t0 = performance.now();
  const generation = feed.feedGeneration;
  console.log('[CheckDeep] starting the deeper validation');
  progress = { rule: '', value: 0 };
  changed();
  try {
    for (;;) {
      const step = await feed.validateDeepStep();
      if (step.done) {
        runs++;
        last = { generation, issues: step.issues };
        console.log(
          `[CheckDeep] ${step.issues} issue(s) in ${Math.round(performance.now() - t0)}ms`
        );
        break;
      }
      progress = { rule: step.rule, value: step.progress };
      changed();
      // Lets the progress bar paint between steps.
      await yieldToEventLoop();
    }
  } finally {
    progress = null;
    changed();
  }
  await refreshFeedIssuesIfStale();
}

/** Start the deeper validation, or join the run in flight. */
export function runDeepValidation(feed: EditorFeed): Promise<void> {
  running ??= run(feed).finally(() => {
    running = null;
  });
  return running;
}

/** The deeper validation's button, with its hint or its progress. */
export function renderDeepControls(feed: EditorFeed): string {
  const busy = progress !== null;
  const button = `<button type="button" class="btn btn-sm btn-outline" data-check-deep-run ${busy ? 'disabled' : ''}>${escapeHtml(t('check.deep.run'))}</button>`;
  const control = busy
    ? `<span title="${escapeHtml(t('check.deep.busy'))}">${button}</span>`
    : button;
  let status: string;
  if (progress) {
    const rule = progress.rule
      ? t(`check.deep.rule.${progress.rule}` as 'check.deep.rule.stopDistance')
      : '';
    status = `
      <progress class="progress progress-primary w-full" value="${Math.round(progress.value * 100)}" max="100"></progress>
      <p class="text-xs opacity-60">${escapeHtml(t('check.deep.running', { rule }))}</p>`;
  } else if (last && last.generation === feed.feedGeneration) {
    status = `<p class="text-xs opacity-60">${escapeHtml(t('check.deep.done', { count: last.issues }))}</p>`;
  } else {
    status = `<p class="text-xs opacity-60">${escapeHtml(t('check.deep.hint'))}</p>`;
  }
  return `
    <div class="flex flex-col gap-1 pb-3 mb-3 border-b border-base-300" data-check-deep>
      <div>${control}</div>
      ${status}
    </div>`;
}
