/**
 * Patch system: the keys a patch touches, per table, cover every row it
 * writes, before and after a re-key; stop_times and shapes give trip_ids and
 * shape_ids; a re-key the patch cannot name falls back to the whole table.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#patch-system
 */

import { describe, expect, it } from 'vitest';
import {
  batch,
  deleteOp,
  insertOp,
  touchedKeys,
  updateOp,
} from '../src/feed/patch-build';
import type { FeedPatch } from '../src/types/patch';

/** `touchedKeys` as a plain object with sorted keys. */
function touched(patch: FeedPatch): Record<string, string[] | 'all'> {
  return Object.fromEntries(
    [...touchedKeys(patch)].map(([t, keys]) => [
      t,
      keys === 'all' ? 'all' : [...keys].sort(),
    ])
  );
}

const STOP = { stop_id: 'S1', stop_name: 'One' };
const TIME = {
  trip_id: 'T:3',
  arrival_time: '08:00:00',
  departure_time: '08:00:00',
  stop_id: 'S1',
  stop_sequence: '2',
};
const POINT = {
  shape_id: 'SH1',
  shape_pt_lat: '47.0',
  shape_pt_lon: '8.0',
  shape_pt_sequence: '1',
};

describe('touchedKeys', () => {
  it('gives the key of an insert, a delete and an update', () => {
    expect(touched(insertOp('stops', STOP))).toEqual({ stops: ['S1'] });
    expect(touched(deleteOp('stops', STOP))).toEqual({ stops: ['S1'] });
    expect(
      touched(updateOp('stops', STOP, { ...STOP, stop_name: 'Uno' })!)
    ).toEqual({ stops: ['S1'] });
  });

  it('gives both keys of a natural-key re-key', () => {
    expect(
      touched(updateOp('stops', STOP, { ...STOP, stop_id: 'S9' })!)
    ).toEqual({ stops: ['S1', 'S9'] });
  });

  it('keys the single agency as its normalized id', () => {
    const agency = { agency_id: '', agency_name: 'A' };
    const op = updateOp('agency', agency, { ...agency, agency_id: 'A1' })!;
    const keys = touched(op).agency as string[];
    expect(keys).toHaveLength(2);
    expect(keys).toContain('A1');
  });

  it('falls back to the whole table when a natural key is emptied', () => {
    expect(touched(updateOp('stops', STOP, { ...STOP, stop_id: '' })!)).toEqual(
      { stops: 'all' }
    );
  });

  it('gives composite keys, and the whole table for a composite re-key', () => {
    const date = { service_id: 'WD', date: '20260101', exception_type: '1' };
    expect(touched(insertOp('calendar_dates', date))).toEqual({
      calendar_dates: ['WD:20260101'],
    });
    expect(
      touched(
        updateOp('calendar_dates', date, { ...date, exception_type: '2' })!
      )
    ).toEqual({ calendar_dates: ['WD:20260101'] });
    expect(
      touched(updateOp('calendar_dates', date, { ...date, date: '20260102' })!)
    ).toEqual({ calendar_dates: 'all' });
  });

  it('gives all-fields keys without empty fields, and the whole table on update', () => {
    const area = { area_id: 'A1', stop_id: 'S1' };
    expect(touched(insertOp('stop_areas', area))).toEqual({
      stop_areas: ['area_id=A1&stop_id=S1'],
    });
    expect(touched(deleteOp('stop_areas', { ...area, extra: '' }))).toEqual({
      stop_areas: ['area_id=A1&stop_id=S1'],
    });
    expect(
      touched(updateOp('stop_areas', area, { ...area, area_id: 'A2' })!)
    ).toEqual({ stop_areas: 'all' });
  });

  it('gives the trip of a stop_times row, and both trips when it moves', () => {
    expect(touched(insertOp('stop_times', TIME))).toEqual({
      stop_times: ['T:3'],
    });
    expect(touched(deleteOp('stop_times', TIME))).toEqual({
      stop_times: ['T:3'],
    });
    expect(
      touched(updateOp('stop_times', TIME, { ...TIME, stop_sequence: '5' })!)
    ).toEqual({ stop_times: ['T:3'] });
    expect(
      touched(updateOp('stop_times', TIME, { ...TIME, trip_id: 'T4' })!)
    ).toEqual({ stop_times: ['T4', 'T:3'] });
  });

  it('gives the shape of a shapes row, and both shapes when it moves', () => {
    expect(
      touched(updateOp('shapes', POINT, { ...POINT, shape_pt_lat: '46' })!)
    ).toEqual({ shapes: ['SH1'] });
    expect(
      touched(updateOp('shapes', POINT, { ...POINT, shape_id: 'SH2' })!)
    ).toEqual({ shapes: ['SH1', 'SH2'] });
  });

  it('joins the ops of a batch; the whole table absorbs keys', () => {
    const date = { service_id: 'WD', date: '20260101', exception_type: '1' };
    const patch = batch([
      insertOp('stops', STOP),
      updateOp('stops', STOP, { ...STOP, stop_id: 'S2' }),
      insertOp('calendar_dates', date),
      updateOp('calendar_dates', date, { ...date, date: '20260102' }),
      insertOp('calendar_dates', { ...date, date: '20260103' }),
    ])!;
    expect(touched(patch)).toEqual({
      stops: ['S1', 'S2'],
      calendar_dates: 'all',
    });
  });

  it('touches no table with a file patch or a batch of files', () => {
    const file = { name: 'notes.txt', before: null, after: 'hi' };
    expect(touched({ op: 'file', ...file })).toEqual({});
    expect(touched(batch([], undefined, undefined, [file])!)).toEqual({});
  });

  it('adds to the map it is given', () => {
    const into = touchedKeys(insertOp('stops', STOP));
    touchedKeys(insertOp('stops', { ...STOP, stop_id: 'S2' }), into);
    expect([...(into.get('stops') as Set<string>)].sort()).toEqual([
      'S1',
      'S2',
    ]);
  });
});
