/**
 * The deeper validation: the heavy validator rules (`utils/deep-rules`) the
 * idle Check pass never runs, run in the feed worker on demand ("Run deeper
 * validation" in Check).
 *
 * Like the sweep, it runs step by step: `DeepValidator.step` advances the
 * rules for up to `CONFIG.VALIDATE_STEP_MS` per worker call and returns the
 * progress, so other calls run between steps; a store change between two
 * steps restarts the run. The results of each rule are kept and appended to
 * every sweep's results (`merge`) until a patch writes a table the rule reads
 * (`invalidate`).
 */

import type { FeedStore } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { CONFIG } from '../config';
import {
  DEEP_RULES,
  DEEP_SEVERITY,
  type DeepFeed,
  type DeepIssue,
  type DeepRule,
} from '../utils/deep-rules';
import type {
  ValidateStep,
  ValidationMessage,
  ValidationResults,
} from './feed-validate';

/** One `validateDeepStep` reply: the rule running and the overall progress, or the count. */
export type DeepStep =
  | { done: false; rule: DeepRule['name']; progress: number }
  | { done: true; issues: number };

/** The deep rules' view of the store. */
function storeFeed(s: FeedStore): DeepFeed {
  const rows = (table: string) =>
    s.hasTable(table) ? s.rows(table).map((r) => r.row) : [];
  return {
    stops: rows('stops'),
    levels: rows('levels'),
    routes: rows('routes'),
    trips: rows('trips'),
    calendar: rows('calendar'),
    calendarDates: rows('calendar_dates'),
    stopTimes: (tripId) => s.stopTimesForTrip(tripId),
    shapeIds: () => s.shapeIds(),
    shapeRows: (shapeId) => s.shapeRows(shapeId),
  };
}

function toMessage(issue: DeepIssue): ValidationMessage {
  const level = DEEP_SEVERITY[issue.code];
  if (!level) {
    throw new Error(`[DeepValidator] ${issue.code} has no deep severity`);
  }
  return {
    level,
    message: issue.message,
    code: issue.code,
    file: issue.file,
    field: issue.field,
    entity: {
      file: issue.file,
      id: issue.id,
      field: issue.field,
      value: issue.value,
      detail: issue.message,
      ...(issue.text && { text: issue.text }),
    },
    deep: true,
  };
}

/** Every rule in turn; yields the running rule and overall progress. */
function* runAll(
  s: FeedStore,
  kept: Map<DeepRule['name'], ValidationMessage[]>
): Generator<Extract<DeepStep, { done: false }>, void, void> {
  const feed = storeFeed(s);
  for (let r = 0; r < DEEP_RULES.length; r++) {
    const rule = DEEP_RULES[r];
    const out: ValidationMessage[] = [];
    const t0 = performance.now();
    const g = rule.run(feed, (issue) => out.push(toMessage(issue)));
    for (;;) {
      const next = g.next();
      if (next.done) {
        break;
      }
      yield {
        done: false,
        rule: rule.name,
        progress: (r + Math.min(1, next.value)) / DEEP_RULES.length,
      };
    }
    kept.set(rule.name, out);
    console.log(
      `[DeepValidator] ${rule.name}: ${out.length} issue(s) in ${Math.round(performance.now() - t0)}ms`
    );
    yield {
      done: false,
      rule: rule.name,
      progress: (r + 1) / DEEP_RULES.length,
    };
  }
}

/** Runs the deep rules step by step and keeps their results. */
export class DeepValidator {
  private job: {
    store: FeedStore;
    revision: number;
    gen: Generator<Extract<DeepStep, { done: false }>, void, void>;
    results: Map<DeepRule['name'], ValidationMessage[]>;
  } | null = null;
  /** Each finished rule's messages, until an edit to a table it reads. */
  private kept = new Map<DeepRule['name'], ValidationMessage[]>();
  /** The store the kept results describe. */
  private keptStore: FeedStore | null = null;

  step(store: FeedStore, revision: number): DeepStep {
    if (
      !this.job ||
      this.job.store !== store ||
      this.job.revision !== revision
    ) {
      if (this.job) {
        console.log('[DeepValidator] feed changed mid-run, restarting');
      } else {
        console.log('[DeepValidator] starting');
      }
      const results = new Map<DeepRule['name'], ValidationMessage[]>();
      this.job = { store, revision, gen: runAll(store, results), results };
    }
    const job = this.job;
    const until = performance.now() + CONFIG.VALIDATE_STEP_MS;
    try {
      for (;;) {
        const r = job.gen.next();
        if (r.done) {
          this.job = null;
          this.kept = job.results;
          this.keptStore = store;
          let issues = 0;
          for (const list of this.kept.values()) {
            issues += list.length;
          }
          console.log(`[DeepValidator] done: ${issues} issue(s)`);
          return { done: true, issues };
        }
        if (performance.now() >= until) {
          return r.value;
        }
      }
    } catch (err) {
      this.job = null;
      throw err;
    }
  }

  /** Drop the results of the rules that read any of `tables`. */
  invalidate(tables: readonly string[]): void {
    for (const rule of DEEP_RULES) {
      if (
        this.kept.has(rule.name) &&
        rule.reads.some((t) => tables.includes(t))
      ) {
        this.kept.delete(rule.name);
        console.log(`[DeepValidator] ${rule.name} results dropped by an edit`);
      }
    }
  }

  /** A sweep step with the kept deep messages added to its results. */
  merge(store: FeedStore, step: ValidateStep): ValidateStep {
    if (!step.done || this.kept.size === 0 || this.keptStore !== store) {
      return step;
    }
    const errors = [...step.results.errors];
    const warnings = [...step.results.warnings];
    for (const list of this.kept.values()) {
      for (const message of list) {
        (message.level === 'error' ? errors : warnings).push(message);
      }
    }
    const results: ValidationResults = {
      ...step.results,
      errors,
      warnings,
      summary: {
        ...step.results.summary,
        isValid: errors.length === 0,
        errorCount: errors.length,
        warningCount: warnings.length,
      },
    };
    return { done: true, results };
  }
}
