import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { findProfile, profileExtras, type AgentProfile } from "./profile";
import { REVIEW_TOOL, VerdictSchema, type Verdict } from "./review";
import { untag } from "./hosts";
import { MergeStateSchema } from "./upstream";

// ---------- Config (~/.paseo/inbox.json) ----------

export const RuleSchema = z.object({
  name: z.string().min(1),
  source: z.string().min(1),
  prompt: z.string().min(1),
  rerun: z.enum(["on-push", "once", "manual"]).default("on-push"),
  /** Globs over changed files; at least one file must match. */
  paths: z.array(z.string()).optional(),
  /** Every listed label must be on the PR. */
  labels: z.array(z.string()).optional(),
  draft: z.boolean().optional(),
  when: z
    .object({
      checks: z.enum(["passing", "failing", "pending", "none"]).optional(),
      /**
       * Whose review the PR asks for: `me` when you are requested by name, `team` when some team is
       * requested and you aren't by name. Team membership isn't checked: on a `review-requested:@me`
       * source that team is one you're on. Search returns both kinds, and can't tell them apart.
       */
      requested: z.enum(["me", "team"]).optional(),
    })
    .optional(),
  /** `claude/opus`, `codex/gpt-5.5`… Defaults to the config's `provider`. */
  provider: z.lazy(() => ProviderSchema).optional(),
  /** The provider's mode id. Defaults to the profile's mode, then the config's `mode`. */
  mode: z.string().optional(),
  /** An agent profile's name or id, instead of `provider`. Defaults to the config's `profile`. */
  profile: z.string().min(1).optional(),
}).refine((rule) => !(rule.profile && rule.provider), { message: "set profile or provider, not both", path: ["profile"] });
export type Rule = z.infer<typeof RuleSchema>;

/** A rule whose prompt asks for a review: its runs open the review screen while they're still drafting. */
export const draftsReviews = (rule: Rule) => /review/i.test(rule.prompt) || rule.prompt.includes(REVIEW_TOOL);

/** Paseo needs `provider/model`; `paseo provider models <provider>` lists the model ids. */
const ProviderSchema = z.string().regex(/^[\w-]+\/\S+$/, 'use "provider/model", e.g. "claude/opus" (see `paseo provider models claude`)');

/** Where a review opens from its chat: a tab in the main view (a sheet on phones), or the workspace's Explorer sidebar. */
export const ReviewLocationSchema = z.enum(["main", "explorer"]);
export type ReviewLocation = z.infer<typeof ReviewLocationSchema>;

export const ConfigSchema = z.object({
  pollSeconds: z.number().int().min(60).default(300),
  maxConcurrent: z.number().int().min(1).default(2),
  provider: ProviderSchema.default("claude/opus"),
  /**
   * Inbox agents run unattended, so they need a mode that doesn't stop on permission prompts.
   * `auto` is Claude's; set Codex's own id.
   */
  mode: z.string().default("auto"),
  /**
   * An agent profile's name or id. Wins over `provider`, and is read again at every start, so
   * editing the profile changes the next run. A rule's own `provider` or `profile` wins over it.
   */
  profile: z.string().min(1).optional(),
  checkouts: z.record(z.string(), z.string()).default({}),
  sources: z.record(z.string(), z.object({ github: z.string().min(1) })).default({}),
  rules: z.array(RuleSchema).default([]),
  /** Polling and new runs stop while false; drafts already made stay readable and postable. */
  enabled: z.boolean().default(true),
  /**
   * Who may have their PR's commands run (Cerber's rules): `@login` (globs within the name),
   * `@org/team`, `@org/*`, `!` to deny. Denials win; no match means untrusted. Untrusted runs only read.
   */
  trust: z.array(z.string()).default([]),
  /** The rule a pasted PR URL runs; the first rule when unset. */
  manualRule: z.string().optional(),
  reviewLocation: ReviewLocationSchema.default("main"),
});
export type Config = z.infer<typeof ConfigSchema>;
/** True when nothing is configured yet (the defaults), so a legacy inbox.json may apply instead. */
export const isUnconfigured = (config: Config) => !Object.keys(config.sources).length && !config.rules.length;

/**
 * What an explicitly requested review (Start review, a pasted link) runs when no rule is configured. Kept out
 * of `plan` and `reopenable`, so it never starts a review by itself.
 */
export const BUILT_IN_REVIEW: Rule = {
  name: "built-in-review",
  source: "manual",
  rerun: "manual",
  prompt: "Review {{pr.url}} following the paseo-inbox review instructions, and save it with inbox_review_draft.",
};

/** The config that runs start with: the defaults when there is none, and the built-in review after the user's own rules. */
export function runnable(config: Config | null): Config {
  const base = config ?? ConfigSchema.parse({});
  return base.rules.some((rule) => rule.name === BUILT_IN_REVIEW.name) ? base : { ...base, rules: [...base.rules, BUILT_IN_REVIEW] };
}

/** The configured path of `repo`'s clone. */
export const checkoutOf = (config: Config, repo: string): string | undefined => Object.entries(config.checkouts).find(([name]) => name.toLowerCase() === repo.toLowerCase())?.[1];

// ---------- Items and runs ----------

export const ChecksSchema = z.enum(["passing", "failing", "pending", "none"]);
export type Checks = z.infer<typeof ChecksSchema>;

export const PrSchema = z.object({
  /** `owner/repo#123`, lower-cased owner/repo. */
  key: z.string(),
  repo: z.string(),
  number: z.number(),
  url: z.string(),
  title: z.string(),
  headSha: z.string(),
  isDraft: z.boolean(),
  labels: z.array(z.string()),
  files: z.array(z.string()),
  checks: ChecksSchema,
  author: z.string().default(""),
  additions: z.number().default(0),
  deletions: z.number().default(0),
  /** GitHub's last-activity stamp: a new review request bumps it, so it gates the "asked again" check. */
  updatedAt: z.string().default(""),
  /** Pending review requests: user logins and `org/team` slugs. */
  reviewRequests: z.object({ users: z.array(z.string()), teams: z.array(z.string()) }).default({ users: [], teams: [] }),
  /** Each reviewer's latest review, for the queue row's reviewer stack. Absent on items saved before it. */
  reviews: z.array(z.object({ author: z.string(), state: z.string(), at: z.string(), commit: z.string().optional() })).optional(),
  /** Whether it can merge, for the queue row's blockers. Absent on items saved before it. */
  mergeState: MergeStateSchema.optional(),
});
export type Pr = z.infer<typeof PrSchema>;

export const RunStateSchema = z.enum(["queued", "running", "needs-decision", "done", "failed", "skipped", "stale", "no-checkout", "manual"]);
export type RunState = z.infer<typeof RunStateSchema>;

/** An agent's chat and the workspace it is in. */
export const ChatSchema = z.object({ agentId: z.string(), workspaceId: z.string() });
export type Chat = z.infer<typeof ChatSchema>;

export const RunSchema = z.object({
  id: z.string(),
  itemKey: z.string(),
  source: z.string(),
  rule: z.string(),
  version: z.string(),
  state: RunStateSchema,
  agentId: z.string().optional(),
  workspaceId: z.string().optional(),
  /** Whether the PR's author was trusted when the run started: untrusted runs only read. */
  trusted: z.boolean().optional(),
  reason: z.string().optional(),
  /** When the run was planned; runs saved before this field have none. */
  createdAt: z.string().optional(),
  updatedAt: z.string(),
  /** Where an explicitly started run's repo is cloned, from the host's Paseo projects; used while `checkouts` doesn't name the repo. */
  clone: z.string().optional(),
  /** A second (third…) run at the same head, after the review was requested again. */
  round: z.number().int().min(2).optional(),
  /** The human started a turn in the run's chat, so its workspace is theirs: never archived for being superseded. */
  takenOver: z.boolean().optional(),
  /** Chats of the runs this one replaced under the same id (a Rerun at the same head), newest first: the human may still be in one. */
  earlierChats: z.array(ChatSchema).optional(),
  /** Its workspace was archived (or found gone) because a newer run of the same PR and rule replaced it. */
  workspaceArchived: z.boolean().optional(),
  /** Put off with Later on the cards: off the deck on every device, at the back of Needs a decision. */
  putOffAt: z.string().optional(),
});
export type Run = z.infer<typeof RunSchema>;

export const ItemSchema = z.object({ pr: PrSchema, sources: z.array(z.string()), lastSeenAt: z.string() });
export type Item = z.infer<typeof ItemSchema>;

export const StateSchema = z.object({ items: z.record(z.string(), ItemSchema), runs: z.array(RunSchema) });
export type State = z.infer<typeof StateSchema>;
export const emptyState = (): State => ({ items: {}, runs: [] });

/** Runs whose agent produced something for the human, or nothing yet. */
const OPEN_STATES: ReadonlySet<RunState> = new Set(["queued", "running", "needs-decision", "no-checkout", "manual"]);
/** States of runs that never started an agent, so a poll may change its mind about them. */
const REDECIDED: ReadonlySet<RunState> = new Set(["skipped", "no-checkout", "manual"]);
const KEEP_DAYS = 7;
/** States a run leaves when its PR leaves the source; a running agent finishes on its own. */
const LEAVES: ReadonlySet<RunState> = new Set(["queued", "needs-decision", "no-checkout", "manual", "skipped", "failed", "stale"]);
/** Reason on a run the human dismissed: later pushes don't queue that rule for that PR again. */
export const DISMISSED = "dismissed";

/** Reason on a run whose PR left `source` before the plugin looked up why; `explainLeft` replaces it. */
export const leftReason = (source: string) => `no longer in ${source}: reviewed on GitHub, merged or closed`;
const LEFT = /^no longer in (.+): reviewed on GitHub, merged or closed$/;
/** A done run whose PR left its source and nobody has looked up why yet. */
export const unexplained = (run: Run) => run.state === "done" && LEFT.test(run.reason ?? "");

/** Where a PR that left a source stands on GitHub. */
export interface PrOutcome {
  state: "open" | "merged" | "closed";
  /** The signed-in human submitted a review on it (since the run was created, when known). */
  reviewedByMe: boolean;
}

/** The reason a done run gets once `outcome` says why its PR left `source`. */
export function explainedReason(source: string, outcome: PrOutcome): string {
  if (outcome.state === "merged") return "merged on GitHub";
  if (outcome.state === "closed") return "closed on GitHub";
  if (outcome.reviewedByMe) return "reviewed on GitHub";
  return `no longer in ${source}: review request or label removed`;
}

export type DoneTone = "success" | "danger" | "muted";

/**
 * The status pill of a done run (how it ended) and what of its reason the pill doesn't already say
 * (null: nothing). Unknown reasons read "Done" with the reason as detail.
 */
export function doneStatus(run: Run): { label: string; tone: DoneTone; detail: string | null } | null {
  if (run.state !== "done") return null;
  const reason = run.reason ?? "";
  const after = (prefix: string) => reason.slice(prefix.length).replace(/^:\s*/, "").trim() || null;
  if (reason.startsWith("review posted")) return { label: "Posted", tone: "success", detail: after("review posted") };
  if (reason === DISMISSED) return { label: "Dismissed", tone: "muted", detail: null };
  if (reason.startsWith("handed off")) return { label: "Handed off", tone: "muted", detail: after("handed off to") };
  if (reason.startsWith("comments moved")) return { label: "Moved", tone: "muted", detail: after("comments moved to") };
  if (reason === "merged on GitHub") return { label: "Merged", tone: "success", detail: null };
  if (reason === "closed on GitHub") return { label: "Closed", tone: "danger", detail: null };
  if (reason === "reviewed on GitHub") return { label: "Reviewed on GitHub", tone: "success", detail: null };
  if (reason.startsWith("no longer in ")) return { label: "Left source", tone: "muted", detail: reason.slice(reason.indexOf(": ") + 2) || null };
  return { label: "Done", tone: "muted", detail: reason || null };
}

export const START_FAILED = "could not start the agent: ";

export const CANCELED = "canceled: ";

/** A failed run's pill: no agent means it never started; a canceled turn isn't a crash. The detail drops what the pill says. */
export function failureStatus(run: Run): { label: string; tone: DoneTone; detail: string | null } | null {
  if (run.state !== "failed") return null;
  const reason = run.reason ?? "";
  if (reason.startsWith(CANCELED)) return { label: "Canceled", tone: "muted", detail: reason.slice(CANCELED.length) || null };
  const detail = reason.startsWith(START_FAILED) ? reason.slice(START_FAILED.length) : reason;
  return { label: run.agentId ? "Agent failed" : "Didn't start", tone: "danger", detail: detail || null };
}

/** Why a run waits: the repo has no entry under Settings → Inbox → Repos on this machine. */
export const noCheckoutReason = (repo: string) => `no clone of ${repo} on this machine`;

export const prKey = (repo: string, number: number) => `${repo.toLowerCase()}#${number}`;
export const runId = (itemKey: string, rule: string, version: string, round = 1) => `${itemKey}|${rule}|${version}${round > 1 ? `|r${round}` : ""}`;

// ---------- Matching ----------

/** Minimal glob: `**` any path, `*` any segment chars, `?` one char. */
export function globToRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") {
        i++;
        out += "(?:.*/)?";
      } else out += ".*";
    } else if (c === "*") out += "[^/]*";
    else if (c === "?") out += "[^/]";
    else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

/** Why `rule` does not apply to `pr`, or null when it does. `me` is the signed-in GitHub login. */
export function mismatch(rule: Rule, pr: Pr, me?: string): string | null {
  if (rule.draft !== undefined && pr.isDraft !== rule.draft) return rule.draft ? "not a draft" : "is a draft";
  const labels = new Set(pr.labels.map((label) => label.toLowerCase()));
  const missing = (rule.labels ?? []).filter((label) => !labels.has(label.toLowerCase()));
  if (missing.length) return `missing label ${missing.join(", ")}`;
  if (rule.when?.checks && pr.checks !== rule.when.checks) return `checks are ${pr.checks}, not ${rule.when.checks}`;
  if (rule.when?.requested) {
    if (!me) return "your GitHub login isn't known yet";
    const byName = pr.reviewRequests.users.some((login) => login.toLowerCase() === me.toLowerCase());
    if (rule.when.requested === "me" && !byName) return "your review isn't requested by name";
    if (rule.when.requested === "team" && (byName || !pr.reviewRequests.teams.length)) return byName ? "your review is requested by name" : "no team review is requested";
  }
  if (rule.paths?.length) {
    const globs = rule.paths.map(globToRegExp);
    if (!pr.files.some((file) => globs.some((glob) => glob.test(file)))) return "no changed file matches its paths";
  }
  return null;
}

// ---------- Planning ----------

export interface PlanInput {
  config: Config;
  /** PRs each source returned this poll; a source that failed to poll is absent. */
  results: Record<string, Pr[]>;
  state: State;
  now: string;
  /** The signed-in GitHub login, for `when.requested`; rules with it don't match while unknown. */
  me?: string;
}

/**
 * The next state after a poll: items refreshed, older versions of open runs marked stale, and new
 * runs added (queued, manual, skipped, or no-checkout). Never starts anything; `startable` picks what to start.
 */
/**
 * Runs whose workspace a newer run of the same PR and rule has replaced: each push starts a new
 * run in a new worktree, so without this they pile up (one per push). Kept: the newest run's, a
 * running one's, and any the human took over. The saved draft lives in plugin data, not the workspace.
 */
export function superseded(runs: readonly Run[]): Run[] {
  const started = (run: Run) => run.createdAt ?? run.updatedAt;
  const newest = new Map<string, Run>();
  for (const run of runs) {
    if (!run.workspaceId) continue;
    const key = `${run.itemKey}\u0000${run.rule}`;
    const current = newest.get(key);
    if (!current || started(run) > started(current)) newest.set(key, run);
  }
  return runs.filter((run) => {
    if (!run.workspaceId || run.workspaceArchived || run.takenOver || run.state === "running") return false;
    const latest = newest.get(`${run.itemKey}\u0000${run.rule}`)!;
    return latest.workspaceId !== run.workspaceId && started(latest) > started(run);
  });
}

export function plan({ config, results, state, now, me }: PlanInput): State {
  const items: Record<string, Item> = { ...state.items };
  let runs = [...state.runs];
  const byId = new Map(runs.map((run) => [run.id, run]));
  const checkouts = new Map(Object.entries(config.checkouts).map(([repo, path]) => [repo.toLowerCase(), path]));

  const add = (run: Run) => {
    runs.push(run);
    byId.set(run.id, run);
  };

  for (const [source, prs] of Object.entries(results)) {
    const rules = config.rules.filter((rule) => rule.source === source);
    for (const pr of prs) {
      const prior = items[pr.key];
      items[pr.key] = { pr, sources: [...new Set([...(prior?.sources ?? []), source])], lastSeenAt: now };
      if (!rules.length) continue;

      const reasons: string[] = [];
      const rule = rules.find((candidate) => {
        const why = mismatch(candidate, pr, me);
        if (why) reasons.push(`${candidate.name}: ${why}`);
        return !why;
      });
      const ruleName = rule?.name ?? rules[0]!.name;
      const id = runId(pr.key, ruleName, pr.headSha);
      const existing = byId.get(id);
      // A run that never started is re-decided each poll: labels, checks or checkouts may have changed at the same SHA.
      if (existing && !REDECIDED.has(existing.state)) continue;
      // Another rule of this source already started on this commit: a team request you ran with Run now
      // that then names you, or a named request you reviewed while the team's stays pending. One review per head.
      if (rule && runs.some((run) => run.itemKey === pr.key && run.source === source && run.version === pr.headSha && run.rule !== ruleName && !REDECIDED.has(run.state))) continue;

      const earlier = runs.filter((run) => run.itemKey === pr.key && run.rule === ruleName && run.version !== pr.headSha);
      // A review the human took over moves to the new head in its own chat (`Inbox.followPushes`): no fresh reviewer.
      const last = earlier.at(-1);
      const followed = rule && draftsReviews(rule) && last && followsPushes(last) ? last : undefined;
      runs = runs.map((run) =>
        earlier.includes(run) && run !== followed && OPEN_STATES.has(run.state) && run.state !== "running"
          ? { ...run, state: "stale", reason: `new push ${pr.headSha.slice(0, 7)}`, updatedAt: now }
          : run,
      );

      if (followed) continue;

      const base = { id, itemKey: pr.key, source, rule: ruleName, version: pr.headSha, createdAt: now, updatedAt: now, ...keepChats(existing) };
      let next: Run | null;
      if (!rule) next = { ...base, state: "skipped", reason: reasons.join("; ") };
      else if (dismissed(earlier)) next = null;
      else if (rule.rerun === "once" && earlier.some((run) => !REDECIDED.has(run.state))) next = null;
      // A manual rule's match waits in view for Run now; "skipped" is only for PRs no rule matched.
      // Only Run now makes a manual rule's run no-checkout, so that one keeps waiting for a clone.
      else if (rule.rerun === "manual" && existing?.state !== "no-checkout") next = { ...base, state: "manual", reason: "manual rule: use Run now" };
      else if (!checkouts.has(pr.repo.toLowerCase())) next = { ...base, state: "no-checkout", reason: noCheckoutReason(pr.repo) };
      else next = { ...base, state: "queued" };

      if (!next || (existing && existing.state === next.state && existing.reason === next.reason)) continue;
      const matched = next.state !== "skipped";
      // A match replaces the "no rule matched" record this version may have under another rule's name,
      // and a run another rule of this source still holds for Run now: a team request that became a
      // request by name leaves no "Waiting for Run now" row behind.
      const replaced = (run: Run) =>
        matched && run.itemKey === pr.key && run.version === pr.headSha && (run.state === "skipped" || (run.state === "manual" && run.source === source && run.rule !== ruleName));
      runs = runs.filter((run) => run.id !== id && !replaced(run));
      add(next);
    }
  }

  // A PR that left a source that did answer (reviewed on GitHub, merged, closed, label removed) has
  // nothing left to decide there: close its waiting runs so nobody posts onto a settled PR.
  for (const [source, prs] of Object.entries(results)) {
    const present = new Set(prs.map((pr) => pr.key));
    runs = runs.map((run) =>
      run.source === source && !present.has(run.itemKey) && LEAVES.has(run.state)
        ? { ...run, state: "done", reason: leftReason(source), updatedAt: now }
        : run,
    );
  }

  // A run held for a checkout starts once its repo has one, even when its source didn't return it this poll (a pasted PR's never does).
  runs = runs.map((run) => {
    const repo = items[run.itemKey]?.pr.repo.toLowerCase();
    return run.state === "no-checkout" && repo && checkouts.has(repo) ? { ...run, state: "queued", reason: undefined, updatedAt: now } : run;
  });

  // Forget items no source has returned for KEEP_DAYS, with their runs.
  const cutoff = Date.parse(now) - KEEP_DAYS * 86_400_000;
  for (const [key, item] of Object.entries(items)) if (Date.parse(item.lastSeenAt) < cutoff) delete items[key];
  runs = runs.filter((run) => items[run.itemKey]);
  return { items, runs };
}

/**
 * A drafted review the human took over follows new pushes in its own chat instead of handing the PR to
 * a fresh reviewer, so their questions and the comments they asked for stay in one place.
 */
export const followsPushes = (run: Run) => Boolean(run.takenOver && run.agentId && run.state === "needs-decision");

/** The latest run that got anywhere was dismissed: a push doesn't bring it back, only being asked again does. */
function dismissed(runs: readonly Run[]): boolean {
  const latest = runs.filter((run) => !REDECIDED.has(run.state)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  return latest?.state === "done" && latest.reason === DISMISSED;
}

/** Queued runs to start now, oldest first, within `maxConcurrent`. */
export function startable(state: State, maxConcurrent: number): Run[] {
  const running = state.runs.filter((run) => run.state === "running").length;
  const room = Math.max(0, maxConcurrent - running);
  return state.runs
    .filter((run) => run.state === "queued")
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
    .slice(0, room);
}

export function setRun(state: State, id: string, patch: Partial<Run>, now: string): State {
  return { ...state, runs: state.runs.map((run) => (run.id === id ? { ...run, ...patch, updatedAt: now } : run)) };
}

/** A run's chats, newest first: its own, then those of the runs it replaced. */
const chatsOf = (run: Run): Chat[] => [...(run.agentId && run.workspaceId ? [{ agentId: run.agentId, workspaceId: run.workspaceId }] : []), ...(run.earlierChats ?? [])];

/** What a run replacing `run` under the same id keeps, so its chats can still be found. */
function keepChats(run: Run | undefined): Pick<Run, "earlierChats"> {
  const chats = run ? chatsOf(run) : [];
  return chats.length ? { earlierChats: chats } : {};
}

/** The newest round of (item, rule) at `version`: 1 when there's no run yet. */
export function latestRound(state: State, itemKey: string, rule: string, version: string): number {
  return Math.max(1, ...state.runs.filter((run) => run.itemKey === itemKey && run.rule === rule && run.version === version).map((run) => run.round ?? 1));
}

/**
 * Back to queued, at the item's current version (Run now / Rerun), in the latest round there. Pass
 * `round` to start another round instead, when the latest one's review was already posted. A repo
 * with no clone on this machine waits as no-checkout: dispatch would fail it.
 */
export function requeue(state: State, config: Config, itemKey: string, rule: string, now: string, options: { round?: number; reason?: string; source?: string; clone?: string | null } = {}): State {
  const item = state.items[itemKey];
  if (!item) throw new Error(`Unknown item ${itemKey}`);
  if (!config.rules.some((candidate) => candidate.name === rule)) throw new Error(`Unknown rule ${rule}`);
  const round = options.round ?? latestRound(state, itemKey, rule, item.pr.headSha);
  const id = runId(itemKey, rule, item.pr.headSha, round);
  const current = state.runs.find((run) => run.id === id);
  if (current?.state === "running") throw new Error("Already running");
  const source = options.source ?? current?.source ?? config.rules.find((candidate) => candidate.name === rule)!.source;
  // null: just looked up and not found, so a path saved earlier is gone too.
  const clone = options.clone === undefined ? latestRuns(state.runs).get(`${itemKey}|${rule}`)?.clone : options.clone;
  const checkout = checkoutOf(config, item.pr.repo) ?? clone;
  const reason = checkout ? options.reason : noCheckoutReason(item.pr.repo);
  const queued: Run = { id, itemKey, source, rule, version: item.pr.headSha, state: checkout ? "queued" : "no-checkout", createdAt: now, updatedAt: now, ...(clone ? { clone } : {}), ...(round > 1 ? { round } : {}), ...(reason ? { reason } : {}), ...keepChats(current) };
  return { ...state, runs: [...state.runs.filter((run) => run.id !== id), queued] };
}

// ---------- Asked again (SPEC-048 open question 2) ----------

/** The latest run of each (item, rule), whatever its round or version. */
export function latestRuns(runs: readonly Run[]): Map<string, Run> {
  const latest = new Map<string, Run>();
  for (const run of runs) {
    const key = `${run.itemKey}|${run.rule}`;
    const seen = latest.get(key);
    if (!seen || seen.updatedAt <= run.updatedAt) latest.set(key, run);
  }
  return latest;
}

/**
 * Settled runs a new review request could reopen: the latest run of its (item, rule) is done (posted,
 * dismissed, handed off, or settled on GitHub) and the PR is back in that rule's source. Manual rules
 * only run when the human says so.
 */
export function reopenable(state: State, config: Config, results: Record<string, Pr[]>): { run: Run; pr: Pr }[] {
  const out: { run: Run; pr: Pr }[] = [];
  const latest = latestRuns(state.runs);
  for (const rule of config.rules) {
    if (rule.rerun === "manual") continue;
    for (const pr of results[rule.source] ?? []) {
      const run = latest.get(`${pr.key}|${rule.name}`);
      if (run?.state === "done") out.push({ run, pr });
    }
  }
  return out;
}

/**
 * Reopens a settled run because the human was asked to review again. An unposted draft at the head
 * comes back as it was (no AI run); otherwise a fresh run is queued at the head, in a new round when
 * this head already had one. Earlier dismissals stop counting: later pushes run as usual.
 */
/** Ends the reason of a reopened run whose unposted draft is back; `reviewPill` keys on it. */
export const DRAFT_BACK = ": your draft is back";

export function reopen(state: State, config: Config, run: Run, ask: { at: string; by: string }, draft: { posted: boolean } | null, now: string): State {
  const item = state.items[run.itemKey];
  if (!item) return state;
  const why = `review requested again${ask.by ? ` by @${ask.by}` : ""}`;
  const head = item.pr.headSha;
  // Asked again is news: a draft put off earlier comes back onto the cards.
  if (run.version === head && draft && !draft.posted) return setRun(state, run.id, { state: "needs-decision", reason: `${why}${DRAFT_BACK}`, putOffAt: undefined }, now);
  const atHead = state.runs.some((candidate) => candidate.itemKey === run.itemKey && candidate.rule === run.rule && candidate.version === head);
  const round = atHead ? latestRound(state, run.itemKey, run.rule, head) + 1 : 1;
  return requeue(state, config, run.itemKey, run.rule, now, { round, reason: why, source: run.source });
}

/**
 * A draft carried to a new head: the old run is done, and a run at the new head takes over its agent
 * and waits for the human. The item's head moves too, so the next poll finds the new run.
 */
export function moveRun(state: State, fromId: string, version: string, now: string): { state: State; id: string } {
  const from = state.runs.find((run) => run.id === fromId);
  if (!from) throw new Error(`Unknown run ${fromId}`);
  const id = runId(from.itemKey, from.rule, version);
  const moved: Run = { ...from, id, version, state: "needs-decision", reason: `review moved to ${version.slice(0, 7)} from ${from.version.slice(0, 7)}`, updatedAt: now };
  delete moved.round;
  // Moving the comments is the human working on it, so it is back on the cards.
  delete moved.putOffAt;
  // A run already at the new head is replaced; its chat may be the one the human has open.
  const replaced = state.runs.find((run) => run.id === id);
  if (replaced) moved.earlierChats = [...(from.earlierChats ?? []), ...chatsOf(replaced)];
  const runs = state.runs.filter((run) => run.id !== id).map((run) => (run.id === fromId ? { ...run, state: "done" as const, reason: `comments moved to ${version.slice(0, 7)}`, updatedAt: now } : run));
  const item = state.items[from.itemKey];
  const items = item ? { ...state.items, [from.itemKey]: { ...item, pr: { ...item.pr, headSha: version } } } : state.items;
  return { state: { items, runs: [...runs, moved] }, id };
}

// ---------- Prompt ----------

/** A GitHub App or bot account, not a person: `name[bot]`, `app/name`, or Copilot's coding agent. */
export const isBotLogin = (login: string) => /\[bot\]$|^app\/|^copilot$/i.test(login);

/** Someone other than the signed-in human and not a bot wrote the PR: a teammate or contributor. */
export const byAnotherPerson = (pr: Pr, me: string | undefined) => Boolean(me && pr.author && !isMine(pr, me) && !isBotLogin(pr.author));

export function preamble(pr: Pr, me?: string): string {
  return [
    `You were started by paseo-inbox for ${pr.url} at ${pr.headSha}.`,
    "Do not post to this PR until the human tells you to (a Send click on your ask counts): no reviews, comments, labels, pushes to its branch or merges.",
    "If you were asked for a review, save it with inbox_review_draft; the human posts it with Post. Create no ask for the draft: the Inbox and the chat's Review pill already put it in front of the human, so end with a short summary in chat.",
    "Otherwise end by creating one ask with your result and a Send action for each write to this PR you propose.",
    ...(byAnotherPerson(pr, me)
      ? [
          `@${pr.author} wrote this PR and owns what is left on it: QA and its evidence, fixes, and follow-up work.`,
          `Put each of those in the draft for @${pr.author}: what is wrong or missing, not how to solve it. The human only reviews: never ask them to run or sign off QA, and don't start that work or offer it as an ask yourself.`,
        ]
      : []),
  ].join(" ");
}

/** `me` is the signed-in GitHub login: a PR another person wrote gets the author-owns-it lines. */
export function renderPrompt(rule: Rule, pr: Pr, me?: string): string {
  const values: Record<string, string> = {
    "pr.url": pr.url,
    "pr.number": String(pr.number),
    "pr.repo": pr.repo,
    "pr.title": pr.title,
    "pr.headSha": pr.headSha,
  };
  const body = rule.prompt.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, name: string) => values[name] ?? match);
  return `${preamble(pr, me)}\n\n${body}`;
}

/** The model, mode and other launch settings one run starts with. */
export interface Launch extends ReturnType<typeof profileExtras> {
  /** `provider/model` */
  provider: string;
  mode: string;
}

/** The profile a rule's runs follow, or undefined when they use `provider`. */
export const profileFor = (rule: Rule, config: Config) => rule.profile ?? (rule.provider ? undefined : config.profile);

/** What a run starts with now. Throws when its profile is missing: a run never falls back to another model by itself. */
export function launchFor(rule: Rule, config: Config, profiles: readonly AgentProfile[]): Launch {
  const reference = profileFor(rule, config);
  if (!reference) return { provider: rule.provider ?? config.provider, mode: rule.mode ?? config.mode };
  const profile = findProfile(profiles, reference);
  return { ...profileExtras(profile), provider: `${profile.provider}/${profile.model}`, mode: rule.mode ?? (profile.modeId || config.mode) };
}

/**
 * The agent config for a launch. An untrusted run asks before every tool and the inbox answers
 * (reads yes, everything else no); Claude's "default" mode is the one that asks. A profile's
 * provider options could loosen that (allowed tools, extra settings), so those runs don't get them.
 */
export function agentConfig({ mode, options, ...launch }: Launch, trusted: boolean) {
  if (trusted) return { ...launch, ...(options ? { options } : {}), modeId: mode };
  if (!launch.provider.startsWith("claude")) throw new Error("Untrusted runs need a Claude provider (they rely on its asking mode); trust the author or switch the model");
  return { ...launch, modeId: "default" };
}

// ---------- RPCs ----------

const RunKeySchema = z.object({ itemKey: z.string(), rule: z.string() });

export const InboxViewSchema = z.object({
  items: z.record(z.string(), ItemSchema),
  runs: z.array(RunSchema),
  lastPollAt: z.string().nullable(),
  errors: z.array(z.string()),
  /** Why this host's inbox doesn't poll: no config yet, or paused in settings. Not an error: another host may run the inbox. */
  idle: z.enum(["unconfigured", "paused"]).optional(),
  /** Rules that draft reviews (`draftsReviews`), so a running row can open the review screen before its draft exists. */
  reviewRules: z.array(z.string()).optional(),
  /** Settled runs (dismissed, stale, done) that still have a saved review draft, so they reopen it. */
  drafts: z.array(z.string()).optional(),
  /** Runs waiting on the human with a draft, and the verdict it posts as. */
  postable: z.record(z.string(), VerdictSchema).optional(),
  /** The signed-in GitHub login, once known: the list marks the PRs it authored and filters by them. */
  me: z.string().optional(),
  /** The `reviewLocation` setting, so the client opens reviews where the human chose. */
  reviewLocation: ReviewLocationSchema.optional(),
});
export type InboxView = z.infer<typeof InboxViewSchema>;

export const listInbox = defineRpc({ name: "inbox.list", input: z.object({}), output: InboxViewSchema });
export const runNow = defineRpc({ name: "inbox.run_now", input: RunKeySchema, output: z.object({ ok: z.literal(true) }) });
export const skipRun = defineRpc({ name: "inbox.skip", input: RunKeySchema, output: z.object({ ok: z.literal(true) }) });
/** Undo a dismissal: a dismissed run with an unposted draft goes back to needs-decision. */
export const restoreRun = defineRpc({ name: "inbox.restore", input: z.object({ runId: z.string() }), output: z.object({ ok: z.literal(true) }) });
/** Queue a review for any PR by URL (or owner/repo#123), with the manual rule. */
export const addPr = defineRpc({ name: "inbox.add_pr", input: z.object({ ref: z.string().min(1) }), output: z.object({ itemKey: z.string(), runId: z.string() }) });
/** A local clone of `repo` the inbox found on disk (origin points at it), or null. */
export const findCheckout = defineRpc({ name: "inbox.checkout_find", input: z.object({ repo: z.string() }), output: z.object({ path: z.string().nullable() }) });
/**
 * The repos each of `repos` was forked from (its parent, and the network's root when that differs), lower-cased.
 * The category filter files an upstream's PRs under the fork's category. A repo that is no fork, or that GitHub
 * couldn't tell about, is absent.
 */
/** A GitHub `owner/repo` name, safe to put in a `gh api repos/…` path: owners have no dots, and no repo is `.` or `..`. */
export const GITHUB_REPO = /^[\w-]+\/(?!\.\.?$)[\w.-]+$/;
export const forkUpstreams = defineRpc({
  name: "inbox.fork_upstreams",
  input: z.object({ repos: z.array(z.string().regex(GITHUB_REPO)).max(500) }),
  // `failed`: repos whose lookup failed this time (gh offline, rate-limited, signed out); the client asks again later.
  output: z.object({ upstreams: z.record(z.string(), z.array(z.string())), failed: z.array(z.string()).optional() }),
});
/** Adds `repo → path` to the legacy inbox.json. With settings in use, the client saves settings itself (servers can't write them). */
export const addCheckout = defineRpc({ name: "inbox.checkout_add", input: z.object({ repo: z.string(), path: z.string() }), output: z.object({ ok: z.literal(true) }) });
export const pollNow = defineRpc({ name: "inbox.poll_now", input: z.object({}), output: InboxViewSchema });
/** Later on a card (`putOff: true`) or its Undo (`false`). Only a run waiting on a decision can be put off. */
export const putOffRun = defineRpc({ name: "inbox.put_off", input: z.object({ runId: z.string(), putOff: z.boolean() }), output: z.object({ ok: z.literal(true) }) });

// ---------- View helpers ----------

/** Whether `me` authored the PR; false while the login or the author is unknown. */
export const isMine = (pr: Pr | undefined, me: string | undefined) => Boolean(me && pr?.author && pr.author.toLowerCase() === me.toLowerCase());

/** The Inbox filter chips: every PR, PRs by other people, or PRs you authored. */
export type Whose = "all" | "review" | "mine";
export const SETTLED_STATES: ReadonlySet<RunState> = new Set(["done", "skipped", "stale"]);

/** The runs a filter chip keeps. */
export function runsFor(whose: Whose, view: Pick<InboxView, "runs" | "items" | "me">): Run[] {
  if (whose === "all") return [...view.runs];
  return view.runs.filter((run) => isMine(view.items[run.itemKey]?.pr, view.me) === (whose === "mine"));
}

/**
 * The runs the list shows, out of `view` before any category narrows it. A search ignores the chip and the project
 * category (`inCategory`), as it ignores the settled fold: a pasted link must find its PR whatever filter is on, or
 * the list offers to queue a review that already exists. Before the login is known, the chips don't show, so
 * neither does their filter.
 */
export function listedRuns(whose: Whose, view: Pick<InboxView, "runs" | "items" | "me">, query: string, inCategory: (pr: Pr | undefined) => boolean = () => true): Run[] {
  if (query.trim()) return [...view.runs];
  return (view.me ? runsFor(whose, view) : view.runs).filter((run) => inCategory(view.items[run.itemKey]?.pr));
}

export const STATE_ORDER: RunState[] = ["needs-decision", "running", "queued", "manual", "no-checkout", "failed", "stale", "done", "skipped"];

/** Oldest first by when the run arrived (runs saved before `createdAt` existed fall back to `updatedAt`), so revising a draft doesn't send it to the back. */
export const byArrival = (a: Run, b: Run) => (a.createdAt ?? a.updatedAt).localeCompare(b.createdAt ?? b.updatedAt);

/** Arrival order, with runs put off (Later on the cards) at the back in the order they were put off. */
export function laterLast(runs: readonly Run[], putOff: (run: Run) => boolean = (run) => Boolean(run.putOffAt)): Run[] {
  // One put off on this device that the server doesn't show yet is the latest.
  const at = (run: Run) => run.putOffAt ?? "\uffff";
  const later = runs.filter(putOff).sort((a, b) => at(a).localeCompare(at(b)));
  return [...runs.filter((run) => !putOff(run)).sort(byArrival), ...later];
}

/**
 * Latest run per (item, rule), grouped by state in display order, in arrival order in each group so the list works FIFO.
 * Later is the cards' skip, so the lists keep a put-off decision in its place; only the deck sends it to the back.
 */
export function groupRuns(runs: readonly Run[]): { state: RunState; runs: Run[] }[] {
  const latest = latestRuns(runs);
  return STATE_ORDER.map((state) => ({ state, runs: [...latest.values()].filter((run) => run.state === state).sort(byArrival) })).filter((group) => group.runs.length);
}

/**
 * The chat about this run's PR that is in the sidebar (`shown` holds the visible workspaces), else
 * null. The run's own come first (a Rerun keeps those of the run it replaced), then the PR's newest:
 * after a push the new run works in a fresh background workspace while the human's chat stays in the
 * older run's.
 */
export function chatFor(run: Run, runs: readonly Run[], shown: ReadonlySet<string>): Chat | null {
  const open = (each: Run) => chatsOf(each).find((chat) => shown.has(chat.workspaceId));
  const others = () => runs.filter((each) => each.itemKey === run.itemKey && open(each)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return open(run) ?? others().map(open)[0] ?? null;
}

/** `review drafted: approve · 90% · 2 nit` → verdict and the rest. */
export function drafted(run: Run): { verdict: string; detail: string; confidence: number | null } | null {
  const match = /^review drafted: ([\w-]+) · (.*)$/.exec(run.reason ?? "");
  if (!match) return null;
  // The detail opens with the confidence: "80% · 1 blocker, 1 minor".
  const confidence = /^(\d+)%/.exec(match[2]!)?.[1];
  return { verdict: match[1]!, detail: match[2]!, confidence: confidence === undefined ? null : Number(confidence) };
}

/** What bulk Post can send: a drafted review waiting for the human, with no chat about its PR in the sidebar. */
export const bulkPostable = (run: Run, runs: readonly Run[], shown: ReadonlySet<string>) =>
  run.state === "needs-decision" && drafted(run) !== null && !chatFor(run, runs, shown);

/** Rows that open the review screen: a drafted review, or a review rule's run that is still queued or drafting. */
export const opensReview = (run: Run, view: Pick<InboxView, "reviewRules" | "drafts"> | null) =>
  Boolean(run.reason?.startsWith("review ")) ||
  Boolean(view?.drafts?.includes(run.id)) ||
  ((run.state === "running" || run.state === "queued") && Boolean(view?.reviewRules?.includes(run.rule)));

/** A running row's detail: what the run is doing (only review rules draft a review), then its reason or, failing that, its rule, so two rules running on one PR stay apart. */
export const runningDetail = (run: Run, view: Pick<InboxView, "reviewRules"> | null) =>
  `${view?.reviewRules?.includes(run.rule) ? "Drafting the review" : "Running"} · ${run.reason ?? run.rule}`;

/**
 * The newest run of the PR in `ref` that opens the review screen, else null. Other plugins open the
 * review screen with `{ pr: ref }` (a PR link or `owner/repo#N`), so this lookup is a public contract.
 */
export function reviewRunFor(runs: readonly Run[], view: Pick<InboxView, "reviewRules" | "drafts"> | null, ref: string): Run | null {
  const parsed = parsePrRef(ref);
  if (!parsed) return null;
  const key = prKey(parsed.repo, parsed.number);
  return runs.filter((run) => run.itemKey === key && opensReview(run, view)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
}

/**
 * The composer pill on an inbox agent's chat, or null while its run has no draft to open. The agent's
 * latest run counts: a review moved to a new head keeps the agent. `postAs` is set while the draft can
 * be posted, for the menu's Post item; otherwise `cantPost` says why, so the item explains itself instead
 * of vanishing. When a later run of the same PR and rule holds a draft waiting on the human (a push started
 * a fresh reviewer), `newer` is that run's id, so the item opens it rather than being a dead end. A posted
 * review's pill only opens it.
 */
export function reviewPill(runs: readonly Run[], view: Pick<InboxView, "drafts" | "postable"> | null, agentId: string): { runId: string; posted: boolean; postAs: Verdict | null; cantPost: string | null; newer?: string } | null {
  const run = [...runs].reverse().find((candidate) => candidate.agentId === agentId);
  if (!run) return null;
  const postAs = view?.postable?.[run.id] ?? null;
  if (isPosted(run)) return { runId: run.id, posted: true, postAs: null, cantPost: null };
  // Not every "review …" reason: a requeued run reads "review requested again" while it drafts anew.
  const opens = run.reason?.startsWith("review drafted") || run.reason?.startsWith("review moved") || run.reason?.endsWith(DRAFT_BACK) || view?.drafts?.includes(run.id) || postAs !== null;
  if (!opens) return null;
  if (postAs !== null) return { runId: run.id, posted: false, postAs, cantPost: null };
  const later = laterRuns(runs, run);
  const newer = later.at(-1);
  const waiting = newer?.state === "needs-decision" && !later.some(isPosted) ? { newer: newer.id } : {};
  return { runId: run.id, posted: false, postAs, cantPost: whyNotPostable(later, run), ...waiting };
}

const isPosted = (run: Run) => Boolean(run.reason?.startsWith("review posted"));

/** Runs of the same PR and rule started after `run`, oldest first. */
const laterRuns = (runs: readonly Run[], run: Run) => runs.slice(runs.indexOf(run) + 1).filter((candidate) => candidate.itemKey === run.itemKey && candidate.rule === run.rule);

/** Why a drafted run's review can't be posted from its chat: a later run of the same PR and rule comes first. */
function whyNotPostable(later: readonly Run[], run: Run): string {
  const newer = later.at(-1);
  if (later.some(isPosted)) return "a newer review is posted";
  if (newer?.state === "needs-decision") return "a newer draft is waiting";
  if (newer?.state === "queued" || newer?.state === "running") return "a newer review is being drafted";
  // The review screen still posts a stale draft on its own commit; the chat only points there.
  if (run.state === "stale") return `the PR moved on (${run.reason ?? "new push"}): post it from the review`;
  const done = doneStatus(run);
  // "Reviewed on GitHub" → "reviewed on GitHub": only the first letter, the rest may be a name.
  if (done) return `${done.label.charAt(0).toLowerCase()}${done.label.slice(1)}`;
  return "the draft isn't ready yet";
}

/**
 * A GitHub link a click can open in the review screen. `#123` in chat resolves to `/issues/123` even for a PR
 * (GitHub redirects), so an issues link is only maybe a PR. Sub-pages (`/files`, `#diff-…`) count. A link to one
 * comment or review (`#issuecomment-1`, `#discussion_r1`, `#r1`, `#pullrequestreview-1`) carries it as `comment`,
 * so the screen opens its GitHub tab at that comment.
 */
export function prLink(url: string): { ref: string; maybeIssue: boolean; comment?: string } | null {
  const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(pull|issues)\/(\d+)(?:[/?#].*)?$/.exec(url);
  if (!match) return null;
  const link = { ref: `${match[1]}#${match[3]}`, maybeIssue: match[2] === "issues" };
  return /#(?:issuecomment-|discussion_r|r|pullrequestreview-)\d+$/.test(url) ? { ...link, comment: url } : link;
}

/** `https://github.com/o/r/pull/12` or `o/r#12` → repo and number. */
export function parsePrRef(ref: string): { repo: string; number: number } | null {
  const url = /github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/.exec(ref);
  if (url) return { repo: url[1]!, number: Number(url[2]) };
  const short = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(ref.trim());
  return short ? { repo: short[1]!, number: Number(short[2]) } : null;
}

/** A PR link or `owner/repo#N` matches that PR; otherwise every term appears in its key, title, author or labels, or the run's rule or reason. */
export function matchesQuery(run: Run, pr: Pr | undefined, query: string): boolean {
  const ref = parsePrRef(query);
  // Another host's run carries its host in front of the key.
  if (ref) return untag(run.itemKey).id === prKey(ref.repo, ref.number);
  const haystack = [run.itemKey, run.rule, run.reason, pr?.title, pr?.author, ...(pr?.labels ?? [])].filter(Boolean).join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((term) => haystack.includes(term));
}

/** The sidebar counter: runs waiting on your decision, leaving out workspaces you snoozed. */
export const needsDecisionCount = (runs: readonly Run[], snoozed: ReadonlySet<string>) =>
  groupRuns(runs)
    .find((group) => group.state === "needs-decision")
    ?.runs.filter((run) => !run.workspaceId || !snoozed.has(run.workspaceId)).length ?? 0;
