// SPDX-FileCopyrightText: 2020-2021 Google LLC
// SPDX-FileCopyrightText: 2021 MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * The rules stops.txt puts on a location's place in its station: which
 * location types need or forbid a parent_station, which type that parent must
 * be, where stop_access may appear, and which locations stop_times and
 * elevator pathways may name. Ported from the MobilityData validator's
 * LocationTypeSingleEntityValidator, ParentStationValidator,
 * StopAccessValidator, MissingLevelIdValidator and
 * LocationHasStopTimesValidator.
 */

import { t } from '../i18n/messages';
import type { IssueCode, RuleProblem } from './issue-codes';

type StopRow = Record<string, string | undefined>;

function cell(row: StopRow, field: string): string {
  return (row[field] ?? '').trim();
}

/** location_type with empty read as 0 (stop or platform). */
export function locationTypeOf(row: StopRow): string {
  return cell(row, 'location_type') || '0';
}

/** The location type a parent must have, or null when the type takes none. */
function expectedParentType(locationType: string): string | null {
  if (locationType === '0' || locationType === '2' || locationType === '3') {
    return '1';
  }
  return locationType === '4' ? '0' : null;
}

/**
 * Parent-station and stop_access problems of one location.
 *
 * @param row - The stops.txt row
 * @param parent - The row its parent_station names, if that row exists
 */
export function stopHierarchyProblems(
  row: StopRow,
  parent: StopRow | undefined
): RuleProblem[] {
  const out: RuleProblem[] = [];
  const problem = (code: IssueCode, field: string, message: string) =>
    out.push({ code, field, message });
  const type = locationTypeOf(row);
  const parentId = cell(row, 'parent_station');

  if (parentId !== '' && type === '1') {
    problem(
      'station_with_parent_station',
      'parent_station',
      t('stopRule.stationWithParent', { parent: parentId })
    );
  } else if (
    parentId === '' &&
    (type === '2' || type === '3' || type === '4')
  ) {
    problem(
      'location_without_parent_station',
      'parent_station',
      t('stopRule.parentRequired', { type })
    );
  }

  const expected = expectedParentType(type);
  if (parent && expected !== null) {
    const parentType = locationTypeOf(parent);
    if (parentType !== expected) {
      problem(
        'wrong_parent_location_type',
        'parent_station',
        t('stopRule.wrongParentType', {
          type,
          parent: parentId,
          parentType,
          expected,
        })
      );
    }
  }

  if (cell(row, 'stop_access') !== '') {
    if (type !== '0') {
      problem(
        'stop_access_specified_for_incorrect_location',
        'stop_access',
        t('stopRule.accessIncorrectLocation', { type })
      );
    } else if (parentId === '') {
      problem(
        'stop_access_specified_for_stop_with_no_parent_station',
        'stop_access',
        t('stopRule.accessNoParent')
      );
    }
  }
  return out;
}

/** A location other than a stop or platform that stop_times names. */
export function unexpectedStopTimeProblem(
  row: StopRow,
  stopTimeStopIds: ReadonlySet<string>
): RuleProblem | null {
  const type = locationTypeOf(row);
  if (type === '0' || !stopTimeStopIds.has(cell(row, 'stop_id'))) {
    return null;
  }
  return {
    code: 'location_with_unexpected_stop_time',
    field: 'location_type',
    message: t('stopRule.unexpectedStopTime', { type }),
  };
}

/**
 * Stop ids an elevator pathway (pathway_mode=5) names at either end.
 *
 * @param pathways - pathways.txt rows
 */
export function elevatorEndpoints(pathways: StopRow[]): Set<string> {
  const out = new Set<string>();
  for (const pathway of pathways) {
    if (cell(pathway, 'pathway_mode') === '5') {
      out.add(cell(pathway, 'from_stop_id'));
      out.add(cell(pathway, 'to_stop_id'));
    }
  }
  return out;
}

/** An elevator endpoint without a level_id. */
export function missingLevelProblem(
  row: StopRow,
  elevatorStopIds: ReadonlySet<string>
): RuleProblem | null {
  if (
    cell(row, 'level_id') !== '' ||
    !elevatorStopIds.has(cell(row, 'stop_id'))
  ) {
    return null;
  }
  return {
    code: 'missing_level_id',
    field: 'level_id',
    message: t('stopRule.missingLevel'),
  };
}
