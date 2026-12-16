import * as hostClient from "@getpaseo/plugin/client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { type CategorizedProject, type Category, type CategoryFilter, matchesCategory, narrowView, repoCategories, UNCATEGORIZED } from "../shared/categories";
import type { InboxView, Run } from "../shared/inbox";

/**
 * COMPAT(projectCategories): FSH apps from fullstackhouse/paseo#320 export the sidebar's project categories
 * (`useProjectCategories`) and `useProjects`, whose snapshots carry the project's category and git remote. Typed
 * locally until the npm SDK pin has them. Older apps leave them undefined and the Inbox shows no category filter, as
 * paseo-asks does. Remove the fallback after 2027-06-01.
 */
interface ProjectSnapshot {
  readonly category: Category | null;
  readonly remote?: { readonly host: string; readonly path: string } | null;
}
interface Group {
  readonly key: string;
}

const sdk = hostClient as {
  useProjectCategories?: () => { readonly categories: readonly Category[]; readonly selection: string | null };
  useProjects?: (query: { groupBy(project: ProjectSnapshot): string }) => readonly Group[];
};

const hooks = sdk.useProjectCategories && sdk.useProjects ? { categories: sdk.useProjectCategories, projects: sdk.useProjects } : undefined;

// One filter for the list, the split view, the cards and the sidebar count, so switching views keeps it. Kept in
// memory: the SDK stores no UI state.
let selected: CategoryFilter = null;
// The sidebar's selection as last seen; `undefined` until the first look.
let sidebarSeen: CategoryFilter | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setCategoryFilter(next: CategoryFilter): void {
  if (next === selected) return;
  selected = next;
  for (const listener of listeners) listener();
}

/**
 * Takes the sidebar's category whenever it changes there (and on the first look), so picking a category in the
 * sidebar narrows the Inbox too. A pick on the Inbox holds until the sidebar changes again.
 */
export function followSidebar(selection: CategoryFilter): void {
  if (selection === sidebarSeen) return;
  sidebarSeen = selection;
  setCategoryFilter(selection);
}

/** The picked filter as stored, before it is checked against the categories that still exist. */
export function categoryFilterNow(): CategoryFilter {
  return selected;
}

export interface CategoryFilterState {
  /** The sidebar's categories in its order; empty when there are none or the app can't tell. */
  categories: readonly Category[];
  /** The filter in force: a category deleted since it was picked counts as every run. */
  filter: CategoryFilter;
  /** `view` narrowed to the runs whose PR's repo is a project in the picked category. */
  narrow(view: InboxView | null): InboxView | null;
}

const NO_FILTER: CategoryFilterState = { categories: [], filter: null, narrow: (view) => view };

function useNoCategories(): CategoryFilterState {
  return NO_FILTER;
}

// The group key carries what the filter reads, since `useProjects` groups hand back project refs, not snapshots.
const PROJECTS_BY_CATEGORY_AND_REMOTE = {
  groupBy: (project: ProjectSnapshot) => JSON.stringify([project.category?.id ?? UNCATEGORIZED, project.remote?.host ?? null, project.remote?.path ?? null]),
};

function projectOf(group: Group): CategorizedProject {
  const [category, host, path] = JSON.parse(group.key) as [string, string | null, string | null];
  return { category, remote: host && path ? { host, path } : null };
}

function useCategories(): CategoryFilterState {
  const { categories, selection } = hooks!.categories();
  useEffect(() => followSidebar(selection), [selection]);
  const groups = hooks!.projects(PROJECTS_BY_CATEGORY_AND_REMOTE);
  const chosen = useSyncExternalStore(subscribe, categoryFilterNow);
  return useMemo(() => {
    const filter =
      chosen === null || categories.length === 0 ? null : chosen === UNCATEGORIZED || categories.some((category) => category.id === chosen) ? chosen : null;
    if (filter === null) return { categories, filter, narrow: (view) => view };
    const byRepo = repoCategories(groups.map(projectOf));
    const narrow = (view: InboxView | null) => view && narrowView(view, (run: Run) => matchesCategory(filter, view.items[run.itemKey]?.pr, byRepo));
    return { categories, filter, narrow };
  }, [categories, groups, chosen]);
}

/** The Inbox category filter, for the screen and the sidebar count. Hosts without the category hooks get none: every run, no picker. */
export const useCategoryFilter: () => CategoryFilterState = hooks ? useCategories : useNoCategories;
