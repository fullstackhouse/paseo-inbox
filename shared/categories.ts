import type { InboxView, Pr, Run } from "./inbox";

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

/**
 * The categories each GitHub repo is filed under, keyed by lower-cased `owner/repo`. A repo can be a project on
 * several hosts, or twice on one, each in its own category: a run passes any of them.
 */
export function repoCategories(projects: readonly CategorizedProject[]): ReadonlyMap<string, ReadonlySet<string>> {
  const byRepo = new Map<string, Set<string>>();
  for (const project of projects) {
    if (project.remote?.host !== "github.com") continue;
    const repo = project.remote.path.toLowerCase();
    const categories = byRepo.get(repo) ?? new Set<string>();
    categories.add(project.category);
    byRepo.set(repo, categories);
  }
  return byRepo;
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
