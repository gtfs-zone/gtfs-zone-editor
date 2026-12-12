import type { FeedStore } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import type { NetworksMode } from './feed-log';

/**
 * Expand `routes.network_id` into networks + route_networks, or fill in the
 * networks route_networks names but networks.txt lacks. Import state, not
 * an edit: it is folded into the base.
 */
export function normalizeNetworks(s: FeedStore): {
  mode: NetworksMode;
  ignored: number;
} {
  const has = (t: string) => s.hasTable(t) && (s.counts()[t] ?? 0) > 0;
  const routeNetworkIds = (): { routeId: string; networkId: string }[] => {
    const out: { routeId: string; networkId: string }[] = [];
    s.scan('routes', ['route_id', 'network_id'], ([routeId, networkId]) => {
      if (networkId.trim() !== '' && routeId !== '') {
        out.push({ routeId, networkId: networkId.trim() });
      }
    });
    return out;
  };

  if (has('networks') || has('route_networks')) {
    const defined = new Set<string>();
    if (s.hasTable('networks')) {
      s.scan('networks', ['network_id'], ([id]) => {
        if (id !== '') {
          defined.add(id);
        }
      });
    }
    const missing = new Set<string>();
    if (s.hasTable('route_networks')) {
      s.scan('route_networks', ['network_id'], ([id]) => {
        if (id !== '' && !defined.has(id)) {
          missing.add(id);
        }
      });
    }
    if (missing.size > 0) {
      console.warn(
        `[Networks] ${missing.size} network(s) referenced by route_networks.txt are missing from networks.txt, synthesizing them`
      );
      s.ensureTable('networks', ['network_id', 'network_name']);
      for (const id of missing) {
        s.insertRow('networks', { network_id: id, network_name: '' });
      }
    }
    const ignored = s.hasTable('routes') ? routeNetworkIds().length : 0;
    if (ignored > 0) {
      console.warn(
        `[Networks] ignoring routes.network_id on ${ignored} route(s): the feed also defines networks in its own files`
      );
    }
    return { mode: 'files', ignored };
  }

  const assignments = s.hasTable('routes') ? routeNetworkIds() : [];
  if (assignments.length === 0) {
    console.log('[Networks] feed defines no networks');
    return { mode: 'inline', ignored: 0 };
  }
  const ids = new Set(assignments.map((a) => a.networkId));
  console.log(
    `[Networks] expanding routes.network_id into ${ids.size} network(s) and ${assignments.length} assignment(s)`
  );
  s.ensureTable('networks', ['network_id', 'network_name']);
  s.ensureTable('route_networks', ['network_id', 'route_id']);
  for (const id of ids) {
    s.insertRow('networks', { network_id: id, network_name: '' });
  }
  for (const a of assignments) {
    s.insertRow('route_networks', {
      network_id: a.networkId,
      route_id: a.routeId,
    });
  }
  // The tables now hold membership; clear the column so the store has one
  // form only. Export rebuilds it from route_networks.
  const expanded: number[] = [];
  s.scan('routes', ['network_id'], ([networkId], id) => {
    if (networkId !== '') {
      expanded.push(id);
    }
  });
  for (const id of expanded) {
    s.updateRow('routes', id, { ...s.row('routes', id), network_id: '' });
  }
  return { mode: 'inline', ignored: 0 };
}
