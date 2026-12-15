/**
 * Import and export round trip: a feed imported and exported unchanged keeps
 * every table's columns and rows (order aside) and every other entry's bytes.
 * Tables without rows are left out of the export. Runs over each fixture feed
 * in `fixtures/`.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#import-and-export
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportZip, importZip, readZip } from './feed-io';

const ROOT = join(import.meta.dirname, '..', 'fixtures');

/** Every fixture feed directory: one holding agency.txt. */
function fixtureDirs(dir: string): string[] {
  const entries = readdirSync(dir);
  if (entries.includes('agency.txt')) {
    return [dir];
  }
  return entries
    .filter((e) => e !== 'dist' && statSync(join(dir, e)).isDirectory())
    .flatMap((e) => fixtureDirs(join(dir, e)));
}

/** A fixture's feed files (`.txt`, `.geojson`), zipped as they are on disk. */
function zipDir(dir: string): Uint8Array {
  return zipSync(
    Object.fromEntries(
      readdirSync(dir)
        .filter((f) => /\.(txt|geojson)$/.test(f))
        .map((f) => [f, new Uint8Array(readFileSync(join(dir, f)))])
    )
  );
}

/** Each table's columns, sorted, and rows as sorted JSON, without empty tables. */
function tables(
  bytes: Uint8Array
): Record<string, { columns: string[]; rows: string[] }> {
  const out: Record<string, { columns: string[]; rows: string[] }> = {};
  for (const [table, { header, rows }] of Object.entries(readZip(bytes))) {
    if (rows.length === 0) {
      continue;
    }
    const columns = [...header].sort();
    out[table] = {
      columns,
      rows: rows
        .map((r) => JSON.stringify(columns.map((c) => r[c] ?? '')))
        .sort(),
    };
  }
  return out;
}

/** Non-table entries by name. */
function otherFiles(bytes: Uint8Array): Record<string, Uint8Array> {
  return Object.fromEntries(
    Object.entries(unzipSync(bytes)).filter(([name]) => !name.endsWith('.txt'))
  );
}

const DIRS = fixtureDirs(ROOT);

describe('import and export round trip', () => {
  it('finds the fixture feeds', () => {
    expect(DIRS.length).toBeGreaterThanOrEqual(5);
  });

  it.each(DIRS.map((d) => [d.slice(ROOT.length + 1), d]))(
    '%s keeps its rows and files',
    async (_name, dir) => {
      const input = zipDir(dir);
      const { store, mode } = await importZip(input);
      const output = await exportZip(store, mode);
      expect(tables(output)).toEqual(tables(input));
      expect(otherFiles(output)).toEqual(otherFiles(input));
    }
  );
});
