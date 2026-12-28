import { beforeEach, describe, expect, it, vi } from "vitest";
import { Inbox, type InboxDeps, type StartRequest } from "../server/inbox";
import { runId, type Pr, type Run, type State } from "../shared/inbox";
import { config, emptyState, later, NOW, pr } from "./fixtures";

function harness(results: Record<string, Pr[]> = {}, overrides: Partial<InboxDeps> = {}) {
  let saved: State = emptyState();
  let clock = 0;
  const started: StartRequest[] = [];
  const deps: InboxDeps = {
    loadConfig: () => config({ maxConcurrent: 1 }),
    search: async (query) => results[Object.entries(config().sources).find(([, source]) => source.github === query)![0]] ?? [],
    start: async (request) => {
      started.push(request);
      return { agentId: `agent-${started.length}`, workspaceId: "ws" };
    },
    load: () => saved,
    save: (state) => {
      saved = state;
    },
    now: () => later(clock++),
    ...overrides,
  };
  return { inbox: new Inbox(deps), started, saved: () => saved };
}

describe("Inbox", () => {
  it("puts the signed-in login in the view once a poll gets it, and leaves it out while unknown", async () => {
    const { inbox } = harness({}, { me: async () => "dawid" });
    expect(inbox.view().me).toBeUndefined();
    await inbox.poll();
    expect(inbox.view().me).toBe("dawid");
    const offline = harness({}, { me: async () => Promise.reject(new Error("gh not logged in")) });
    await offline.inbox.poll();
    expect(offline.inbox.view()).not.toHaveProperty("me");
  });

  it("says why a PR left its source: merged, closed or reviewed on GitHub, keeping the run's time", async () => {
    const results: Record<string, Pr[]> = { review: [pr({ number: 1 }), pr({ number: 2 }), pr({ number: 3 })] };
    const states: Record<number, { state: "open" | "merged" | "closed"; reviewedByMe: boolean }> = { 1: { state: "merged", reviewedByMe: true }, 2: { state: "closed", reviewedByMe: false }, 3: { state: "open", reviewedByMe: true } };
    const outcome = vi.fn(async (item: Pr, _since?: string) => states[item.number]!);
    const { inbox, saved } = harness(results, { loadConfig: () => config({ maxConcurrent: 3 }), outcome });
    await inbox.poll();
    for (const id of ["agent-1", "agent-2", "agent-3"]) inbox.turnEnded(id, { kind: "completed" });
    results.review = [];
    await inbox.poll();
    const runs = saved().runs;
    expect(runs.map((run) => run.reason)).toEqual(["merged on GitHub", "closed on GitHub", "reviewed on GitHub"]);
    expect(new Set(runs.map((run) => run.updatedAt)).size).toBe(1);
    expect(outcome.mock.calls.map(([, since]) => since)).toEqual(runs.map((run) => run.createdAt));
    expect(runs.every((run) => run.createdAt)).toBe(true);
    await inbox.poll();
    expect(outcome).toHaveBeenCalledTimes(3);
  });

  it("leaves the reason alone when the outcome read fails, and doesn't retry it every poll", async () => {
    const results: Record<string, Pr[]> = { review: [pr()] };
    const outcome = vi.fn(async () => Promise.reject(new Error("rate limited")));
    const { inbox, saved } = harness(results, { outcome });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    results.review = [];
    await inbox.poll();
    await inbox.poll();
    expect(saved().runs[0]).toMatchObject({ state: "done", reason: "no longer in review: reviewed on GitHub, merged or closed" });
    expect(outcome).toHaveBeenCalledTimes(1);
  });

  it("starts a matching PR in its checkout with the rendered prompt and provider", async () => {
    const { inbox, started, saved } = harness({ review: [pr()] });
    await inbox.poll();
    expect(started).toHaveLength(1);
    expect(started[0]).toMatchObject({ cwd: "/src/shop", launch: { provider: "claude/claude-opus-5-5", mode: "auto" } });
    expect(started[0]!.prompt).toContain("Review https://github.com/acme/shop/pull/7");
    expect(saved().runs[0]).toMatchObject({ state: "running", agentId: "agent-1", workspaceId: "ws" });
    expect(inbox.isInboxAgent("agent-1")).toBe(true);
  });

  it("reads the profile again at every start, so an edited profile changes the next run", async () => {
    const reviewer = { id: "p1", name: "Reviewer", provider: "claude", model: "opus", modeId: "plan" };
    const profiles = vi.fn(async () => [reviewer]);
    const { inbox, started } = harness({ review: [pr({ number: 1 }), pr({ number: 2 })] }, { loadConfig: () => config({ maxConcurrent: 1, profile: "Reviewer" }), profiles });
    await inbox.poll();
    reviewer.model = "opus-next";
    inbox.turnEnded("agent-1", { kind: "completed" });
    await vi.waitFor(() => expect(started).toHaveLength(2));
    expect(started.map((request) => request.launch)).toEqual([
      { provider: "claude/opus", mode: "plan" },
      { provider: "claude/opus-next", mode: "plan" },
    ]);
  });

  it("fails a run whose profile is gone and says which one, starting nothing", async () => {
    const { inbox, started, saved } = harness({ review: [pr()] }, { loadConfig: () => config({ profile: "Reviewer" }), profiles: async () => [] });
    await inbox.poll();
    expect(started).toEqual([]);
    expect(saved().runs[0]!.state).toBe("failed");
    expect(saved().runs[0]!.reason).toContain('No agent profile "Reviewer" on this host');
  });

  it("doesn't read profiles when no run follows one", async () => {
    const profiles = vi.fn(async () => []);
    const { inbox, started } = harness({ review: [pr()] }, { profiles });
    await inbox.poll();
    expect(started).toHaveLength(1);
    expect(profiles).not.toHaveBeenCalled();
  });

  it("respects maxConcurrent and starts the next one when a turn ends", async () => {
    const { inbox, started, saved } = harness({ review: [pr({ number: 1 }), pr({ number: 2 })] });
    await inbox.poll();
    expect(started.map((request) => request.pr.number)).toEqual([1]);
    inbox.turnEnded("agent-1", { kind: "completed" });
    await vi.waitFor(() => expect(started.map((request) => request.pr.number)).toEqual([1, 2]));
    expect(saved().runs.map((run) => run.state)).toEqual(["needs-decision", "running"]);
  });

  it("records failed turns and closed agents", async () => {
    const { inbox, saved } = harness({ review: [pr({ number: 1 })] });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "failed", error: { message: "rate limited" } });
    expect(saved().runs[0]).toMatchObject({ state: "failed", reason: "rate limited" });
    inbox.turnEnded("agent-1", { kind: "completed" });
    expect(saved().runs[0]!.state).toBe("failed");
  });

  it("reveals the run's workspace only when the human starts a turn after the run's own", async () => {
    const revealed: string[] = [];
    const { inbox, saved } = harness({ review: [pr()] }, { reveal: async (workspaceId) => void revealed.push(workspaceId) });
    await inbox.poll();
    inbox.turnStarted("agent-1", { kind: "human" });
    expect(revealed).toEqual([]);
    inbox.turnEnded("agent-1", { kind: "completed" });
    // A background subagent's hand-back (no origin), another agent's message, a plugin's nudge.
    inbox.turnStarted("agent-1");
    inbox.turnStarted("agent-1", { kind: "agent", agentId: "agent-9" });
    inbox.turnStarted("agent-1", { kind: "plugin", pluginId: "paseo-asks" });
    inbox.turnStarted("agent-1", { kind: "system" });
    expect(revealed).toEqual([]);
    expect(saved().runs[0]!.takenOver).toBeUndefined();
    const updatedAt = saved().runs[0]!.updatedAt;
    inbox.turnStarted("agent-1", { kind: "human" });
    inbox.turnStarted("someone-else", { kind: "human" });
    expect(revealed).toEqual(["ws"]);
    expect(saved().runs[0]).toMatchObject({ takenOver: true, updatedAt });
  });

  it("takes the run over for \"Ask about this\", whose turn the plugin sends", async () => {
    const revealed: string[] = [];
    const { inbox, saved } = harness({ review: [pr()] }, { reveal: async (workspaceId) => void revealed.push(workspaceId) });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    const runId = saved().runs[0]!.id;
    inbox.turnStarted("agent-1", { kind: "plugin", pluginId: "paseo-inbox" });
    expect(revealed).toEqual([]);
    inbox.takeOver(runId);
    inbox.takeOver("no-such-run");
    expect(revealed).toEqual(["ws"]);
    expect(saved().runs[0]!.takenOver).toBe(true);
  });

  it("archives the workspaces of runs a newer push replaced, keeping running ones and ones the human took over", async () => {
    const results: Record<string, Pr[]> = { review: [pr({ headSha: "sha1" })] };
    const archived: string[] = [];
    const status = new Map<string, string | null>();
    // ws-4 shows in the sidebar (revealed before runs recorded `takenOver`): left for the human.
    const shown = new Set<string>();
    let n = 0;
    const { inbox, saved } = harness(results, {
      start: async () => ({ agentId: `agent-${++n}`, workspaceId: `ws-${n}` }),
      archive: async (workspaceId) => void archived.push(workspaceId),
      workspaceStatus: async (workspaceId) => (status.has(workspaceId) ? status.get(workspaceId)! : "done"),
      workspaceShown: async (workspaceId) => shown.has(workspaceId),
    });
    const push = async (headSha: string) => {
      inbox.turnEnded(`agent-${n}`, { kind: "completed" });
      results.review = [pr({ headSha })];
      await inbox.poll();
    };
    await inbox.poll();
    await push("sha2");
    // The newest run keeps its workspace; the one it replaced goes.
    expect(archived).toEqual(["ws-1"]);
    inbox.turnEnded("agent-2", { kind: "completed" });
    inbox.turnStarted("agent-2", { kind: "human" });
    status.set("ws-3", "needs_input");
    await push("sha3");
    await push("sha4");
    // ws-2: taken over. ws-3: an agent there waits on a prompt, so it stays until it doesn't.
    expect(archived).toEqual(["ws-1"]);
    status.set("ws-3", null);
    await inbox.poll();
    expect(archived).toEqual(["ws-1"]);
    expect(saved().runs.filter((run) => run.workspaceArchived).map((run) => run.workspaceId)).toEqual(["ws-1", "ws-3"]);
    shown.add("ws-4");
    await push("sha5");
    await push("sha6");
    expect(archived).toEqual(["ws-1", "ws-5"]);
    await inbox.poll();
    expect(archived).toEqual(["ws-1", "ws-5"]);
  });

  it("marks a run failed when the agent can't start", async () => {
    const { inbox, saved } = harness({ review: [pr()] }, { start: async () => Promise.reject(new Error("no worktree")) });
    await inbox.poll();
    expect(saved().runs[0]).toMatchObject({ state: "failed", reason: "could not start the agent: no worktree" });
  });

  it("keeps a run queued when GitHub rate-limits the agent start, and starts it next poll", async () => {
    let limited = true;
    const started: string[] = [];
    const { inbox, saved } = harness({ review: [pr()] }, {
      start: async ({ run }) => {
        if (limited) throw new Error("GitHub CLI command failed: API rate limit already exceeded for user ID 1");
        started.push(run.id);
        return { agentId: "agent-1" };
      },
    });
    await inbox.poll();
    expect(saved().runs[0]).toMatchObject({ state: "queued", reason: "GitHub rate limit; retrying on the next poll" });
    limited = false;
    await inbox.poll();
    expect(started).toHaveLength(1);
    expect(saved().runs[0]!.state).toBe("running");
  });

  it("starts the next queued run in the same poll when one fails to start", async () => {
    const { inbox, saved } = harness({ review: [pr({ number: 1 }), pr({ number: 2 })] }, {
      start: async ({ pr: target }) => {
        if (target.number === 1) throw new Error("Unable to resolve GitHub repository");
        return { agentId: "agent-2" };
      },
    });
    await inbox.poll();
    expect(saved().runs.map((run) => run.state)).toEqual(["failed", "running"]);
  });

  it("waits with queued runs until a Paseo session exists", async () => {
    let ready = false;
    const { inbox, started } = harness({ review: [pr()] }, { ready: () => ready });
    await inbox.poll();
    expect(started).toHaveLength(0);
    ready = true;
    await inbox.poll();
    expect(started).toHaveLength(1);
  });

  it("reports a failing source without dropping the others", async () => {
    const { inbox, started } = harness({}, {
      search: async (query) => {
        if (query.includes("needs-qa")) throw new Error("gh: not logged in");
        return query.includes("review-requested") ? [pr()] : [];
      },
    });
    await inbox.poll();
    expect(inbox.view().errors).toEqual(["qa: gh: not logged in"]);
    expect(started).toHaveLength(1);
  });

  it("lists settled runs that still have a draft, and restores a dismissed one", async () => {
    const { inbox, saved } = harness({ review: [pr()] }, { hasDraft: () => true });
    await inbox.poll();
    const id = saved().runs[0]!.id;
    expect(() => inbox.restore(id, "review drafted: approve")).toThrow(/Only a dismissed run/);
    inbox.turnEnded("agent-1", { kind: "completed" });
    await inbox.skip(saved().runs[0]!.itemKey, saved().runs[0]!.rule);
    expect(inbox.view().drafts).toEqual([id]);
    inbox.restore(id, "review drafted: approve");
    expect(saved().runs[0]).toMatchObject({ state: "needs-decision", reason: "review drafted: approve" });
    expect(inbox.view().drafts).toEqual([]);
  });

  it("puts off a decision and takes it back, keeping the run's place in time, and saves it", async () => {
    const { inbox, saved } = harness({ review: [pr()] });
    await inbox.poll();
    const id = saved().runs[0]!.id;
    expect(() => inbox.putOff(id, true)).toThrow(/Only a review waiting on your decision/);
    inbox.markDrafted(id, "review drafted: approve · 90% · no inline comments");
    const updatedAt = saved().runs[0]!.updatedAt;
    inbox.putOff(id, true);
    expect(saved().runs[0]).toMatchObject({ state: "needs-decision", updatedAt });
    expect(saved().runs[0]!.putOffAt).toBeTruthy();
    expect(inbox.view().runs[0]!.putOffAt).toBe(saved().runs[0]!.putOffAt);
    inbox.putOff(id, false);
    expect(JSON.parse(JSON.stringify(saved().runs[0]))).not.toHaveProperty("putOffAt");
    expect(saved().runs[0]!.updatedAt).toBe(updatedAt);
    expect(() => inbox.putOff("gone", true)).toThrow(/no longer in the inbox/);
  });

  it("lists the rules that draft reviews, and none for an invalid config", () => {
    expect(harness({}).inbox.view().reviewRules).toEqual(["draft-review"]);
    const invalid = harness({}, { loadConfig: () => { throw new Error("bad"); } });
    expect(invalid.inbox.view().reviewRules).toEqual([]);
  });

  it("reports a missing or paused config as idle, an invalid one as an error", async () => {
    const missing = harness({}, { loadConfig: () => null });
    await missing.inbox.poll();
    expect(missing.inbox.view()).toMatchObject({ errors: [], idle: "unconfigured" });
    const paused = harness({}, { loadConfig: () => ({ ...config(), enabled: false }) });
    await paused.inbox.poll();
    expect(paused.inbox.view()).toMatchObject({ errors: [], idle: "paused" });
    const invalid = harness({}, { loadConfig: () => { throw new Error("rules.0.prompt: Required"); } });
    await invalid.inbox.poll();
    expect(invalid.inbox.view().errors).toEqual(["inbox.json is invalid: rules.0.prompt: Required"]);
    expect(invalid.inbox.view().idle).toBeUndefined();
  });

  it("hands runs that were running at restart to the human", () => {
    const state: State = {
      items: { "acme/shop#7": { pr: pr(), sources: ["review"], lastSeenAt: NOW } },
      runs: [{ id: "r", itemKey: "acme/shop#7", source: "review", rule: "draft-review", version: "aaaaaaa111", state: "running", agentId: "a", updatedAt: NOW }],
    };
    let saved = state;
    new Inbox({ loadConfig: () => config(), search: async () => [], start: async () => ({ agentId: "x" }), load: () => state, save: (next) => (saved = next) });
    expect(saved.runs[0]).toMatchObject({ state: "needs-decision", reason: "plugin restarted while it ran" });
  });

  it("Run now reruns a finished item; Dismiss stops later polls from re-deciding it", async () => {
    const { inbox, started, saved } = harness({ review: [pr()], mine: [pr({ checks: "pending" })] }, { loadConfig: () => config() });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    await inbox.runNow("acme/shop#7", "draft-review");
    expect(started).toHaveLength(2);

    await inbox.skip("acme/shop#7", "fix-ci");
    await inbox.poll();
    expect(saved().runs.find((run) => run.rule === "fix-ci")).toMatchObject({ state: "done", reason: "dismissed" });
    await expect(inbox.skip("acme/shop#7", "draft-review")).rejects.toThrow("It's running");
  });

  it("Dismiss after a move dismisses the run the list shows, and later pushes don't bring the PR back", async () => {
    const results = { review: [pr()] };
    const { inbox, started, saved } = harness(results);
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    inbox.moved(saved().runs[0]!.id, "bbbbbbb222");
    const versions = () => saved().runs.map((run) => [run.version, run.state, run.reason]);
    expect(versions().at(-1)).toEqual(["bbbbbbb222", "needs-decision", "review moved to bbbbbbb from aaaaaaa"]);

    await inbox.skip("acme/shop#7", "draft-review");
    const after = [
      ["aaaaaaa111", "done", "comments moved to bbbbbbb"],
      ["bbbbbbb222", "done", "dismissed"],
    ];
    expect(versions()).toEqual(after);

    results.review = [pr({ headSha: "ccccccc333" })];
    await inbox.poll();
    await inbox.poll();
    expect(versions()).toEqual(after);
    expect(started).toHaveLength(1);
  });

  it("Dismiss on a moved run that is running again is refused", async () => {
    const { inbox, saved } = harness({ review: [pr()] });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    inbox.moved(saved().runs[0]!.id, "bbbbbbb222");
    await inbox.runNow("acme/shop#7", "draft-review");
    const before = JSON.stringify(saved());
    await expect(inbox.skip("acme/shop#7", "draft-review")).rejects.toThrow("It's running");
    await expect(inbox.skip("acme/shop#7", "nope")).rejects.toThrow("No run for acme/shop#7 / nope");
    expect(JSON.stringify(saved())).toBe(before);
  });

  it("Run now on a repo with no clone here waits for one instead of failing", async () => {
    const other = pr({ repo: "acme/api" });
    const state: State = {
      items: { [other.key]: { pr: other, sources: ["review"], lastSeenAt: NOW } },
      runs: [{ id: runId(other.key, "draft-review", other.headSha), itemKey: other.key, source: "review", rule: "draft-review", version: other.headSha, state: "failed", reason: "no checkout", updatedAt: NOW }],
    };
    const { inbox, started, saved } = harness({}, { load: () => state });
    await inbox.runNow(other.key, "draft-review");
    expect(started).toEqual([]);
    expect(saved().runs).toMatchObject([{ state: "no-checkout", reason: "no clone of acme/api on this machine" }]);
  });

  it("a queued run whose clone went before it started waits for one instead of failing", async () => {
    let current = config();
    let ready = false;
    const { inbox, started, saved } = harness({ review: [pr()] }, { loadConfig: () => current, ready: () => ready });
    await inbox.poll();
    expect(saved().runs[0]!.state).toBe("queued");
    current = config({ checkouts: {} });
    ready = true;
    await inbox.poll();
    expect(started).toEqual([]);
    expect(saved().runs[0]).toMatchObject({ state: "no-checkout", reason: "no clone of acme/shop on this machine" });
  });

  it("Dismiss archives the workspaces of that item's runs", async () => {
    const archived: string[] = [];
    const { inbox } = harness({ review: [pr()] }, { archive: async (id) => void archived.push(id) });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    await inbox.skip("acme/shop#7", "draft-review");
    await vi.waitFor(() => expect(archived).toEqual(["ws"]));
  });

  it.each([
    ["shows in the sidebar", { workspaceShown: async (): Promise<boolean> => true }],
    ["can't say whether it shows", { workspaceShown: async (): Promise<boolean> => Promise.reject(new Error("x")) }],
  ] as const)("Dismiss keeps a workspace that %s", async (_case, overrides) => {
    const archived: string[] = [];
    const { inbox } = harness({ review: [pr()] }, { archive: async (id) => void archived.push(id), ...overrides });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    await inbox.skip("acme/shop#7", "draft-review");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(archived).toEqual([]);
  });

  it("Dismiss keeps a workspace the human took over", async () => {
    const archived: string[] = [];
    const { inbox } = harness({ review: [pr()] }, { archive: async (id) => void archived.push(id), workspaceShown: async () => false });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    inbox.turnStarted("agent-1", { kind: "human" });
    await inbox.skip("acme/shop#7", "draft-review");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(archived).toEqual([]);
  });

  it("Dismiss after a Rerun keeps the replaced chat in the sidebar and archives the background one", async () => {
    const archived: string[] = [];
    let started = 0;
    const { inbox } = harness({ review: [pr()] }, {
      start: async () => ({ agentId: `agent-${++started}`, workspaceId: `ws-${started}` }),
      archive: async (id) => void archived.push(id),
      workspaceStatus: async () => "done",
      workspaceShown: async (id) => id === "ws-1",
    });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    await inbox.runNow("acme/shop#7", "draft-review");
    inbox.turnEnded("agent-2", { kind: "completed" });
    await inbox.skip("acme/shop#7", "draft-review");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(archived).toEqual(["ws-2"]);
  });

  describe("Dismiss with earlier chats", () => {
    const key = "acme/shop#7";
    const make = (id: string, over: Partial<Run> = {}): Run => ({ id, itemKey: key, source: "review", rule: "draft-review", version: "a", state: "done", updatedAt: NOW, ...over });
    const chat = (n: number) => ({ agentId: `a${n}`, workspaceId: `w${n}` });
    let status: (workspaceId: string) => Promise<string | null>;
    beforeEach(() => {
      status = async () => "done";
    });
    const dismiss = async (...runs: Run[]) => {
      const archived: string[] = [];
      const state: State = { items: { [key]: { pr: pr(), sources: ["review"], lastSeenAt: NOW } }, runs };
      const { inbox } = harness({}, { load: () => state, archive: async (id) => void archived.push(id), workspaceStatus: (id) => status(id) });
      // Runs still running at startup become needs-decision, so start these after it loads.
      const internal = inbox as unknown as { state: State };
      internal.state = state;
      await inbox.skip(key, "draft-review");
      // Earlier chats' statuses are read after Dismiss returns.
      await new Promise((resolve) => setTimeout(resolve, 0));
      return archived;
    };

    it.each([
      ["running", async () => "running"],
      ["waiting on a permission", async () => "needs_input"],
      ["already gone", async () => null],
      ["unreadable", async () => Promise.reject(new Error("x"))],
    ])("leaves an earlier chat that is %s alone, and still archives the rest", async (_state, busy) => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      status = (id) => (id === "w1" ? busy() : Promise.resolve("done"));
      expect((await dismiss(make("2", { ...chat(3), state: "needs-decision", earlierChats: [chat(2), chat(1)] }))).sort()).toEqual(["w2", "w3"]);
    });

    it.each(["running", "needs_input"])("checks an earlier chat that an older run also names (%s)", async (busy) => {
      status = async (id) => (id === "w1" ? busy : "done");
      expect(await dismiss(make("1", chat(1)), make("2", { ...chat(2), state: "needs-decision", updatedAt: later(5), earlierChats: [chat(1)] }))).toEqual(["w2"]);
    });

    it("archives the dismissed run's own workspace without a check, even if it's also an earlier chat", async () => {
      status = async () => "running";
      expect(await dismiss(make("2", { ...chat(2), state: "needs-decision", earlierChats: [chat(2)] }))).toEqual(["w2"]);
    });

    it("doesn't wait for an earlier chat's status", async () => {
      status = () => new Promise(() => undefined);
      expect(await dismiss(make("2", { ...chat(3), state: "needs-decision", earlierChats: [chat(1)] }))).toEqual(["w3"]);
    });

    it("archives them too, each workspace once", async () => {
      const latest = make("2", { ...chat(3), state: "needs-decision", updatedAt: later(5), earlierChats: [chat(2), chat(1)] });
      expect((await dismiss(make("1", { ...chat(2), earlierChats: [chat(1)] }), latest)).sort()).toEqual(["w1", "w2", "w3"]);
    });

    it("archives them when the new run never started", async () => {
      expect(await dismiss(make("1", { state: "queued", earlierChats: [chat(1)] }))).toEqual(["w1"]);
    });

    it("keeps any workspace a running run uses, whatever its rule or PR", async () => {
      const latest = make("2", { ...chat(3), updatedAt: later(5), earlierChats: [chat(1), chat(2)] });
      expect(await dismiss(latest, make("3", { ...chat(2), rule: "qa", state: "running" }), make("4", { ...chat(3), itemKey: "o/r#9", state: "running" }))).toEqual(["w1"]);
    });

    it("leaves a running run's earlier chats and other rules' and PRs' alone", async () => {
      const latest = make("2", { ...chat(3), updatedAt: later(5) });
      expect(await dismiss(latest, make("3", { ...chat(4), state: "running", earlierChats: [chat(5)] }), make("4", { rule: "qa", earlierChats: [chat(6)] }), make("5", { itemKey: "o/r#9", earlierChats: [chat(7)] }))).toEqual(["w3"]);
    });
  });

  it("Dismiss after a Rerun archives both chats' workspaces", async () => {
    const archived: string[] = [];
    let started = 0;
    const { inbox } = harness({ review: [pr()] }, {
      start: async () => ({ agentId: `agent-${++started}`, workspaceId: `ws-${started}` }),
      archive: async (id) => void archived.push(id),
      workspaceStatus: async () => "done",
    });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    await inbox.runNow("acme/shop#7", "draft-review");
    inbox.turnEnded("agent-2", { kind: "completed" });
    await inbox.skip("acme/shop#7", "draft-review");
    await vi.waitFor(() => expect([...archived].sort()).toEqual(["ws-1", "ws-2"]));
  });

  it("Dismiss after a move and a Rerun keeps the replaced chat while it's busy", async () => {
    const archived: string[] = [];
    const results = { review: [pr()] };
    let started = 0;
    const { inbox, saved } = harness(results, {
      start: async () => ({ agentId: `agent-${++started}`, workspaceId: `ws-${started}` }),
      archive: async (id) => void archived.push(id),
      workspaceStatus: async (id) => (id === "ws-1" ? "running" : "done"),
    });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    inbox.moved(saved().runs[0]!.id, "bbbbbbb222");
    await inbox.runNow("acme/shop#7", "draft-review");
    inbox.turnEnded("agent-2", { kind: "completed" });
    await inbox.skip("acme/shop#7", "draft-review");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(archived).toEqual(["ws-2"]);
  });

  it("archives a posted run's workspace, but keeps it while an agent there works or waits on a permission", async () => {
    const archived: string[] = [];
    let status: string | null = "running";
    const { inbox, saved } = harness({ review: [pr()] }, { archive: async (id) => void archived.push(id), workspaceStatus: async () => status });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    const id = saved().runs[0]!.id;
    expect(await inbox.archiveRun(id)).toBe("an agent there is still working");
    status = "needs_input";
    expect(await inbox.archiveRun(id)).toBe("an agent there is still working");
    expect(archived).toEqual([]);
    status = "done";
    expect(await inbox.archiveRun(id)).toBeNull();
    expect(archived).toEqual(["ws"]);
  });

  it("doesn't archive a posted run's workspace that is already gone, or one it never had", async () => {
    const archive = vi.fn(async () => {});
    const { inbox, saved } = harness({ review: [pr()] }, { archive, workspaceStatus: async () => null });
    await inbox.poll();
    expect(await inbox.archiveRun(saved().runs[0]!.id)).toBeNull();
    expect(await inbox.archiveRun("unknown")).toBe("this review has no workspace to archive");
    expect(archive).not.toHaveBeenCalled();
  });

  it("returns from archiving a posted run's workspace without waiting for the worktree to go", async () => {
    const { inbox, saved } = harness({ review: [pr()] }, { archive: () => new Promise(() => {}), workspaceStatus: async () => "done" });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    expect(await inbox.archiveRun(saved().runs[0]!.id)).toBeNull();
  });

  it("Dismiss returns without waiting for the worktrees to archive", async () => {
    const { inbox, saved } = harness({ review: [pr()] }, { archive: () => new Promise(() => {}) });
    await inbox.poll();
    inbox.turnEnded("agent-1", { kind: "completed" });
    await inbox.skip("acme/shop#7", "draft-review");
    expect(saved().runs[0]!.state).toBe("done");
  });
});

describe("a review the human starts with nothing configured", () => {
  const bare = (overrides: Partial<InboxDeps> = {}) => harness({}, { loadConfig: () => null, projectClone: async () => "/work/shop", ...overrides });

  it("runs the built-in review in the Paseo project's clone", async () => {
    const { inbox, started } = bare();
    const run = await inbox.addManual(pr());
    expect(run).toMatchObject({ state: "running", rule: "built-in-review", source: "manual" });
    expect(started[0]).toMatchObject({ cwd: "/work/shop", launch: { provider: "claude/claude-opus-5-5", mode: "auto" }, trusted: false });
    expect(started[0]!.prompt).toContain("Review https://github.com/acme/shop/pull/7");
    expect(inbox.view().reviewRules).toEqual(["built-in-review"]);
  });

  it("starts nothing by itself: polls search nothing and stay unconfigured", async () => {
    const search = vi.fn(async () => [pr({ number: 8 })]);
    const { inbox, started } = bare({ search });
    await inbox.poll();
    expect(inbox.view()).toMatchObject({ idle: "unconfigured", reviewRules: [] });
    await inbox.addManual(pr());
    await inbox.poll();
    expect(search).not.toHaveBeenCalled();
    expect(started).toHaveLength(1);
  });

  it("never matches the built-in review to a source, even one named manual", async () => {
    const { inbox, started, saved } = bare({ loadConfig: () => config({ sources: { manual: { github: "is:open" } }, rules: [] }), search: async () => [pr({ number: 8 })] });
    await inbox.poll();
    expect(started).toEqual([]);
    expect(saved().runs).toEqual([]);
  });

  it("retries a rate-limited start on the next poll", async () => {
    let limited = true;
    const start = vi.fn(async () => {
      if (limited) throw new Error("API rate limit exceeded");
      return { agentId: "a", workspaceId: "ws" };
    });
    const { inbox } = bare({ start });
    expect((await inbox.addManual(pr())).state).toBe("queued");
    limited = false;
    await inbox.poll();
    expect(inbox.view().runs[0]!.state).toBe("running");
  });

  it("holds the run when no project clones the repo, and Run now looks again", async () => {
    let clone: string | null = null;
    const { inbox, started } = bare({ projectClone: async () => clone });
    expect((await inbox.addManual(pr())).state).toBe("no-checkout");
    clone = "/work/shop";
    await inbox.runNow("acme/shop#7", "built-in-review");
    expect(started[0]).toMatchObject({ cwd: "/work/shop" });
  });

  it("forgets a clone that is gone when Run now looks again", async () => {
    let clone: string | null = "/work/shop";
    const { inbox, started } = bare({ projectClone: async () => clone });
    await inbox.addManual(pr());
    inbox.agentGone("agent-1");
    clone = null;
    await inbox.runNow("acme/shop#7", "built-in-review");
    expect(inbox.view().runs[0]!.state).toBe("no-checkout");
    expect(started).toHaveLength(1);
  });

  it("prefers the user's own rule and configured checkout", async () => {
    const projectClone = vi.fn(async () => "/work/shop");
    const { inbox, started } = harness({}, { projectClone });
    expect((await inbox.addManual(pr())).rule).toBe("draft-review");
    expect(started[0]!.cwd).toBe("/src/shop");
    expect(projectClone).not.toHaveBeenCalled();
  });

  it("doesn't use a project's clone for a run a rule starts", async () => {
    const { inbox, started, saved } = harness({ review: [pr({ repo: "other/repo" })] }, { projectClone: async () => "/work/repo" });
    await inbox.poll();
    expect(started).toEqual([]);
    expect(saved().runs[0]!.state).toBe("no-checkout");
  });
});
