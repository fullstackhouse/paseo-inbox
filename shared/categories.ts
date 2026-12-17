import { GITHUB_REPO, type InboxView, type Pr, type Run } from "./inbox";

/** Which runs the Inbox shows: every run (`null`), runs from repos in no category, or one category's id. */
export type CategoryFilter = null | typeof UNCATEGORIZED | string;
export const UNCATEGORIZED = "uncategorized";

export interface Category {
  readonly id: string;
  readonly name: string;
}

/** A sidebar project as far as the filter needs it: its category and its git remote. */
export interface CategorizedProject {
  readonly category: string;
  readonly remote: { readonly host: string; readonly path: string } | null;
}

/** The repos each GitHub repo was forked from, keyed by lower-cased `owner/repo`; a repo that is no fork is absent. */
export type ForkUpstreams = Readonly<Record<string, readonly string[]>>;

/**
 * The categories each GitHub repo is filed under, keyed by lower-cased `owner/repo`. A repo can be a project on
 * several hosts, or twice on one, each in its own category: a run passes any of them. A project cloned from a fork
 * also files the repos the fork came from (`upstreams`), since its PRs are often opened there.
 */
export function repoCategories(projects: readonly CategorizedProject[], upstreams: ForkUpstreams = {}): ReadonlyMap<string, ReadonlySet<string>> {
  const byRepo = new Map<string, Set<string>>();
  const file = (repo: string, category: string) => {
    const key = repo.toLowerCase();
    const categories = byRepo.get(key) ?? new Set<string>();
    categories.add(category);
    byRepo.set(key, categories);
  };
  for (const project of projects) {
    if (project.remote?.host !== "github.com") continue;
    const repo = project.remote.path.toLowerCase();
    file(repo, project.category);
    for (const upstream of upstreams[repo] ?? []) file(upstream, project.category);
  }
  return byRepo;
}

/** The GitHub repos the projects' remotes name, lower-cased, sorted and without repeats. */
export function githubRepos(projects: readonly CategorizedProject[]): string[] {
  return [...new Set(projects.flatMap((project) => (project.remote?.host === "github.com" && GITHUB_REPO.test(project.remote.path) ? [project.remote.path.toLowerCase()] : [])))].sort();
}

/**
 * Whether a run on `pr` passes `filter`. A PR whose repo is no project on this device shows only under every run:
 * a category can't claim it.
 */
export function matchesCategory(filter: CategoryFilter, pr: Pr | undefined, byRepo: ReadonlyMap<string, ReadonlySet<string>>): boolean {
  if (filter === null) return true;
  if (!pr) return false;
  return byRepo.get(pr.repo.toLowerCase())?.has(filter) ?? false;
}

/** `view` with only the runs `keep` passes. Returns `view` itself when it keeps every run. */
export function narrowView(view: InboxView, keep: (run: Run) => boolean): InboxView {
  const runs = view.runs.filter(keep);
  return runs.length === view.runs.length ? view : { ...view, runs };
}

/** The picker's label for `filter`, as the sidebar's category switcher names it. */
export function categoryLabel(filter: CategoryFilter, categories: readonly Category[]): string {
  if (filter === null) return "All projects";
  if (filter === UNCATEGORIZED) return "Uncategorized";
  return categories.find((category) => category.id === filter)?.name ?? "All projects";
}
