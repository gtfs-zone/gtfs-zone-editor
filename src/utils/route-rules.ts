// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The best practices for routes.txt: a short name of at most 12
 * characters that the long name does not repeat, a description that is not
 * a name, contrasting colors, distinct names within an agency and route
 * type, URLs of their own (not the agency's, and a stop's not its route's),
 * and bikes_allowed on ferry trips. Ported from the MobilityData
 * validator's RouteNameValidator, RouteColorContrastValidator,
 * DuplicateRouteNameValidator, UrlConsistencyValidator and
 * BikesAllowanceValidator.
 */

import { t } from '../i18n/messages';
import { isGtfsHexColor } from './color-contrast';
import type { RuleProblem } from './issue-codes';

type Row = Record<string, string | undefined>;

/** A problem of one row of a list, by its index in the list. */
export interface RowProblem extends RuleProblem {
  index: number;
}

const MAX_SHORT_NAME_LENGTH = 12;

/** Under this Rec. 601 luma difference, route colors do not contrast. */
const MIN_LUMA_DIFFERENCE = 72;

/** route_type of ferries. */
const FERRY = '4';

/** What may follow a short name the long name starts with (Java `\s`, `.`). */
const SHORT_NAME_SEPARATOR =
  /^[ \t\n\v\f\r]?[ \t\n\v\f\r\-()][^\n\r\u0085\u2028\u2029]*$/;

function cell(row: Row, field: string): string {
  return (row[field] ?? '').trim();
}

/** Lowercases ASCII letters only, as the validator does for URLs. */
function asciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
}

/**
 * A short name over 12 characters, a long name that starts with the short
 * name, and a description equal to a name (short name first).
 *
 * @param route - routes.txt row
 */
export function routeNameProblems(route: Row): RuleProblem[] {
  const out: RuleProblem[] = [];
  const short = cell(route, 'route_short_name');
  const long = cell(route, 'route_long_name');
  const desc = cell(route, 'route_desc');
  if (short.length > MAX_SHORT_NAME_LENGTH) {
    out.push({
      code: 'route_short_name_too_long',
      field: 'route_short_name',
      message: t('routeRule.shortNameTooLong', {
        name: short,
        max: MAX_SHORT_NAME_LENGTH,
      }),
    });
  }
  if (
    short !== '' &&
    long !== '' &&
    long.toLowerCase().startsWith(short.toLowerCase())
  ) {
    const rest = long.slice(short.length);
    if (rest === '' || SHORT_NAME_SEPARATOR.test(rest)) {
      out.push({
        code: 'route_long_name_contains_short_name',
        field: 'route_long_name',
        message: t('routeRule.longNameContainsShort', { long, short }),
      });
    }
  }
  if (desc !== '') {
    const same = (name: string) =>
      name !== '' && name.toLowerCase() === desc.toLowerCase();
    const named = same(short)
      ? 'route_short_name'
      : same(long)
        ? 'route_long_name'
        : '';
    if (named !== '') {
      out.push({
        code: 'same_name_and_description_for_route',
        field: 'route_desc',
        message: t('routeRule.sameNameAndDesc', { field: named }),
      });
    }
  }
  return out;
}

/** Rec. 601 luma of a GTFS color, truncated as the validator does. */
function luma(color: string): number {
  const n = parseInt(color, 16);
  return Math.trunc(
    0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)
  );
}

/**
 * route_color and route_text_color, both given, whose lumas differ by less
 * than 72. Colors that are not six hex digits are the format check's.
 *
 * @param route - routes.txt row
 */
export function routeColorContrastProblem(route: Row): RuleProblem | null {
  const color = cell(route, 'route_color');
  const text = cell(route, 'route_text_color');
  if (!isGtfsHexColor(color) || !isGtfsHexColor(text)) {
    return null;
  }
  const difference = Math.abs(luma(color) - luma(text));
  if (difference >= MIN_LUMA_DIFFERENCE) {
    return null;
  }
  return {
    code: 'route_color_contrast',
    field: 'route_text_color',
    message: t('routeRule.colorContrast', {
      text,
      color,
      difference,
      min: MIN_LUMA_DIFFERENCE,
    }),
  };
}

/**
 * Routes repeating an earlier route's short name, long name, route_type and
 * agency_id, reported on the later route.
 *
 * @param routes - routes.txt rows
 */
export function duplicateRouteNameProblems(routes: Row[]): RowProblem[] {
  const out: RowProblem[] = [];
  const first = new Map<string, string>();
  routes.forEach((route, index) => {
    const key = [
      'route_long_name',
      'route_short_name',
      'route_type',
      'agency_id',
    ]
      .map((field) => cell(route, field))
      .join('\u0000');
    const routeId = cell(route, 'route_id');
    const earlier = first.get(key);
    if (earlier === undefined) {
      first.set(key, routeId);
      return;
    }
    out.push({
      index,
      code: 'duplicate_route_name',
      field:
        cell(route, 'route_short_name') !== ''
          ? 'route_short_name'
          : 'route_long_name',
      message: t('routeRule.duplicateName', { route: earlier }),
    });
  });
  return out;
}

/**
 * Index rows by URL, lowercased, to the value of `nameField`.
 *
 * @param rows - agency.txt or routes.txt rows
 * @param urlField - agency_url or route_url
 * @param nameField - the field naming each row in messages
 */
export function urlIndex(
  rows: Row[],
  urlField: string,
  nameField: string
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const row of rows) {
    const url = cell(row, urlField);
    if (url === '') {
      continue;
    }
    const key = asciiLower(url);
    const list = out.get(key);
    if (list) {
      list.push(cell(row, nameField));
    } else {
      out.set(key, [cell(row, nameField)]);
    }
  }
  return out;
}

/**
 * A route_url that is an agency's agency_url, once per agency.
 *
 * @param route - routes.txt row
 * @param agencyUrls - `urlIndex` of agency.txt by agency_name
 */
export function routeUrlProblems(
  route: Row,
  agencyUrls: ReadonlyMap<string, string[]>
): RuleProblem[] {
  const url = cell(route, 'route_url');
  if (url === '') {
    return [];
  }
  return (agencyUrls.get(asciiLower(url)) ?? []).map((agency) => ({
    code: 'same_route_and_agency_url',
    field: 'route_url',
    message: t('routeRule.sameRouteAndAgencyUrl', { agency }),
  }));
}

/**
 * A stop_url that is an agency's agency_url or a route's route_url, once
 * per agency and per route.
 *
 * @param stopUrl - stops.stop_url
 * @param agencyUrls - `urlIndex` of agency.txt by agency_name
 * @param routeUrls - `urlIndex` of routes.txt by route_id
 */
export function stopUrlProblems(
  stopUrl: string,
  agencyUrls: ReadonlyMap<string, string[]>,
  routeUrls: ReadonlyMap<string, string[]>
): RuleProblem[] {
  const url = asciiLower(stopUrl.trim());
  if (url === '') {
    return [];
  }
  const out: RuleProblem[] = [];
  for (const agency of agencyUrls.get(url) ?? []) {
    out.push({
      code: 'same_stop_and_agency_url',
      field: 'stop_url',
      message: t('routeRule.sameStopAndAgencyUrl', { agency }),
    });
  }
  for (const route of routeUrls.get(url) ?? []) {
    out.push({
      code: 'same_stop_and_route_url',
      field: 'stop_url',
      message: t('routeRule.sameStopAndRouteUrl', { route }),
    });
  }
  return out;
}

/**
 * route_ids of ferry routes.
 *
 * @param routes - routes.txt rows
 */
export function ferryRouteIds(routes: Row[]): Set<string> {
  return new Set(
    routes
      .filter((route) => cell(route, 'route_type') === FERRY)
      .map((route) => cell(route, 'route_id'))
  );
}

/**
 * A ferry trip whose bikes_allowed is empty, 0 or not a known value.
 *
 * @param routeId - trips.route_id
 * @param bikesAllowed - trips.bikes_allowed
 * @param ferries - `ferryRouteIds`
 */
export function bikeAllowanceProblem(
  routeId: string,
  bikesAllowed: string,
  ferries: ReadonlySet<string>
): RuleProblem | null {
  const value = bikesAllowed.trim();
  if (!ferries.has(routeId.trim()) || value === '1' || value === '2') {
    return null;
  }
  return {
    code: 'missing_bike_allowance',
    field: 'bikes_allowed',
    message: t('routeRule.bikeAllowance', { route: routeId.trim() }),
  };
}
