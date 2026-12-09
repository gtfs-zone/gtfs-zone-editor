/**
 * Fixes routes that set network_id while networks.txt or route_networks.txt
 * is present, as one patch. "Move" adds a route_networks row for each route
 * that has none (and a networks row when the id is missing there) before
 * clearing network_id; "clear" only clears it. Clearing is the one write to
 * routes.network_id outside export.
 */

import type { ValidationEntity } from '../modules/gtfs-validator';
import type { EditorFeed } from '../feed/editor-feed';
import { insertOp, updateOp } from '../feed/patch-build';
import type { SingleGTFSPatch } from '../types/patch';
import { t } from '../i18n/messages';

export interface RouteNetworkFixResult {
  /** Routes whose network_id was cleared. */
  cleared: number;
  /** route_networks rows added. */
  moved: number;
  /** networks rows added. */
  networks: number;
  /** Routes that no longer exist. */
  missing: number;
  /** Routes whose network_id is already empty. */
  changed: number;
}

export async function fixRouteNetworkIds(
  entities: ValidationEntity[],
  feed: EditorFeed,
  move: boolean
): Promise<RouteNetworkFixResult> {
  const result: RouteNetworkFixResult = {
    cleared: 0,
    moved: 0,
    networks: 0,
    missing: 0,
    changed: 0,
  };
  const networkOps: SingleGTFSPatch[] = [];
  const linkOps: SingleGTFSPatch[] = [];
  const routeOps: SingleGTFSPatch[] = [];
  const addedNetworks = new Set<string>();

  for (const routeId of new Set(entities.map((entity) => entity.id))) {
    const route = feed.byKey('routes', routeId);
    if (!route) {
      result.missing += 1;
      continue;
    }
    const networkId = (route.network_id ?? '').trim();
    if (networkId === '') {
      result.changed += 1;
      continue;
    }
    if (move && !feed.byKey('route_networks', routeId)) {
      if (!feed.byKey('networks', networkId) && !addedNetworks.has(networkId)) {
        addedNetworks.add(networkId);
        networkOps.push(
          insertOp('networks', { network_id: networkId, network_name: '' })
        );
      }
      linkOps.push(
        insertOp('route_networks', {
          network_id: networkId,
          route_id: routeId,
        })
      );
    }
    const op = updateOp('routes', route, { ...route, network_id: '' });
    if (op) {
      routeOps.push(op);
    }
  }

  result.cleared = routeOps.length;
  result.moved = linkOps.length;
  result.networks = networkOps.length;
  if (routeOps.length === 0) {
    console.log('[RouteNetworkFix] nothing to change');
    return result;
  }
  console.log(
    `[RouteNetworkFix] clearing network_id on ${result.cleared} routes, adding ${result.moved} route_networks and ${result.networks} networks rows`
  );
  await feed.apply(
    [...networkOps, ...linkOps, ...routeOps],
    move
      ? t('fix.moveNetworksLabel', { count: result.cleared })
      : t('fix.clearNetworksLabel', { count: result.cleared })
  );
  return result;
}

/** The one-line notification text for a finished run. */
export function describeRouteNetworkFix(result: RouteNetworkFixResult): string {
  const parts = [t('fix.clearedNetworkIds', { count: result.cleared })];
  if (result.moved > 0) {
    parts.push(t('fix.addedRouteNetworks', { count: result.moved }));
  }
  if (result.networks > 0) {
    parts.push(t('fix.addedNetworks', { count: result.networks }));
  }
  if (result.changed > 0) {
    parts.push(t('fix.skippedChanged', { count: result.changed }));
  }
  if (result.missing > 0) {
    parts.push(t('fix.skippedMissing', { count: result.missing }));
  }
  return parts.join('; ');
}
