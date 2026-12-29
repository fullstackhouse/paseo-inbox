import { describe, expect, it } from "vitest";
import { ConfigSchema } from "../shared/inbox";
import { inboxSettings } from "../shared/settings";

const saved = (provider: string) =>
  ConfigSchema.parse({ provider, pollSeconds: 600, rules: [{ name: "review", source: "mine", prompt: "Review", provider: "claude/claude-opus-5-5" }] });

describe("settings saved by version 1", () => {
  it("moves the old default model to the newest Opus and keeps the rest, rule models included", async () => {
    const before = saved("claude/claude-opus-5-5");
    expect(await inboxSettings.migrate!(before, 1)).toEqual({ ...before, provider: "claude/opus" });
  });

  it.each(["claude/claude-opus-5-6", "claude/claude-sonnet-5-5", "codex/gpt-5.5"])("keeps a pin on %s", async (provider) => {
    const before = saved(provider);
    expect(await inboxSettings.migrate!(before, 1)).toEqual(before);
  });

  it("leaves settings without a model to the default", async () => {
    expect(ConfigSchema.parse(await inboxSettings.migrate!({}, 1)).provider).toBe("claude/opus");
  });
});
