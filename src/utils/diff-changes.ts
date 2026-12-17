/**
 * The Changes list's pure pieces: one row per differing file, and where each
 * entry's link goes. Kept free of the DOM so they can be tested alone.
 */

import type { DiffCounts, DiffEntry } from '../feed/feed-diff';
import { firstValue } from '../feed/patch-apply';
import { timetableModalState, type PageState } from '../types/page-state';
import { isDiffFile, WHOLE_FILE } from '../feed/diff-files';
import { FARES_TABLES } from './fares-tables';
import { GTFS_TABLES } from '../types/gtfs';

/** A store table's file name: `stops` is `stops.txt`. */
export function diffFileName(table: string): string {
  return isDiffFile(table) ? table : `${table}.txt`;
}

export interface DiffFileRow {
  /** Store table name. */
  table: string;
  file: string;
  counts: DiffCounts;
  /** Added, removed and changed entries. */
  total: number;
}

/**
 * One row per file with differing entries or columns, most entries first,
 * then by file name.
 */
export function diffFileRows(
  summary: Readonly<Record<string, DiffCounts>>
): DiffFileRow[] {
  return Object.entries(summary)
    .map(([table, counts]) => ({
      table,
      file: diffFileName(table),
      counts,
      total: counts.added + counts.removed + counts.changed,
    }))
    .filter(
      (row) =>
        row.total > 0 ||
        row.counts.addedColumns.length > 0 ||
        row.counts.removedColumns.length > 0
    )
    .sort((a, b) => b.total - a.total || a.file.localeCompare(b.file));
}

/**
 * An entry's label in the Changes list: its key, or the file name for a
 * file's whole-file entry, whose key is empty.
 */
export function diffEntryLabel(table: string, key: string): string {
  return key === WHOLE_FILE && isDiffFile(table) ? table : key;
}

/** Store tables whose entries open by a trip's route and service. */
const TRIP_TABLES = new Set(['trips', 'stop_times', 'frequencies']);

/**
 * The trip_id an entry's link needs the trip row of, or null when its link
 * does not go through a trip. stop_times entries are keyed by trip_id.
 */
export function diffEntryTripId(
  table: string,
  entry: Pick<DiffEntry, 'kind'> & { key: string }
): string | null {
  if (entry.kind === 'removed' || !TRIP_TABLES.has(table)) {
    return null;
  }
  if (table === 'stop_times') {
    return entry.key;
  }
  return firstValue(table, entry.key, null);
}

/** Pages keyed by the first value of the table's key. */
const ID_PAGES: Record<string, (id: string) => PageState> = {
  agency: (agency_id) => ({ type: 'agency', agency_id }),
  routes: (route_id) => ({ type: 'route', route_id }),
  stops: (stop_id) => ({ type: 'stop', stop_id }),
  calendar: (service_id) => ({ type: 'service', service_id }),
  calendar_dates: (service_id) => ({ type: 'service', service_id }),
  pathways: (pathway_id) => ({ type: 'pathway', pathway_id }),
  shapes: (shape_id) => ({ type: 'shape', shape_id }),
  location_groups: (location_group_id) => ({
    type: 'location_group',
    location_group_id,
  }),
};

/** Tables edited in a modal of their own over home. */
const MODAL_TABLES: Record<string, 'transfers' | 'translations' | 'levels'> = {
  transfers: 'transfers',
  translations: 'translations',
  levels: 'levels',
};

/**
 * Where an entry's link goes, or null when it has none. A removed entity
 * opens its read-only page, built from the reference. A trip-bound entry (trips, a trip's stop_times,
 * frequencies) opens its trip's timetable from `trip`, the live trip row;
 * without one it has no link. A `locations.geojson` feature opens its zone
 * page. Files with no page of their own open in Files.
 */
export function diffEntryPage(
  table: string,
  entry: Pick<DiffEntry, 'kind'> & { key: string },
  trip: Readonly<Record<string, unknown>> | null
): PageState | null {
  // A file as a whole, even removed, opens in Files, which shows the reference.
  if (entry.key === WHOLE_FILE && isDiffFile(table)) {
    return { type: 'home', modal: { type: 'files', table } };
  }
  if (entry.kind === 'removed') {
    return { type: 'removed', table, key: entry.key };
  }
  if (TRIP_TABLES.has(table)) {
    const route_id = String(trip?.route_id ?? '');
    const service_id = String(trip?.service_id ?? '');
    if (route_id === '' || service_id === '') {
      return null;
    }
    return {
      type: 'home',
      modal: timetableModalState(
        route_id,
        service_id,
        String(trip?.direction_id ?? ''),
        String(trip?.trip_id ?? '')
      ),
    };
  }
  if (table === GTFS_TABLES.LOCATIONS_GEOJSON && entry.key !== WHOLE_FILE) {
    return { type: 'zone', location_id: entry.key };
  }
  const page = ID_PAGES[table];
  if (page) {
    const id =
      table === 'shapes' ? entry.key : firstValue(table, entry.key, null);
    // A feed's single agency may have no agency_id; its page takes ''.
    return id !== null && (id !== '' || table === 'agency') ? page(id) : null;
  }
  const file = diffFileName(table);
  if (FARES_TABLES.includes(file)) {
    return { type: 'home', modal: { type: 'fares', table: file } };
  }
  if (table in MODAL_TABLES) {
    return { type: 'home', modal: { type: MODAL_TABLES[table] } };
  }
  if (table === 'feed_info') {
    return { type: 'home' };
  }
  return { type: 'home', modal: { type: 'files', table: file } };
}
