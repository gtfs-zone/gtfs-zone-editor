/**
 * An issue message kept as a catalog key and raw values, so it is formatted
 * in the current units when shown. A param named `{name}_m` holds metres and
 * fills `{name}` with `formatDistance`; `{name}_mps` holds metres per second
 * and fills `{name}` with `formatSpeed`. Other params fill their own name.
 */

import type { MessageKey } from 'gtfs-zone-web-common/i18n/index';
import type { en } from '../i18n/catalog.en';
import { t, tHtml } from '../i18n/messages';
import { formatDistance, formatSpeed, type Units } from './units';

export interface IssueText {
  key: MessageKey<typeof en>;
  params: Record<string, string | number>;
}

/** The params with `_m` and `_mps` values formatted in `units`. */
function formatParams(
  params: IssueText['params'],
  units: Units
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(params)) {
    const unit = /^(\w+?)_(m|mps)$/.exec(name);
    if (!unit) {
      out[name] = value;
      continue;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`[IssueText] ${name} is not a number: ${value}`);
    }
    out[unit[1]] =
      unit[2] === 'm'
        ? formatDistance(value, units)
        : formatSpeed(value * 3.6, units);
  }
  return out;
}

/** The message as plain text, distances and speeds in `units`. */
export function issueText(text: IssueText, units: Units): string {
  return t(text.key, formatParams(text.params, units));
}

/**
 * The message as HTML, distances and speeds in `units`: params escaped and
 * each backticked name a `.gtfs-name` code element.
 */
export function issueTextHtml(text: IssueText, units: Units): string {
  return tHtml(text.key, formatParams(text.params, units));
}

/** A rule problem's `message` (metric) and `text` from one IssueText. */
export function withText(text: IssueText): {
  message: string;
  text: IssueText;
} {
  return { message: issueText(text, 'metric'), text };
}
