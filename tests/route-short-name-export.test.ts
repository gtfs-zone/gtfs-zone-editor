/**
 * Export writes a `route_short_name` column in routes.txt, empty when the feed
 * has none, and keeps the values of a feed that has one.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/architecture.md#import-and-export
 */

import { describe, expect, it } from 'vitest';
import { exportZip, importZip, readZip, zipCsvs } from './feed-io';

const AGENCY =
  'agency_id,agency_name,agency_url,agency_timezone\nA1,Agency,https://example.com,Europe/Zurich\n';

async function exportedRoutes(routes: string) {
  const { store, mode } = await importZip(zipCsvs({ agency: AGENCY, routes }));
  return readZip(await exportZip(store, mode)).routes;
}

describe('routes.txt route_short_name on export', () => {
  it('adds an empty column before route_long_name when missing', async () => {
    const { header, rows } = await exportedRoutes(
      'route_id,agency_id,route_long_name,route_type\nR1,A1,Main Street,3\n'
    );
    expect(header).toEqual([
      'route_id',
      'agency_id',
      'route_short_name',
      'route_long_name',
      'route_type',
    ]);
    expect(rows).toEqual([
      {
        route_id: 'R1',
        agency_id: 'A1',
        route_short_name: '',
        route_long_name: 'Main Street',
        route_type: '3',
      },
    ]);
  });

  it('keeps existing route_short_name values', async () => {
    const { header, rows } = await exportedRoutes(
      'route_id,agency_id,route_short_name,route_type\nR1,A1,10,3\n'
    );
    expect(header).toEqual([
      'route_id',
      'agency_id',
      'route_short_name',
      'route_type',
    ]);
    expect(rows[0].route_short_name).toBe('10');
  });
});
