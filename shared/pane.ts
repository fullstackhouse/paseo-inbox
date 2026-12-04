import type { Pr } from "./inbox";

/** The repo without its owner: `fullstackhouse/casteo` → `casteo`. */
export const repoName = (repo: string) => repo.split("/").pop() || repo;

/** How a PR is named on a row and in a header: `casteo #2456`. */
export const prRefLabel = (pr: Pick<Pr, "repo" | "number">) => `${repoName(pr.repo)} #${pr.number}`;

/** The letter that stands in for an avatar while it loads or when it fails. */
export const authorInitial = (login: string) => (login.replace(/^@/, "").trim().charAt(0) || "?").toUpperCase();

/** GitHub's avatar for a login, at twice the drawn size so it stays sharp on dense screens. */
export const avatarUrl = (login: string, size: number) => `https://github.com/${encodeURIComponent(login.replace(/^@/, ""))}.png?size=${size * 2}`;

export type ReviewTab = "summary" | "walkthrough" | "since" | "files" | "comments" | "github";

/** The review's underline tabs: Summary, Code tour N, [Since …], Files N, Comments N, GitHub. */
export function reviewTabs(input: { chapters: number; files: number; comments: number; since?: { base: string; files?: number } | null }): { id: ReviewTab; label: string }[] {
  return [
    { id: "summary", label: "Summary" },
    ...(input.chapters ? [{ id: "walkthrough" as const, label: `Code tour ${input.chapters}` }] : []),
    ...(input.since ? [{ id: "since" as const, label: `Since ${input.since.base.slice(0, 7)}${input.since.files === undefined ? "" : ` · ${input.since.files}`}` }] : []),
    { id: "files", label: `Files ${input.files}` },
    { id: "comments", label: input.comments ? `Comments ${input.comments}` : "Comments" },
    { id: "github", label: "GitHub" },
  ];
}

/** The footer's link to the Preview dialog: `2 comments · Preview`. */
export function commentsLine(live: number, folded: number, edited: boolean): string {
  return `${live} comment${live === 1 ? "" : "s"}${folded ? ` (${folded} in the body)` : ""} · Preview${edited ? " (edited)" : ""}`;
}
