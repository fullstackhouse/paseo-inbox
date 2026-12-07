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
export function reviewersOf(upstream: Pick<PrUpstream, "reviews" | "headSha" | "facts">, author: string): Reviewer[] {
  const latest = new Map<string, PrUpstream["reviews"][number]>();
  const decisive = new Map<string, PrUpstream["reviews"][number]>();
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

/** "1 approved · 1 changes · 2 waiting"; empty parts drop out. */
export function reviewerSummary(reviewers: Reviewer[]): string {
  const count = (states: ReviewerState[]) => reviewers.filter((reviewer) => states.includes(reviewer.state)).length;
  const parts: [number, string][] = [
    [count(["approved"]), "approved"],
    [count(["changes"]), "changes"],
    [count(["commented"]), "commented"],
    [count(["requested", "rerequested"]), "waiting"],
  ];
  return parts.filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}`).join(" · ");
}

export type Tone = "success" | "danger" | "warning" | "muted" | "merged";
export type StatusChip = { id: "state" | "checks" | "merge" | "threads"; tone: Tone; label: string };

type ChecksFallback = "passing" | "failing" | "pending" | "none";

/**
 * The status row, blockers first in reading order: PR state and review decision, checks, merge state,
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
  if (state === "merged") chips.push({ id: "state", tone: "merged", label: "Merged" });
  else if (state === "closed") chips.push({ id: "state", tone: "muted", label: "Closed" });
  else if (state === "draft") chips.push({ id: "state", tone: "muted", label: "Draft" });
  else if (facts?.reviewDecision === "approved") chips.push({ id: "state", tone: "success", label: "Approved" });
  else if (facts?.reviewDecision === "changes_requested") chips.push({ id: "state", tone: "danger", label: "Changes requested" });
  else if (facts?.reviewDecision === "review_required") chips.push({ id: "state", tone: "warning", label: "Review required" });

  if (upstream) {
    const counted = upstream.checks.filter((check) => check.status !== "skipped");
    const failing = counted.filter((check) => check.status === "failure").length;
    const running = counted.filter((check) => check.status === "pending").length;
    const total = counted.length;
    if (failing) chips.push({ id: "checks", tone: "danger", label: `${failing} of ${total} checks failing` });
    else if (running) chips.push({ id: "checks", tone: "warning", label: `${running} of ${total} checks running` });
    else if (total) chips.push({ id: "checks", tone: "muted", label: `${total} checks` });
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
