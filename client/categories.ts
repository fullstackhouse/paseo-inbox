import * as hostClient from "@getpaseo/plugin/client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { type CategorizedProject, type Category, type CategoryFilter, type ForkUpstreams, githubRepos, matchesCategory, narrowView, repoCategories, UNCATEGORIZED } from "../shared/categories";
import { forkUpstreams, type InboxView, type Pr, type Run } from "../shared/inbox";
import { useRpc } from "./rpc";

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
  /** Whether a run on `pr` passes the filter: its repo is a project in the picked category. */
  passes(pr: Pr | undefined): boolean;
  /** `view` narrowed to the runs that pass. */
  narrow(view: InboxView | null): InboxView | null;
}

const everyRun = () => true;
const NO_FILTER: CategoryFilterState = { categories: [], filter: null, passes: everyRun, narrow: (view) => view };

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

const NO_UPSTREAMS: ForkUpstreams = {};
// One question per set of repos for the whole page: the list, the sidebar count and the split view all ask. A failed
// question is dropped, so the next look asks again.
const asked = new Map<string, Promise<ForkUpstreams>>();

/**
 * What the projects' GitHub repos were forked from, asked of the Inbox server once the user has categories. Until it
 * answers, or if it can't, upstream PRs show under every run only.
 */
function useForkUpstreams(projects: readonly CategorizedProject[], wanted: boolean): ForkUpstreams {
  const ask = useRpc(forkUpstreams);
  const repos = useMemo(() => githubRepos(projects).join("\n"), [projects]);
  const [upstreams, setUpstreams] = useState<ForkUpstreams>(NO_UPSTREAMS);
  useEffect(() => {
    if (!wanted || !repos) return;
    let pending = asked.get(repos);
    if (!pending) {
      const question = ask({ repos: repos.split("\n") }).then((answer) => answer.upstreams);
      asked.set(repos, question);
      question.catch(() => asked.delete(repos));
      pending = question;
    }
    let live = true;
    pending.then(
      (answer) => live && setUpstreams(answer),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [ask, repos, wanted]);
  return upstreams;
}

function useCategories(): CategoryFilterState {
  const { categories, selection } = hooks!.categories();
  useEffect(() => followSidebar(selection), [selection]);
  const groups = hooks!.projects(PROJECTS_BY_CATEGORY_AND_REMOTE);
  const projects = useMemo(() => groups.map(projectOf), [groups]);
  const upstreams = useForkUpstreams(projects, categories.length > 0);
  const chosen = useSyncExternalStore(subscribe, categoryFilterNow);
  return useMemo(() => {
    const filter =
      chosen === null || categories.length === 0 ? null : chosen === UNCATEGORIZED || categories.some((category) => category.id === chosen) ? chosen : null;
    if (filter === null) return { categories, filter, passes: everyRun, narrow: (view) => view };
    const byRepo = repoCategories(projects, upstreams);
    const passes = (pr: Pr | undefined) => matchesCategory(filter, pr, byRepo);
    const narrow = (view: InboxView | null) => view && narrowView(view, (run: Run) => passes(view.items[run.itemKey]?.pr));
    return { categories, filter, passes, narrow };
  }, [categories, projects, upstreams, chosen]);
}

/** The Inbox category filter, for the screen and the sidebar count. Hosts without the category hooks get none: every run, no picker. */
export const useCategoryFilter: () => CategoryFilterState = hooks ? useCategories : useNoCategories;
