import { describe, expect, it } from "vitest";
import { agentConfig, ConfigSchema, launchFor, RuleSchema, type Rule } from "../shared/inbox";
import type { AgentProfile } from "../shared/profile";

const rule = (patch: Partial<Rule> = {}): Rule => RuleSchema.parse({ name: "r", source: "s", prompt: "review", ...patch });
const profiles: AgentProfile[] = [
  { id: "p1", name: "Reviewer", provider: "claude", model: "opus", modeId: "plan", thinkingOptionId: "high", options: { allowedTools: ["Bash"] }, systemPrompt: "Be brief" },
  { id: "p2", name: "Codex", provider: "codex", model: "gpt" },
];

describe("launchFor", () => {
  it("prefers the rule's profile, then the rule's model, then the inbox's profile, then its model", () => {
    const own = ConfigSchema.parse({ provider: "claude/sonnet" });
    const followed = ConfigSchema.parse({ provider: "claude/sonnet", profile: "Reviewer" });
    expect(launchFor(rule({ profile: "codex" }), followed, profiles).provider).toBe("codex/gpt");
    expect(launchFor(rule({ provider: "claude/haiku" }), followed, profiles)).toEqual({ provider: "claude/haiku", mode: "auto" });
    expect(launchFor(rule(), followed, profiles)).toMatchObject({ provider: "claude/opus", mode: "plan", thinkingOptionId: "high", systemPrompt: "Be brief" });
    expect(launchFor(rule(), own, profiles)).toEqual({ provider: "claude/sonnet", mode: "auto" });
  });

  it("takes the mode from the rule, then the profile, then the inbox", () => {
    const config = ConfigSchema.parse({ profile: "p1", mode: "auto" });
    expect(launchFor(rule({ mode: "acceptEdits" }), config, profiles).mode).toBe("acceptEdits");
    expect(launchFor(rule(), config, profiles).mode).toBe("plan");
    expect(launchFor(rule({ profile: "p2" }), config, profiles).mode).toBe("auto");
  });

  it("rejects a rule that sets both a profile and a model", () => {
    expect(() => rule({ profile: "p1", provider: "claude/opus" })).toThrow("not both");
  });
});

describe("agentConfig", () => {
  const config = ConfigSchema.parse({ profile: "Reviewer" });
  it("gives a trusted run everything the profile holds", () => {
    expect(agentConfig(launchFor(rule(), config, profiles), true)).toEqual({ provider: "claude/opus", modeId: "plan", thinkingOptionId: "high", options: { allowedTools: ["Bash"] }, systemPrompt: "Be brief" });
  });

  it("keeps an untrusted run in the asking mode, without the profile's provider options", () => {
    expect(agentConfig(launchFor(rule(), config, profiles), false)).toEqual({ provider: "claude/opus", modeId: "default", thinkingOptionId: "high", systemPrompt: "Be brief" });
  });

  it("refuses an untrusted run on a profile that isn't Claude", () => {
    expect(() => agentConfig(launchFor(rule({ profile: "Codex" }), config, profiles), false)).toThrow("Untrusted runs need a Claude provider");
  });
});
