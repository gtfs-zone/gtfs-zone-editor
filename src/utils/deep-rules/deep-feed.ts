// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0
// Ported to TypeScript from the MobilityData GTFS validator, with changes.

/**
 * What the deep rules read and report. A rule is a generator over a
 * `DeepFeed` that reports `DeepIssue`s and yields its progress (0 to 1)
 * between units of work, so the caller can pause it and show how far it is.
 */

import type { IssueCode } from '../issue-codes';
import type { IssueText } from '../issue-text';

export type Row = Record<string, string | undefined>;

/** The tables the deep rules read, small ones whole and per-trip ones on demand. */
export interface DeepFeed {
  stops: Row[];
  levels: Row[];
  routes: Row[];
  trips: Row[];
  calendar: Row[];
  calendarDates: Row[];
  /** A trip's stop_times, sorted by stop_sequence; empty when it has none. */
  stopTimes(tripId: string): Row[];
  shapeIds(): string[];
  /** A shape's points, sorted by shape_pt_sequence. */
  shapeRows(shapeId: string): Row[];
}

/** One problem, on the row it names. */
export interface DeepIssue {
  code: IssueCode;
  file: string;
  /** Primary key of the row. */
  id: string;
  field: string;
  value: string;
  message: string;
  /** The message by key and raw values, formatted by Check. */
  text?: IssueText;
}

export type Report = (issue: DeepIssue) => void;

/** A rule's run: yields its progress between units of work. */
export type DeepRun = Generator<number, void, void>;

export function cell(row: Row, field: string): string {
  return (row[field] ?? '').trim();
}

/** A number cell, 0 when empty or not a number (the validator's default). */
export function numberCell(row: Row, field: string): number {
  const v = cell(row, field);
  const n = v === '' ? 0 : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Seconds since midnight of an H:MM:SS cell, or null when empty or invalid. */
export function timeCell(row: Row, field: string): number | null {
  const m = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(cell(row, field));
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null;
}

/** stop_times primary key, trip_id:stop_sequence. */
export function stopTimeId(row: Row): string {
  return `${cell(row, 'trip_id')}:${cell(row, 'stop_sequence')}`;
}

/** location_type with empty read as 0 (stop or platform). */
export function locationType(row: Row): string {
  return cell(row, 'location_type') || '0';
}

/** stop_lat and stop_lon of a row when both are numbers. */
export function stopLatLon(row: Row): { lat: number; lon: number } | null {
  const lat = cell(row, 'stop_lat');
  const lon = cell(row, 'stop_lon');
  if (lat === '' || lon === '') {
    return null;
  }
  const out = { lat: Number(lat), lon: Number(lon) };
  return Number.isFinite(out.lat) && Number.isFinite(out.lon) ? out : null;
}

/** stops.txt by stop_id, the first row of each id. */
export function stopsById(stops: Row[]): Map<string, Row> {
  const out = new Map<string, Row>();
  for (const stop of stops) {
    const id = cell(stop, 'stop_id');
    if (id !== '' && !out.has(id)) {
      out.set(id, stop);
    }
  }
  return out;
}

/**
 * Coordinates of a stop, or of its parent or grandparent when it has none
 * (StopUtil.getOptionalStopOrParentLatLng). Null when none has coordinates.
 */
export function stopOrParentLatLon(
  stops: ReadonlyMap<string, Row>,
  stopId: string
): { lat: number; lon: number } | null {
  let id = stopId;
  for (let i = 0; i < 3; i++) {
    const stop = stops.get(id);
    if (!stop) {
      return null;
    }
    const at = stopLatLon(stop);
    if (at) {
      return at;
    }
    id = cell(stop, 'parent_station');
    if (id === '') {
      return null;
    }
  }
  return null;
}

/** A coordinate for a message, to 6 decimals. */
export function formatCoord(lat: number, lon: number): string {
  return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
}
