import { describe, expect, it } from "vitest";
import { bulkPostable, chatFor, inboxSections, moveRun, ConfigSchema, DISMISSED, doneStatus, failureStatus, draftsReviews, explainedReason, globToRegExp, groupRuns, isMine, listedRuns, runsFor, whoseCounts, matchesQuery, mismatch, needsDecisionCount, opensReview, plan, prLink, renderPrompt, requeue, reviewPill, reviewRunFor, runId, runningDetail, setRun, startable, type Run } from "../shared/inbox";
import { config, emptyState, later, NOW, pr } from "./fixtures";

const states = (state: ReturnType<typeof plan>) => state.runs.map((run) => [run.rule, run.version, run.state]);

describe("globToRegExp", () => {
  it.each([
    ["**/*.tsx", "src/a/B.tsx", true],
    ["**/*.tsx", "B.tsx", true],
    ["**/*.tsx", "src/a/B.ts", false],
    ["packages/ui/src/**", "packages/ui/src/x/y.css", true],
    ["packages/ui/src/**", "packages/api/src/x.ts", false],
    ["src/*.ts", "src/a/b.ts", false],
    ["src/?.ts", "src/a.ts", true],
  ])("%s ~ %s → %s", (glob, path, expected) => {
    expect(globToRegExp(glob).test(path)).toBe(expected);
  });
});

describe("ConfigSchema", () => {
  it("requires provider/model, globally and per rule", () => {
    expect(ConfigSchema.safeParse({ provider: "claude" }).error?.issues[0]?.message).toMatch(/^use "provider\/model"/);
    expect(ConfigSchema.safeParse({ rules: [{ name: "r", source: "s", prompt: "p", provider: "codex" }] }).success).toBe(false);
    expect(ConfigSchema.parse({ provider: "codex/gpt-5.5" }).provider).toBe("codex/gpt-5.5");
  });
});

describe("mismatch", () => {
  const qa = config().rules[1]!;
  it("matches when a changed file hits a path glob", () => expect(mismatch(qa, pr())).toBeNull());
  it("explains a path miss", () => expect(mismatch(qa, pr({ files: ["README.md"] }))).toBe("no changed file matches its paths"));
  it("checks labels case-insensitively", () => {
    const rule = { ...qa, paths: undefined, labels: ["Needs-QA"] };
    expect(mismatch(rule, pr({ labels: ["needs-qa"] }))).toBeNull();
    expect(mismatch(rule, pr())).toBe("missing label Needs-QA");
  });
  it("checks CI state and draft", () => {
    const fix = config().rules[2]!;
    expect(mismatch(fix, pr({ checks: "pending" }))).toBe("checks are pending, not failing");
    expect(mismatch({ ...fix, when: undefined, draft: false }, pr({ isDraft: true }))).toBe("is a draft");
  });
});

describe("plan", () => {
  it("queues a matching PR once per head SHA", () => {
    const first = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    expect(states(first)).toEqual([["draft-review", "aaaaaaa111", "queued"]]);
    const again = plan({ config: config(), results: { review: [pr()] }, state: first, now: later(5) });
    expect(again.runs).toEqual(first.runs);
  });

  it("marks the older version stale and queues the new push (on-push)", () => {
    let state = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[0]!.id, { state: "needs-decision", agentId: "a1" }, NOW);
    state = plan({ config: config(), results: { review: [pr({ headSha: "bbbbbbb222" })] }, state, now: later(5) });
    expect(states(state)).toEqual([
      ["draft-review", "aaaaaaa111", "stale"],
      ["draft-review", "bbbbbbb222", "queued"],
    ]);
  });

  it("leaves a running agent alone when a new push arrives", () => {
    let state = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[0]!.id, { state: "running" }, NOW);
    state = plan({ config: config(), results: { review: [pr({ headSha: "bbbbbbb222" })] }, state, now: later(5) });
    expect(states(state)[0]).toEqual(["draft-review", "aaaaaaa111", "running"]);
  });

  it("runs a once-rule a single time across pushes", () => {
    let state = plan({ config: config(), results: { mine: [pr({ checks: "failing" })] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[0]!.id, { state: "done" }, NOW);
    state = plan({ config: config(), results: { mine: [pr({ checks: "failing", headSha: "bbbbbbb222" })] }, state, now: later(5) });
    expect(states(state)).toEqual([["fix-ci", "aaaaaaa111", "done"]]);
  });

  it("records a skip with the reason, then re-decides it at the same SHA when the PR changes", () => {
    let state = plan({ config: config(), results: { mine: [pr({ checks: "pending" })] }, state: emptyState(), now: NOW });
    expect(state.runs[0]).toMatchObject({ state: "skipped", reason: "fix-ci: checks are pending, not failing" });
    state = plan({ config: config(), results: { mine: [pr({ checks: "failing" })] }, state, now: later(5) });
    expect(states(state)).toEqual([["fix-ci", "aaaaaaa111", "queued"]]);
  });

  it("holds a PR without a local checkout, and queues it once one is configured", () => {
    const other = pr({ repo: "acme/api" });
    let state = plan({ config: config(), results: { review: [other] }, state: emptyState(), now: NOW });
    expect(state.runs[0]).toMatchObject({ state: "no-checkout", reason: "no clone of acme/api on this machine" });
    const withCheckout = config({ checkouts: { "acme/shop": "/src/shop", "ACME/api": "/src/api" } });
    state = plan({ config: withCheckout, results: { review: [other] }, state, now: later(5) });
    expect(state.runs[0]!.state).toBe("queued");
  });

  it("queues a held run once its repo gets a checkout, even when its source didn't answer", () => {
    const other = pr({ repo: "acme/api" });
    let state = plan({ config: config(), results: { review: [other] }, state: emptyState(), now: NOW });
    state = { ...state, runs: state.runs.map((run) => ({ ...run, source: "manual" })) };
    state = plan({ config: config({ checkouts: { "acme/shop": "/src/shop", "acme/api": "/src/api" } }), results: { review: [] }, state, now: later(5) });
    expect(state.runs[0]).toMatchObject({ state: "queued", reason: undefined });
  });

  it("tells a review requested by name from one requested only of a team", () => {
    const named = pr({ reviewRequests: { users: ["Dawid"], teams: ["acme/devs"] } });
    const teamOnly = pr({ reviewRequests: { users: ["kasia"], teams: ["acme/devs"] } });
    const mine = { ...config().rules[0]!, when: { requested: "me" as const } };
    const team = { ...mine, when: { requested: "team" as const } };
    expect(mismatch(mine, named, "dawid")).toBeNull();
    expect(mismatch(mine, teamOnly, "dawid")).toBe("your review isn't requested by name");
    expect(mismatch(team, teamOnly, "dawid")).toBeNull();
    expect(mismatch(team, named, "dawid")).toBe("your review is requested by name");
    expect(mismatch(team, pr(), "dawid")).toBe("no team review is requested");
    expect(mismatch(mine, named, undefined)).toBe("your GitHub login isn't known yet");
  });

  it("holds team-only requests for Run now and drops that row once you are asked by name", () => {
    const optIn = config({
      rules: [
        { name: "draft-review", source: "review", prompt: "x", rerun: "on-push", when: { requested: "me" } },
        { name: "team-review", source: "review", prompt: "x", rerun: "manual" },
      ],
    });
    const teamOnly = pr({ reviewRequests: { users: [], teams: ["acme/devs"] } });
    let state = plan({ config: optIn, results: { review: [teamOnly] }, state: emptyState(), now: NOW, me: "dawid" });
    expect(states(state)).toEqual([["team-review", "aaaaaaa111", "manual"]]);
    const named = pr({ reviewRequests: { users: ["dawid"], teams: ["acme/devs"] } });
    state = plan({ config: optIn, results: { review: [named] }, state, now: later(5), me: "dawid" });
    expect(states(state)).toEqual([["draft-review", "aaaaaaa111", "queued"]]);
  });

  it("starts one review per commit when the request switches between team and you by name", () => {
    const optIn = config({
      rules: [
        { name: "draft-review", source: "review", prompt: "x", rerun: "on-push", when: { requested: "me" } },
        { name: "team-review", source: "review", prompt: "x", rerun: "manual" },
      ],
    });
    const teamOnly = pr({ reviewRequests: { users: [], teams: ["acme/devs"] } });
    const named = pr({ reviewRequests: { users: ["dawid"], teams: ["acme/devs"] } });
    const started = (state: ReturnType<typeof plan>): ReturnType<typeof plan> => ({ ...state, runs: state.runs.map((run) => ({ ...run, state: "needs-decision" })) });

    // Run now on the team request, then someone names you at the same commit.
    let state = started(plan({ config: optIn, results: { review: [teamOnly] }, state: emptyState(), now: NOW, me: "dawid" }));
    state = plan({ config: optIn, results: { review: [named] }, state, now: later(5), me: "dawid" });
    expect(states(state)).toEqual([["team-review", "aaaaaaa111", "needs-decision"]]);

    // Reviewed by name; the team request stays pending at the same commit.
    state = started(plan({ config: optIn, results: { review: [named] }, state: emptyState(), now: NOW, me: "dawid" }));
    state = plan({ config: optIn, results: { review: [teamOnly] }, state, now: later(5), me: "dawid" });
    expect(states(state)).toEqual([["draft-review", "aaaaaaa111", "needs-decision"]]);

    // A new push still asks again under the rule that matches it.
    state = plan({ config: optIn, results: { review: [{ ...teamOnly, headSha: "bbbbbbb222" }] }, state, now: later(10), me: "dawid" });
    expect(states(state)).toContainEqual(["team-review", "bbbbbbb222", "manual"]);
  });

  it("holds manual rules' matches as manual until Run now, not skipped", () => {
    const manual = config({ rules: [{ name: "draft-review", source: "review", prompt: "x", rerun: "manual" }] });
    const state = plan({ config: manual, results: { review: [pr()] }, state: emptyState(), now: NOW });
    expect(state.runs[0]).toMatchObject({ state: "manual", reason: "manual rule: use Run now" });
    expect(groupRuns(state.runs).map((group) => group.state)).toEqual(["manual"]);
  });

  it("moves a manual match an older version recorded as skipped to manual on the next poll", () => {
    const manual = config({ rules: [{ name: "draft-review", source: "review", prompt: "x", rerun: "manual" }] });
    let state = plan({ config: manual, results: { review: [pr()] }, state: emptyState(), now: NOW });
    state = { ...state, runs: state.runs.map((run) => ({ ...run, state: "skipped" as const })) };
    state = plan({ config: manual, results: { review: [pr()] }, state, now: later(5) });
    expect(states(state)).toEqual([["draft-review", "aaaaaaa111", "manual"]]);
  });

  it("closes a manual run once its PR leaves the source", () => {
    const manual = config({ rules: [{ name: "draft-review", source: "review", prompt: "x", rerun: "manual" }] });
    let state = plan({ config: manual, results: { review: [pr()] }, state: emptyState(), now: NOW });
    state = plan({ config: manual, results: { review: [] }, state, now: later(5) });
    expect(states(state)).toEqual([["draft-review", "aaaaaaa111", "done"]]);
  });

  it("tells your PRs by author, case-insensitively, and none while the login is unknown", () => {
    expect(isMine(pr({ author: "Dawid" }), "dawid")).toBe(true);
    expect(isMine(pr({ author: "kasia" }), "dawid")).toBe(false);
    expect(isMine(pr({ author: "dawid" }), undefined)).toBe(false);
    expect(isMine(pr({ author: "" }), "")).toBe(false);
    expect(isMine(undefined, "dawid")).toBe(false);
  });

  it("filters runs to yours or other people's, and counts only those that show without expanding", () => {
    const prs = [pr({ number: 1, author: "dawid" }), pr({ number: 2, author: "kasia" }), pr({ number: 3, author: "Dawid" })];
    let state = plan({ config: config(), results: { review: prs }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs.find((run) => run.itemKey === "acme/shop#3")!.id, { state: "done" }, NOW);
    const view = { ...state, me: "dawid" };
    expect(runsFor("mine", view).map((run) => run.itemKey).sort()).toEqual(["acme/shop#1", "acme/shop#3"]);
    expect(runsFor("review", view).map((run) => run.itemKey)).toEqual(["acme/shop#2"]);
    expect(runsFor("all", view)).toHaveLength(3);
    expect(whoseCounts(view)).toEqual({ all: 2, review: 1, mine: 1 });
  });

  it("lists only the chip's runs, but every run while searching or before the login is known", () => {
    const state = plan({ config: config(), results: { review: [pr({ number: 1, author: "dawid" }), pr({ number: 2, author: "kasia" })] }, state: emptyState(), now: NOW });
    const keys = (runs: Run[]) => runs.map((run) => run.itemKey).sort();
    expect(keys(listedRuns("mine", { ...state, me: "dawid" }, ""))).toEqual(["acme/shop#1"]);
    // A pasted link to someone else's PR must still find it while Mine is selected.
    expect(keys(listedRuns("mine", { ...state, me: "dawid" }, "acme/shop#2"))).toEqual(["acme/shop#1", "acme/shop#2"]);
    expect(keys(listedRuns("mine", state, ""))).toEqual(["acme/shop#1", "acme/shop#2"]);
  });

  it("keeps items from a source that failed to poll, and forgets items unseen for 7 days", () => {
    const first = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    const failedPoll = plan({ config: config(), results: {}, state: first, now: later(60) });
    expect(Object.keys(failedPoll.items)).toEqual(["acme/shop#7"]);
    const weekLater = plan({ config: config(), results: { review: [] }, state: first, now: later(8 * 24 * 60) });
    expect(weekLater).toEqual({ items: {}, runs: [] });
  });

  it("ignores sources without rules but still tracks the item", () => {
    const state = plan({ config: config({ rules: [] }), results: { review: [pr()] }, state: emptyState(), now: NOW });
    expect(state.runs).toEqual([]);
    expect(state.items["acme/shop#7"]!.sources).toEqual(["review"]);
  });
});

describe("plan: settling", () => {
  it("closes waiting runs of a PR that left its source (reviewed on GitHub, merged, closed)", () => {
    let state = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[0]!.id, { state: "needs-decision" }, NOW);
    state = plan({ config: config(), results: { review: [] }, state, now: later(5) });
    expect(state.runs[0]).toMatchObject({ state: "done", reason: "no longer in review: reviewed on GitHub, merged or closed" });
  });
  it("doesn't close runs when the source failed to poll, nor a running agent", () => {
    let state = plan({ config: config(), results: { review: [pr({ number: 1 }), pr({ number: 2 })] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[0]!.id, { state: "running" }, NOW);
    expect(plan({ config: config(), results: {}, state, now: later(5) }).runs.map((run) => run.state)).toEqual(["running", "queued"]);
    expect(plan({ config: config(), results: { review: [] }, state, now: later(5) }).runs.map((run) => run.state)).toEqual(["running", "done"]);
  });
  it("a dismissed PR isn't drafted again on later pushes", () => {
    let state = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[0]!.id, { state: "done", reason: DISMISSED }, NOW);
    state = plan({ config: config(), results: { review: [pr({ headSha: "bbbbbbb222" })] }, state, now: later(5) });
    expect(state.runs.map((run) => [run.version, run.state])).toEqual([["aaaaaaa111", "done"]]);
  });
});

describe("startable", () => {
  it("fills free slots with the oldest queued runs", () => {
    let state = plan({ config: config(), results: { review: [pr({ number: 1 }), pr({ number: 2 }), pr({ number: 3 })] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[1]!.id, { state: "running" }, later(1));
    expect(startable(state, 2).map((run) => run.itemKey)).toEqual(["acme/shop#1"]);
    expect(startable(state, 1)).toEqual([]);
  });
});

describe("requeue", () => {
  it("queues the current version again and refuses a running one", () => {
    let state = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[0]!.id, { state: "needs-decision" }, NOW);
    state = requeue(state, config(), "acme/shop#7", "draft-review", later(1));
    expect(states(state)).toEqual([["draft-review", "aaaaaaa111", "queued"]]);
    state = setRun(state, runId("acme/shop#7", "draft-review", "aaaaaaa111"), { state: "running" }, later(2));
    expect(() => requeue(state, config(), "acme/shop#7", "draft-review", later(3))).toThrow("Already running");
    expect(() => requeue(state, config(), "acme/shop#7", "nope", later(3))).toThrow("Unknown rule nope");
  });

  it("keeps a manual rule's Run now waiting for a clone across polls, and queues it once there is one", () => {
    const manual = config({ rules: [{ name: "self-review", source: "review", rerun: "manual", prompt: "Review {{pr.url}}" }] });
    const other = pr({ repo: "acme/api" });
    let state = plan({ config: manual, results: { review: [other] }, state: emptyState(), now: NOW });
    expect(state.runs[0]!.state).toBe("manual");
    state = requeue(state, manual, other.key, "self-review", later(1));
    state = plan({ config: manual, results: { review: [other] }, state, now: later(2) });
    expect(state.runs[0]).toMatchObject({ state: "no-checkout", reason: "no clone of acme/api on this machine" });
    const cloned = config({ ...manual, checkouts: { "acme/api": "/src/api" } });
    state = plan({ config: cloned, results: { review: [other] }, state, now: later(3) });
    expect(state.runs[0]!.state).toBe("queued");
  });
});

describe("renderPrompt", () => {
  it("fills placeholders and prepends the preamble", () => {
    const prompt = renderPrompt(config().rules[1]!, pr());
    expect(prompt).toMatch(/^You were started by paseo-inbox for https:\/\/github.com\/acme\/shop\/pull\/7 at aaaaaaa111\./);
    expect(prompt).toContain("Do not post to this PR");
    expect(prompt.endsWith("QA #7")).toBe(true);
  });
  it("leaves unknown placeholders as they are", () => {
    expect(renderPrompt({ ...config().rules[0]!, prompt: "{{nope}}" }, pr()).endsWith("{{nope}}")).toBe(true);
  });
  it("hands what is left on another person's PR to its author", () => {
    const prompt = renderPrompt(config().rules[1]!, { ...pr(), author: "konrad" }, "jacek");
    expect(prompt).toContain("@konrad wrote this PR and owns what is left on it");
    expect(prompt).toContain("never ask them to run or sign off QA");
  });
  it("leaves the author lines out for the human's own PR, a bot's, or an unknown login", () => {
    const owns = "owns what is left on it";
    expect(renderPrompt(config().rules[1]!, { ...pr(), author: "Jacek" }, "jacek")).not.toContain(owns);
    for (const author of ["dependabot[bot]", "app/copilot-swe-agent", "Copilot"]) expect(renderPrompt(config().rules[1]!, { ...pr(), author }, "jacek")).not.toContain(owns);
    expect(renderPrompt(config().rules[1]!, { ...pr(), author: "konrad" })).not.toContain(owns);
    expect(renderPrompt(config().rules[1]!, { ...pr(), author: "" }, "jacek")).not.toContain(owns);
  });
});

describe("groupRuns", () => {
  it("shows the latest run per item and rule, decisions first", () => {
    let state = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[0]!.id, { state: "needs-decision" }, NOW);
    state = plan({ config: config(), results: { review: [pr({ headSha: "bbbbbbb222" })], qa: [pr({ number: 9 })] }, state, now: later(5) });
    state = setRun(state, runId("acme/shop#9", "qa", "aaaaaaa111"), { state: "needs-decision" }, later(6));
    const groups = groupRuns(state.runs);
    expect(groups.map((group) => [group.state, group.runs.map((run) => run.itemKey)])).toEqual([
      ["needs-decision", ["acme/shop#9"]],
      ["queued", ["acme/shop#7"]],
    ]);
    expect(needsDecisionCount(state.runs, new Set())).toBe(1);
  });

  it("lists each group oldest first", () => {
    const run = (id: string, updatedAt: string): Run => ({ id, itemKey: `o/r#${id}`, source: "review", rule: "draft-review", version: "a", state: "needs-decision", updatedAt });
    const groups = groupRuns([run("new", later(9)), run("old", NOW), run("mid", later(4))]);
    expect(groups[0]!.runs.map((each) => each.id)).toEqual(["old", "mid", "new"]);
  });

  it("orders by arrival, so a revised run keeps its place", () => {
    const run = (id: string, createdAt: string | undefined, updatedAt: string): Run => ({ id, itemKey: `o/r#${id}`, source: "review", rule: "draft-review", version: "a", state: "needs-decision", ...(createdAt ? { createdAt } : {}), updatedAt });
    const groups = groupRuns([run("revised", NOW, later(9)), run("second", later(2), later(3)), run("legacy", undefined, later(5))]);
    expect(groups[0]!.runs.map((each) => each.id)).toEqual(["revised", "second", "legacy"]);
  });
});

describe("inboxSections", () => {
  const run = (id: string, over: Partial<Run> = {}): Run => ({ id, itemKey: `o/r#${id}`, source: "review", rule: "draft-review", version: "a", state: "needs-decision", agentId: `agent-${id}`, workspaceId: `w${id}`, updatedAt: NOW, ...over });
  const layout = (runs: Run[], shown: string[]) => inboxSections(groupRuns(runs), runs, new Set(shown)).map((section) => [section.id, section.runs.map((each) => each.id)]);

  it("splits reviews with a chat in the sidebar from untouched ones", () => {
    expect(layout([run("1"), run("2")], ["w2"])).toEqual([["in-review", ["2"]], ["needs-decision", ["1"]]]);
  });

  it("adds no empty section", () => {
    expect(layout([run("1")], [])).toEqual([["needs-decision", ["1"]]]);
    expect(layout([run("1")], ["w1"])).toEqual([["in-review", ["1"]]]);
  });

  it("moves only runs waiting on a decision", () => {
    expect(layout([run("1", { state: "running" }), run("2", { state: "done" })], ["w1", "w2"])).toEqual([["running", ["1"]], ["done", ["2"]]]);
  });

  it("keeps a PR in review when a push starts a new background run", () => {
    const old = run("old", { itemKey: "o/r#1", state: "stale" });
    const fresh = run("new", { itemKey: "o/r#1", version: "b", updatedAt: later(5) });
    expect(layout([old, fresh], ["wold"])).toEqual([["in-review", ["new"]]]);
    expect(chatFor(fresh, [old, fresh], new Set(["wold"]))?.agentId).toBe("agent-old");
  });

  it("opens the run's own chat before another run's of the same PR", () => {
    const own = run("own", { itemKey: "o/r#1" });
    const other = run("other", { itemKey: "o/r#1", rule: "qa", updatedAt: later(5) });
    expect(chatFor(own, [other, own], new Set(["wown", "wother"]))?.agentId).toBe("agent-own");
  });

  it("finds no chat in another PR's workspace, or without an agent", () => {
    expect(chatFor(run("1"), [run("1"), run("2")], new Set(["w2"]))).toBeNull();
    const agentless = run("1", { agentId: undefined });
    expect(chatFor(agentless, [agentless], new Set(["w1"]))).toBeNull();
  });
});

describe("chats across a replaced run", () => {
  const id = runId("acme/shop#7", "draft-review", "aaaaaaa111");
  const draft = { state: "needs-decision" as const, reason: "review drafted: approve · 90% · 2 nit" };
  const started = (n: number) => ({ ...draft, agentId: `a${n}`, workspaceId: `w${n}` });
  const first = () => setRun(plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW }), id, started(1), NOW);
  const only = (state: ReturnType<typeof plan>, runKey = id) => state.runs.find((run) => run.id === runKey)!;

  it("keeps a chat open through Reruns at the same head", () => {
    let state = first();
    for (const n of [2, 3]) {
      state = requeue(state, config(), "acme/shop#7", "draft-review", later(n));
      expect(only(state).agentId).toBeUndefined();
      state = setRun(state, id, started(n), later(n));
    }
    const shown = new Set(["w1"]);
    expect(chatFor(only(state), state.runs, shown)).toEqual({ agentId: "a1", workspaceId: "w1" });
    expect(inboxSections(groupRuns(state.runs), state.runs, shown).map((section) => section.id)).toEqual(["in-review"]);
    expect(bulkPostable(only(state), state.runs, shown)).toBe(false);
    expect(chatFor(only(state), state.runs, new Set(["w1", "w2", "w3"]))?.agentId).toBe("a3");
  });

  it("keeps it while a Rerun waits for a clone, across polls", () => {
    const noClone = config({ checkouts: {} });
    const manual = config({ ...noClone, rules: config().rules.map((rule) => ({ ...rule, rerun: "manual" as const })) });
    let state = requeue(first(), noClone, "acme/shop#7", "draft-review", later(1));
    // Same head, so the poll replaces the held run under its id: first with another reason, then as is.
    state = setRun(state, id, { reason: "changed" }, later(2));
    state = plan({ config: manual, results: { review: [pr()] }, state, now: later(3) });
    expect(only(state).state).toBe("no-checkout");
    expect(only(state).reason).not.toBe("changed");
    expect(chatFor(only(state), state.runs, new Set(["w1"]))?.agentId).toBe("a1");
  });

  it("keeps the chat of a run that a moved review replaces", () => {
    const at = runId("acme/shop#7", "draft-review", "bbbbbbb222");
    const state = first();
    const existing: Run = { ...only(state), id: at, version: "bbbbbbb222", ...started(2) };
    const moved = moveRun({ ...state, runs: [...state.runs, existing] }, id, "bbbbbbb222", later(1));
    expect(chatFor(only(moved.state, at), moved.state.runs, new Set(["w2"]))?.agentId).toBe("a2");
  });
});

describe("bulkPostable", () => {
  const run = (id: string, over: Partial<Run> = {}): Run => ({ id, itemKey: "o/r#1", source: "review", rule: "draft-review", version: "a", state: "needs-decision", reason: "review drafted: approve · 90% · 2 nit", agentId: `agent-${id}`, workspaceId: `w${id}`, updatedAt: NOW, ...over });
  const mine = run("1");
  const older = run("0", { state: "stale" });

  it("takes a draft with no chat in the sidebar", () => expect(bulkPostable(mine, [mine, older], new Set())).toBe(true));
  it("leaves out a draft whose own chat is in the sidebar", () => expect(bulkPostable(mine, [mine], new Set(["w1"]))).toBe(false));
  it("leaves out a draft whose PR has an older run's chat in the sidebar", () => expect(bulkPostable(mine, [mine, older], new Set(["w0"]))).toBe(false));
  it("leaves out runs without a draft or not waiting on a decision", () => {
    expect(bulkPostable(run("1", { reason: undefined }), [], new Set())).toBe(false);
    expect(bulkPostable(run("1", { state: "done" }), [], new Set())).toBe(false);
  });
});

describe("needsDecisionCount", () => {
  const run = (id: string, state: Run["state"], workspaceId?: string): Run => ({ id, itemKey: `o/r#${id}`, source: "review", rule: "draft-review", version: "a", state, workspaceId, updatedAt: NOW });
  const runs = [run("1", "needs-decision", "w1"), run("2", "needs-decision", "w2"), run("3", "needs-decision"), run("4", "queued", "w1")];

  it("counts runs waiting on a decision", () => {
    expect(needsDecisionCount(runs, new Set())).toBe(3);
  });

  it("leaves out runs in snoozed workspaces", () => {
    expect(needsDecisionCount(runs, new Set(["w2"]))).toBe(2);
    expect(needsDecisionCount(runs, new Set(["w1", "w2"]))).toBe(1);
  });
});

describe("opensReview", () => {
  const view = { reviewRules: config().rules.filter(draftsReviews).map((rule) => rule.name) };
  const at = (state: Run["state"], rule = "draft-review", reason?: string): Run => ({ id: "r", itemKey: "o/r#1", source: "review", rule, version: "a", state, reason, updatedAt: NOW });

  it("knows which rules draft reviews", () => {
    expect(view.reviewRules).toEqual(["draft-review"]);
  });

  it("opens a review rule's run while it is queued or drafting", () => {
    expect(opensReview(at("running"), view)).toBe(true);
    expect(opensReview(at("queued"), view)).toBe(true);
    expect(opensReview(at("running", "qa"), view)).toBe(false);
    expect(opensReview(at("running"), null)).toBe(false);
  });

  it("opens a drafted review, and not a finished run that never drafted one", () => {
    expect(opensReview(at("needs-decision", "draft-review", "review drafted: approve · 90%"), view)).toBe(true);
    expect(opensReview(at("needs-decision", "draft-review", "turn ended without a draft"), view)).toBe(false);
  });

  it("opens a dismissed run whose draft is still saved", () => {
    expect(opensReview(at("done", "draft-review", DISMISSED), view)).toBe(false);
    expect(opensReview(at("done", "draft-review", DISMISSED), { ...view, drafts: ["r"] })).toBe(true);
  });
});

describe("runningDetail", () => {
  const view = { reviewRules: ["draft-review"] };
  const at = (rule: string, reason?: string): Run => ({ id: "r", itemKey: "o/r#1", source: "review", rule, version: "a", state: "running", reason, updatedAt: NOW });

  it("says a review rule's run is drafting, and any other rule's run is only running", () => {
    expect(runningDetail(at("draft-review"), view)).toBe("Drafting the review · draft-review");
    expect(runningDetail(at("qa"), view)).toBe("Running · qa");
    expect(runningDetail(at("draft-review"), null)).toBe("Running · draft-review");
  });

  it("puts the run's reason in place of its rule", () => {
    expect(runningDetail(at("draft-review", "read-only run: author is not a member"), view)).toBe("Drafting the review · read-only run: author is not a member");
  });
});

describe("reviewPill", () => {
  const run = (id: string, patch: Partial<Run>): Run => ({ id, itemKey: "o/r#1", source: "review", rule: "draft-review", version: "a", state: "needs-decision", agentId: "agent", workspaceId: "w", updatedAt: NOW, ...patch });

  it("opens the drafted review, then marks it posted", () => {
    expect(reviewPill([run("r", { reason: "review drafted: request-changes · 70% · 1 blocker" })], null, "agent")).toEqual({ runId: "r", posted: false, postAs: null, cantPost: "the draft isn't ready yet" });
    expect(reviewPill([run("r", { state: "done", reason: "review posted: https://x" })], null, "agent")).toEqual({ runId: "r", posted: true, postAs: null, cantPost: null });
  });

  it("offers posting only while the server lists the draft as postable, with its verdict", () => {
    const drafted = run("r", { reason: "review drafted: request-changes · 70% · 1 blocker" });
    expect(reviewPill([drafted], { postable: { r: "comment" } }, "agent")).toEqual({ runId: "r", posted: false, postAs: "comment", cantPost: null });
    expect(reviewPill([drafted], { postable: { other: "approve" } }, "agent")?.postAs).toBeNull();
    // A posted run never offers posting again, whatever a stale view says.
    expect(reviewPill([run("r", { state: "done", reason: "review posted: https://x" })], { postable: { r: "approve" } }, "agent")?.postAs).toBeNull();
  });

  it("has no pill while drafting, or for a run that ended without a draft", () => {
    expect(reviewPill([run("r", { state: "running" })], null, "agent")).toBeNull();
    expect(reviewPill([run("r", { reason: "turn ended without a draft" })], null, "agent")).toBeNull();
    expect(reviewPill([run("r", { reason: "review drafted: approve · 90%" })], null, "someone-else")).toBeNull();
  });

  it("opens a dismissed draft that is still saved", () => {
    const dismissed = run("r", { state: "done", reason: DISMISSED });
    expect(reviewPill([dismissed], { drafts: [] }, "agent")).toBeNull();
    expect(reviewPill([dismissed], { drafts: ["r"] }, "agent")).toEqual({ runId: "r", posted: false, postAs: null, cantPost: "dismissed" });
  });

  it("comes back with the unposted draft when the review is requested again", () => {
    expect(reviewPill([run("r", { reason: "review requested again by @dana: your draft is back" })], null, "agent")).toEqual({ runId: "r", posted: false, postAs: null, cantPost: "the draft isn't ready yet" });
    expect(reviewPill([run("r", { state: "queued", reason: "review requested again by @dana" })], null, "agent")).toBeNull();
  });

  it("follows the agent's latest run when its review moved to a new head", () => {
    const runs = [run("old", { state: "done", reason: "comments moved to bbbbbbb" }), run("new", { reason: "review moved to bbbbbbb from aaaaaaa" })];
    expect(reviewPill(runs, null, "agent")).toEqual({ runId: "new", posted: false, postAs: null, cantPost: "the draft isn't ready yet" });
  });

  it("says why a draft can't be posted instead of hiding Post", () => {
    const stale = run("old", { state: "stale", reason: "new push bbbbbbb" });
    const view = { drafts: ["old"] };
    const why = (...later: Run[]) => reviewPill([stale, ...later], view, "agent")?.cantPost;
    expect(why()).toBe("the PR moved on (new push bbbbbbb): post it from the review");
    expect(why(run("new", { version: "b", agentId: "next", state: "running" }))).toBe("a newer review is being drafted");
    expect(why(run("new", { version: "b", agentId: "next", reason: "review drafted: approve · 90%" }))).toBe("a newer draft is waiting");
    expect(why(run("new", { version: "b", agentId: "next", state: "done", reason: "review posted: https://x" }))).toBe("a newer review is posted");
    // Another rule's run on the same PR is a different review.
    expect(why(run("qa", { rule: "qa", agentId: "next", state: "done", reason: "review posted: https://x" }))).toBe("the PR moved on (new push bbbbbbb): post it from the review");
    expect(reviewPill([run("r", { state: "done", reason: "reviewed on GitHub" })], { drafts: ["r"] }, "agent")?.cantPost).toBe("reviewed on GitHub");
  });
});

describe("matchesQuery", () => {
  const run: Run = { id: "r", itemKey: "acme/shop#7", source: "review", rule: "draft-review", version: "a", state: "done", reason: DISMISSED, updatedAt: NOW };
  const item = { ...pr(), title: "Fix the checkout total", author: "dawid", labels: ["needs-qa"] };

  it("matches every term against key, title, author, labels, rule and reason, ignoring case", () => {
    expect(matchesQuery(run, item, "checkout FIX")).toBe(true);
    expect(matchesQuery(run, item, "shop#7 dawid")).toBe(true);
    expect(matchesQuery(run, item, "needs-qa dismissed")).toBe(true);
    expect(matchesQuery(run, item, "checkout refund")).toBe(false);
    expect(matchesQuery(run, undefined, "acme")).toBe(true);
  });

  it("matches a pasted PR link to that PR only, even with a comment anchor", () => {
    expect(matchesQuery(run, item, "https://github.com/Acme/shop/pull/7#issuecomment-1")).toBe(true);
    expect(matchesQuery(run, item, "https://github.com/acme/shop/pull/70")).toBe(false);
    expect(matchesQuery(run, item, "acme/shop#7")).toBe(true);
  });
});

describe("reviewRunFor", () => {
  const view = { reviewRules: ["draft-review"], drafts: [] };
  const run = (id: string, patch: Partial<Run>): Run => ({ id, itemKey: "acme/shop#7", source: "review", rule: "draft-review", version: "a", state: "done", updatedAt: NOW, ...patch });

  it("picks the PR's newest run that opens a review, by link or owner/repo#N", () => {
    const runs = [
      run("old", { reason: "review posted: x" }),
      run("new", { state: "needs-decision", reason: "review approve 80%", updatedAt: later(5) }),
      run("qa", { rule: "qa", state: "running", updatedAt: later(9) }),
      run("other", { itemKey: "acme/shop#8", state: "needs-decision", reason: "review x", updatedAt: later(9) }),
    ];
    expect(reviewRunFor(runs, view, "https://github.com/Acme/shop/pull/7")?.id).toBe("new");
    expect(reviewRunFor(runs, view, "acme/shop#7")?.id).toBe("new");
  });

  it("is null for a PR without a review run or a ref that is not a PR", () => {
    const runs = [run("qa", { rule: "qa", state: "running" })];
    expect(reviewRunFor(runs, view, "acme/shop#7")).toBeNull();
    expect(reviewRunFor(runs, view, "acme/shop#9")).toBeNull();
    expect(reviewRunFor(runs, view, "not a pr")).toBeNull();
  });
});

describe("failureStatus", () => {
  const failed = (patch: Partial<Run>): Run => ({ id: "r", itemKey: "acme/shop#7", source: "review", rule: "review", version: "abc", state: "failed", updatedAt: NOW, ...patch });
  it("says whether the agent never started or failed later, without repeating that in the detail", () => {
    expect(failureStatus(failed({ reason: "could not start the agent: checkout-pr failed" }))).toEqual({ label: "Didn't start", tone: "danger", detail: "checkout-pr failed" });
    expect(failureStatus(failed({ reason: "rule removed from inbox.json" }))).toEqual({ label: "Didn't start", tone: "danger", detail: "rule removed from inbox.json" });
    expect(failureStatus(failed({ agentId: "a", reason: "agent closed before it finished" }))).toEqual({ label: "Agent failed", tone: "danger", detail: "agent closed before it finished" });
    expect(failureStatus(failed({ agentId: "a" }))).toEqual({ label: "Agent failed", tone: "danger", detail: null });
    expect(failureStatus(failed({ agentId: "a", reason: "canceled: stopped by the user" }))).toEqual({ label: "Canceled", tone: "muted", detail: "stopped by the user" });
  });
  it("is null for runs that didn't fail", () => {
    expect(failureStatus(failed({ state: "done" }))).toBeNull();
  });
});

describe("doneStatus", () => {
  const done = (reason?: string): Run => ({ id: "r", itemKey: "acme/shop#7", source: "review", rule: "review", version: "abc", state: "done", updatedAt: NOW, ...(reason ? { reason } : {}) });
  it("names how a done run ended, with only what the pill doesn't say as detail", () => {
    expect(doneStatus(done("review posted: https://github.com/acme/shop/pull/7#r1"))).toEqual({ label: "Posted", tone: "success", detail: "https://github.com/acme/shop/pull/7#r1" });
    expect(doneStatus(done(DISMISSED))).toEqual({ label: "Dismissed", tone: "muted", detail: null });
    expect(doneStatus(done("handed off to @ana: https://x"))).toEqual({ label: "Handed off", tone: "muted", detail: "@ana: https://x" });
    expect(doneStatus(done("comments moved to abc1234"))).toEqual({ label: "Moved", tone: "muted", detail: "abc1234" });
    expect(doneStatus(done(explainedReason("review", { state: "merged", reviewedByMe: true })))).toEqual({ label: "Merged", tone: "success", detail: null });
    expect(doneStatus(done(explainedReason("review", { state: "closed", reviewedByMe: false })))).toEqual({ label: "Closed", tone: "danger", detail: null });
    expect(doneStatus(done(explainedReason("review", { state: "open", reviewedByMe: true })))?.label).toBe("Reviewed on GitHub");
    expect(doneStatus(done(explainedReason("review", { state: "open", reviewedByMe: false })))).toEqual({ label: "Left source", tone: "muted", detail: "review request or label removed" });
    expect(doneStatus(done("no longer in review: reviewed on GitHub, merged or closed"))?.label).toBe("Left source");
    expect(doneStatus(done())).toEqual({ label: "Done", tone: "muted", detail: null });
  });
  it("is null for runs that aren't done", () => {
    expect(doneStatus({ ...done(DISMISSED), state: "stale" })).toBeNull();
  });
});

describe("prLink", () => {
  it("opens PR links and PR sub-pages", () => {
    expect(prLink("https://github.com/o/r/pull/12")).toEqual({ ref: "o/r#12", maybeIssue: false });
    expect(prLink("https://github.com/o/r.js/pull/12/files#diff-1")).toEqual({ ref: "o/r.js#12", maybeIssue: false });
  });
  it("treats an issues link, which #123 shorthand resolves to, as maybe a PR", () => {
    expect(prLink("https://github.com/o/r/issues/7")).toEqual({ ref: "o/r#7", maybeIssue: true });
  });
  it("leaves other links alone", () => {
    for (const url of ["https://github.com/o/r", "https://github.com/o/r/pulls", "https://github.com/o/r/pull/12x", "https://gitlab.com/o/r/pull/1", "http://github.com/o/r/pull/1"]) {
      expect(prLink(url)).toBeNull();
    }
  });
});
