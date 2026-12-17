/**
 * Patch system: undoing every patch of a random edit sequence gives back the
 * original rows, and redoing them gives back the edited ones.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#patch-system
 */

import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FeedStore,
  type Row,
} from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { applyPatch, applyPatches } from '../src/feed/patch-apply';
import { batch, deleteOp, insertOp, updateOp } from '../src/feed/patch-build';
import type {
  FeedPatch,
  FileChange,
  SingleGTFSPatch,
} from '../src/types/patch';

const NOTES = 'notes.txt';

/** Tables of the fixture feed: header, then rows. */
const FIXTURE: Record<string, string[][]> = {
  stops: [
    ['stop_id', 'stop_name', 'parent_station'],
    ['S1', 'One', ''],
    ['S2', 'Two', 'S1'],
    ['S3', 'Three', ''],
  ],
  stop_areas: [
    ['area_id', 'stop_id'],
    ['A1', 'S1'],
    ['A1', 'S2'],
    ['A2', 'S3'],
  ],
  stop_times: [
    ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence'],
    ['T1', '08:00:00', '08:00:00', 'S1', '1'],
    ['T1', '08:10:00', '08:10:00', 'S2', '2'],
    ['T1', '08:20:00', '08:20:00', 'S3', '3'],
    ['T2', '09:00:00', '09:00:00', 'S3', '1'],
    ['T2', '09:15:00', '09:15:00', 'S1', '2'],
    ['T:3', '10:00:00', '10:00:00', 'S2', '1'],
  ],
  shapes: [
    ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_pt_sequence'],
    ['SH1', '47.0', '8.0', '1'],
    ['SH1', '47.1', '8.1', '2'],
    ['SH1', '47.2', '8.2', '3'],
  ],
};

const STOP_IDS = ['S1', 'S2', 'S3', 'S4', 'S:5', 'S&6'];
const AREA_IDS = ['A1', 'A2', 'A3'];
const TRIP_IDS = ['T1', 'T2', 'T:3', 'T4'];
const SHAPE_IDS = ['SH1', 'SH2'];
const SEQUENCES = ['1', '2', '3', '4', '5'];
const TEXTS = ['', 'Main St', 'a:b', ' padded ', 'x&y=z'];
const TIMES = ['07:00:00', '08:05:00', '25:30:00'];
const FILE_TEXTS = [null, '', 'hello', 'changed'];

function load(): FeedStore {
  const s = new FeedStore({ stopTimes: 'full' });
  for (const [table, [header, ...rows]] of Object.entries(FIXTURE)) {
    const sink = s.sinkFor(table)!;
    sink.header(header);
    sink.rows(rows);
    sink.end();
  }
  s.addFile(NOTES, new TextEncoder().encode('hello'));
  s.finish();
  return s;
}

/** Rows as sorted strings, empty fields dropped, so order and padding do not count. */
function canon(rows: Row[]): string[] {
  return rows
    .map((r) =>
      JSON.stringify(
        Object.entries(r)
          .filter(([, v]) => v !== '')
          .sort(([a], [b]) => a.localeCompare(b))
      )
    )
    .sort();
}

function snapshot(s: FeedStore): Record<string, unknown> {
  const file = s.file(NOTES);
  return {
    stops: canon(s.rows('stops').map(({ row }) => row)),
    stop_areas: canon(s.rows('stop_areas').map(({ row }) => row)),
    stop_times: canon(
      s.tripsWithStopTimes().flatMap((t) => s.stopTimesForTrip(t))
    ),
    shapes: canon(s.shapeIds().flatMap((id) => s.shapeRows(id))),
    files: s.fileNames().sort(),
    notes: file === null ? null : new TextDecoder().decode(file),
  };
}

const ACTIONS = [
  'stop.insert',
  'stop.rename',
  'stop.reid',
  'stop.delete',
  'area.insert',
  'area.move',
  'area.delete',
  'time.insert',
  'time.retime',
  'time.resequence',
  'time.retrip',
  'time.delete',
  'shape.insert',
  'shape.move',
  'shape.resequence',
  'shape.delete',
  'file.set',
] as const;

interface Intent {
  action: (typeof ACTIONS)[number];
  a: number;
  b: number;
  c: number;
}

const intent: fc.Arbitrary<Intent> = fc.record({
  action: fc.constantFrom(...ACTIONS),
  a: fc.nat(),
  b: fc.nat(),
  c: fc.nat(),
});

function pick<T>(list: readonly T[], n: number): T {
  return list[n % list.length];
}

function stopTimes(s: FeedStore): Row[] {
  return s.tripsWithStopTimes().flatMap((t) => s.stopTimesForTrip(t));
}

function shapePoints(s: FeedStore): Row[] {
  return s.shapeIds().flatMap((id) => s.shapeRows(id));
}

/**
 * The op an intent makes against the store as it is now, or null when it
 * does not apply. Keys stay unique, as the editor's own forms keep them.
 */
function opFor(s: FeedStore, i: Intent): SingleGTFSPatch | FileChange | null {
  const stops = s.rows('stops').map(({ row }) => row);
  const areas = s.rows('stop_areas').map(({ row }) => row);
  const times = stopTimes(s);
  const points = shapePoints(s);
  const hasStop = (id: string) => stops.some((r) => r.stop_id === id);
  const hasArea = (area: string, stop: string) =>
    areas.some((r) => r.area_id === area && r.stop_id === stop);
  const hasTime = (trip: string, seq: string) =>
    times.some((r) => r.trip_id === trip && r.stop_sequence === seq);
  const hasPoint = (shape: string, seq: string) =>
    points.some((r) => r.shape_id === shape && r.shape_pt_sequence === seq);

  switch (i.action) {
    case 'stop.insert': {
      const id = pick(STOP_IDS, i.a);
      return hasStop(id)
        ? null
        : insertOp('stops', { stop_id: id, stop_name: pick(TEXTS, i.b) });
    }
    case 'stop.rename': {
      if (!stops.length) {
        return null;
      }
      const row = pick(stops, i.a);
      return updateOp('stops', row, { ...row, stop_name: pick(TEXTS, i.b) });
    }
    case 'stop.reid': {
      if (!stops.length) {
        return null;
      }
      const row = pick(stops, i.a);
      const id = pick(STOP_IDS, i.b);
      return hasStop(id)
        ? null
        : updateOp('stops', row, { ...row, stop_id: id });
    }
    case 'stop.delete':
      return stops.length ? deleteOp('stops', pick(stops, i.a)) : null;
    case 'area.insert': {
      const area = pick(AREA_IDS, i.a);
      const stop = pick(STOP_IDS, i.b);
      return hasArea(area, stop)
        ? null
        : insertOp('stop_areas', { area_id: area, stop_id: stop });
    }
    case 'area.move': {
      if (!areas.length) {
        return null;
      }
      const row = pick(areas, i.a);
      const area = pick(AREA_IDS, i.b);
      return hasArea(area, row.stop_id)
        ? null
        : updateOp('stop_areas', row, { ...row, area_id: area });
    }
    case 'area.delete':
      return areas.length ? deleteOp('stop_areas', pick(areas, i.a)) : null;
    case 'time.insert': {
      const trip = pick(TRIP_IDS, i.a);
      const seq = pick(SEQUENCES, i.b);
      const time = pick(TIMES, i.c);
      return hasTime(trip, seq)
        ? null
        : insertOp('stop_times', {
            trip_id: trip,
            arrival_time: time,
            departure_time: time,
            stop_id: pick(STOP_IDS, i.c),
            stop_sequence: seq,
          });
    }
    case 'time.retime': {
      if (!times.length) {
        return null;
      }
      const row = pick(times, i.a);
      return updateOp('stop_times', row, {
        ...row,
        arrival_time: pick(TIMES, i.b),
      });
    }
    case 'time.resequence': {
      if (!times.length) {
        return null;
      }
      const row = pick(times, i.a);
      const seq = pick(SEQUENCES, i.b);
      return hasTime(row.trip_id, seq)
        ? null
        : updateOp('stop_times', row, { ...row, stop_sequence: seq });
    }
    case 'time.retrip': {
      if (!times.length) {
        return null;
      }
      const row = pick(times, i.a);
      const trip = pick(TRIP_IDS, i.b);
      return hasTime(trip, row.stop_sequence)
        ? null
        : updateOp('stop_times', row, { ...row, trip_id: trip });
    }
    case 'time.delete':
      return times.length ? deleteOp('stop_times', pick(times, i.a)) : null;
    case 'shape.insert': {
      const shape = pick(SHAPE_IDS, i.a);
      const seq = pick(SEQUENCES, i.b);
      return hasPoint(shape, seq)
        ? null
        : insertOp('shapes', {
            shape_id: shape,
            shape_pt_lat: `47.${i.c % 10}`,
            shape_pt_lon: `8.${i.c % 7}`,
            shape_pt_sequence: seq,
          });
    }
    case 'shape.move': {
      if (!points.length) {
        return null;
      }
      const row = pick(points, i.a);
      return updateOp('shapes', row, {
        ...row,
        shape_pt_lat: `46.${i.b % 10}`,
      });
    }
    case 'shape.resequence': {
      if (!points.length) {
        return null;
      }
      const row = pick(points, i.a);
      const seq = pick(SEQUENCES, i.b);
      return hasPoint(row.shape_id, seq)
        ? null
        : updateOp('shapes', row, { ...row, shape_pt_sequence: seq });
    }
    case 'shape.delete':
      return points.length ? deleteOp('shapes', pick(points, i.a)) : null;
    case 'file.set': {
      const bytes = s.file(NOTES);
      const before = bytes === null ? null : new TextDecoder().decode(bytes);
      const after = pick(FILE_TEXTS, i.a);
      return before === after ? null : { name: NOTES, before, after };
    }
  }
}

/**
 * Turn groups of intents into patches, one undo step per group, applying
 * each op to `s` as it is made so the next one sees its result.
 */
function record(s: FeedStore, groups: Intent[][]): FeedPatch[] {
  const patches: FeedPatch[] = [];
  for (const group of groups) {
    const ops: SingleGTFSPatch[] = [];
    const files: FileChange[] = [];
    for (const i of group) {
      const op = opFor(s, i);
      if (op === null) {
        continue;
      }
      if ('name' in op) {
        applyPatch(s, { op: 'file', ...op }, 'forward');
        files.push(op);
      } else {
        applyPatch(s, op, 'forward');
        ops.push(op);
      }
    }
    const patch =
      ops.length === 0 && files.length === 1
        ? ({ op: 'file', ...files[0] } as const)
        : batch(ops, undefined, undefined, files);
    if (patch) {
      patches.push(patch);
    }
  }
  return patches;
}

const edits = fc.array(fc.array(intent, { minLength: 1, maxLength: 4 }), {
  minLength: 1,
  maxLength: 20,
});

describe('patch undo and redo', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  it('undoing every patch one by one restores the original rows; redo restores the edits', () => {
    fc.assert(
      fc.property(edits, (groups) => {
        const original = snapshot(load());
        const scratch = load();
        const patches = record(scratch, groups);
        const edited = snapshot(scratch);

        const s = load();
        for (const p of patches) {
          applyPatch(s, p, 'forward');
        }
        expect(snapshot(s)).toEqual(edited);

        for (const p of [...patches].reverse()) {
          applyPatch(s, p, 'inverse');
        }
        expect(snapshot(s)).toEqual(original);

        for (const p of patches) {
          applyPatch(s, p, 'forward');
        }
        expect(snapshot(s)).toEqual(edited);
      }),
      { numRuns: 300 }
    );
  }, 60_000);

  it('a history jump over every patch restores the original rows and back', () => {
    fc.assert(
      fc.property(edits, (groups) => {
        const original = snapshot(load());
        const s = load();
        const patches = record(s, groups);
        const edited = snapshot(s);

        applyPatches(s, [...patches].reverse(), 'inverse');
        expect(snapshot(s)).toEqual(original);

        applyPatches(s, patches, 'forward');
        expect(snapshot(s)).toEqual(edited);
      }),
      { numRuns: 300 }
    );
  }, 60_000);
});
