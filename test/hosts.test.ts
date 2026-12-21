import { describe, expect, it } from "vitest";
import { AnswerOrder, mergeIds, mergeViews, rpcTarget, tag, untag, untagInput } from "../shared/hosts";
import { chatFor, needsDecisionCount, type InboxView, type Run } from "../shared/inbox";

const run = (id: string, extra: Partial<Run> = {}): Run => ({ id, itemKey: "acme/app#1", source: "s", rule: "review", version: "v1", state: "needs-decision", updatedAt: "2026-12-01T00:00:00Z", ...extra });
const view = (runs: Run[], extra: Partial<InboxView> = {}): InboxView => ({
  items: { "acme/app#1": { pr: { number: 1, title: "Fix", url: "https://github.com/acme/app/pull/1", repo: "acme/app", author: "ann" } as never, sources: ["s"], lastSeenAt: "2026-12-01T00:00:00Z" } },
  runs,
  lastPollAt: "2026-12-01T00:00:00Z",
  errors: [],
  ...extra,
});

describe("tagged ids", () => {
  it("round-trip, and untagged ids belong to the rendering host", () => {
    expect(untag(tag("work-box", "acme/app#1|review"))).toEqual({ serverId: "work-box", id: "acme/app#1|review" });
    expect(untag("acme/app#1|review")).toEqual({ serverId: null, id: "acme/app#1|review" });
  });

  it("an RPC input's tagged runId or itemKey names its host and reaches it untagged", () => {
    expect(untagInput({ runId: tag("w", "r1"), archive: true })).toEqual({ serverId: "w", input: { runId: "r1", archive: true } });
    expect(untagInput({ itemKey: tag("w", "acme/app#1"), rule: "review" })).toEqual({ serverId: "w", input: { itemKey: "acme/app#1", rule: "review" } });
    expect(untagInput({ repo: "acme/app" })).toEqual({ serverId: null, input: { repo: "acme/app" } });
  });
});

describe("rpcTarget", () => {
  it("sends a tagged run's call to its host with the id that host knows", () => {
    expect(rpcTarget(null, { runId: tag("w", "r1"), verdict: "approve" })).toEqual({ serverId: "w", input: { runId: "r1", verdict: "approve" } });
    expect(rpcTarget(null, { itemKey: tag("w", "acme/app#1"), rule: "review" })).toEqual({ serverId: "w", input: { itemKey: "acme/app#1", rule: "review" } });
  });

  it("keeps an untagged call on the rendering host, though the same run id exists on another host", () => {
    expect(rpcTarget(null, { runId: "r1" })).toEqual({ serverId: null, input: { runId: "r1" } });
    expect(rpcTarget(null, {})).toEqual({ serverId: null, input: {} });
  });

  it("sends every call inside a host's scope to that host, untagged ids included", () => {
    expect(rpcTarget("w", { runId: "r1" })).toEqual({ serverId: "w", input: { runId: "r1" } });
    expect(rpcTarget("w", { ref: "acme/app#1" })).toEqual({ serverId: "w", input: { ref: "acme/app#1" } });
  });
});

describe("mergeViews", () => {
  it("is the rendering host's view when no other host answered", () => {
    const local = view([run("r1")]);
    expect(mergeViews(local, [])).toBe(local);
  });

  it("keeps the same PR on two hosts as two runs, the other host's ids tagged", () => {
    const local = view([run("r1", { agentId: "a1", workspaceId: "ws" })], { postable: { r1: "approve" }, me: "jacek" });
    const remote = view([run("r1", { agentId: "a1", workspaceId: "ws", earlierChats: [{ agentId: "a0", workspaceId: "ws0" }] })], { postable: { r1: "comment" }, errors: ["gh: rate limited"], drafts: ["r1"] });
    const merged = mergeViews(local, [{ serverId: "w", label: "work-box", view: remote }])!;
    expect(merged.runs.map((each) => [each.id, each.itemKey, each.agentId, each.workspaceId])).toEqual([
      ["r1", "acme/app#1", "a1", "ws"],
      [tag("w", "r1"), tag("w", "acme/app#1"), tag("w", "a1"), tag("w", "ws")],
    ]);
    expect(merged.runs[1]!.earlierChats).toEqual([{ agentId: tag("w", "a0"), workspaceId: tag("w", "ws0") }]);
    expect(merged.items[tag("w", "acme/app#1")]?.pr.title).toBe("Fix");
    expect(merged.postable).toEqual({ r1: "approve", [tag("w", "r1")]: "comment" });
    expect(merged.drafts).toEqual([tag("w", "r1")]);
    expect(merged.errors).toEqual(["work-box: gh: rate limited"]);
    expect(merged.me).toBe("jacek");
    expect(needsDecisionCount(merged.runs, new Set())).toBe(2);
  });

  it("finds a run's chat on its own host only", () => {
    const local = view([run("r1", { agentId: "a1", workspaceId: "ws" })]);
    const remote = view([run("r1", { agentId: "a1", workspaceId: "ws" })]);
    const merged = mergeViews(local, [{ serverId: "w", label: "work-box", view: remote }])!;
    const shown = mergeIds(new Set(), new Map([["w", new Set(["ws"])]]));
    expect(chatFor(merged.runs[0]!, merged.runs, shown)).toBeNull();
    expect(chatFor(merged.runs[1]!, merged.runs, shown)).toEqual({ agentId: tag("w", "a1"), workspaceId: tag("w", "ws") });
  });

  it("hides a host with no inbox or a paused one while another host's inbox runs", () => {
    const off = view([], { idle: "unconfigured" });
    const paused = view([], { idle: "paused" });
    const merged = mergeViews(off, [
      { serverId: "m", label: "MacBook", view: paused },
      { serverId: "h", label: "home-mac", view: view([run("r1")], { errors: ["gh: rate limited"] }) },
    ])!;
    expect(merged.errors).toEqual(["home-mac: gh: rate limited"]);
    expect(merged.idle).toBeUndefined();
  });

  it("is idle only when every host is, paused before unconfigured", () => {
    expect(mergeViews(view([], { idle: "unconfigured" }), [{ serverId: "m", label: "MacBook", view: view([], { idle: "paused" }) }])!.idle).toBe("paused");
    expect(mergeViews(view([], { idle: "unconfigured" }), [{ serverId: "m", label: "MacBook", view: view([], { idle: "unconfigured" }) }])!.idle).toBe("unconfigured");
  });

  it("reads an older host's not-configured and paused errors as idle", () => {
    const merged = mergeViews(view([run("r1")]), [
      { serverId: "w", label: "work-box", view: view([], { errors: ["Nothing configured yet: open Settings → Inbox to add sources and rules."] }) },
      { serverId: "m", label: "MacBook", view: view([], { errors: ["Paused in Settings → Inbox."] }) },
    ])!;
    expect(merged.errors).toEqual([]);
    expect(merged.idle).toBeUndefined();
  });

  it("shows other hosts' runs when the rendering host's inbox hasn't answered yet", () => {
    const merged = mergeViews(null, [{ serverId: "w", label: "work-box", view: view([run("r1")]) }])!;
    expect(merged.runs.map((each) => each.id)).toEqual([tag("w", "r1")]);
  });
});

describe("AnswerOrder", () => {
  it("drops an answer that arrives after a later-asked one was used, per host", () => {
    const order = new AnswerOrder();
    const before = order.ask("");
    const after = order.ask("");
    const other = order.ask("work-box");
    expect(after()).toBe(true);
    expect(before()).toBe(false);
    expect(other()).toBe(true);
  });

  it("uses answers that arrive in the order they were asked", () => {
    const order = new AnswerOrder();
    const first = order.ask("");
    const second = order.ask("");
    expect(first()).toBe(true);
    expect(second()).toBe(true);
  });

  it("always uses a poll's answer, and drops a list asked while the poll ran", async () => {
    const order = new AnswerOrder();
    let finishPoll!: (view: string) => void;
    let finishList!: (view: string) => void;
    const poll = order.load("", () => new Promise<string>((resolve) => (finishPoll = resolve)), true);
    const list = order.load("", () => new Promise<string>((resolve) => (finishList = resolve)));
    finishPoll("polled");
    expect(await poll).toBe("polled");
    finishList("listed before the poll finished");
    expect(await list).toBeUndefined();
    expect(await order.load("", async () => "listed after")).toBe("listed after");
  });

  it("uses a poll's answer even when a list asked during it came back first", async () => {
    const order = new AnswerOrder();
    let finishPoll!: (view: string) => void;
    const poll = order.load("", () => new Promise<string>((resolve) => (finishPoll = resolve)), true);
    expect(await order.load("", async () => "listed")).toBe("listed");
    finishPoll("polled");
    expect(await poll).toBe("polled");
  });
});
