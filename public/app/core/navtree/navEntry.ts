import { type NavModelItem } from '@grafana/data';
import { contextSrv } from 'app/core/services/context_srv';

export const has = (action: string) => contextSrv.hasPermission(action);
export const hasAny = (...actions: string[]) => actions.some(has);
export const isSignedIn = () => contextSrv.isSignedIn;
export const isOrgAdmin = () => contextSrv.user.orgRole === 'Admin';

export const isDefined = <T>(item: T | false | undefined): item is T => Boolean(item);

export interface NavEntry {
  /** Whether this item is visible at all (permission/config/sign-in gates) */
  when: () => boolean;
  /** Builds the nav item; may return undefined when, despite the gate, no
   * accessible children remain (e.g. Alerting with no alerting permissions) */
  build: () => NavModelItem | undefined;
}

export const buildEntries = (entries: NavEntry[]): NavModelItem[] =>
  entries
    .filter((entry) => entry.when())
    .map((entry) => entry.build())
    .filter(isDefined);

/** Depth-first search of a nav tree by item id */
export function findNavById(nodes: NavModelItem[], id: string): NavModelItem | undefined {
  for (const node of nodes) {
    if (node.id === id) {
      return node;
    }
    const found = node.children && findNavById(node.children, id);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** Returns a new tree with the matching node (at any depth) replaced by update(node) */
export function updateNavById(
  nodes: NavModelItem[],
  id: string,
  update: (node: NavModelItem) => NavModelItem
): NavModelItem[] {
  return nodes.map((node) => {
    if (node.id === id) {
      return update(node);
    }
    return node.children ? { ...node, children: updateNavById(node.children, id, update) } : node;
  });
}

/** Returns a new tree without the matching node (at any depth) */
export function removeNavById(nodes: NavModelItem[], id: string): NavModelItem[] {
  return nodes
    .filter((node) => node.id !== id)
    .map((node) => (node.children ? { ...node, children: removeNavById(node.children, id) } : node));
}
