import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import contribute, { RUN_ENV, RUN_LABEL } from "../index.server";
import { AgentTrust } from "../server/agent-trust";
import type { Run, State } from "../shared/inbox";
import { NOW } from "./fixtures";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "inbox-"));
  vi.stubEnv("PASEO_INBOX_DIR", dir);
  vi.stubEnv("PASEO_INBOX_CONFIG", join(dir, "none.json"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const run = (over: Partial<Run>): Run => ({ id: "r", itemKey: "o/r#1", source: "review", rule: "draft-review", version: "a", state: "needs-decision", updatedAt: NOW, ...over });
const saveRuns = (...runs: Run[]) => writeFileSync(join(dir, "state.json"), JSON.stringify({ items: {}, runs } satisfies State));

/** The plugin's own hooks, over a host that knows each agent's labels (a missing agent can't be read). */
async function plugin(labels: Record<string, Record<string, string>> = {}) {
  const hooks = new Map<string, (...args: never[]) => unknown>();
  const answers: { agentId: string; behavior: string }[] = [];
  const refresh = vi.fn(async (id: string) => {
    if (!labels[id]) throw new Error("unreachable");
    return { agent: { labels: labels[id] } };
  });
  const paseo = { agents: { ref: (id: string) => ({ refresh: () => refresh(id), respondToPermission: async ({ response }: { response: { behavior: string } }) => void answers.push({ agentId: id, behavior: response.behavior }) }) } };
  const stop = contribute({
    registerSettings: () => ({ read: async () => ({ status: "missing" }), subscribe: () => () => undefined }),
    on: (name: string, hook: never) => hooks.set(name, hook),
    before: (name: string, hook: never) => hooks.set(name, hook),
    handle: () => undefined,
  } as never);
  stops.push(stop as () => Promise<void>);
  const call = (name: string, payload: unknown) => (hooks.get(name) as (payload: unknown, context: unknown) => unknown)(payload, { paseo });
  return {
    refresh,
    open: async (agentId: string, reason: string, env: Record<string, string> = {}) => (await call("agent.session_open", { request: { agentId, reason, env } })) as { env: Record<string, string> } | undefined,
    /** How the plugin answers `name` from `agentId`; null leaves it to the human. */
    ask: async (agentId: string, name = "Bash") => {
      answers.length = 0;
      await call("agent.permission_requested", { agent: { id: agentId }, request: { id: "q", kind: "tool", name } });
      return answers[0]?.behavior ?? null;
    },
  };
}

describe("an agent's trust decision", () => {
  const untrusted = { [RUN_ENV]: "r", PASEO_INBOX_UNTRUSTED: "1" };

  it("applies from session open, before any run knows the agent", async () => {
    const inbox = await plugin();
    await inbox.open("no", "create", untrusted);
    await inbox.open("yes", "create", { [RUN_ENV]: "r" });
    expect(await inbox.ask("no")).toBe("deny");
    expect(await inbox.ask("no", "Read")).toBe("allow");
    expect(await inbox.ask("yes")).toBeNull();
  });

  it("stays with a replaced agent when the new run is trusted, across a restart", async () => {
    saveRuns(run({ agentId: "old", trusted: false }));
    await plugin();
    await stops.splice(0)[0]!();
    saveRuns(run({ agentId: "new", trusted: true }));
    const inbox = await plugin();
    expect(await inbox.ask("old")).toBe("deny");
    expect(await inbox.ask("new")).toBeNull();
    expect((await inbox.open("old", "resume"))?.env.GH_TOKEN).toBe("");
    expect(await inbox.open("new", "resume")).toBeUndefined();
  });

  it("stays trusted for a replaced trusted agent when the new run isn't", async () => {
    saveRuns(run({ agentId: "old", trusted: true }));
    await plugin();
    await stops.splice(0)[0]!();
    saveRuns(run({ agentId: "new", trusted: false }));
    const inbox = await plugin();
    expect(await inbox.ask("old")).toBeNull();
    expect(await inbox.ask("new")).toBe("deny");
  });

  it("denies an inbox agent it has no decision for, by its run or its label", async () => {
    saveRuns(run({ agentId: "legacy" }));
    const inbox = await plugin({ dropped: { [RUN_LABEL]: "r" } });
    expect(await inbox.ask("legacy")).toBe("deny");
    expect(await inbox.ask("dropped")).toBe("deny");
    expect(await inbox.ask("dropped", "mcp__inbox__inbox_pr")).toBe("allow");
  });

  it("recovers a dropped agent's decision from its marker when it resumes, but never assumes trust then", async () => {
    const inbox = await plugin({ bare: { [RUN_LABEL]: "r" } });
    await inbox.open("marked", "resume", untrusted);
    await inbox.open("bare", "resume", { [RUN_ENV]: "r" });
    expect(await inbox.ask("marked")).toBe("deny");
    expect(await inbox.ask("bare")).toBe("deny");
  });

  it("leaves other agents alone, reading their labels once, and again after a failed read", async () => {
    const labels: Record<string, Record<string, string>> = { mine: {} };
    const inbox = await plugin(labels);
    expect(await inbox.ask("mine", "mcp__inbox__inbox_pr")).toBeNull();
    expect(await inbox.ask("mine")).toBeNull();
    expect(inbox.refresh).toHaveBeenCalledTimes(1);
    expect(await inbox.ask("late")).toBeNull();
    labels.late = { [RUN_LABEL]: "r" };
    expect(await inbox.ask("late")).toBe("deny");
  });
});

describe("AgentTrust", () => {
  const file = () => join(dir, "agent-trust.json");

  it("never turns an untrusted agent trusted, and can turn a trusted one untrusted", () => {
    const trust = new AgentTrust(dir);
    trust.record("a", false);
    trust.record("a", true);
    trust.record("b", true);
    trust.record("b", false);
    const reloaded = new AgentTrust(dir);
    expect([reloaded.get("a"), reloaded.get("b"), reloaded.get("c")]).toEqual([false, false, undefined]);
  });

  it("treats a damaged file as no decisions and keeps a copy", () => {
    writeFileSync(file(), "{");
    expect(new AgentTrust(dir).get("a")).toBeUndefined();
    expect(readdirSync(dir).some((name) => name.startsWith("agent-trust.json.unreadable-"))).toBe(true);
    writeFileSync(file(), JSON.stringify({ a: "yes" }));
    expect(new AgentTrust(dir).get("a")).toBeUndefined();
  });

  it("keeps a decision in memory when it can't be saved", () => {
    const trust = new AgentTrust(join(dir, "missing"));
    expect(() => trust.record("a", false)).not.toThrow();
    expect(trust.get("a")).toBe(false);
    expect(existsSync(file())).toBe(false);
  });

  it("saves one entry per agent", () => {
    new AgentTrust(dir).record("a", true);
    expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({ a: true });
  });
});
