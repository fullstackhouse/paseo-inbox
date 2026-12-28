import { BUILT_IN_REVIEW, CANCELED, checkoutOf, ConfigSchema, DISMISSED, isUnconfigured, runnable, START_FAILED, draftsReviews, followsPushes, isMine, explainedReason, unexplained, type PrOutcome, latestRound, latestRuns, launchFor, moveRun, noCheckoutReason, plan, renderPrompt, profileFor, reopen, reopenable, requeue, runId, setRun, startable, superseded, type Config, type InboxView, type Launch, type Pr, type Run, type State } from "../shared/inbox";
import type { AgentProfile } from "../shared/profile";
import { askedAgain, RetryLater, type ReviewRequest } from "../shared/rereview";
import type { Verdict } from "../shared/review";

/** At most this many "asked again?" timeline reads per poll. */
const REOPEN_CHECKS = 10;
/** At most this many "why did it leave?" PR reads per poll; older runs catch up over later polls. */
const EXPLAIN_CHECKS = 10;
/** At most this many taken-over reviews moved to a new head per poll. */
const FOLLOW_CHECKS = 10;
/** At most this many superseded workspaces archived per poll; a backlog clears over later polls. */
const ARCHIVE_CHECKS = 10;

/**
 * Who started a turn, as FSH hosts stamp it since fullstackhouse/paseo#271. Mirrors the host's
 * `AgentTurnOrigin`; absent on other hosts and on turns a provider started itself.
 */
export type TurnOrigin = { kind: "human" } | { kind: "agent"; agentId?: string } | { kind: "plugin"; pluginId: string } | { kind: "system" };
const SETTLED: ReadonlySet<Run["state"]> = new Set(["done", "stale", "failed"]);

export interface StartRequest {
  run: Run;
  pr: Pr;
  cwd: string;
  /** Model, mode and the rest, from the rule's or the inbox's profile when one is set. */
  launch: Launch;
  prompt: string;
  /** Untrusted runs only read: no commands, no edits, no GitHub or git credentials. */
  trusted: boolean;
}

export interface InboxDeps {
  loadConfig: () => Config | null;
  search: (query: string) => Promise<Pr[]>;
  start: (request: StartRequest) => Promise<{ agentId: string; workspaceId?: string | null }>;
  /** The host's agent profiles as they are now. Read only when a run follows one. */
  profiles?: () => Promise<readonly AgentProfile[]>;
  load: () => State;
  save: (state: State) => void;
  /** The clone of a repo among the host's Paseo projects, for a run the human starts on a repo `checkouts` doesn't name. */
  projectClone?: (repo: string) => Promise<string | null>;
  /** Whether the PR's author is on the trust list; untrusted when absent. */
  trust?: (pr: Pr, config: Config) => Promise<{ trusted: boolean; because: string }>;
  /** Archives an inbox agent's workspace (and its worktree) once the human is done with it. */
  archive?: (workspaceId: string) => Promise<void>;
  /** A workspace's state bucket (`running`, `needs_input`, …), or null once it is gone. */
  workspaceStatus?: (workspaceId: string) => Promise<string | null>;
  /** Whether a workspace shows in the sidebar (not background). Runs from before `takenOver` existed only have this. */
  workspaceShown?: (workspaceId: string) => Promise<boolean>;
  /** The PR's review requests (GitHub timeline), for reopening a settled run when the human is asked again. */
  requests?: (pr: Pr) => Promise<ReviewRequest[]>;
  /** The signed-in GitHub login. */
  me?: () => Promise<string>;
  /** Where a PR stands on GitHub, so a run whose PR left its source says merged, closed or reviewed. */
  outcome?: (pr: Pr, since?: string) => Promise<PrOutcome>;
  /** A run's review draft: whether it was posted, and the verdict it posts as. */
  draftOf?: (runId: string) => { posted: boolean; verdict: Verdict } | null;
  /** Whether a run has a review draft on disk; cheaper than `draftOf`, asked on every list. */
  hasDraft?: (runId: string) => boolean;
  /**
   * Carries a taken-over run's draft to the PR's new head and tells its agent (`followsPushes`). Throws when
   * it can't move it (no draft, say); the run then goes stale and a fresh reviewer takes the new head.
   */
  follow?: (run: Run) => Promise<void>;
  /** Moves a run's (background) workspace into the sidebar, once the human works in it. */
  reveal?: (workspaceId: string) => Promise<void>;
  /** False until the plugin has a Paseo session to create agents with; queued runs wait. */
  ready?: () => boolean;
  now?: () => string;
}

/** The inbox loop: poll sources, plan runs, start what fits, and track agents to their outcome. */
export class Inbox {
  private state: State;
  private lastPollAt: string | null = null;
  private errors: string[] = [];
  private idle: InboxView["idle"];
  private polling: Promise<void> | null = null;
  /** The signed-in login for `view().me`, looked up on the first poll that gets it. */
  private login: string | null = null;
  /** Per settled run: the PR's `updatedAt` when it was last checked for a new request. A request bumps it. */
  private readonly checked = new Map<string, string>();
  /** Runs `explainLeft` already looked up in this process, so a failing read isn't retried every poll. */
  private readonly explained = new Set<string>();
  private readonly now: () => string;

  constructor(private readonly deps: InboxDeps) {
    this.state = deps.load();
    this.now = deps.now ?? (() => new Date().toISOString());
    // Agents that were running when the plugin stopped can't be tracked from here; let the human decide.
    for (const run of this.state.runs.filter((candidate) => candidate.state === "running")) {
      this.commit(setRun(this.state, run.id, { state: "needs-decision", reason: "plugin restarted while it ran" }, this.now()));
    }
  }

  view(): InboxView {
    return { items: this.state.items, runs: this.state.runs, lastPollAt: this.lastPollAt, errors: this.errors, ...(this.idle ? { idle: this.idle } : {}), reviewRules: this.reviewRules(), drafts: this.settledDrafts(), postable: this.postable(), ...(this.login ? { me: this.login } : {}) };
  }

  /**
   * Runs waiting on the human with a draft, and the verdict it posts as. Posting settles the run and a
   * push marks it stale, so both drop out; `postDraft` still refuses a posted or stale draft.
   */
  private postable(): Record<string, Verdict> {
    const draftOf = this.deps.draftOf;
    if (!draftOf) return {};
    const postable: Record<string, Verdict> = {};
    for (const run of this.state.runs) {
      if (run.state !== "needs-decision") continue;
      const draft = draftOf(run.id);
      const pr = this.state.items[run.itemKey]?.pr;
      if (draft) postable[run.id] = pr && this.ownPr(pr) ? "comment" : draft.verdict;
    }
    return postable;
  }

  /** Settled runs whose reason no longer says "review …" (dismissed, stale, done) but whose draft is still saved. */
  private settledDrafts(): string[] {
    const hasDraft = this.deps.hasDraft;
    if (!hasDraft) return [];
    return this.state.runs.filter((run) => SETTLED.has(run.state) && !run.reason?.startsWith("review ") && hasDraft(run.id)).map((run) => run.id);
  }

  /** An invalid config already shows in `errors`; it just means no row opens the review screen early. */
  private reviewRules(): string[] {
    try {
      const names = this.deps.loadConfig()?.rules.filter(draftsReviews).map((rule) => rule.name) ?? [];
      // Listed only once used: the client reads an empty list as "nothing configured".
      const builtIn = !names.includes(BUILT_IN_REVIEW.name) && this.state.runs.some((run) => run.rule === BUILT_IN_REVIEW.name);
      return builtIn ? [...names, BUILT_IN_REVIEW.name] : names;
    } catch {
      return [];
    }
  }

  isInboxAgent(agentId: string): boolean {
    return this.state.runs.some((run) => run.agentId === agentId);
  }

  /** One poll; concurrent callers share it. */
  poll(): Promise<void> {
    this.polling ??= this.pollOnce().finally(() => {
      this.polling = null;
    });
    return this.polling;
  }

  private async pollOnce(): Promise<void> {
    const errors: string[] = [];
    if (!this.login && this.deps.me) this.login = await this.deps.me().catch(() => null);
    let config: Config | null;
    this.idle = undefined;
    try {
      config = this.deps.loadConfig();
    } catch (error) {
      this.errors = [`inbox.json is invalid: ${message(error)}`];
      return;
    }
    if (config && !config.enabled) {
      this.idle = "paused";
      this.errors = [];
      return;
    }
    if (!config || isUnconfigured(config)) {
      this.idle = "unconfigured";
      // Reviews the human started still need polls: a rate-limited one retries, one held for a clone starts.
      if (!this.state.runs.length) {
        this.errors = [];
        return;
      }
      config ??= ConfigSchema.parse({});
    }
    const results: Record<string, Pr[]> = {};
    await Promise.all(
      Object.entries(config.sources).map(async ([name, source]) => {
        try {
          results[name] = await this.deps.search(source.github);
        } catch (error) {
          errors.push(`${name}: ${message(error)}`);
        }
      }),
    );
    this.commit(plan({ config, results, state: this.state, now: this.now(), ...(this.login ? { me: this.login } : {}) }));
    await this.reopenAsked(config, results);
    await this.followPushes(config);
    await this.explainLeft();
    this.lastPollAt = this.now();
    this.errors = errors;
    await this.dispatch(config);
    await this.archiveSuperseded();
  }

  /**
   * Taken-over reviews whose PR moved on (`plan` left them for this): each moves to the new head in its own
   * chat. One waits while its agent works or asks, so a message never lands mid-turn. A failed move hands
   * the head to a fresh reviewer, as for any other run.
   */
  private async followPushes(config: Config): Promise<void> {
    const due = [...latestRuns(this.state.runs).values()].filter((run) => followsPushes(run) && this.state.items[run.itemKey] && this.state.items[run.itemKey]!.pr.headSha !== run.version);
    // Followed by later polls, once there is a Paseo session to tell the agent with.
    if (this.deps.follow && this.deps.ready && !this.deps.ready()) return;
    for (const run of due.slice(0, FOLLOW_CHECKS)) {
      const status = this.deps.follow && run.workspaceId ? await this.deps.workspaceStatus?.(run.workspaceId).catch(() => null) : null;
      if (status === "running" || status === "needs_input") continue;
      try {
        if (!this.deps.follow) throw new Error("this host can't move reviews");
        await this.deps.follow(run);
      } catch (error) {
        // A reviewer at the new head is still starting: the next poll tries again.
        if (error instanceof RetryLater) continue;
        const head = this.state.items[run.itemKey]!.pr.headSha;
        if (this.deps.follow) console.error(`inbox: couldn't move ${run.id} to ${head}; a fresh reviewer takes it`, message(error));
        this.commit(setRun(this.state, run.id, { state: "stale", reason: `new push ${head.slice(0, 7)}` }, this.now()));
        this.commit(requeue(this.state, runnable(config), run.itemKey, run.rule, this.now(), { source: run.source }));
      }
    }
  }

  /**
   * SPEC-048 open question 2: a settled run (posted, dismissed, handed off) reopens when GitHub's timeline
   * shows the human was asked to review again after it settled. Only PRs that changed since the last
   * check cost a call, and a failed read changes nothing.
   */
  private async reopenAsked(config: Config, results: Record<string, Pr[]>): Promise<void> {
    if (!this.deps.requests || !this.deps.me) return;
    const due = reopenable(this.state, config, results).filter(({ run, pr }) => this.checked.get(run.id) !== pr.updatedAt || !pr.updatedAt);
    if (!due.length) return;
    const me = await this.deps.me().catch(() => "");
    if (!me) return;
    for (const { run, pr } of due.slice(0, REOPEN_CHECKS)) {
      // Spent before the call, so an outage doesn't turn into a retry on every poll.
      this.checked.set(run.id, pr.updatedAt);
      try {
        const ask = askedAgain(await this.deps.requests(pr), me, run.updatedAt);
        const current = this.run(run.id);
        if (!ask || current?.state !== "done" || current.updatedAt !== run.updatedAt) continue;
        console.log(`inbox: ${run.itemKey} reopened, review requested again by @${ask.by} at ${ask.at}`);
        this.commit(reopen(this.state, config, current, ask, this.deps.draftOf?.(run.id) ?? null, this.now()));
      } catch (error) {
        console.error("inbox: review-request check failed", run.itemKey, message(error));
      }
    }
  }

  /**
   * A PR leaving a source says only that it left: look up whether it was merged, closed or reviewed
   * on GitHub, so the done row can say which. Keeps `updatedAt`: `reopenAsked` measures from it.
   */
  private async explainLeft(): Promise<void> {
    if (!this.deps.outcome) return;
    const due = this.state.runs.filter((run) => unexplained(run) && !this.explained.has(run.id)).slice(0, EXPLAIN_CHECKS);
    for (const run of due) {
      this.explained.add(run.id);
      const pr = this.state.items[run.itemKey]?.pr;
      if (!pr) continue;
      try {
        const outcome = await this.deps.outcome(pr, run.createdAt);
        const current = this.run(run.id);
        if (!current || !unexplained(current)) continue;
        const reason = explainedReason(current.source, outcome);
        this.commit({ ...this.state, runs: this.state.runs.map((candidate) => (candidate.id === run.id ? { ...candidate, reason } : candidate)) });
      } catch (error) {
        console.error("inbox: PR outcome check failed", run.itemKey, message(error));
      }
    }
  }

  private async dispatch(configured: Config): Promise<void> {
    const config = runnable(configured);
    if (this.deps.ready && !this.deps.ready()) return;
    // Re-pick after each start: a run that fails to start frees its slot for the next queued one.
    const tried = new Set<string>();
    for (let run = startable(this.state, config.maxConcurrent).find((candidate) => !tried.has(candidate.id)); run; run = startable(this.state, config.maxConcurrent).find((candidate) => !tried.has(candidate.id))) {
      tried.add(run.id);
      // Another dispatch may have taken it while this one awaited.
      if (this.state.runs.find((candidate) => candidate.id === run.id)?.state !== "queued") continue;
      if (this.state.runs.filter((candidate) => candidate.state === "running").length >= config.maxConcurrent) break;
      const pr = this.state.items[run.itemKey]?.pr;
      const rule = config.rules.find((candidate) => candidate.name === run.rule);
      const cwd = pr && (checkoutOf(config, pr.repo) ?? run.clone);
      if (!pr || !rule || !cwd) {
        // The clone can go between queueing and dispatch; it waits for one again, like a fresh run.
        const patch: Partial<Run> = !rule ? { state: "failed", reason: "rule removed from inbox.json" } : !pr ? { state: "failed", reason: "PR no longer in the inbox" } : { state: "no-checkout", reason: noCheckoutReason(pr.repo) };
        this.commit(setRun(this.state, run.id, patch, this.now()));
        continue;
      }
      this.commit(setRun(this.state, run.id, { state: "running", reason: undefined }, this.now()));
      try {
        const trust = this.deps.trust ? await this.deps.trust(pr, config) : { trusted: false, because: "no trust check" };
        const profiles = profileFor(rule, config) ? ((await this.deps.profiles?.()) ?? []) : [];
        const started = await this.deps.start({ run, pr, cwd, launch: launchFor(rule, config, profiles), prompt: renderPrompt(rule, pr, this.login ?? undefined), trusted: trust.trusted });
        this.commit(setRun(this.state, run.id, { agentId: started.agentId, workspaceId: started.workspaceId ?? undefined, trusted: trust.trusted, reason: trust.trusted ? undefined : `read-only run: ${trust.because}` }, this.now()));
      } catch (error) {
        // A rate limit passes on its own: keep the run queued for the next poll instead of failing it.
        const limited = /rate limit/i.test(message(error));
        const patch: Partial<Run> = limited
          ? { state: "queued", reason: "GitHub rate limit; retrying on the next poll" }
          : { state: "failed", reason: `${START_FAILED}${message(error)}` };
        this.commit(setRun(this.state, run.id, patch, this.now()));
        if (limited) break;
      }
    }
  }

  /** The agent's first turn ended: completed means a result waits for the human. */
  turnEnded(agentId: string, outcome: { kind: "completed" } | { kind: "failed"; error: { message: string } } | { kind: "canceled"; reason: string }): void {
    const run = this.state.runs.find((candidate) => candidate.agentId === agentId && candidate.state === "running");
    if (!run) return;
    const patch: Partial<Run> =
      outcome.kind === "completed"
        ? { state: "needs-decision" }
        : { state: "failed", reason: outcome.kind === "failed" ? outcome.error.message : `${CANCELED}${outcome.reason}` };
    this.commit(setRun(this.state, run.id, patch, this.now()));
    void this.afterChange();
  }

  /**
   * A turn the human started after the run's own (a message, an ask's Send): they took over, so its
   * workspace leaves the background and shows in the sidebar. Turns anyone else starts don't count:
   * a background subagent's hand-back, another agent's message, a plugin's nudge. "Ask about this"
   * arrives here with plugin origin; its RPC handler calls `takeOver` itself.
   */
  turnStarted(agentId: string, origin?: TurnOrigin): void {
    if (origin?.kind !== "human") return;
    const run = this.runForAgent(agentId);
    if (!run || run.state === "running") return;
    this.takeOver(run.id);
  }

  /**
   * The human took the run over: it remembers that, and its workspace leaves the background. "Ask
   * about this" calls it before sending, because the plugin sends that question, so its turn's
   * origin is this plugin, not the human who pressed the button.
   */
  takeOver(runId: string): void {
    const run = this.run(runId);
    if (!run?.workspaceId) return;
    const { workspaceId } = run;
    if (!run.takenOver) this.commit(patchRun(this.state, run.id, { takenOver: true }));
    void this.deps.reveal?.(workspaceId).catch((error) => console.error("reveal failed", workspaceId, error));
  }

  /**
   * Archives the workspaces of runs a newer run replaced (`superseded`), unless an agent there still
   * works or waits on a prompt, or the workspace shows in the sidebar: what the human can see, they
   * archive themselves. A workspace already gone counts as archived.
   */
  private async archiveSuperseded(): Promise<void> {
    if (!this.deps.archive || !this.deps.workspaceStatus) return;
    for (const run of superseded(this.state.runs).slice(0, ARCHIVE_CHECKS)) {
      const workspaceId = run.workspaceId!;
      const status = await this.deps.workspaceStatus(workspaceId).catch(() => undefined);
      if (status === undefined || status === "running" || status === "needs_input") continue;
      if (status !== null && (await this.deps.workspaceShown?.(workspaceId).catch(() => true))) continue;
      if (status !== null) {
        const archived = await this.deps.archive(workspaceId).then(() => true, (error) => (console.error("archive failed", workspaceId, error), false));
        if (!archived) continue;
      }
      // Every run in that workspace: a re-review round may share it.
      for (const other of this.state.runs.filter((candidate) => candidate.workspaceId === workspaceId)) {
        this.commit(patchRun(this.state, other.id, { workspaceArchived: true }));
      }
    }
  }

  agentGone(agentId: string): void {
    const run = this.state.runs.find((candidate) => candidate.agentId === agentId && candidate.state === "running");
    if (!run) return;
    this.commit(setRun(this.state, run.id, { state: "failed", reason: "agent closed before it finished" }, this.now()));
    void this.afterChange();
  }

  async runNow(itemKey: string, rule: string): Promise<void> {
    const config = runnable(this.deps.loadConfig());
    const repo = this.state.items[itemKey]?.pr.repo;
    const clone = repo ? await this.cloneFor(repo, config) : undefined;
    // A review already posted at this head can't be replaced: drafting again starts another round.
    const head = this.state.items[itemKey]?.pr.headSha;
    const round = head ? latestRound(this.state, itemKey, rule, head) : 1;
    const posted = head ? this.deps.draftOf?.(runId(itemKey, rule, head, round))?.posted : false;
    this.commit(requeue(this.state, config, itemKey, rule, this.now(), { clone, ...(posted ? { round: round + 1 } : {}) }));
    await this.dispatch(config);
  }

  /** A draft was carried to `version` without an AI run; returns the run that holds it now. */
  moved(fromId: string, version: string): string {
    const { state, id } = moveRun(this.state, fromId, version, this.now());
    this.commit(state);
    return id;
  }

  /**
   * The worktree of a run a move replaced was made for that run alone. A reviewer still drafting is
   * stopped by archiving it (Move refused already when the human has that workspace open); an idle one
   * is archived like any replaced chat (`archiveIdle`). Skipped when the moved run lives there too. Not
   * awaited: removing a worktree is slow and Move shouldn't wait on it. A failed archive leaves the agent
   * running, but its tool calls are refused: it is no longer the run's reviewer.
   */
  retireReplaced(replaced: Run, movedId: string): void {
    const { workspaceId } = replaced;
    if (!workspaceId || this.run(movedId)?.workspaceId === workspaceId) return;
    const archive = replaced.state === "running" ? this.deps.archive?.(workspaceId) : this.archiveIdle(workspaceId);
    void archive?.catch((error) => console.error("archive failed", workspaceId, error));
  }

  /** Done with it: the run is not re-decided by later polls, and its background workspaces are archived. */
  async skip(itemKey: string, rule: string): Promise<void> {
    // The run the list shows: a move gives the old and moved runs the same `updatedAt`, and the moved one counts.
    const latest = latestRuns(this.state.runs).get(`${itemKey}|${rule}`);
    if (!latest) throw new Error(`No run for ${itemKey} / ${rule}`);
    if (latest.state === "running") throw new Error("It's running; stop the agent first");
    this.commit(setRun(this.state, latest.id, { state: "done", reason: DISMISSED }, this.now()));
    // Every run of this item and rule had its own worktree, as did the runs replaced under the same id;
    // none is needed any more, unless a running run works there. Archived in the background: removing
    // worktrees is slow and the Dismiss button shouldn't wait on it.
    const inUse = new Set(this.state.runs.filter((run) => run.state === "running").map((run) => run.workspaceId));
    const dismissed = this.state.runs.filter((run) => run.itemKey === itemKey && run.rule === rule && run.state !== "running");
    // A replaced chat can also be an older run's workspace (after a move): it still needs the check.
    const earlier = new Set(dismissed.flatMap((run) => run.earlierChats ?? []).map((chat) => chat.workspaceId).filter((id) => id !== latest.workspaceId));
    const own = new Set(dismissed.flatMap((run) => (run.workspaceId && !inUse.has(run.workspaceId) && !earlier.has(run.workspaceId) ? [run.workspaceId] : [])));
    for (const workspaceId of own) void this.archiveBackground(workspaceId).catch((error) => console.error("archive failed", workspaceId, error));
    for (const workspaceId of earlier) void this.archiveIdle(workspaceId).catch((error) => console.error("archive failed", workspaceId, error));
  }

  /** Archives a workspace still in the background. One in the sidebar is the human's: they archive it themselves. */
  private async archiveBackground(workspaceId: string): Promise<void> {
    if (await this.shown(workspaceId)) return;
    await this.deps.archive?.(workspaceId);
  }

  /** Whether a workspace is in the sidebar: taken over, or not background. Counts as shown when that can't be read. */
  async shown(workspaceId: string): Promise<boolean> {
    if (this.state.runs.some((run) => run.workspaceId === workspaceId && run.takenOver)) return true;
    return (await this.deps.workspaceShown?.(workspaceId).catch(() => true)) ?? false;
  }

  /**
   * Archives a replaced run's background workspace, unless an agent there works or waits on a permission prompt:
   * no run tracks that chat any more, the human may be using it, and archiving would stop it and can
   * drop its uncommitted work. Kept too when its status can't be read.
   */
  private async archiveIdle(workspaceId: string): Promise<void> {
    const status = await this.deps.workspaceStatus?.(workspaceId);
    if (!status || status === "running" || status === "needs_input") return;
    if (await this.shown(workspaceId)) return;
    // Checked last: a run may have started there while the status was read.
    if (this.state.runs.some((run) => run.state === "running" && run.workspaceId === workspaceId)) return;
    await this.deps.archive?.(workspaceId);
  }

  /**
   * After a post, when the human asked for it: archives that run's own workspace. Not while an agent
   * there works or waits on a permission prompt, since archiving would stop it. Returns why it kept
   * the workspace, or null once the archive has started. Like Dismiss, it doesn't wait for the
   * archive: removing a worktree is slow, and the review is already on GitHub.
   */
  async archiveRun(runId: string): Promise<string | null> {
    const workspaceId = this.run(runId)?.workspaceId;
    if (!workspaceId || !this.deps.archive) return "this review has no workspace to archive";
    const status = await this.deps.workspaceStatus?.(workspaceId);
    if (status === null) return null;
    if (status === "running" || status === "needs_input") return "an agent there is still working";
    void this.deps.archive(workspaceId).catch((error) => console.error("archive failed", workspaceId, error));
    return null;
  }

  /** The run an inbox agent belongs to: its latest one. */
  runForAgent(agentId: string): Run | null {
    return [...this.state.runs].reverse().find((run) => run.agentId === agentId) ?? null;
  }

  /**
   * The newest run that knows `agentId`, and whether it was replaced there (a Rerun at the same head,
   * or a moved review). The newest decides: after a move, the agent's older run still names it.
   */
  assignment(agentId: string): { run: Run; replaced: boolean } | null {
    const run = [...this.state.runs].reverse().find((candidate) => candidate.agentId === agentId || candidate.earlierChats?.some((chat) => chat.agentId === agentId));
    return run ? { run, replaced: run.agentId !== agentId } : null;
  }

  run(id: string): Run | null {
    return this.state.runs.find((run) => run.id === id) ?? null;
  }

  item(key: string) {
    return this.state.items[key] ?? null;
  }

  /** The signed-in user wrote this PR (false while the login isn't known yet). */
  ownPr(pr: Pr): boolean {
    return isMine(pr, this.login ?? undefined);
  }

  /** Undo Dismiss: the run is back to needs-decision with `reason`, without announcing it again. */
  restore(runId: string, reason: string): void {
    const run = this.run(runId);
    if (!run || run.state !== "done" || run.reason !== DISMISSED) throw new Error("Only a dismissed run can be restored");
    this.commit(setRun(this.state, runId, { state: "needs-decision", reason }, this.now()));
  }

  /**
   * Later on a card (or its Undo): the run leaves the deck on every device and goes to the back of Needs
   * a decision. Bookkeeping, so `updatedAt` stays; Undo of a run that has since moved on is a no-op.
   */
  putOff(runId: string, putOff: boolean): void {
    const run = this.run(runId);
    if (!run) throw new Error("This review is no longer in the inbox");
    if (!putOff) {
      if (run.putOffAt) this.commit(patchRun(this.state, runId, { putOffAt: undefined }));
      return;
    }
    if (run.state !== "needs-decision") throw new Error("Only a review waiting on your decision can be put off");
    this.commit(patchRun(this.state, runId, { putOffAt: this.now() }));
  }

  /** A review draft was saved: the human has something to decide on, even if the agent is still finishing. */
  markDrafted(runId: string, reason: string): void {
    this.commit(setRun(this.state, runId, { state: "needs-decision", reason }, this.now()));
    void this.afterChange();
  }

  markHandedOff(runId: string, to: string, url: string): void {
    this.commit(setRun(this.state, runId, { state: "done", reason: `handed off to @${to}: ${url}` }, this.now()));
  }

  /** Where a run the human starts finds a repo `checkouts` doesn't name; a failed lookup holds the run as no-checkout. */
  private async cloneFor(repo: string, config: Config): Promise<string | null> {
    if (checkoutOf(config, repo)) return null;
    return (await this.deps.projectClone?.(repo).catch((error) => (console.error("project lookup failed", repo, message(error)), null))) ?? null;
  }

  /** A PR pasted by URL, or Start review: tracked under the "manual" source and queued now with the manual rule, or the built-in review without one. */
  async addManual(pr: Pr): Promise<Run> {
    const config = runnable(this.deps.loadConfig());
    const rule = config.rules.find((candidate) => candidate.name === config.manualRule) ?? config.rules[0]!;
    const clone = await this.cloneFor(pr.repo, config);
    const now = this.now();
    const prior = this.state.items[pr.key];
    this.commit({ ...this.state, items: { ...this.state.items, [pr.key]: { pr, sources: [...new Set([...(prior?.sources ?? []), "manual"])], lastSeenAt: now } } });
    this.commit(requeue(this.state, config, pr.key, rule.name, now, { clone }));
    const id = this.state.runs.find((run) => run.itemKey === pr.key && run.rule === rule.name && run.version === pr.headSha)!.id;
    // Under "manual", so a poll of the rule's own source never closes it for being absent there.
    this.commit(setRun(this.state, id, { source: "manual" }, now));
    await this.dispatch(config);
    return this.run(id)!;
  }

  markPosted(runId: string, url: string): void {
    this.commit(setRun(this.state, runId, { state: "done", reason: `review posted: ${url}` }, this.now()));
  }

  /** A slot freed up: start whatever is queued. */
  private async afterChange(): Promise<void> {
    const config = safe(() => runnable(this.deps.loadConfig()));
    if (config) await this.dispatch(config);
  }

  private commit(next: State): void {
    this.state = next;
    this.deps.save(next);
  }
}

/** Bookkeeping that isn't news about the run, so `updatedAt` (which orders runs) stays. */
const patchRun = (state: State, id: string, patch: Pick<Run, "takenOver" | "workspaceArchived" | "putOffAt">): State => ({
  ...state,
  runs: state.runs.map((run) => (run.id === id ? { ...run, ...patch } : run)),
});

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const safe = <T>(read: () => T): T | null => {
  try {
    return read();
  } catch {
    return null;
  }
};
