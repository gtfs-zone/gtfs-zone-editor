/**
 * Networks: the store holds networks as `networks` + `route_networks` only,
 * with `routes.network_id` cleared on import, and export writes
 * `routes.network_id` only from those two tables. Import then export keeps
 * the form and the memberships the feed came in with.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#networks
 */

import { describe, expect, it } from 'vitest';
import type { FeedStore } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { type Csvs, exportZip, importZip, readZip, zipCsvs } from './feed-io';

const AGENCY =
  'agency_id,agency_name,agency_url,agency_timezone\nA1,Agency,https://example.com,Europe/Zurich\n';

const INLINE: Csvs = {
  agency: AGENCY,
  routes:
    'route_id,agency_id,route_short_name,route_type,network_id\nR1,A1,1,3,N1\nR2,A1,2,3,N2\nR3,A1,3,3,N1\nR4,A1,4,3,\n',
};

const FILES: Csvs = {
  agency: AGENCY,
  routes:
    'route_id,agency_id,route_short_name,route_type\nR1,A1,1,3\nR2,A1,2,3\nR3,A1,3,3\n',
  networks: 'network_id,network_name\nN1,City\nN2,\n',
  route_networks: 'network_id,route_id\nN1,R1\nN2,R2\nN1,R3\n',
};

function scan(store: FeedStore, table: string, cols: string[]): string[][] {
  const out: string[][] = [];
  store.scan(table, cols, (values) => out.push([...values]));
  return out;
}

/** route_id -> network_id pairs, sorted. */
function memberships(pairs: [string, string][]): string[] {
  return pairs.map(([r, n]) => `${r}:${n}`).sort();
}

describe('networks', () => {
  it('expands routes.network_id into the two tables and clears the column', async () => {
    const { store, mode } = await importZip(zipCsvs(INLINE));
    expect(mode).toBe('inline');
    expect(scan(store, 'routes', ['network_id']).every(([n]) => n === '')).toBe(
      true
    );
    expect(
      scan(store, 'networks', ['network_id'])
        .map(([n]) => n)
        .sort()
    ).toEqual(['N1', 'N2']);
    expect(
      memberships(
        scan(store, 'route_networks', ['route_id', 'network_id']) as [
          string,
          string,
        ][]
      )
    ).toEqual(['R1:N1', 'R2:N2', 'R3:N1']);
  });

  it('exports the inline form as routes.network_id built from route_networks', async () => {
    const { store, mode } = await importZip(zipCsvs(INLINE));
    const out = readZip(await exportZip(store, mode));
    expect(out.networks).toBeUndefined();
    expect(out.route_networks).toBeUndefined();
    expect(out.routes.header.filter((c) => c === 'network_id')).toHaveLength(1);
    expect(
      Object.fromEntries(out.routes.rows.map((r) => [r.route_id, r.network_id]))
    ).toEqual({ R1: 'N1', R2: 'N2', R3: 'N1', R4: '' });
  });

  it('exports the files form as the two files, routes without network_id', async () => {
    const { store, mode } = await importZip(zipCsvs(FILES));
    expect(mode).toBe('files');
    const out = readZip(await exportZip(store, mode));
    expect(out.routes.header).not.toContain('network_id');
    expect(
      out.networks.rows.map((r) => `${r.network_id}:${r.network_name}`).sort()
    ).toEqual(['N1:City', 'N2:']);
    expect(
      memberships(
        out.route_networks.rows.map((r) => [r.route_id, r.network_id])
      )
    ).toEqual(['R1:N1', 'R2:N2', 'R3:N1']);
  });

  it('switches to the files form once a network has a name', async () => {
    const { store, mode } = await importZip(zipCsvs(INLINE));
    const [named] = store.find('networks', 'network_id', 'N1');
    store.updateRow('networks', named.id, {
      ...named.row,
      network_name: 'City',
    });
    const out = readZip(await exportZip(store, mode));
    expect(out.routes.header).not.toContain('network_id');
    expect(out.networks.rows.find((r) => r.network_id === 'N1')).toEqual({
      network_id: 'N1',
      network_name: 'City',
    });
    expect(out.route_networks.rows).toHaveLength(3);
  });

  it('never exports routes.network_id left beside the network files', async () => {
    const csvs: Csvs = {
      ...FILES,
      routes:
        'route_id,agency_id,route_short_name,route_type,network_id\nR1,A1,1,3,N9\nR2,A1,2,3,\nR3,A1,3,3,\n',
    };
    const { store, mode } = await importZip(zipCsvs(csvs));
    expect(mode).toBe('files');
    const out = readZip(await exportZip(store, mode));
    expect(out.routes.header).not.toContain('network_id');
    expect(out.networks.rows.map((r) => r.network_id)).not.toContain('N9');
  });

  it('round-trips both forms through import and export', async () => {
    for (const csvs of [INLINE, FILES]) {
      const first = await importZip(zipCsvs(csvs));
      const once = await exportZip(first.store, first.mode);
      const second = await importZip(once);
      expect(second.mode).toBe(first.mode);
      expect(readZip(await exportZip(second.store, second.mode))).toEqual(
        readZip(once)
      );
    }
  });
});
