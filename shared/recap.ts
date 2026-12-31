import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { parsePatch } from "./diff";
import { SinceSchema, type MyReview, type Since } from "./rereview";
import { RecapInputSchema, type PrFile, type RecapInput } from "./review";
import type { PrUpstream } from "./upstream";

// ---------- "Since your review": what happened to the human's last review ----------

export type Thread = PrUpstream["threads"][number];

/** `unknown`: GitHub listed only part of the diff, and not the thread's file, so whether it changed can't be told. */
export const ThreadStatusSchema = z.enum(["fixed", "pushed-back", "unanswered", "outdated", "unknown"]);
export type ThreadStatus = z.infer<typeof ThreadStatusSchema>;

const ReplySchema = z.object({ author: z.string(), body: z.string(), at: z.string(), url: z.string() });

export const RecapCommentSchema = z.object({
  thread: z.string(),
  path: z.string(),
  line: z.number().nullable(),
  /** The human's first comment in the thread. */
  body: z.string(),
  url: z.string(),
  at: z.string(),
  status: ThreadStatusSchema,
  /** Why it counts as fixed: the thread was resolved, or the diff since the review changed its lines. */
  why: z.enum(["resolved", "changed"]).optional(),
  /** The last reply from someone else (bots aside). */
  reply: ReplySchema.nullable(),
});
export type RecapComment = z.infer<typeof RecapCommentSchema>;

export const PastReviewSchema = z.object({ id: z.string(), state: z.string(), commit: z.string(), at: z.string(), url: z.string(), comments: z.number() });

export const RecapSchema = z.object({
  since: SinceSchema,
  reviews: z.array(PastReviewSchema),
  comments: z.array(RecapCommentSchema),
  /** The reviewer's verdicts, from the draft (null until it writes them). */
  ai: RecapInputSchema.nullable(),
  /** GitHub couldn't be read: the since diff still shows, the comment statuses don't. */
  error: z.string().optional(),
});
export type Recap = z.infer<typeof RecapSchema>;

/** Where the screen's `inbox.review_recap` call stands. */
export type RecapLoad = { state: "loading" } | { state: "failed"; error: string } | { state: "loaded"; recap: Recap };

/**
 * What the Summary tab shows for "Since your review". While the call is out it says so: a PR you
 * reviewed and forgot looks like a first review until the answer arrives, and its draft can be posted
 * in the meantime. `reviewed`: the reviewer already wrote its recap, so this is a re-review.
 */
export type RecapPanel = { kind: "hidden" } | { kind: "checking"; reviewed: boolean } | { kind: "failed"; error: string } | { kind: "recap"; recap: Recap; ai: RecapInput | null };

/**
 * `details`: the PR details the call waits for, since it's asked at their live head. With no head and a
 * details error the recap can't come, so that error shows instead of "checking" forever. Once a head is
 * known, a later details reload failing leaves the recap alone.
 */
export function recapPanel(load: RecapLoad, draftAi: RecapInput | null, details: { head: string | null; error: string | null }): RecapPanel {
  if (!details.head && details.error) return { kind: "failed", error: details.error };
  if (load.state === "loading") return { kind: "checking", reviewed: Boolean(draftAi) };
  if (load.state === "failed") return { kind: "failed", error: load.error };
  const { recap } = load;
  const ai = draftAi ?? recap.ai;
  // Worth a block of its own: there's something about the last review to say beyond the Since tab's diff.
  const worth = recap.since.kind !== "none" && (recap.reviews.length || recap.comments.length || ai || recap.since.kind === "rewritten" || recap.error);
  return worth ? { kind: "recap", recap, ai } : { kind: "hidden" };
}

const same = (a: string | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();
const isBot = (login: string) => /\[bot\]$/i.test(login);

/**
 * Whether one side of a patch changes lines `from`..`to`: a removed (old side) or added (new side) line
 * in that range, or a line inserted from just before it to just after it.
 */
function changesLines(patch: string | undefined, side: "old" | "new", from: number, to: number): boolean {
  for (const hunk of parsePatch(patch)) {
    const start = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(hunk.header);
    let next = Number(side === "old" ? start?.[1] : start?.[2]);
    for (const line of hunk.lines) {
      const at = side === "old" ? line.old : line.new;
      const own = side === "old" ? "del" : "add";
      if (at !== undefined) {
        if (line.kind === own && at >= from && at <= to) return true;
        next = at + 1;
      } else if (next >= from && next <= to + 1) return true;
    }
  }
  return false;
}

/** Diffs from a commit to the head (the PR's files only), keyed by that commit: for threads written before the since base. */
export type DiffsFrom = ReadonlyMap<string, { files: readonly PrFile[]; incomplete?: boolean }>;

function touchedIn(thread: Thread, files: readonly PrFile[], side: "old" | "new", incomplete?: boolean): boolean | null {
  const file = files.find((candidate) => candidate.path === thread.path || candidate.previousPath === thread.path);
  if (!file) return incomplete ? null : false;
  if (file.status === "removed") return true;
  if (thread.side === "LEFT") return false;
  if (side === "old" && thread.originalLine != null) return changesLines(file.patch, "old", thread.originalStartLine ?? thread.originalLine, thread.originalLine);
  if (thread.line != null) return changesLines(file.patch, "new", thread.startLine ?? thread.line, thread.line);
  return thread.originalLine == null && !thread.outdated;
}

/**
 * Did the code change on the lines this thread is on since it was written? Read on the old side of the
 * diff from the thread's own commit when that diff is known (`diffs`, or the since diff when the thread
 * was written at its base), else by GitHub's current line on the since diff's new side. A comment on the
 * whole file counts any change to the file. Without a clean diff (rewritten history) nothing counts.
 */
export function touchedSince(thread: Thread, since: Since, diffs: DiffsFrom = new Map()): boolean | null {
  const own = thread.commit ? diffs.get(thread.commit) : undefined;
  if (own) return touchedIn(thread, own.files, "old", own.incomplete);
  if (since.kind !== "changes") return false;
  return touchedIn(thread, since.files, thread.commit === since.base ? "old" : "new", since.incomplete);
}

/** What happened to one of the human's threads, worked out without reading the code. */
export function threadStatus(thread: Thread, me: string, since: Since, diffs?: DiffsFrom): RecapComment {
  const [first, ...rest] = thread.comments;
  const reply = rest.filter((comment) => !same(comment.author, me) && !isBot(comment.author)).at(-1) ?? null;
  const changed = touchedSince(thread, since, diffs);
  // An incomplete diff that doesn't list the file can't back "pushed back" or "unanswered".
  const status: ThreadStatus = thread.resolved || changed ? "fixed" : thread.outdated ? "outdated" : changed === null ? "unknown" : reply ? "pushed-back" : "unanswered";
  return {
    thread: thread.id,
    path: thread.path,
    line: thread.line ?? thread.originalLine ?? null,
    body: first?.body ?? "",
    url: first?.url ?? "",
    at: first?.at ?? "",
    status,
    ...(thread.resolved ? { why: "resolved" as const } : changed ? { why: "changed" as const } : {}),
    reply: reply ? { author: reply.author, body: reply.body, at: reply.at, url: reply.url } : null,
  };
}

const ATTENTION: Record<ThreadStatus, number> = { "pushed-back": 0, unanswered: 1, unknown: 2, outdated: 3, fixed: 4 };

/** Commits that open threads of the human's were written on, other than the since base: their diffs to the head say whether those changed. */
export function threadCommits(threads: readonly Thread[], me: string, since: Since, max = 5): string[] {
  const base = since.kind === "none" ? null : since.base;
  const commits = threads.filter((thread) => same(thread.comments[0]?.author, me) && !thread.resolved && thread.commit && thread.commit !== base).map((thread) => thread.commit!);
  return [...new Set(commits)].slice(0, max);
}

/** The recap: the human's past reviews (with how many comments each left) and their threads, those needing them first. */
export function buildRecap(since: Since, threads: readonly Thread[], reviews: readonly MyReview[], me: string, ai: RecapInput | null, diffs?: DiffsFrom): Recap {
  if (since.kind === "none") return { since, reviews: [], comments: [], ai: null };
  const written = threads.flatMap((thread) => thread.comments).filter((comment) => same(comment.author, me));
  const past = reviews.map((review) => ({
    id: review.id ?? review.url,
    state: review.state ?? "COMMENTED",
    commit: review.commit,
    at: review.at,
    url: review.url,
    comments: written.filter((comment) => review.id !== undefined && comment.reviewId === review.id).length,
  }));
  const comments = threads
    .filter((thread) => same(thread.comments[0]?.author, me))
    .map((thread) => threadStatus(thread, me, since, diffs))
    .sort((a, b) => ATTENTION[a.status] - ATTENTION[b.status]);
  return { since, reviews: past, comments, ai };
}

export const STATUS_LABEL: Record<ThreadStatus, string> = { fixed: "Fixed", "pushed-back": "Pushed back", unanswered: "Unanswered", outdated: "Outdated", unknown: "Unknown" };
export const REVIEW_STATE: Record<string, string> = { APPROVED: "approved", CHANGES_REQUESTED: "changes requested", COMMENTED: "commented", DISMISSED: "dismissed" };
export const ADDRESSED_LABEL: Record<RecapInput["comments"][number]["addressed"], string> = { yes: "Addressed", partly: "Partly addressed", no: "Not addressed" };

/** A comment as one plain line for a list: no grade badge (`⚠️ **minor** — `), emphasis or code ticks. */
export const preview = (body: string) =>
  body
    .replace(/^\s*\S+ \*\*(blocker|minor|major|nit)\*\* — /u, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** "a/b/c.ts" → { dir: "a/b/", name: "c.ts" }, so a narrow screen can clip the folders and keep the name. */
export const splitPath = (path: string) => {
  const cut = path.lastIndexOf("/") + 1;
  return { dir: path.slice(0, cut), name: path.slice(cut) };
};


/** "Check 2 things" or "Full re-look". */
export const lookLabel = (ai: Pick<RecapInput, "look" | "check">) =>
  ai.look === "full" ? "Full re-look" : `Check ${ai.check.length} thing${ai.check.length === 1 ? "" : "s"}`;

const oneLine = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * What a re-review may still raise. A fresh reviewer reads the whole PR and always finds something else,
 * so without this every round brings new small remarks on code the last one already covered.
 */
function reReviewScope(since: Exclude<Since, { kind: "none" }>): string[] {
  const minors = {
    changes: `- a minor in code changed since ${since.base.slice(0, 7)}, such as a fix that brings a new problem.`,
    rewritten: "- a minor in code that answers an earlier comment. The rest of what's new can't be told apart here.",
    same: null,
  }[since.kind];
  return [
    "",
    "This is a re-review: the author already has a full review from you, so don't start over. A new finding goes in comments only if it is:",
    `- a blocker, anywhere in the PR${minors ? ";" : "."}`,
    ...(minors ? [minors] : []),
    'No nits. An earlier comment that still stands goes in recap; raise it again, with raised, only if it is a blocker. If you left smaller findings out, end reasoning with how many: "Left out 3 smaller findings."',
  ];
}

/**
 * The prior-review section of `inbox_pr`: the human's reviews, their threads by id with statuses, and the
 * diff since. `reviewedInFull`: the author already got a review from the Inbox, so this one is narrowed;
 * after only a hand-written review, which may be one remark, nobody has read the whole PR yet.
 */
export function priorSection(recap: Recap, reviewedInFull: boolean, maxDiff = 60_000): string[] {
  const { since } = recap;
  if (since.kind === "none") return [];
  const base = since.base.slice(0, 7);
  const lines = ["## Your previous review", `The human reviewed this PR before (from ${base}). Fill \`recap\` when you save the draft.`, ...(reviewedInFull ? reReviewScope(since) : [])];
  if (recap.reviews.length) {
    lines.push("", "Their reviews, newest first:");
    for (const review of recap.reviews)
      lines.push(`- ${review.at.slice(0, 10)} ${REVIEW_STATE[review.state] ?? review.state.toLowerCase()} on ${review.commit.slice(0, 7)} (${plural(review.comments, "comment")}): ${review.url}`);
  }
  if (recap.comments.length) {
    lines.push("", "Their threads, with a status worked out from GitHub and the diff (check it against the code):");
    for (const comment of recap.comments) {
      const status =
        comment.status === "fixed" ? `fixed (${comment.why === "resolved" ? "resolved" : "code changed"})` : comment.status === "unknown" ? "unknown (GitHub listed only part of the diff)" : STATUS_LABEL[comment.status].toLowerCase();
      const reply = comment.reply ? `; last reply @${comment.reply.author}: "${oneLine(comment.reply.body, 300)}"` : "";
      lines.push(`- thread ${comment.thread} · ${comment.path}${comment.line ? `:${comment.line}` : ""} · ${status}: ${oneLine(comment.body, 400)}${reply}`);
    }
  }
  if (since.kind === "same") lines.push("", `No new commits since ${base}.`);
  if (since.kind === "rewritten") lines.push("", `No clean diff since ${base}: the branch was force-pushed or rebased. Set recap.look to "full".`);
  if (since.kind === "changes") {
    lines.push("", `### Diff since ${base} (${plural(since.commits.length, "commit")}, ${plural(since.files.length, "file")})`, ...since.commits.map((commit) => `- ${commit.sha.slice(0, 7)} ${commit.message.split("\n")[0]}`));
    if (since.incomplete) lines.push("", "GitHub listed only part of this diff: PR files may be missing from it. Read them in the checkout.");
    let budget = maxDiff;
    for (const file of since.files) {
      const patch = file.patch ? "```diff\n" + file.patch + "\n```" : "(no patch: binary or too large)";
      const entry = [`#### ${file.status} ${file.path} +${file.additions} −${file.deletions}`, budget - patch.length >= 0 ? patch : "(patch left out: see the full diff below)"];
      budget -= patch.length;
      lines.push("", ...entry);
    }
  }
  return lines;
}

export const reviewRecap = defineRpc({ name: "inbox.review_recap", input: z.object({ runId: z.string() }), output: RecapSchema });
