import { type NavModelItem } from '@grafana/data';
import { config } from '@grafana/runtime';
import { FlagKeys, getFeatureFlagClient } from '@grafana/runtime/internal';
import { contextSrv } from 'app/core/services/context_srv';
import { AccessControlAction } from 'app/types/accessControl';

import { NavID, NavWeight } from './constants';
import { buildEntries, has, hasAny, isSignedIn, type NavEntry } from './navEntry';
import { adminNavEntry } from './sections/admin';
import { alertingNavEntry } from './sections/alerting';
import { connectionsNavEntry } from './sections/connections';
import { dashboardsNavEntry } from './sections/dashboards';

/**
 * The client-built nav tree also requires plugins.useMTPlugins: without it the
 * pluginMeta service never fetches metas, so plugin nav would always be
 * missing. (The metas API itself additionally depends on
 * pluginStoreServiceLoading and pluginInstallAPISync server-side; if those are
 * off the fetch fails or returns nothing and the menu falls back to the
 * static-only tree.)
 *
 * Must be kept in sync with the skip condition in pkg/api/index.go
 * (setIndexViewData), which stops building the server tree when this is on.
 */
export function isClientNavTreeEnabled(): boolean {
  return (
    getFeatureFlagClient().getBooleanValue(FlagKeys.GrafanaMultiTenantNavTree, false) &&
    getFeatureFlagClient().getBooleanValue(FlagKeys.PluginsUseMTPlugins, false)
  );
}

/**
 * The entry point used by the redux slices: returns the client-built static
 * tree (plus any enterprise-injected admin items grafted from bootData) when
 * the flag is on, or the server-provided tree otherwise.
 */
export function getInitialNavTree(): NavModelItem[] {
  const bootNavTree: NavModelItem[] = config.bootData?.navTree ?? [];
  if (!isClientNavTreeEnabled()) {
    return bootNavTree;
  }

  // Empty attachment-parent shells (connections, cfg/access) are intentionally
  // kept here: the plugin nav merge needs them as targets. Pruning happens when
  // the merge completes, mirroring the server's post-hook pruning.
  return graftEnterpriseAdminItems(applyAppSubUrl(buildStaticNavTree()), bootNavTree);
}

// Page-access predicate shared with the route guards in
// public/app/routes/routes.tsx, so nav visibility and route access can't drift.
export const dataSourcesExploreAccess = () => has(AccessControlAction.DataSourcesExplore);

/**
 * The static sections of the nav tree in config form: each entry declares the
 * gate that makes it visible and how to build it. Home is not listed — it is
 * unconditional and seeds the tree. The larger sections live in ./sections.
 */
const STATIC_NAV_ENTRIES: NavEntry[] = [
  {
    when: () => has(AccessControlAction.DashboardsRead),
    // Empty container: starred dashboards are populated client-side by
    // useSyncStarredItemsInNav, same as with the server-built tree.
    build: () => ({
      text: 'Starred',
      id: NavID.starred,
      icon: 'star',
      sortWeight: NavWeight.savedItems,
      children: [],
      emptyMessageId: 'starred-empty',
      url: '/dashboards?starred',
    }),
  },
  dashboardsNavEntry,
  {
    when: () => config.exploreEnabled && dataSourcesExploreAccess(),
    build: () => ({
      text: 'Explore',
      id: NavID.explore,
      subTitle: 'Explore your data',
      icon: 'compass',
      sortWeight: NavWeight.explore,
      url: '/explore',
    }),
  },
  {
    when: dataSourcesExploreAccess,
    build: () => ({
      text: 'Drilldown',
      id: NavID.drilldown,
      subTitle: "Drill down into your data using Grafana's powerful queryless apps",
      icon: 'drilldown',
      sortWeight: NavWeight.drilldown,
      url: '/drilldown',
    }),
  },
  {
    when: () => config.profileEnabled && isSignedIn(),
    build: getProfileNode,
  },
  alertingNavEntry,
  connectionsNavEntry,
  adminNavEntry,
  {
    when: () => config.helpEnabled,
    build: buildHelpSection,
  },
  {
    when: isSignedIn,
    build: () => ({
      text: 'Bookmarks',
      id: NavID.bookmarks,
      icon: 'bookmark',
      sortWeight: NavWeight.bookmarks,
      children: [],
      emptyMessageId: 'bookmarks-empty',
      url: '/bookmarks',
    }),
  },
];

/**
 * Builds the static (non-plugin) portion of the nav tree, sorted, with urls
 * app-sub-url relative: callers apply the prefix once via applyAppSubUrl at
 * the end of their pipeline.
 */
export function buildStaticNavTree(): NavModelItem[] {
  return sortNavTree([getHomeNode(), ...buildEntries(STATIC_NAV_ENTRIES)]);
}

/**
 * Prefixes every absolute url in the tree with the app sub url, so individual
 * items are declared sub-url agnostic. Anchor-only and relative urls (Help's
 * `#`) are left alone. Returns a new tree.
 */
export function applyAppSubUrl(tree: NavModelItem[]): NavModelItem[] {
  if (!config.appSubUrl) {
    return tree;
  }
  return tree.map((node) => ({
    ...node,
    url: node.url?.startsWith('/') ? `${config.appSubUrl}${node.url}` : node.url,
    children: node.children ? applyAppSubUrl(node.children) : node.children,
  }));
}

function getHomeNode(): NavModelItem {
  // cfg.HomePage redirects are not reproduced: that setting is not exposed to
  // the frontend. The router's default home handling applies instead.
  const homeUrl = !isSignedIn() && !config.anonymousEnabled ? '/login' : '/';

  return {
    text: 'Home',
    id: NavID.home,
    url: homeUrl,
    icon: 'home-alt',
    sortWeight: NavWeight.home,
  };
}

const HELP_CHILDREN: NavEntry[] = [
  {
    when: () =>
      config.supportBundlesEnabled &&
      hasAny(AccessControlAction.ActionSupportBundlesRead, AccessControlAction.ActionSupportBundlesCreate),
    build: () => ({
      text: 'Support bundles',
      id: 'support-bundles',
      url: '/support-bundles',
      icon: 'wrench',
      sortWeight: NavWeight.help,
    }),
  },
];

function buildHelpSection(): NavModelItem {
  return {
    text: 'Help',
    id: NavID.help,
    url: '#',
    icon: 'question-circle',
    sortWeight: NavWeight.help,
    children: buildEntries(HELP_CHILDREN),
  };
}

const PROFILE_CHILDREN: NavEntry[] = [
  {
    when: () => true,
    build: () => ({
      text: 'Profile',
      id: 'profile/settings',
      url: '/profile',
      icon: 'sliders-v-alt',
    }),
  },
  {
    when: () => true,
    build: () => ({
      text: 'Notification history',
      id: 'profile/notifications',
      url: '/profile/notifications',
      icon: 'bell',
    }),
  },
  {
    // Backend also checks cfg.DisableLogin, which is not exposed to the frontend
    when: () => !config.disableLoginForm,
    build: () => ({
      text: 'Change password',
      id: 'profile/password',
      url: '/profile/password',
      icon: 'lock',
    }),
  },
];

function getProfileNode(): NavModelItem {
  const { name, login, gravatarUrl } = contextSrv.user;

  return {
    text: name,
    subTitle: login !== name ? login : undefined,
    id: NavID.profile,
    img: gravatarUrl,
    url: '/profile',
    sortWeight: NavWeight.profile,
    children: buildEntries(PROFILE_CHILDREN),
    roundIcon: true,
  };
}

/**
 * Mirrors NavTreeRoot.Sort: stable sort by sortWeight, items without a weight
 * keep their insertion position, applied recursively. Returns a new tree.
 */
export function sortNavTree(nodes: NavModelItem[]): NavModelItem[] {
  const weightOf = (node: NavModelItem, index: number) => node.sortWeight || index + 1;

  return nodes
    .map((node, index) => ({ node, index }))
    .sort((a, b) => weightOf(a.node, a.index) - weightOf(b.node, b.index) || a.index - b.index)
    .map(({ node }) => (node.children ? { ...node, children: sortNavTree(node.children) } : node));
}

/**
 * Mirrors NavTreeRoot.RemoveEmptyAdminSections/RemoveEmptyConnectionsSection:
 * the Connections and cfg/access shells are always built so plugin pages and
 * enterprise items can attach to them, then pruned when nothing did. Runs when
 * the plugin nav merge completes. Returns a new tree.
 */
export function pruneEmptyNavSections(tree: NavModelItem[]): NavModelItem[] {
  const isEmpty = (node: NavModelItem) => (node.children ?? []).length === 0;

  return tree
    .map((node) => {
      if (node.id !== NavID.cfg || !node.children) {
        return node;
      }
      return { ...node, children: node.children.filter((child) => !(child.id === NavID.cfgAccess && isEmpty(child))) };
    })
    .filter((node) => !((node.id === NavID.cfg || node.id === NavID.connections) && isEmpty(node)));
}

/**
 * Transitional: enterprise injects admin nav items server-side via
 * RunIndexDataHooks, which the client builder cannot know about. Splice any
 * admin items present in the server tree but missing from the client-built
 * one. Returns a new tree; removed when the bootdata navTree goes away.
 */
export function graftEnterpriseAdminItems(tree: NavModelItem[], bootNavTree: NavModelItem[]): NavModelItem[] {
  const bootCfg = bootNavTree.find((node) => node.id === NavID.cfg);
  const clientCfg = tree.find((node) => node.id === NavID.cfg);
  if (!bootCfg?.children || !clientCfg?.children) {
    return tree;
  }

  const graftChildren = (clientChildren: NavModelItem[], bootParent: NavModelItem): NavModelItem[] => {
    const knownIds = new Set(clientChildren.map((child) => child.id));
    const unknown = (bootParent.children ?? []).filter((child) => child.id && !knownIds.has(child.id));
    return [...clientChildren, ...unknown];
  };

  const graftedChildren = graftChildren(clientCfg.children, bootCfg).map((clientChild) => {
    const bootChild = bootCfg.children?.find((node) => node.id === clientChild.id);
    if (!bootChild?.children?.length) {
      return clientChild;
    }
    return { ...clientChild, children: graftChildren(clientChild.children ?? [], bootChild) };
  });

  return tree.map((node) => (node.id === NavID.cfg ? { ...node, children: sortNavTree(graftedChildren) } : node));
}
