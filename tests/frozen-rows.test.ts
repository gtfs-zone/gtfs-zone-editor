/**
 * Frozen rows: mirror rows are frozen when they reach the mirror (adopt,
 * `mirrorchange`, `mirrorreset`), writing to one throws, and a change
 * replaces the row object so a row held across it keeps its old values.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#frozen-rows
 */

import { describe, expect, it } from 'vitest';
import type {
  MirrorChange,
  Row,
} from 'gtfs-zone-web-common/gtfs/store/store-client';
import { EditorFeed } from '../src/feed/editor-feed';
import type { FeedClient } from '../src/feed/feed-boot';

/** The parts of a store client `EditorFeed.adopt` and the mirror reads use. */
class FakeClient extends EventTarget {
  readonly mirror = new Map<string, Map<number, Row>>();

  constructor(tables: Record<string, Row[]>) {
    super();
    for (const [table, rows] of Object.entries(tables)) {
      this.mirror.set(table, new Map(rows.map((row, i) => [i, row])));
    }
  }

  async call(method: string): Promise<null> {
    if (method !== 'fileText') {
      throw new Error(`FakeClient: unexpected call ${method}`);
    }
    return null;
  }

  release(): void {}

  /** Apply one change to the mirror and announce it, as the real client does. */
  change(change: MirrorChange): void {
    let rows = this.mirror.get(change.table);
    if (!rows) {
      rows = new Map();
      this.mirror.set(change.table, rows);
    }
    if (change.row) {
      rows.set(change.id, change.row);
    } else {
      rows.delete(change.id);
    }
    this.dispatchEvent(
      new CustomEvent<MirrorChange>('mirrorchange', { detail: change })
    );
  }

  /** Replace whole tables and announce the reset. */
  reset(tables: Record<string, Row[]>): void {
    for (const [table, rows] of Object.entries(tables)) {
      this.mirror.set(table, new Map(rows.map((row, i) => [i, row])));
    }
    this.dispatchEvent(new Event('mirrorreset'));
  }
}

const STATE = {
  label: 'fixture',
  currentVersion: 0,
  headVersion: 0,
} as unknown as Parameters<EditorFeed['adopt']>[1];

async function adopt(
  tables: Record<string, Row[]>
): Promise<{ feed: EditorFeed; client: FakeClient }> {
  const feed = new EditorFeed();
  const client = new FakeClient(tables);
  await feed.adopt(client as unknown as FeedClient, STATE, 'session');
  return { feed, client };
}

function stops(): Row[] {
  return [
    { stop_id: 'S1', stop_name: 'One' },
    { stop_id: 'S2', stop_name: 'Two' },
  ];
}

/** Write through a type that allows it, as a careless caller would. */
function write(row: unknown, field: string, value: string): void {
  (row as Record<string, string>)[field] = value;
}

describe('frozen mirror rows', () => {
  it('freezes every row on adopt, and a write throws', async () => {
    const { feed } = await adopt({ stops: stops() });
    const rows = feed.table('stops');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(Object.isFrozen(row)).toBe(true);
    }
    expect(() => write(rows[0], 'stop_name', 'Changed')).toThrow(TypeError);
    expect(() => write(feed.byKey('stops', 'S2'), 'stop_lat', '1')).toThrow(
      TypeError
    );
    expect(feed.byKey('stops', 'S1')?.stop_name).toBe('One');
  });

  it('freezes a changed row, and a held row keeps its old values', async () => {
    const { feed, client } = await adopt({ stops: stops() });
    const held = feed.byKey('stops', 'S1');
    client.change({
      table: 'stops',
      id: 0,
      row: { stop_id: 'S1', stop_name: 'Renamed' },
    });
    const fresh = feed.byKey('stops', 'S1');
    expect(fresh?.stop_name).toBe('Renamed');
    expect(Object.isFrozen(fresh)).toBe(true);
    expect(() => write(fresh, 'stop_name', 'Again')).toThrow(TypeError);
    expect(held?.stop_name).toBe('One');
    expect(held).not.toBe(fresh);
  });

  it('freezes an inserted row and rows of a table created by an edit', async () => {
    const { feed, client } = await adopt({ stops: stops() });
    client.change({
      table: 'stops',
      id: 2,
      row: { stop_id: 'S3', stop_name: 'Three' },
    });
    client.change({
      table: 'levels',
      id: 0,
      row: { level_id: 'L1', level_index: '0' },
    });
    expect(Object.isFrozen(feed.byKey('stops', 'S3'))).toBe(true);
    expect(Object.isFrozen(feed.byKey('levels', 'L1'))).toBe(true);
  });

  it('freezes every row after a mirror reset', async () => {
    const { feed, client } = await adopt({ stops: stops() });
    client.reset({
      stops: [{ stop_id: 'S9', stop_name: 'Nine' }],
      agency: [{ agency_id: 'A1', agency_name: 'Agency' }],
    });
    for (const table of ['stops', 'agency']) {
      for (const row of feed.table(table)) {
        expect(Object.isFrozen(row)).toBe(true);
      }
    }
    expect(feed.byKey('stops', 'S9')?.stop_name).toBe('Nine');
    expect(feed.byKey('stops', 'S1')).toBeNull();
  });
});
