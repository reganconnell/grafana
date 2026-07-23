import { type NavModelItem } from '@grafana/data';
import { config } from '@grafana/runtime';
import { FlagKeys, getFeatureFlagClient } from '@grafana/runtime/internal';
import { contextSrv } from 'app/core/services/context_srv';
import { AccessControlAction } from 'app/types/accessControl';

import { NavID, NavWeight } from '../constants';
import { buildEntries, has, hasAny, isSignedIn, type NavEntry } from '../navEntry';

const ORG_ROLE_ORDER = ['Viewer', 'Editor', 'Admin'];

// Page-access predicates shared with the route guards in
// public/app/routes/routes.tsx, so nav visibility and route access can't drift.
export const dashboardsCreateAccess = () => has(AccessControlAction.DashboardsCreate);
export const dashboardVariablesAccess = () =>
  hasAny(AccessControlAction.DashboardsCreate, AccessControlAction.DashboardsWrite);
export const snapshotsAccess = () => has(AccessControlAction.SnapshotsRead);
export const playlistsAccess = () => has(AccessControlAction.PlaylistsRead);

const DASHBOARD_CHILDREN: NavEntry[] = [
  {
    // Playlists are visible to anonymous users too, so the nav stays consistent
    // with the playlist page and API which both serve anonymous Viewers.
    when: () =>
      (isSignedIn() || config.anonymousEnabled) &&
      (config.featureToggles.playlistsRBAC
        ? playlistsAccess()
        : ORG_ROLE_ORDER.includes(contextSrv.user.orgRole ?? '')),
    build: () => ({
      text: 'Playlists',
      subTitle: 'Groups of dashboards that are displayed in a sequence',
      id: 'dashboards/playlists',
      url: '/playlists',
      icon: 'presentation-play',
    }),
  },
  {
    when: () => isSignedIn() && config.snapshotEnabled && snapshotsAccess(),
    build: () => ({
      text: 'Snapshots',
      subTitle: 'Interactive, publicly available, point-in-time representations of dashboards',
      id: 'dashboards/snapshots',
      url: '/dashboard/snapshots',
      icon: 'camera',
    }),
  },
  {
    when: isSignedIn,
    build: () => ({
      text: 'Library panels',
      subTitle: 'Reusable panels that can be added to multiple dashboards',
      id: 'dashboards/library-panels',
      url: '/library-panels',
      icon: 'library-panel',
    }),
  },
  {
    when: () =>
      isSignedIn() &&
      getFeatureFlagClient().getBooleanValue(FlagKeys.GlobalDashboardVariables, false) &&
      dashboardVariablesAccess(),
    build: () => ({
      text: 'Variables',
      subTitle: 'Template variables shared across dashboards, globally or per folder',
      id: 'dashboards/variables',
      url: '/dashboards/variables',
      icon: 'brackets-curly',
    }),
  },
  {
    when: () => isSignedIn() && config.publicDashboardsEnabled,
    build: () => ({
      text: 'Public dashboards',
      id: 'dashboards/public',
      url: '/dashboard/public',
      icon: 'library-panel',
    }),
  },
  {
    when: isSignedIn,
    build: () => ({
      text: 'Recently deleted',
      subTitle: 'Any items listed here for more than 30 days will be automatically deleted.',
      id: 'dashboards/recently-deleted',
      url: '/dashboard/recently-deleted',
    }),
  },
  {
    when: dashboardsCreateAccess,
    build: () => ({
      text: 'New dashboard',
      icon: 'plus',
      url: '/dashboard/new',
      hideFromTabs: true,
      id: 'dashboards/new',
      isCreateAction: true,
    }),
  },
  {
    when: dashboardsCreateAccess,
    build: () => ({
      text: 'Import dashboard',
      subTitle: 'Import dashboard from file or Grafana.com',
      id: 'dashboards/import',
      icon: 'plus',
      url: '/dashboard/import',
      hideFromTabs: true,
      isCreateAction: true,
    }),
  },
];

function buildDashboardSection(): NavModelItem {
  return {
    text: 'Dashboards',
    id: NavID.dashboards,
    subTitle: 'Create and manage dashboards to visualize your data',
    icon: 'apps',
    url: '/dashboards',
    sortWeight: NavWeight.dashboards,
    children: buildEntries(DASHBOARD_CHILDREN),
  };
}

export const dashboardsNavEntry: NavEntry = {
  when: () =>
    Boolean(config.publicDashboardAccessToken) ||
    hasAny(
      AccessControlAction.FoldersRead,
      AccessControlAction.FoldersCreate,
      AccessControlAction.DashboardsRead,
      AccessControlAction.DashboardsCreate
    ),
  build: buildDashboardSection,
};
