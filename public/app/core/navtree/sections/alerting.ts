import { type NavModelItem } from '@grafana/data';
import { config } from '@grafana/runtime';
import {
  alertInstanceAccess,
  alertRulesAccess,
  contactPointsAccess,
  notificationPoliciesAccess,
  silencesAccess,
} from 'app/features/alerting/unified/utils/pageAccess';
import { AccessControlAction } from 'app/types/accessControl';

import { NavID, NavWeight } from '../constants';
import { buildEntries, has, hasAny, isOrgAdmin, type NavEntry } from '../navEntry';

const isAlertingV2 = () => Boolean(config.featureToggles.alertingNavigationV2);
const isAlertingTriage = () => Boolean(config.featureToggles.alertingTriage);

const ALERTING_CHILDREN: NavEntry[] = [
  {
    // V2 navigation groups alert activity and groups under one page (tabs managed on the frontend)
    when: () => isAlertingTriage() && isAlertingV2() && (alertRulesAccess() || alertInstanceAccess()),
    build: () => ({
      text: 'Alert activity',
      subTitle: 'View alerts and active notifications',
      id: 'alert-activity',
      url: '/alerting/alerts',
      icon: 'bell',
      isNew: true,
    }),
  },
  {
    when: () => isAlertingTriage() && !isAlertingV2() && alertRulesAccess(),
    build: () => ({
      text: 'Alert activity',
      subTitle: 'Visualize active and pending alerts',
      id: 'alert-alerts',
      url: '/alerting/alerts',
      icon: 'bell',
      isNew: true,
    }),
  },
  {
    when: alertRulesAccess,
    build: () => ({
      text: 'Alert rules',
      subTitle: 'Rules that determine whether an alert will fire',
      // V2 navigation renders rules with frontend-managed tabs under a different nav id
      id: isAlertingV2() ? 'alert-rules' : 'alert-list',
      url: '/alerting/list',
      icon: 'list-ul',
    }),
  },
  {
    when: () => isAlertingV2() && (contactPointsAccess() || notificationPoliciesAccess()),
    build: () => ({
      text: 'Notification configuration',
      subTitle: 'Manage contact points, notification policies, templates, and time intervals',
      id: 'notification-config',
      url: '/alerting/notifications',
      icon: 'comment-alt-share',
    }),
  },
  {
    when: () => !isAlertingV2() && contactPointsAccess(),
    build: () => ({
      text: 'Contact points',
      subTitle: 'Choose how to notify your contact points when an alert instance fires',
      id: 'receivers',
      url: '/alerting/notifications',
      icon: 'comment-alt-share',
    }),
  },
  {
    when: () => !isAlertingV2() && notificationPoliciesAccess(),
    build: () => ({
      text: 'Notification policies',
      subTitle: 'Determine how alerts are routed to contact points',
      id: 'am-routes',
      url: '/alerting/routes',
      icon: 'sitemap',
    }),
  },
  {
    when: silencesAccess,
    build: () => ({
      text: 'Silences',
      subTitle: 'Stop notifications from one or more alerting rules',
      id: 'silences',
      url: '/alerting/silences',
      icon: 'bell-slash',
    }),
  },
  {
    // In V2 navigation with triage enabled, Alert groups is shown as a tab under Alert activity
    when: () => alertInstanceAccess() && !(isAlertingV2() && isAlertingTriage()),
    build: () => ({
      text: 'Alert groups',
      subTitle: 'See grouped alerts with active notifications',
      id: 'groups',
      url: '/alerting/groups',
      icon: 'layer-group',
    }),
  },
  {
    when: () => Boolean(config.featureToggles.alertingCentralAlertHistory) && has(AccessControlAction.AlertingRuleRead),
    build: () => ({
      text: 'History',
      id: 'alerts-history',
      url: '/alerting/history',
      icon: 'history',
    }),
  },
  {
    when: () =>
      isOrgAdmin() &&
      Boolean(config.featureToggles.alertRuleRestore) &&
      Boolean(config.featureToggles.alertingRuleRecoverDeleted) &&
      !isAlertingV2(),
    build: () => ({
      text: 'Recently deleted',
      subTitle: 'Any items listed here for more than 30 days will be automatically deleted.',
      id: 'alerts/recently-deleted',
      url: '/alerting/recently-deleted',
    }),
  },
  {
    when: isOrgAdmin,
    build: () => ({
      text: 'Settings',
      id: 'alerting-admin',
      url: '/alerting/admin',
      icon: 'cog',
    }),
  },
  {
    when: () => hasAny(AccessControlAction.AlertingRuleCreate, AccessControlAction.AlertingRuleExternalWrite),
    build: () => ({
      text: 'Create alert rule',
      subTitle: 'Create an alert rule',
      id: 'alert',
      icon: 'plus',
      url: '/alerting/new',
      hideFromTabs: true,
      isCreateAction: true,
    }),
  },
];

function buildAlertingSection(): NavModelItem | undefined {
  const children = buildEntries(ALERTING_CHILDREN);
  if (children.length === 0) {
    return undefined;
  }

  return {
    text: 'Alerting',
    subTitle: 'Learn about problems in your systems moments after they occur',
    id: NavID.alerting,
    icon: 'bell',
    children,
    sortWeight: NavWeight.alerting,
    url: '/alerting',
  };
}

export const alertingNavEntry: NavEntry = {
  when: () => config.unifiedAlertingEnabled,
  build: buildAlertingSection,
};
