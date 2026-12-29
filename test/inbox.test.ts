import { describe, expect, it, vi } from "vitest";
import { bulkPostNote, followStep, caughtUpLine, caughtUpTab, followRun, followTarget, renderedRows, rowVerdict, tabOf, whoseTabCounts, decisionQueue, cardBrief, clampQueueWidth, deckPosition, draftless, failureText, firstMatchTab, deckQueue, DelayedPosts, inReviewCount, isPutOff, mainAction, newCommits, otherVerdicts, postingText, putOffCount, queueNotice, queueTabs, releasedSwipe, runDetailText, runPill, shownTabs, stepCursor } from "../shared/deck";
import { ReviewDraftSchema, type ReviewDraft } from "../shared/review";
import { bulkPostable, chatFor, drafted, moveRun, ConfigSchema, DISMISSED, doneStatus, failureStatus, draftsReviews, explainedReason, globToRegExp, groupRuns, isMine, listedRuns, runsFor, matchesQuery, mismatch, needsDecisionCount, opensReview, plan, prLink, renderPrompt, requeue, reviewPill, reviewRunFor, runId, runningDetail, setRun, startable, type Run } from "../shared/inbox";
import { config, emptyState, later, NOW, pr } from "./fixtures";
import { tag } from "../shared/hosts";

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

  it("leaves a review the human took over for its chat to follow, and queues nothing at the new head", () => {
    let state = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs[0]!.id, { state: "needs-decision", agentId: "a1", takenOver: true }, NOW);
    state = plan({ config: config(), results: { review: [pr({ headSha: "bbbbbbb222" })] }, state, now: later(5) });
    expect(states(state)).toEqual([["draft-review", "aaaaaaa111", "needs-decision"]]);
    // A non-review rule's run taken over goes stale as usual.
    const qa = pr({ labels: ["needs-qa"] });
    let other = plan({ config: config(), results: { qa: [qa] }, state: emptyState(), now: NOW });
    other = setRun(other, other.runs[0]!.id, { state: "needs-decision", agentId: "a1", takenOver: true }, NOW);
    other = plan({ config: config(), results: { qa: [{ ...qa, headSha: "bbbbbbb222" }] }, state: other, now: later(5) });
    expect(states(other)).toEqual([
      ["qa", "aaaaaaa111", "stale"],
      ["qa", "bbbbbbb222", "queued"],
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

  it("filters runs to yours or other people's", () => {
    const prs = [pr({ number: 1, author: "dawid" }), pr({ number: 2, author: "kasia" }), pr({ number: 3, author: "Dawid" })];
    let state = plan({ config: config(), results: { review: prs }, state: emptyState(), now: NOW });
    state = setRun(state, state.runs.find((run) => run.itemKey === "acme/shop#3")!.id, { state: "done" }, NOW);
    const view = { ...state, me: "dawid" };
    expect(runsFor("mine", view).map((run) => run.itemKey).sort()).toEqual(["acme/shop#1", "acme/shop#3"]);
    expect(runsFor("review", view).map((run) => run.itemKey)).toEqual(["acme/shop#2"]);
    expect(runsFor("all", view)).toHaveLength(3);
  });

  it("lists only the chip's runs, but every run while searching or before the login is known", () => {
    const state = plan({ config: config(), results: { review: [pr({ number: 1, author: "dawid" }), pr({ number: 2, author: "kasia" })] }, state: emptyState(), now: NOW });
    const keys = (runs: Run[]) => runs.map((run) => run.itemKey).sort();
    expect(keys(listedRuns("mine", { ...state, me: "dawid" }, ""))).toEqual(["acme/shop#1"]);
    // A pasted link to someone else's PR must still find it while Mine is selected.
    expect(keys(listedRuns("mine", { ...state, me: "dawid" }, "acme/shop#2"))).toEqual(["acme/shop#1", "acme/shop#2"]);
    expect(keys(listedRuns("mine", state, ""))).toEqual(["acme/shop#1", "acme/shop#2"]);
  });

  it("lists only the picked category's runs, but every run while searching", () => {
    const state = plan({ config: config(), results: { review: [pr({ number: 1 }), pr({ repo: "acme/blog", number: 2 })] }, state: emptyState(), now: NOW });
    const keys = (runs: Run[]) => runs.map((run) => run.itemKey).sort();
    const shopOnly = (prOf: { repo: string } | undefined) => prOf?.repo === "acme/shop";
    expect(keys(listedRuns("all", state, "", shopOnly))).toEqual(["acme/shop#1"]);
    expect(keys(listedRuns("all", { ...state, me: "dawid" }, "", shopOnly))).toEqual(["acme/shop#1"]);
    // A pasted link to a PR outside the category must find its run, not offer to queue a new one.
    expect(keys(listedRuns("all", state, "https://github.com/acme/blog/pull/2", shopOnly))).toEqual(["acme/blog#2", "acme/shop#1"]);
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
    expect(prompt).toContain("what is wrong or missing, not how to solve it");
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

describe("chatFor", () => {
  const run = (id: string, over: Partial<Run> = {}): Run => ({ id, itemKey: `o/r#${id}`, source: "review", rule: "draft-review", version: "a", state: "needs-decision", agentId: `agent-${id}`, workspaceId: `w${id}`, updatedAt: NOW, ...over });

  it("finds the chat of an older run of the PR when a push starts a new background run", () => {
    const old = run("old", { itemKey: "o/r#1", state: "stale" });
    const fresh = run("new", { itemKey: "o/r#1", version: "b", updatedAt: later(5) });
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
    // Only a waiting newer draft gives the item somewhere to go.
    expect(reviewPill([stale, run("new", { version: "b", agentId: "next", reason: "review drafted: approve · 90%" })], view, "agent")?.newer).toBe("new");
    expect(reviewPill([stale, run("new", { version: "b", agentId: "next", state: "running" })], view, "agent")?.newer).toBeUndefined();
    expect(reviewPill([stale], view, "agent")?.newer).toBeUndefined();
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
  it("carries a link to one comment or review, so the screen opens at it", () => {
    for (const url of [
      "https://github.com/o/r/pull/12#issuecomment-7663176150",
      "https://github.com/o/r/pull/12#discussion_r123",
      "https://github.com/o/r/pull/12/files#r123",
      "https://github.com/o/r/pull/12#pullrequestreview-456",
    ]) {
      expect(prLink(url)).toEqual({ ref: "o/r#12", maybeIssue: false, comment: url });
    }
    const issueComment = "https://github.com/o/r/issues/7#issuecomment-1";
    expect(prLink(issueComment)).toEqual({ ref: "o/r#7", maybeIssue: true, comment: issueComment });
  });
  it("leaves other links alone", () => {
    for (const url of ["https://github.com/o/r", "https://github.com/o/r/pulls", "https://github.com/o/r/pull/12x", "https://gitlab.com/o/r/pull/1", "http://github.com/o/r/pull/1"]) {
      expect(prLink(url)).toBeNull();
    }
  });
});

describe("draftless", () => {
  it("shows the reviewer at work while a run is queued or running", () => {
    expect(draftless({ state: "queued" })).toEqual({ kind: "drafting", title: "Waiting for a free slot" });
    expect(draftless({ state: "running" })).toEqual({ kind: "drafting", title: "The reviewer is drafting this review" });
  });

  it("offers Rerun for a run the plugin lost track of when it restarted", () => {
    expect(draftless({ state: "needs-decision", reason: "plugin restarted while it ran" })).toEqual({
      kind: "missing",
      text: "No review draft for this run (plugin restarted while it ran). Rerun to draft it.",
    });
    expect(draftless({ state: "failed" })).toEqual({ kind: "missing", text: "No review draft for this run. Rerun to draft it." });
  });
});

describe("the cards and the split view", () => {
  const run = (id: string, over: Partial<Run> = {}): Run => ({ id, itemKey: `o/r#${id}`, source: "review", rule: "draft-review", version: "a", state: "needs-decision", createdAt: later(Number(id)), updatedAt: later(Number(id)), ...over });
  const ids = (runs: readonly Run[]) => runs.map((each) => each.id);

  it("deals Needs a decision oldest first, without put-off runs, posting ones or snoozed workspaces", () => {
    const runs = [run("3"), run("1", { putOffAt: later(20) }), run("2", { workspaceId: "w2" }), run("4"), run("5", { state: "running" })];
    expect(ids(deckQueue(runs))).toEqual(["2", "3", "4"]);
    expect(ids(deckQueue(runs, { snoozed: new Set(["w2"]), hidden: new Set(["4"]) }))).toEqual(["3"]);
    expect(putOffCount(runs)).toBe(1);
    expect(ids(deckQueue(runs, { showPutOff: true }))).toEqual(["2", "3", "4", "1"]);
  });

  it("skips decisions whose PR has a chat in the sidebar, an earlier run's chat too, and counts them under an empty deck", () => {
    const runs = [run("1", { agentId: "a1", workspaceId: "w1" }), run("2", { agentId: "a2", workspaceId: "w2", putOffAt: later(20) }), run("3"), { ...run("4", { state: "done", rule: "fix", agentId: "a4", workspaceId: "w4" }), itemKey: "o/r#3" }];
    const shown = new Set(["w1", "w2", "w4"]);
    expect(ids(deckQueue(runs, { shown, showPutOff: true }))).toEqual([]);
    expect(inReviewCount(runs, { shown })).toBe(3);
    expect(putOffCount(runs, { shown })).toBe(0);
    expect(ids(deckQueue(runs, { shown: new Set(["w2"]) }))).toEqual(["1", "3"]);
    expect(caughtUpLine([run("5", { state: "running" })], 1, 2)).toBe("2 in review · 1 running · 1 put off");
  });

  it("follows a Later or Undo made here before the server shows it, and puts a failed post first", () => {
    const runs = [run("1"), run("2"), run("3", { putOffAt: later(30) })];
    const overrides = new Map([
      ["1", true],
      ["3", false],
    ]);
    expect(ids(deckQueue(runs, { overrides }))).toEqual(["2", "3"]);
    expect(ids(deckQueue(runs, { overrides, front: "3" }))).toEqual(["3", "2"]);
    expect(isPutOff(runs[0]!, overrides)).toBe(true);
    expect(isPutOff(runs[2]!)).toBe(true);
  });

  it("moves through the cards with Back and Next, and fills a posted card's place with the one after it", () => {
    const runs = [run("1"), run("2"), run("3")];
    const start = { id: null, index: 0 };
    expect(deckPosition(runs, start)).toBe(0);
    expect(stepCursor(runs, start, -1)).toBeNull();
    const second = stepCursor(runs, start, 1)!;
    expect(second).toEqual({ id: "2", index: 1 });
    const last = stepCursor(runs, second, 1)!;
    expect(stepCursor(runs, last, 1)).toBeNull();
    expect(stepCursor(runs, last, -1)).toEqual({ id: "2", index: 1 });
    // 2 of 3 posted: the card after it takes its place; 3 of 3 posted: the one before it is last now.
    expect(deckPosition([run("1"), run("3")], second)).toBe(1);
    expect(deckPosition([run("1"), run("2")], last)).toBe(1);
    // A new draft joins at the end and the card on screen stays up.
    expect(deckPosition([...runs, run("4")], second)).toBe(1);
    expect(deckPosition([], second)).toBe(-1);
  });

  it("keeps put-off decisions in arrival order in the queue; only the deck sends them to the back", () => {
    const runs = [run("1", { putOffAt: later(50) }), run("2", { putOffAt: later(40) }), run("3"), run("4", { state: "queued" }), run("5", { state: "failed" }), run("6", { state: "skipped" })];
    expect(ids(groupRuns(runs)[0]!.runs)).toEqual(["1", "2", "3"]);
    const overrides = new Map([["3", true]]);
    const tabs = queueTabs(runs, { overrides });
    expect(ids(tabs.decide)).toEqual(["1", "2", "3"]);
    expect(ids(decisionQueue(runs, { overrides }))).toEqual(["2", "1", "3"]);
    expect(ids(tabs.progress)).toEqual(["4"]);
    expect(ids(tabs.history)).toEqual(["5"]);
    expect(needsDecisionCount(runs, new Set())).toBe(3);
  });

  it("says what still moves under an empty deck", () => {
    expect(caughtUpLine([run("1", { state: "running" }), run("2", { state: "running" }), run("3", { state: "queued" })], 3)).toBe("2 running · 1 queued · 3 put off");
    expect(caughtUpLine([run("1", { state: "manual" })], 0)).toBe("1 waiting for Run now");
    expect(caughtUpLine([], 0)).toBe("");
  });

  it("always posts the drafted verdict, but opens the review for a stale or missing draft and offers nothing while it is revised", () => {
    expect(mainAction({ verdict: "request-changes", stale: false, revising: false })).toEqual({ kind: "post", verdict: "request-changes", label: "Post request changes" });
    expect(mainAction({ verdict: "approve", stale: true, revising: false })).toEqual({ kind: "open", label: "Open review", why: "New commits since this draft" });
    expect(mainAction({ verdict: null, stale: false, revising: false })).toMatchObject({ kind: "open" });
    expect(mainAction({ verdict: "approve", stale: false, revising: true })).toEqual({ kind: "none", why: "The reviewer is revising this draft" });
    expect(newCommits(run("1"), pr({ headSha: "b" }))).toBe(true);
    expect(newCommits(run("1"), pr({ headSha: "a" }))).toBe(false);
    expect(postingText("approve", 212)).toBe("Posting approve on #212");
  });

  const draft = (over: Partial<ReviewDraft> = {}): ReviewDraft =>
    ReviewDraftSchema.parse({
      runId: "r",
      itemKey: "o/r#1",
      version: "a",
      createdAt: NOW,
      verdict: "request-changes",
      confidence: 71,
      reasoning: "Totals change for multi-currency carts and nothing covers it. The rest is fine.",
      summary: "## What it does\n\nMoves **discount**, tax and rounding into one [totals](x) module.\n\nMore detail.",
      comments: [
        { id: "c1", path: "tests/totals.test.ts", line: 12, body: "No case for zero-decimal currencies.", severity: null },
        { id: "c2", path: "src/checkout/totals.ts", line: 88, body: "Tax is applied after the discount.\nSecond line.", severity: "blocker" },
        { id: "c3", path: "src/a.ts", line: 3, body: "Dropped", severity: "blocker", status: "dropped" },
        { id: "c4", path: "src/b.ts", line: null, body: "Whole-file nit", severity: "nit" },
        { id: "c5", path: "src/c.ts", line: 1, body: "Someone said it already", severity: "minor", raised: 9 },
      ],
      ...over,
    });

  it("briefs a draft: the deciding reason, the summary's first paragraph, blockers first", () => {
    const brief = cardBrief(draft());
    expect(brief.reason).toBe("Totals change for multi-currency carts and nothing covers it.");
    expect(brief.excerpt).toBe("Moves discount, tax and rounding into one totals module.");
    expect(brief.check.map((item) => [item.severity, item.where, item.text])).toEqual([
      ["blocker", "src/checkout/totals.ts:88", "Tax is applied after the discount."],
      ["nit", "src/b.ts", "Whole-file nit"],
      [null, "tests/totals.test.ts:12", "No case for zero-decimal currencies."],
    ]);
  });

  it("offers the other verdicts in the menu, flags approving over blockers, and none on your own PR", () => {
    expect(otherVerdicts(draft(), false)).toEqual([
      { verdict: "approve", label: "Post as approve", hint: "Approving over 1 blocker" },
      { verdict: "comment", label: "Post as comment", hint: null },
    ]);
    expect(otherVerdicts(draft(), true)).toEqual([]);
  });
});

describe("matchesQuery on another host's run", () => {
  it("matches a pasted link to a run whose ids carry its host", () => {
    const remote: Run = { id: tag("s1", "o/r#1|draft-review|a"), itemKey: tag("s1", "o/r#1"), source: "review", rule: "draft-review", version: "a", state: "needs-decision", createdAt: NOW, updatedAt: NOW };
    expect(matchesQuery(remote, undefined, "https://github.com/o/r/pull/1")).toBe(true);
    expect(matchesQuery(remote, undefined, "o/r#2")).toBe(false);
  });
});

describe("the queue", () => {
  const run = (id: string, over: Partial<Run> = {}): Run => ({ id, itemKey: `o/r#${id}`, source: "review", rule: "draft-review", version: "a", state: "needs-decision", createdAt: later(Number(id)), updatedAt: later(Number(id)), ...over });
  const ids = (runs: readonly Run[]) => runs.map((each) => each.id);
  const runs = [
    run("1"),
    run("2", { state: "done", reason: "review posted: https://x", updatedAt: later(50) }),
    run("3", { state: "failed", reason: "agent exited", updatedAt: later(60) }),
    run("4", { state: "done", reason: DISMISSED, updatedAt: later(40) }),
    run("5", { state: "done", reason: DISMISSED, updatedAt: later(70) }),
    run("6", { state: "running" }),
    run("7", { state: "skipped", reason: "no rule matched" }),
    run("8", { state: "no-checkout", updatedAt: later(10) }),
    run("9", { state: "manual", updatedAt: later(30) }),
    run("10", { state: "stale", updatedAt: later(20) }),
    run("11", { state: "queued" }),
  ];

  it("splits runs into To decide, In progress, History and Dismissed, settled tabs newest first", () => {
    const tabs = queueTabs(runs);
    expect(ids(tabs.decide)).toEqual(["1", "9"]);
    expect(ids(tabs.progress)).toEqual(["6", "11"]);
    expect(ids(tabs.history)).toEqual(["3", "2", "10", "8"]);
    expect(ids(tabs.dismissed)).toEqual(["5", "4"]);
  });

  it("lists runs waiting for Run now in To decide after the drafts, and leaves them out of the cards", () => {
    const waiting = [run("1", { state: "manual" }), run("2"), run("3", { state: "manual" })];
    expect(ids(queueTabs(waiting).decide)).toEqual(["2", "1", "3"]);
    expect(ids(deckQueue(waiting))).toEqual(["2"]);
  });

  it("keeps a decision in a snoozed workspace out of To decide except while searching; a post on its way stays out", () => {
    const waiting = [run("1", { workspaceId: "w1" }), run("2")];
    const options = { snoozed: new Set(["w1"]), hidden: new Set(["2"]) };
    expect(ids(queueTabs(waiting, options).decide)).toEqual([]);
    expect(ids(queueTabs(waiting, { ...options, searching: true }).decide)).toEqual(["1"]);
  });

  it("follows a started run once the list shows it, unless you moved since you pressed the button", () => {
    const old = run("1", { itemKey: "o/r#9", state: "failed", updatedAt: later(1) });
    const rerun = run("2", { itemKey: "o/r#9", state: "queued", updatedAt: later(5) });
    // The refresh moved the run out of History: that is not your move, so it still follows.
    const tabs = queueTabs([rerun]);
    expect(followStep([old, rerun], { itemKey: "o/r#9", rule: "draft-review", at: 3 }, 3, tabs)).toEqual({ kind: "go", run: rerun, tab: "progress", query: null });
    // A filter or search hides it: the queue searches for its PR.
    expect(followStep([old, rerun], { itemKey: "o/r#9", at: 3 }, 3, queueTabs([]))).toEqual({ kind: "go", run: rerun, tab: "progress", query: "o/r#9" });
    // You clicked another row, switched tab or typed meanwhile: everything stays where you put it.
    expect(followStep([old, rerun], { itemKey: "o/r#9", at: 3 }, 4, tabs)).toEqual({ kind: "stay" });
    // The list didn't bring the run: In progress, where a started run goes.
    expect(followStep([], { itemKey: "o/r#9", at: 3 }, 3, tabs)).toEqual({ kind: "progress" });
  });

  it("names the tab a run shows on", () => {
    expect(tabOf(run("1"))).toBe("decide");
    expect(tabOf(run("1", { state: "manual" }))).toBe("decide");
    expect(tabOf(run("1", { state: "queued" }))).toBe("progress");
    expect(tabOf(run("1", { state: "running" }))).toBe("progress");
    expect(tabOf(run("1", { state: "no-checkout" }))).toBe("history");
    expect(tabOf(run("1", { state: "done", reason: "review posted: https://x" }))).toBe("history");
    expect(tabOf(run("1", { state: "done", reason: DISMISSED }))).toBe("dismissed");
  });

  it("follows a PR to its newest run, of one rule when given: a rerun can replace the run under a new id", () => {
    const old = run("1", { itemKey: "o/r#9", state: "stale", updatedAt: later(1) });
    const rerun = run("2", { itemKey: "o/r#9", state: "queued", updatedAt: later(5) });
    const other = run("3", { itemKey: "o/r#9", rule: "manual", state: "no-checkout", updatedAt: later(9) });
    expect(followRun([old, rerun, other], "o/r#9", "draft-review")?.id).toBe("2");
    expect(followRun([old, rerun, other], "o/r#9")?.id).toBe("3");
    expect(followRun([old], "o/r#1")).toBeUndefined();
  });

  it("searches for a followed run's PR when the filter, the category or a search hides it in its tab", () => {
    const rerun = run("2", { itemKey: "o/r#9", state: "queued" });
    expect(followTarget(rerun, queueTabs([rerun]))).toEqual({ tab: "progress", query: null });
    expect(followTarget(rerun, queueTabs([]))).toEqual({ tab: "progress", query: "o/r#9" });
    expect(followTarget(run("2", { itemKey: tag("box", "o/r#9"), state: "no-checkout" }), queueTabs([]))).toEqual({ tab: "history", query: "o/r#9" });
  });

  it("counts each filter's To decide and In progress, as its tabs show them", () => {
    const view = {
      me: "ana",
      items: { "o/r#1": { pr: pr({ author: "ana" }) }, "o/r#2": { pr: pr({ author: "bo" }) }, "o/r#3": { pr: pr({ author: "bo" }) }, "o/r#4": { pr: pr({ author: "bo", repo: "o/other" }) } } as never,
      runs: [run("1"), run("2", { state: "running" }), run("3", { state: "failed" }), run("4"), run("5", { state: "manual" })],
    };
    expect(whoseTabCounts(view, () => true)).toEqual({ all: 4, review: 3, mine: 1 });
    expect(whoseTabCounts(view, (each) => each?.repo !== "o/other")).toEqual({ all: 3, review: 2, mine: 1 });
    expect(whoseTabCounts(view, () => true, { hidden: new Set(["1"]) })).toEqual({ all: 3, review: 3, mine: 0 });
  });

  it("gives a To decide row its verdict, without a confidence when the draft has none", () => {
    expect(rowVerdict(run("1", { reason: "review drafted: approve · 90% · 2 nit" }), "approve")).toEqual({ verdict: "approve", confidence: 90 });
    expect(rowVerdict(run("1", { reason: "review drafted: request-changes · 1 blocker" }), undefined)).toEqual({ verdict: "request-changes", confidence: null });
    expect(rowVerdict(run("1", { reason: "review drafted: approve · 90%" }), "comment")).toEqual({ verdict: "comment", confidence: 90 });
    expect(rowVerdict(run("1", { reason: "review drafted: maybe · 1 nit" }), undefined)).toBeNull();
    expect(rowVerdict(run("1", { state: "done", reason: "review drafted: approve · 90%" }), "approve")).toBeNull();
  });

  it("renders a page of rows, stretched to the selected one", () => {
    expect(renderedRows(500, 100, -1)).toBe(100);
    expect(renderedRows(40, 100, -1)).toBe(40);
    expect(renderedRows(500, 100, 140)).toBe(141);
  });

  it("opens the caught-up card's list on To decide while put-off or in-review drafts or runs to start wait there", () => {
    expect(caughtUpTab(0, 0, 0)).toBe("history");
    expect(caughtUpTab(2, 0, 0)).toBe("decide");
    expect(caughtUpTab(0, 1, 0)).toBe("decide");
    expect(caughtUpTab(0, 0, 1)).toBe("decide");
  });

  it("leaves skipped runs out, except while searching, under History", () => {
    expect(ids(queueTabs(runs, { searching: true }).history)).toEqual(["3", "2", "10", "8", "7"]);
  });

  it("shows To decide always, other tabs only with runs or while you are on them; counts History and Dismissed only while searching", () => {
    const tabs = queueTabs([run("1"), run("2", { state: "done", reason: DISMISSED })]);
    expect(shownTabs(tabs, "decide", false)).toEqual([
      { id: "decide", label: "To decide", count: 1 },
      { id: "dismissed", label: "Dismissed", count: null },
    ]);
    expect(shownTabs(tabs, "history", false).map((tab) => tab.id)).toEqual(["decide", "history", "dismissed"]);
    expect(shownTabs(tabs, "decide", true).map((tab) => tab.count)).toEqual([1, 1]);
    expect(shownTabs(queueTabs(runs), "decide", false).map((tab) => [tab.id, tab.count])).toEqual([
      ["decide", 2],
      ["progress", 2],
      ["history", null],
      ["dismissed", null],
    ]);
  });

  it("opens the first tab with a match", () => {
    expect(firstMatchTab(queueTabs([run("2", { state: "done", reason: DISMISSED })]))).toBe("dismissed");
    expect(firstMatchTab(queueTabs(runs))).toBe("decide");
    expect(firstMatchTab(queueTabs([]))).toBe("decide");
  });

  it("says why a tab is empty", () => {
    const base = { tab: "decide" as const, rows: 0, query: "", matches: 0, whose: "all" as const, hiddenByFilter: false, unconfigured: false };
    expect(queueNotice({ ...base, rows: 2 })).toBeNull();
    expect(queueNotice(base)).toEqual({ kind: "plain", text: "Nothing to decide" });
    expect(queueNotice({ ...base, tab: "history" })).toEqual({ kind: "plain", text: "Nothing here" });
    expect(queueNotice({ ...base, unconfigured: true })).toEqual({ kind: "setup", text: "Inbox has nothing to watch yet. Add a GitHub search in Settings." });
    expect(queueNotice({ ...base, unconfigured: true, paused: true })).toEqual({ kind: "setup", text: "Inbox is paused. Turn it on in Settings." });
    expect(queueNotice({ ...base, whose: "mine", hiddenByFilter: true })).toEqual({ kind: "filter", text: "Nothing to decide for Mine." });
    expect(queueNotice({ ...base, whose: "mine" })).toEqual({ kind: "plain", text: "Nothing to decide" });
    expect(queueNotice({ ...base, query: "kiosk break" })).toEqual({ kind: "search", text: "No run matches “kiosk break”." });
    expect(queueNotice({ ...base, query: "https://github.com/fullstackhouse/casteo/pull/3910" })).toEqual({ kind: "link", text: "No review of casteo #3910 yet.", ref: "https://github.com/fullstackhouse/casteo/pull/3910" });
    expect(queueNotice({ ...base, query: "kiosk", matches: 3, tab: "history" })).toEqual({ kind: "plain", text: "Nothing here" });
    expect(queueNotice({ ...base, query: "https://github.com/acme/shop/pull/12", posting: 1 })).toEqual({ kind: "search", text: "Posting your review of shop #12…" });
    expect(queueNotice({ ...base, query: "kiosk", posting: 1 })).toEqual({ kind: "search", text: "Posting the matching review…" });
  });

  it("names how a bulk post went when some drafts didn't post", () => {
    expect(bulkPostNote(9, [])).toBeNull();
    expect(bulkPostNote(9, [{ label: "casteo #3898", stale: true }])).toBe("Posted 8 of 9. casteo #3898 has new commits: open it to post.");
    expect(bulkPostNote(2, [{ label: "casteo #1", error: "rate limited" }, { label: "casteo #2", stale: true }])).toBe("Posted 0 of 2. casteo #1 didn't post: rate limited. casteo #2 has new commits: open it to post.");
  });

  it("gives each run without a verdict a pill", () => {
    expect(runPill(run("1", { state: "failed", agentId: "a" }))).toEqual({ label: "Agent failed", tone: "danger" });
    expect(runPill(run("1", { state: "done", reason: "merged on GitHub" }))).toEqual({ label: "Merged", tone: "success" });
    expect(runPill(run("1", { state: "no-checkout" }))).toEqual({ label: "No clone", tone: "warning" });
    expect(runPill(run("1", { state: "manual" }))).toEqual({ label: "Waiting for Run now", tone: "muted" });
    expect(runPill(run("1", { state: "stale" }))).toEqual({ label: "Stale", tone: "warning" });
    expect(runPill(run("1", { state: "running" }), ["draft-review"])).toEqual({ label: "drafting", tone: "muted", spinning: true });
    expect(runPill(run("1", { state: "running" }))).toEqual({ label: "running", tone: "muted", spinning: true });
    expect(runPill(run("1", { state: "queued" }))).toEqual({ label: "queued", tone: "muted" });
    expect(runPill(run("1"))).toBeNull();
  });

  it("explains a run without a review in full", () => {
    const now = Date.parse(later(60 * 48 + 40));
    const reason = "could not start the agent: " + "x".repeat(400);
    expect(runDetailText(run("1", { state: "failed", reason }), { repo: "o/r", now })).toEqual({ text: "x".repeat(400), danger: true });
    expect(runDetailText(run("1", { state: "no-checkout" }), { repo: "o/r", now })).toEqual({ text: "No clone of o/r on this machine. Add one under Settings → Inbox → Repos on this machine.", danger: false });
    expect(runDetailText(run("1", { state: "no-checkout" }), { repo: "o/r", host: "work-box", now }).text).toBe("No clone of o/r on work-box. Add one under Settings → Inbox → Repos on this machine there.");
    expect(runDetailText(run("1", { state: "no-checkout" }), { repo: "o/r", clone: "~/src/r", now }).text).toBe("Found a clone at ~/src/r.");
    expect(runDetailText(run("1", { state: "no-checkout" }), { repo: "o/r", cloneLookup: "pending", now })).toEqual({ text: "Looking for a clone of o/r…", danger: false });
    expect(runDetailText(run("1", { state: "no-checkout" }), { repo: "o/r", cloneLookup: { error: "timed out" }, now })).toEqual({ text: "Couldn't look for a clone of o/r: timed out", danger: true });
    expect(runDetailText(run("1", { state: "manual", rule: "big-prs" }), { now }).text).toBe("The rule “big-prs” waits for you to start it.");
    expect(runDetailText(run("1", { state: "done", reason: DISMISSED, updatedAt: later(40) }), { now }).text).toBe("Dismissed 2d ago. No draft was saved.");
    expect(runDetailText(run("1", { state: "running", reason: "read-only" }), { reviewRules: ["draft-review"], now }).text).toBe("Drafting the review · read-only");
    expect(runDetailText(run("1", { state: "queued" }), { host: "work-box", now }).text).toBe("Waiting for a free agent slot on work-box.");
    expect(runDetailText(run("1", { state: "stale", reason: "new push" }), { now }).text).toBe("new push");
  });
});

describe("DelayedPosts", () => {
  const timers = () => {
    const pending = new Map<number, () => void>();
    let next = 0;
    return {
      set: (fire: () => void) => {
        pending.set(++next, fire);
        return next;
      },
      clear: (handle: unknown) => pending.delete(handle as number),
      fireAll: () => {
        const fires = [...pending.values()];
        pending.clear();
        for (const fire of fires) fire();
      },
      size: () => pending.size,
    };
  };

  it("waits before it posts, and Undo takes it back while it waits", async () => {
    const clock = timers();
    const posts = new DelayedPosts(6000, clock);
    const send = vi.fn(async () => undefined);
    expect(posts.schedule("a", send, () => undefined)).toBe(true);
    expect(posts.schedule("a", send, () => undefined)).toBe(false);
    expect([...posts.hidden()]).toEqual(["a"]);
    expect(posts.undo("a")).toBe(true);
    expect(posts.hidden().size).toBe(0);
    expect(clock.size()).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps the card hidden while the post is on its way, refuses Undo then, and hands a failure back", async () => {
    const clock = timers();
    const posts = new DelayedPosts(6000, clock);
    let finish!: (value?: unknown) => void;
    const failed = vi.fn();
    posts.schedule("a", () => new Promise((resolve, reject) => (finish = (error) => (error ? reject(error) : resolve(undefined)))), failed);
    clock.fireAll();
    expect(posts.isWaiting("a")).toBe(false);
    expect(posts.undo("a")).toBe(false);
    expect([...posts.hidden()]).toEqual(["a"]);
    finish(new Error("the PR was closed"));
    await vi.waitFor(() => expect(posts.hidden().size).toBe(0));
    expect(failed).toHaveBeenCalledWith(new Error("the PR was closed"));
  });

  it("keeps a posted card hidden until a list shows its run settled, so an older list can't bring it back", async () => {
    const clock = timers();
    const posts = new DelayedPosts(6000, clock);
    posts.schedule("a", async () => undefined, () => undefined);
    clock.fireAll();
    await vi.waitFor(() => expect(posts.isWaiting("a")).toBe(false));
    await Promise.resolve();
    expect([...posts.hidden()]).toEqual(["a"]);
    // A list fetched before the post still has the run waiting on a decision.
    posts.settle(() => true);
    expect([...posts.hidden()]).toEqual(["a"]);
    posts.settle(() => false);
    expect(posts.hidden().size).toBe(0);
  });
});

describe("put off", () => {
  it("is cleared when the human moves the comments to a new head", () => {
    let state = plan({ config: config(), results: { review: [pr()] }, state: emptyState(), now: NOW });
    const id = state.runs[0]!.id;
    state = setRun(state, id, { state: "needs-decision", putOffAt: later(1) }, later(1));
    const moved = moveRun(state, id, "bbbbbbb222", later(2));
    expect(moved.state.runs.find((each) => each.id === moved.id)?.putOffAt).toBeUndefined();
  });
});

describe("releasedSwipe", () => {
  it("counts a long drag or a quick flick, and right only when the card can post", () => {
    expect(releasedSwipe(-150, 0, 400, true)).toBe("left");
    expect(releasedSwipe(150, 0, 400, true)).toBe("right");
    expect(releasedSwipe(150, 0, 400, false)).toBeUndefined();
    expect(releasedSwipe(40, 0.8, 400, true)).toBe("right");
    expect(releasedSwipe(40, 0.1, 400, true)).toBeUndefined();
  });
});

describe("clampQueueWidth", () => {
  it("keeps the queue between its bounds and leaves the review room", () => {
    expect(clampQueueWidth(100, 1400)).toBe(260);
    expect(clampQueueWidth(900, 1400)).toBe(640);
    expect(clampQueueWidth(600, 1000)).toBe(520);
    expect(clampQueueWidth(400, 600)).toBe(260);
  });
});

describe("failureText", () => {
  it("drops the host's RPC wrapper", () => {
    expect(failureText(new Error("Request failed: the PR was closed requestType=plugin.rpc.invoke.request code=handler_error"))).toBe("the PR was closed");
    expect(failureText("plain")).toBe("plain");
  });
});

describe("drafted", () => {
  const run = (reason: string) => ({ reason }) as Run;
  it("reads the verdict, the detail and the confidence the detail opens with", () => {
    expect(drafted(run("review drafted: request-changes · 80% · 1 blocker, 1 minor"))).toEqual({ verdict: "request-changes", detail: "80% · 1 blocker, 1 minor", confidence: 80 });
  });
  it("has no confidence when the detail doesn't open with one", () => {
    expect(drafted(run("review drafted: approve · no inline comments"))?.confidence).toBeNull();
  });
});
