import { agoText } from "./ago";
import { untag } from "./hosts";
import { chatFor, DISMISSED, doneStatus, drafted, failureStatus, groupRuns, laterLast, latestRuns, listedRuns, parsePrRef, runningDetail, type InboxView, type Pr, type Run, type RunState, type Whose } from "./inbox";
import { prRefLabel } from "./pane";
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

/** Matches of a manual rule: nothing happens until you press Run now, so To decide holds them. Oldest arrival first. */
export const waitingForRunNow = (runs: readonly Run[]): Run[] => groupRuns(runs).find((group) => group.state === "manual")?.runs ?? [];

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

export type QueueTab = "decide" | "progress" | "history" | "dismissed";

/** The queue's tabs in the order they show. */
export const QUEUE_TABS: readonly { id: QueueTab; label: string }[] = [
  { id: "decide", label: "To decide" },
  { id: "progress", label: "In progress" },
  { id: "history", label: "History" },
  { id: "dismissed", label: "Dismissed" },
];

const HISTORY_STATES: readonly RunState[] = ["no-checkout", "failed", "stale", "done"];
const isDismissed = (run: Run) => run.state === "done" && run.reason === DISMISSED;
/** When a settled run last moved: how it ended, or what it waits for since. */
const newestFirst = (a: Run, b: Run) => b.updatedAt.localeCompare(a.updatedAt);

/**
 * The queue's tabs (split view and phone): To decide (the decisions the badge counts, then runs waiting for Run now, each
 * oldest first), In progress (running, queued), History (no clone, failed, stale, settled) and Dismissed, both newest first.
 * Skipped runs (no rule matched) stay out, except while `searching`, when they count as History.
 */
export function queueTabs(runs: readonly Run[], options: QueueOptions & { searching?: boolean } = {}): Record<QueueTab, Run[]> {
  const latest = [...latestRuns(runs).values()];
  const history = options.searching ? [...HISTORY_STATES, "skipped"] : HISTORY_STATES;
  return {
    // Later is the cards' skip: the queue keeps a put-off row in its place, oldest first.
    // A search finds a decision in a snoozed workspace: it is in no other tab. A post on its way stays out.
    decide: [...waitingDecisions(runs, options.searching ? { ...options, snoozed: undefined } : options), ...waitingForRunNow(runs)],
    progress: groupRuns(runs)
      .filter((group) => group.state === "running" || group.state === "queued")
      .flatMap((group) => group.runs),
    history: latest.filter((run) => history.includes(run.state) && !isDismissed(run)).sort(newestFirst),
    dismissed: latest.filter(isDismissed).sort(newestFirst),
  };
}

/** The tab a run shows on (skipped runs only while searching, under History). */
export function tabOf(run: Run): QueueTab {
  if (run.state === "needs-decision" || run.state === "manual") return "decide";
  if (run.state === "running" || run.state === "queued") return "progress";
  return isDismissed(run) ? "dismissed" : "history";
}

/**
 * A PR's newest run, of `rule` when given: where the queue goes after Run now, Rerun or Review, since the
 * run they start can replace the old one under a new id (a new head, another round) or wait in History.
 */
export function followRun(runs: readonly Run[], itemKey: string, rule?: string): Run | undefined {
  return runs.filter((run) => run.itemKey === itemKey && (rule === undefined || run.rule === rule)).sort(newestFirst)[0];
}

/**
 * Where the queue goes to show a followed run: its tab, and a search for its PR (`owner/repo#N`) when the
 * filter, the project category or the search you typed hides it there, since a search ignores the first two.
 */
export function followTarget(run: Run, tabs: Record<QueueTab, readonly Run[]>): { tab: QueueTab; query: string | null } {
  const tab = tabOf(run);
  return { tab, query: tabs[tab].some((row) => row.id === run.id) ? null : untag(run.itemKey).id };
}

/** What the queue does once the list shows a run Run now, Rerun or Review started. */
export type FollowStep = { kind: "stay" } | { kind: "progress" } | { kind: "go"; run: Run; tab: QueueTab; query: string | null };

/**
 * `followed.at` counts your own moves (a row, a tab, the search, the filter) when you pressed the button, and
 * `moves` counts them now: a move since leaves the queue where you put it. Count moves, don't compare the row
 * on screen: the refresh has already moved the started run out of its tab, so the pane shows another row.
 */
export function followStep(runs: readonly Run[], followed: { itemKey: string; rule?: string; at: number }, moves: number, tabs: Record<QueueTab, readonly Run[]>): FollowStep {
  if (followed.at !== moves) return { kind: "stay" };
  const run = followRun(runs, followed.itemKey, followed.rule);
  return run ? { kind: "go", run, ...followTarget(run, tabs) } : { kind: "progress" };
}

/**
 * The filter menu's numbers: To decide plus In progress as the tabs would show them under each filter, in
 * the project category (`inCategory`), so a filter's number matches its tabs.
 */
export function whoseTabCounts(view: Pick<InboxView, "runs" | "items" | "me">, inCategory: (pr: Pr | undefined) => boolean, options: QueueOptions = {}): Record<Whose, number> {
  const count = (whose: Whose) => {
    const tabs = queueTabs(listedRuns(whose, view, "", inCategory), options);
    return tabs.decide.length + tabs.progress.length;
  };
  return { all: count("all"), review: count("review"), mine: count("mine") };
}

/** A To decide row's verdict: the postable one with the draft's confidence, else the drafted verdict alone. Null elsewhere. */
export function rowVerdict(run: Run, postable: Verdict | undefined): { verdict: Verdict; confidence: number | null } | null {
  if (run.state !== "needs-decision") return null;
  const draft = drafted(run);
  const verdict = postable ?? VerdictSchema.safeParse(draft?.verdict).data;
  return verdict ? { verdict, confidence: draft?.confidence ?? null } : null;
}

/** Rows a tab renders at first; "Show more" adds this many again. */
export const ROWS_PAGE = 100;

/** How many of a tab's `total` rows render: `limit`, stretched to reach the selected row (`selected`, -1 for none). */
export const renderedRows = (total: number, limit: number, selected: number) => Math.min(total, Math.max(limit, selected + 1));

/** The tab the caught-up card's Open list opens: To decide while put-off or in-review drafts or runs to start (`toStart`) wait there, else History. */
export const caughtUpTab = (putOff: number, inReview: number, toStart: number): QueueTab => (putOff || inReview || toStart ? "decide" : "history");

/**
 * The tabs the queue shows: To decide always, another one while it has runs or you are on it. History and
 * Dismissed carry no count (four counted tabs don't fit the default queue width) except during a search,
 * when every tab counts its matches.
 */
export function shownTabs(tabs: Record<QueueTab, readonly Run[]>, current: QueueTab, searching: boolean): { id: QueueTab; label: string; count: number | null }[] {
  return QUEUE_TABS.filter((tab) => tab.id === "decide" || tab.id === current || tabs[tab.id].length > 0).map((tab) => ({
    ...tab,
    count: searching || tab.id === "decide" || tab.id === "progress" ? tabs[tab.id].length : null,
  }));
}

/** The tab a search opens: the first with a match. */
export const firstMatchTab = (tabs: Record<QueueTab, readonly Run[]>): QueueTab => QUEUE_TABS.find((tab) => tabs[tab.id].length > 0)?.id ?? "decide";

/** The filter's names, as its menu and button say them. */
export const WHOSE_LABELS: Record<Whose, string> = { all: "Everyone", review: "To review", mine: "Mine" };

export type QueueNotice = { kind: "plain" | "search" | "filter" | "setup"; text: string } | { kind: "link"; text: string; ref: string };

/**
 * What an empty tab says: nothing set up yet, a pasted PR link with no run (Review queues one), a search
 * with no match anywhere, a filter that hides every decision (`hiddenByFilter`: Everyone has some), or
 * plainly nothing. `matches` counts the search's hits across every tab; `posting`, its hits whose post waits or is on its way.
 */
export function queueNotice(input: { tab: QueueTab; rows: number; query: string; matches: number; posting?: number; whose: Whose; hiddenByFilter: boolean; unconfigured: boolean; paused?: boolean }): QueueNotice | null {
  if (input.rows) return null;
  const query = input.query.trim();
  if (input.paused && !query) return { kind: "setup", text: "Inbox is paused. Turn it on in Settings." };
  if (input.unconfigured && !query) return { kind: "setup", text: "Inbox has nothing to watch yet. Add a GitHub search in Settings." };
  if (query && !input.matches) {
    const ref = parsePrRef(query);
    // A post waiting out its Undo is in no tab: Review would queue a second review of the same PR.
    if (input.posting) return { kind: "search", text: ref ? `Posting your review of ${prRefLabel(ref)}…` : "Posting the matching review…" };
    return ref ? { kind: "link", text: `No review of ${prRefLabel(ref)} yet.`, ref: query } : { kind: "search", text: `No run matches “${query}”.` };
  }
  if (input.tab !== "decide") return { kind: "plain", text: "Nothing here" };
  if (!query && input.whose !== "all" && input.hiddenByFilter) return { kind: "filter", text: `Nothing to decide for ${WHOSE_LABELS[input.whose]}.` };
  return { kind: "plain", text: "Nothing to decide" };
}

/** A draft bulk Post left behind: the PR moved past it (`stale`, not sent), or the post failed with `error`. */
export type BulkFailure = { label: string; stale?: boolean; error?: string };

/** The note after a bulk post that left drafts behind ("Posted 8 of 9. casteo #3898 has new commits: open it to post."); null when all went. */
export function bulkPostNote(total: number, failures: readonly BulkFailure[]): string | null {
  if (!failures.length) return null;
  const why = (failure: BulkFailure) => (failure.stale ? `${failure.label} has new commits: open it to post.` : `${failure.label} didn't post: ${failure.error ?? "unknown error"}.`);
  return [`Posted ${total - failures.length} of ${total}.`, ...failures.map(why)].join(" ");
}

export type PillTone = "success" | "danger" | "warning" | "muted";

/** The pill of a run the queue shows without a verdict: how it ended, why it waits, or that it runs. Null for a decision. */
export function runPill(run: Run, reviewRules: readonly string[] = []): { label: string; tone: PillTone; spinning?: true } | null {
  const ended = doneStatus(run) ?? failureStatus(run);
  if (ended) return { label: ended.label, tone: ended.tone };
  if (run.state === "running") return { label: reviewRules.includes(run.rule) ? "drafting" : "running", tone: "muted", spinning: true };
  const fixed: Partial<Record<RunState, { label: string; tone: PillTone }>> = {
    queued: { label: "queued", tone: "muted" },
    "no-checkout": { label: "No clone", tone: "warning" },
    manual: { label: "Waiting for Run now", tone: "muted" },
    stale: { label: "Stale", tone: "warning" },
    skipped: { label: "Skipped", tone: "muted" },
  };
  return fixed[run.state] ?? null;
}

/**
 * The run detail's text for a run without a review, whole: a failure's reason (`danger`), where a clone is
 * missing or was found (`clone`; `cloneLookup` while the lookup runs or after it failed; `host` names another host's run), what waits for Run now, a dismissal
 * that saved no draft, what a running or queued run does.
 */
export function runDetailText(
  run: Run,
  context: { repo?: string; clone?: string | null; cloneLookup?: "pending" | { error: string }; host?: string | null; reviewRules?: string[]; now?: number },
): { text: string | null; danger: boolean } {
  const failure = failureStatus(run);
  if (failure) return { text: failure.detail, danger: failure.tone === "danger" };
  const plain = (text: string | null) => ({ text, danger: false });
  const host = context.host ?? null;
  switch (run.state) {
    case "no-checkout":
      if (context.clone) return plain(`Found a clone at ${context.clone}.`);
      if (context.cloneLookup === "pending") return plain(`Looking for a clone of ${context.repo ?? run.itemKey}…`);
      if (context.cloneLookup) return { text: `Couldn't look for a clone of ${context.repo ?? run.itemKey}: ${context.cloneLookup.error}`, danger: true };
      return plain(`No clone of ${context.repo ?? run.itemKey} on ${host ?? "this machine"}. Add one under Settings → Inbox → Repos on this machine${host ? " there" : ""}.`);
    case "manual":
      return plain(`The rule “${run.rule}” waits for you to start it.`);
    case "running":
      return plain(runningDetail(run, { reviewRules: context.reviewRules }));
    case "queued":
      return plain(`Waiting for a free agent slot${host ? ` on ${host}` : ""}.`);
    case "done":
      if (isDismissed(run)) return plain(`Dismissed ${agoText(run.updatedAt, context.now)}. No draft was saved.`);
      return plain(doneStatus(run)?.detail ?? null);
    default:
      return plain(run.reason ?? null);
  }
}

/** "1 in review · 1 waiting for Run now · 2 running · 1 queued · 3 put off" under an empty deck; empty when nothing moves. */
export function caughtUpLine(runs: readonly Run[], putOff: number, inReview = 0): string {
  const groups = groupRuns(runs);
  const count = (state: Run["state"]) => groups.find((group) => group.state === state)?.runs.length ?? 0;
  return [
    [inReview, "in review"],
    [count("manual"), "waiting for Run now"],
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
