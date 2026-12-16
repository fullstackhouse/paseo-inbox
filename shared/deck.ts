import { chatFor, groupRuns, laterLast, type Pr, type Run } from "./inbox";
import { effectiveVerdict, SEVERITIES, VerdictSchema, verdictMismatch, type ReviewDraft, type Severity, type Verdict } from "./review";

/** How long a Post from the cards or the split view waits, with Undo, before it goes to GitHub. */
export const POST_DELAY_MS = 6_000;

/** Later and Undo made on this device that the server's runs may not show yet: run id → put off or not. */
export type PutOffOverrides = ReadonlyMap<string, boolean>;

/** Put off with Later, here or on another device, and not taken back. */
export const isPutOff = (run: Pick<Run, "id" | "putOffAt">, overrides: PutOffOverrides = new Map()) => overrides.get(run.id) ?? Boolean(run.putOffAt);

export interface QueueOptions {
  /** Snoozed workspaces: the sidebar badge leaves their runs out, so the deck does too. */
  snoozed?: ReadonlySet<string>;
  /** Runs whose post is waiting or on its way: out of the queue until the list shows them posted. */
  hidden?: ReadonlySet<string>;
  overrides?: PutOffOverrides;
  /** Workspaces in the sidebar: the cards leave a decision whose PR has a chat there to that chat, as the list's In review does. */
  shown?: ReadonlySet<string>;
}

/** Needs a decision as the sidebar badge counts it, oldest arrival first, `hidden` left out. */
function waitingDecisions(runs: readonly Run[], { snoozed = new Set(), hidden = new Set() }: QueueOptions): Run[] {
  return (
    groupRuns(runs)
      .find((group) => group.state === "needs-decision")
      ?.runs.filter((run) => !hidden.has(run.id) && (!run.workspaceId || !snoozed.has(run.workspaceId))) ?? []
  );
}

/** The deck's queue: the waiting decisions with put-off runs at the back. */
export function decisionQueue(runs: readonly Run[], options: QueueOptions = {}): Run[] {
  return laterLast(waitingDecisions(runs, options), (run) => isPutOff(run, options.overrides));
}

/**
 * The cards: Needs a decision, oldest arrival first, without put-off runs (unless `showPutOff`, for one
 * pass after "Show put-off drafts") or runs in review in a chat. `front` (a post that failed) comes first.
 */
export function deckQueue(runs: readonly Run[], options: QueueOptions & { showPutOff?: boolean; front?: string | null } = {}): Run[] {
  const queue = deckDecisions(runs, options).filter((run) => options.showPutOff || !isPutOff(run, options.overrides));
  const first = queue.find((run) => run.id === options.front);
  return first ? [first, ...queue.filter((run) => run !== first)] : queue;
}

/** The card on screen, kept by run id with its place in the deck when it was set. */
export interface DeckCursor {
  id: string | null;
  index: number;
}

/**
 * Where the card on screen sits in the cards: `cursor`'s run while the deck still deals it, else the
 * card now at its place (the last one when the deck got shorter), so posting or putting off a card
 * brings up the one after it. -1 for an empty deck.
 */
export function deckPosition(queue: readonly Pick<Run, "id">[], cursor: DeckCursor): number {
  if (!queue.length) return -1;
  const found = queue.findIndex((run) => run.id === cursor.id);
  return found >= 0 ? found : Math.min(cursor.index, queue.length - 1);
}

/** Back (-1) or Next (1) from the card on screen; null at either end, where the arrow is off. */
export function stepCursor(queue: readonly Pick<Run, "id">[], cursor: DeckCursor, step: 1 | -1): DeckCursor | null {
  const index = deckPosition(queue, cursor) + step;
  const run = queue[index];
  return index >= 0 && run ? { id: run.id, index } : null;
}

/** A decision whose PR has a chat in the sidebar: the list shows it under In review and the cards skip it. */
const inReview = (run: Run, runs: readonly Run[], shown: ReadonlySet<string> | undefined) => shown !== undefined && chatFor(run, runs, shown) !== null;

/** Needs a decision as the cards deal it: the decision queue without runs in review in a chat. */
const deckDecisions = (runs: readonly Run[], options: QueueOptions) => decisionQueue(runs, options).filter((run) => !inReview(run, runs, options.shown));

/** Put-off runs in Needs a decision, the ones the cards leave out. */
export const putOffCount = (runs: readonly Run[], options: QueueOptions = {}) => deckDecisions(runs, options).filter((run) => isPutOff(run, options.overrides)).length;

/** Decisions the cards leave to a chat in the sidebar. */
export const inReviewCount = (runs: readonly Run[], options: QueueOptions = {}) => decisionQueue(runs, options).filter((run) => inReview(run, runs, options.shown)).length;

export type SplitTab = "decide" | "progress" | "other";

/** The split view's queue tabs: To decide (as the badge counts it), In progress (running, queued), Other (the rest, skipped aside). */
export function splitTabs(runs: readonly Run[], options: QueueOptions = {}): Record<SplitTab, Run[]> {
  const groups = groupRuns(runs);
  const of = (states: readonly Run["state"][]) => groups.filter((group) => states.includes(group.state)).flatMap((group) => group.runs);
  return {
    // Later is the cards' skip: the split view keeps a put-off row in its place, oldest first.
    decide: waitingDecisions(runs, options),
    progress: of(["running", "queued"]),
    other: of(["manual", "no-checkout", "failed", "stale", "done"]),
  };
}

/** "1 in review · 2 running · 1 queued · 3 put off" under an empty deck; empty when nothing moves. */
export function caughtUpLine(runs: readonly Run[], putOff: number, inReview = 0): string {
  const groups = groupRuns(runs);
  const count = (state: Run["state"]) => groups.find((group) => group.state === state)?.runs.length ?? 0;
  return [
    [inReview, "in review"],
    [count("running"), "running"],
    [count("queued"), "queued"],
    [putOff, "put off"],
  ]
    .filter(([n]) => n)
    .map(([n, word]) => `${n} ${word}`)
    .join(" · ");
}

/** "request-changes" → "request changes", as buttons and toasts say it. */
export const verdictWords = (verdict: Verdict) => (verdict === "request-changes" ? "request changes" : verdict);

/** The PR's head moved past the run's draft: GitHub posting would land on an old commit, so the card opens the review. */
export const newCommits = (run: Pick<Run, "version">, pr: Pick<Pr, "headSha"> | undefined) => Boolean(pr && pr.headSha !== run.version);

/**
 * What the card's big button (and swipe right) does. It always posts the drafted verdict, except on a
 * draft the PR moved past or one still being revised, and a run without a draft, which open the review.
 */
export type MainAction = { kind: "post"; verdict: Verdict; label: string } | { kind: "open"; label: string; why: string | null } | { kind: "none"; why: string };

export function mainAction(input: { verdict: Verdict | null; stale: boolean; revising: boolean }): MainAction {
  if (input.revising) return { kind: "none", why: "The reviewer is revising this draft" };
  if (input.stale) return { kind: "open", label: "Open review", why: "New commits since this draft" };
  if (!input.verdict) return { kind: "open", label: "Open review", why: null };
  return { kind: "post", verdict: input.verdict, label: `Post ${verdictWords(input.verdict)}` };
}

/**
 * What the review screen shows for a run with no draft: the reviewer still at work, or why there's none,
 * with Rerun (a run the plugin lost track of when it restarted saves no draft, and nothing else retries it).
 */
export type Draftless = { kind: "drafting"; title: string } | { kind: "missing"; text: string };

export function draftless(run: Pick<Run, "state" | "reason">): Draftless {
  if (run.state === "queued") return { kind: "drafting", title: "Waiting for a free slot" };
  if (run.state === "running") return { kind: "drafting", title: "The reviewer is drafting this review" };
  return { kind: "missing", text: `No review draft for this run${run.reason ? ` (${run.reason})` : ""}. Rerun to draft it.` };
}

/** The toast while a post waits: "Posting approve on #212". */
export const postingText = (verdict: Verdict, number: number) => `Posting ${verdictWords(verdict)} on #${number}`;

/** Why P can't post a draft the PR moved past. */
export const staleText = (number: number) => `#${number} has new commits since this draft. Move the comments or re-draft first.`;

export interface CheckItem {
  severity: Severity;
  /** `path:line`, or the path for a comment on the whole file. */
  where: string;
  text: string;
  commentId: string;
}

export interface Brief {
  /** The reviewer's deciding reason: the first sentence of its reasoning. */
  reason: string;
  /** The summary's first paragraph, headings left out. */
  excerpt: string;
  /** What to check: blockers first, then other comments, dropped and held-back ones left out. */
  check: CheckItem[];
}

const flat = (text: string) =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** The first paragraph of markdown that isn't a heading, a rule or a table. */
function firstParagraph(markdown: string): string {
  for (const block of markdown.split(/\n\s*\n/)) {
    const lines = block.split("\n").filter((line) => !/^\s*(#{1,6}\s|[-*_]{3,}\s*$|\|)/.test(line));
    const text = flat(lines.map((line) => line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "")).join(" "));
    if (text) return text;
  }
  return "";
}

const ORDER: readonly Severity[] = [...SEVERITIES, null];

export function cardBrief(draft: Pick<ReviewDraft, "reasoning" | "summary" | "comments">): Brief {
  const reasoning = firstParagraph(draft.reasoning);
  const sentence = /^(.+?[.!?])(\s|$)/.exec(reasoning)?.[1] ?? reasoning;
  const live = draft.comments.filter((comment) => comment.status !== "dropped" && !(comment.raised !== null && !comment.reply));
  const check = [...live]
    .sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity))
    .map((comment) => ({
      severity: comment.severity,
      where: comment.line === null ? comment.path : `${comment.path}:${comment.line}`,
      text: clip(flat(comment.body.split("\n").find((line) => line.trim()) ?? ""), 160),
      commentId: comment.id,
    }));
  return { reason: clip(sentence, 200), excerpt: clip(firstParagraph(draft.summary), 400), check };
}

/** The ⋯ menu's verdict items: the verdicts the draft doesn't post as, with a hint when one goes against the blockers. None on your own PR. */
export function otherVerdicts(draft: ReviewDraft, own: boolean): { verdict: Verdict; label: string; hint: string | null }[] {
  if (own) return [];
  const current = effectiveVerdict(draft, own);
  return VerdictSchema.options
    .filter((verdict) => verdict !== current)
    .map((verdict) => ({ verdict, label: `Post as ${verdictWords(verdict)}`, hint: verdict === "approve" ? verdictMismatch({ ...draft, verdictOverride: verdict }) : null }));
}

// ---------- Posting after a delay ----------

export interface Timers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: Timers = { set: (run, ms) => setTimeout(run, ms), clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>) };

/**
 * Posts that wait `delayMs` before they go, so Undo can still take them back. A run stays in `hidden()`
 * from the moment it is scheduled until a list shows it settled (`settle`), so the card doesn't come back
 * while GitHub answers or when a list fetched before the post lands after it. A failed post shows it again
 * at once. Undo works only while it waits.
 */
export class DelayedPosts {
  private readonly waiting = new Map<string, unknown>();
  private readonly sending = new Set<string>();
  /** Posted, but no list has shown the run settled yet. */
  private readonly posted = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private ids: ReadonlySet<string> = new Set();

  constructor(
    private readonly delayMs = POST_DELAY_MS,
    private readonly timers: Timers = realTimers,
  ) {}

  /** False when the run already has a post waiting or on its way. */
  schedule(runId: string, send: () => Promise<void>, failed: (error: unknown) => void): boolean {
    if (this.waiting.has(runId) || this.sending.has(runId)) return false;
    const handle = this.timers.set(() => {
      this.waiting.delete(runId);
      this.sending.add(runId);
      this.changed();
      void send()
        .then(() => void this.posted.add(runId), failed)
        .finally(() => {
          this.sending.delete(runId);
          this.changed();
        });
    }, this.delayMs);
    this.waiting.set(runId, handle);
    this.changed();
    return true;
  }

  /** Takes back a post that hasn't gone yet; false once it has. */
  undo(runId: string): boolean {
    const handle = this.waiting.get(runId);
    if (handle === undefined) return false;
    this.timers.clear(handle);
    this.waiting.delete(runId);
    this.changed();
    return true;
  }

  /** Shows posted runs again once the list no longer has them waiting on a decision (settled, or gone). */
  settle(needsDecision: (runId: string) => boolean): void {
    const settled = [...this.posted].filter((runId) => !needsDecision(runId));
    if (!settled.length) return;
    for (const runId of settled) this.posted.delete(runId);
    this.changed();
  }

  isWaiting(runId: string): boolean {
    return this.waiting.has(runId);
  }

  /** Runs with a post waiting or on its way; the same set until it changes. */
  hidden(): ReadonlySet<string> {
    return this.ids;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    this.ids = new Set([...this.waiting.keys(), ...this.sending, ...this.posted]);
    for (const listener of this.listeners) listener();
  }
}

// ---------- Swipes ----------

/** How far a card has to travel, as a share of its width, for a release to count as a swipe. */
export const SWIPE_SHARE = 0.3;
/** A quick flick counts as a swipe even when short (px/ms). */
export const FLICK_VELOCITY = 0.5;

/** The swipe a released drag makes, if any: far enough or fast enough, and right only when the card can post. */
export function releasedSwipe(dx: number, vx: number, width: number, canSwipeRight: boolean): "left" | "right" | undefined {
  const far = Math.abs(dx) > width * SWIPE_SHARE;
  const flick = Math.abs(vx) > FLICK_VELOCITY && Math.abs(dx) > 24;
  if (!far && !flick) return undefined;
  if (dx < 0) return "left";
  return canSwipeRight ? "right" : undefined;
}

// ---------- The split view's queue column ----------

export const DEFAULT_QUEUE_WIDTH = 340;
export const MIN_QUEUE_WIDTH = 260;
const MAX_QUEUE_WIDTH = 640;
/** The review always keeps at least this much of the window. */
const MIN_DETAIL_WIDTH = 480;

/** `width` kept between the column's bounds; a narrow window shrinks the upper bound, never below the lower one. */
export function clampQueueWidth(width: number, screenWidth: number): number {
  const max = Math.max(MIN_QUEUE_WIDTH, Math.min(MAX_QUEUE_WIDTH, screenWidth - MIN_DETAIL_WIDTH));
  return Math.round(Math.min(max, Math.max(MIN_QUEUE_WIDTH, width)));
}

/** An RPC failure as a toast says it: the host's "Request failed: … requestType=… code=…" wrapper dropped. */
export function failureText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/^Request failed:\s*/, "").replace(/\s+requestType=\S+(\s+code=\S+)?\s*$/, "").trim();
}
