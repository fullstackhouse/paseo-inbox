import type { Pr } from "./inbox";
import type { PrUpstream } from "./upstream";

/** The bot Notion's GitHub integration comments as, with a link to the task the PR belongs to. */
export const NOTION_BOT = "notion-workspace[bot]";

type Comment = PrUpstream["comments"][number];
type Linked = NonNullable<PrUpstream["facts"]>["linked"][number];

const decode = (text: string) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** Tasks linked by the Notion bot's PR comments (`<a href="…">title</a>`), one per URL, in comment order. */
export function trackerTasks(comments: Comment[]): Linked[] {
  const tasks = new Map<string, Linked>();
  for (const comment of comments) {
    if (comment.author !== NOTION_BOT) continue;
    for (const match of comment.body.matchAll(/<a\s+href="(https:\/\/[^"]+)"[^>]*>([^<]+)<\/a>/g)) {
      const url = decode(match[1]!);
      if (!tasks.has(url)) tasks.set(url, { kind: "task", url, label: decode(match[2]!).trim() });
    }
  }
  return [...tasks.values()];
}

export type ReviewerState = "approved" | "changes" | "commented" | "requested" | "rerequested";
export type Reviewer = { name: string; team: boolean; state: ReviewerState; at?: string; stale: boolean };

/**
 * Who reviews the PR, as GitHub counts it: each person's latest approve or request-changes (a dismissed one
 * counts as a comment), else commented; anyone requested and not answered yet; a team request as a team.
 * Asked again after reviewing is "rerequested". The author's own replies don't make them a reviewer.
 * `stale`: the review was written at an older head.
 */
type ReviewFact = { author: string; state: string; at: string; commit?: string };

export function reviewersOf(upstream: { reviews: readonly ReviewFact[]; headSha: string; facts?: { requested: NonNullable<PrUpstream["facts"]>["requested"] } | null }, author: string): Reviewer[] {
  const latest = new Map<string, ReviewFact>();
  const decisive = new Map<string, ReviewFact>();
  for (const review of [...upstream.reviews].sort((a, b) => a.at.localeCompare(b.at))) {
    if (review.author === author) continue;
    latest.set(review.author, review);
    if (["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state)) decisive.set(review.author, review);
  }
  const requested = upstream.facts?.requested ?? [];
  const asked = new Set(requested.filter((request) => request.kind === "user").map((request) => request.name));
  const out: Reviewer[] = [];
  for (const [name, last] of latest) {
    const review = decisive.get(name) ?? last;
    const state: ReviewerState = asked.has(name)
      ? "rerequested"
      : review.state === "APPROVED"
        ? "approved"
        : review.state === "CHANGES_REQUESTED"
          ? "changes"
          : "commented";
    out.push({ name, team: false, state, at: review.at, stale: Boolean(review.commit && review.commit !== upstream.headSha) });
  }
  for (const request of requested)
    if (!(request.kind === "user" && latest.has(request.name)))
      out.push({ name: request.name, team: request.kind === "team", state: "requested", stale: false });
  const order: ReviewerState[] = ["changes", "approved", "commented", "rerequested", "requested"];
  return out.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
}

/**
 * The queue row's reviewers, from the poller's details: the same states as the opened PR. Empty on items
 * saved before the poller read reviews, so the row draws without a stack until the PR next changes.
 */
export function queueReviewers(pr: Pick<Pr, "reviews" | "headSha" | "reviewRequests" | "author">): Reviewer[] {
  if (!pr.reviews) return [];
  const requested = [
    ...pr.reviewRequests.users.map((name) => ({ kind: "user" as const, name })),
    ...pr.reviewRequests.teams.map((name) => ({ kind: "team" as const, name })),
  ];
  return reviewersOf({ reviews: pr.reviews, headSha: pr.headSha, facts: { requested } }, pr.author);
}

export type Blocker = { id: "conflicts" | "checks" | "changes"; label: string };

/** What stops the PR merging, one entry each, for the queue row's icons: conflicts, failing checks, changes requested by someone other than you. */
export function queueBlockers(pr: Pick<Pr, "mergeState" | "checks">, reviewers: Reviewer[], me: string | null | undefined): Blocker[] {
  const blockers: Blocker[] = [];
  if (pr.mergeState === "conflicts") blockers.push({ id: "conflicts", label: "Merge conflicts" });
  if (pr.checks === "failing") blockers.push({ id: "checks", label: "Checks failing" });
  const others = reviewers.filter((reviewer) => reviewer.state === "changes" && reviewer.name.toLowerCase() !== me?.toLowerCase());
  if (others.length) blockers.push({ id: "changes", label: `Changes requested by ${others.map((reviewer) => reviewer.name).join(", ")}` });
  return blockers;
}

/**
 * The card's status chips (R5) from what the poller knows, before any GitHub call: changes requested,
 * checks, then merge state, blockers first. The opened review reads GitHub's own decision instead.
 */
export function queueChips(pr: Pick<Pr, "checks" | "isDraft" | "mergeState">, reviewers: Reviewer[]): StatusChip[] {
  const chips: StatusChip[] = [];
  if (reviewers.some((reviewer) => reviewer.state === "changes")) chips.push({ id: "state", tone: "danger", label: "Changes requested" });
  chips.push(...statusChips(undefined, { checks: pr.checks, isDraft: pr.isDraft }));
  if (pr.mergeState === "conflicts") chips.push({ id: "merge", tone: "danger", label: "Merge conflicts" });
  else if (pr.mergeState === "behind") chips.push({ id: "merge", tone: "muted", label: "Behind base" });
  return chips;
}

/** "1 approved · 1 change requested · 2 waiting"; empty parts drop out. */
export function reviewerSummary(reviewers: Reviewer[]): string {
  const count = (states: ReviewerState[]) => reviewers.filter((reviewer) => states.includes(reviewer.state)).length;
  const changes = count(["changes"]);
  const parts: [number, string][] = [
    [count(["approved"]), "approved"],
    [changes, changes === 1 ? "change requested" : "changes requested"],
    [count(["commented"]), "commented"],
    [count(["requested", "rerequested"]), "waiting"],
  ];
  return parts.filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}`).join(" · ");
}

export type Tone = "success" | "danger" | "warning" | "muted" | "merged";
export type StatusChip = { id: "state" | "checks" | "merge" | "threads"; tone: Tone; label: string };

type ChecksFallback = "passing" | "failing" | "pending" | "none";

/**
 * The PR's status (the right column's Status and Checks sections, or the row under the title where there is no column), blockers first in reading order: PR state and review decision, checks, merge state,
 * unresolved threads. A fact that is fine is short and muted; one that blocks says what.
 * Before GitHub's facts load, `fallback` (the inbox's checks summary and draft flag) fills in.
 */
export function statusChips(
  upstream: Pick<PrUpstream, "state" | "checks" | "threads" | "facts"> | undefined,
  fallback: { checks: ChecksFallback; isDraft: boolean },
): StatusChip[] {
  const chips: StatusChip[] = [];
  const state = upstream?.state ?? (fallback.isDraft ? "draft" : "open");
  const facts = upstream?.facts;
  // Merged, closed and draft need no chip: the state icon before the author says it.
  const decision = state === "open" ? facts?.reviewDecision : undefined;
  if (decision === "approved") chips.push({ id: "state", tone: "success", label: "Approved" });
  else if (decision === "changes_requested") chips.push({ id: "state", tone: "danger", label: "Changes requested" });
  else if (decision === "review_required") chips.push({ id: "state", tone: "warning", label: "Review required" });

  if (upstream) {
    const counted = upstream.checks.filter((check) => check.status !== "skipped");
    const failing = counted.filter((check) => check.status === "failure").length;
    const running = counted.filter((check) => check.status === "pending").length;
    const total = counted.length;
    if (failing) chips.push({ id: "checks", tone: "danger", label: `${failing} of ${total} checks failing` });
    else if (running) chips.push({ id: "checks", tone: "warning", label: `${running} of ${total} checks running` });
    else if (total) chips.push({ id: "checks", tone: "muted", label: `${total} check${total === 1 ? "" : "s"} passed` });
  } else if (fallback.checks !== "none")
    chips.push({
      id: "checks",
      tone: fallback.checks === "failing" ? "danger" : fallback.checks === "pending" ? "warning" : "muted",
      label: fallback.checks === "passing" ? "Checks passing" : `Checks ${fallback.checks}`,
    });

  if (facts && (state === "open" || state === "draft")) {
    if (facts.mergeState === "conflicts") chips.push({ id: "merge", tone: "danger", label: `Conflicts with ${facts.baseRef}` });
    else if (facts.mergeState === "behind") chips.push({ id: "merge", tone: "muted", label: `Behind ${facts.baseRef}` });
    else if (state === "open" && facts.mergeState === "clean" && facts.reviewDecision !== "changes_requested" && facts.reviewDecision !== "review_required")
      chips.push({ id: "merge", tone: "success", label: "Ready to merge" });
  }

  const open = upstream?.threads.filter((thread) => !thread.resolved).length ?? 0;
  if (open) chips.push({ id: "threads", tone: "warning", label: `${open} unresolved thread${open === 1 ? "" : "s"}` });
  return chips;
}
