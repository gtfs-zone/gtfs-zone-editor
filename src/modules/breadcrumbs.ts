/**
 * Breadcrumb building for edit.gtfs.zone.
 *
 * Agency, Agency > Route and the stop chain come from the shared `treeCrumbs`
 * over the mirrored tables; services, pathways, zones, location groups and
 * shapes are the editor's own. Everything here reads synchronously. The markup and the
 * title format come from the shared `breadcrumb-trail.ts`.
 */

import type { PageState } from '../types/page-state';
import type { BreadcrumbItem } from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import {
  treeCrumbs,
  truncateCrumb,
  type TreeCrumbSource,
} from 'gtfs-zone-web-common/gtfs/breadcrumbs';
import type { EditorFeed } from '../feed/editor-feed';
import { getStopDisplay, renderOptionLabel } from '../utils/entity-display';
import { normalizeAgencyId } from '../utils/agency-helpers';
import { feedDisplayName } from '../utils/feed-name';
import { getZoneFeature, zoneName } from './zone-store';
import { t } from '../i18n/messages';

/** Name used as the tail of every page title. */
export const APP_NAME = 'edit.gtfs.zone';

/** A stops row carries location_type as a string; blank means a plain stop. */
function parseLocationType(value: string | undefined): number | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** The mirrored agency, routes and stops tables, as the shared chain reads them. */
function crumbSource(feed: EditorFeed): TreeCrumbSource {
  return {
    agency(agency_id) {
      const agency = feed.byKey('agency', agency_id);
      return agency ? { label: agency.agency_name || agency_id } : null;
    },
    route(route_id) {
      const route = feed.byKey('routes', route_id);
      if (!route) {
        return null;
      }
      // A route without a known agency belongs to the feed's single agency.
      const own = normalizeAgencyId(route.agency_id);
      const agencies = feed.table('agency');
      const agency_id = feed.byKey('agency', own)
        ? own
        : agencies.length === 1
          ? normalizeAgencyId(agencies[0].agency_id)
          : null;
      return {
        label: route.route_short_name || route.route_long_name || route_id,
        agency_id,
      };
    },
    // The editor has no trip page.
    trip: () => null,
    stop(stop_id) {
      const stop = feed.byKey('stops', stop_id);
      return stop
        ? {
            label: renderOptionLabel(getStopDisplay(stop)),
            location_type: parseLocationType(stop.location_type),
            parent_station: stop.parent_station || undefined,
          }
        : null;
    },
  };
}

type ChainState = Extract<PageState, { type: 'agency' | 'route' | 'stop' }>;

/**
 * The shared chain for an agency, route or stop. Those inputs only yield
 * agency, route and stop crumbs, all of which are editor page states.
 */
function chain(
  source: TreeCrumbSource,
  state: ChainState
): BreadcrumbItem<PageState>[] {
  return treeCrumbs(source, state) as BreadcrumbItem<PageState>[];
}

/** The root crumb: what the page is over the name of the open feed. */
function home(feed: EditorFeed): BreadcrumbItem<PageState> {
  const name = feed.isOpen ? feedDisplayName(feed) : undefined;
  return {
    typeLabel: t('crumb.feed'),
    label: truncateCrumb(name ?? t('crumb.home')),
    pageState: { type: 'home' },
  };
}

function ownCrumb(
  typeLabel: string,
  label: string,
  pageState: PageState
): BreadcrumbItem<PageState> {
  return { typeLabel, label: truncateCrumb(label), pageState };
}

/** The crumbs below the root for one page state. */
function pageCrumbs(
  feed: EditorFeed,
  state: Exclude<PageState, { type: 'home' }>
): BreadcrumbItem<PageState>[] {
  const source = crumbSource(feed);
  switch (state.type) {
    case 'agency':
    case 'route':
    case 'stop':
      return chain(source, state);

    case 'service':
      return [ownCrumb(t('crumb.service'), state.service_id, state)];

    case 'pathway': {
      const from = feed.byKey('pathways', state.pathway_id)?.from_stop_id;
      return [
        ...(from ? chain(source, { type: 'stop', stop_id: from }) : []),
        ownCrumb(t('crumb.pathway'), state.pathway_id, state),
      ];
    }

    case 'zone': {
      // A zone has no parent object: it is a standalone polygon.
      const feature = getZoneFeature(feed, state.location_id);
      return [
        ownCrumb(
          t('crumb.zone'),
          (feature && zoneName(feature)) || state.location_id,
          state
        ),
      ];
    }

    case 'location_group': {
      // No stop parent: a group has many member stops, none of them owning it.
      const group = feed.byKey('location_groups', state.location_group_id);
      return [
        ownCrumb(
          t('crumb.locationGroup'),
          group?.location_group_name || state.location_group_id,
          state
        ),
      ];
    }

    case 'shape':
      // Shapes have no name and no single parent: many routes may use one.
      return [ownCrumb(t('crumb.shape'), state.shape_id, state)];

    case 'removed':
      // Not in live, so there is no live parent to chain through.
      return [ownCrumb(t('crumb.removed'), state.key || state.table, state)];
  }
}

/**
 * The crumb trail for a page state, outermost first. Home has no trail; every
 * other page starts at the feed root.
 */
export function buildBreadcrumbs(
  feed: EditorFeed,
  state: PageState
): BreadcrumbItem<PageState>[] {
  if (state.type === 'home') {
    return [];
  }
  if (!feed.isOpen) {
    return [home(feed)];
  }
  return [home(feed), ...pageCrumbs(feed, state)];
}
