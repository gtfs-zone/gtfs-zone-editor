/**
 * Which rows count as unused: the files the unused-row cleanups covers, and the
 * spec's foreign keys that mark one of their rows as in use.
 */

import { GTFS_FOREIGN_KEYS } from '../types/gtfs';

/** A file the cleanup covers, by its store table and key field. */
export interface UnusedTarget {
  table: string;
  field: string;
}

export const UNUSED_TARGETS: readonly UnusedTarget[] = [
  { table: 'shapes', field: 'shape_id' },
  { table: 'calendar', field: 'service_id' },
  { table: 'routes', field: 'route_id' },
  { table: 'agency', field: 'agency_id' },
  { table: 'levels', field: 'level_id' },
  { table: 'stops', field: 'stop_id' },
];

/** A column that holds ids of a target. */
export interface UsageRef {
  table: string;
  field: string;
}

/**
 * Foreign keys that are not a use: calendar_dates rows belong to the service
 * they name, and a route's route_networks rows are deleted with it.
 */
const NOT_A_USE = new Set([
  'calendar_dates.txt:service_id',
  'route_networks.txt:route_id',
]);

/** Columns whose values keep a row of `target` in use. */
export function usageRefs(target: UnusedTarget): UsageRef[] {
  const targetFiles = new Set([`${target.table}.txt`]);
  if (target.table === 'calendar') {
    targetFiles.add('calendar_dates.txt');
  }
  return GTFS_FOREIGN_KEYS.filter(
    (ref) =>
      ref.file.endsWith('.txt') &&
      !NOT_A_USE.has(`${ref.file}:${ref.field}`) &&
      ref.targets.some(
        (t) => targetFiles.has(t.file) && t.field === target.field
      )
  ).map((ref) => ({
    table: ref.file.replace(/\.txt$/, ''),
    field: ref.field,
  }));
}

/** The target a file covers, if any. */
export function unusedTarget(file: string): UnusedTarget | undefined {
  return UNUSED_TARGETS.find((target) => `${target.table}.txt` === file);
}
