import { describe, expect, it } from "vitest";
import { INSTRUCTIONS, INSTRUCTIONS_LIMIT, REVIEW_TOOL, TOOLS } from "../shared/review";

describe("reviewer instructions", () => {
  // Over the limit, Claude Code drops the end of the text silently. How to write a field goes on the field in TOOLS.
  it("fit in what Claude Code passes on to the agent", () => {
    expect(INSTRUCTIONS.length).toBeLessThanOrEqual(INSTRUCTIONS_LIMIT);
  });
});

describe("the summary field's description", () => {
  const properties = TOOLS.find((tool) => tool.name === REVIEW_TOOL)!.inputSchema.properties as Record<string, { description?: string }>;
  const summary = properties.summary?.description ?? "";

  it("lists the house PR format's sections in order, 📦 usage, 🧭 impact, 🛠 how it's built and ✅ testing included", () => {
    const order = ["🎯", "🔧", "📦", "🧭", "🛠", "🧩", "🔍", "✅", "⚠️"].map((emoji) => summary.indexOf(emoji));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("asks for how it's built whenever code, config or infrastructure changes, from the diff", () => {
    expect(summary).toMatch(/🛠 is required whenever the PR changes code, config or infrastructure/);
    expect(summary).toMatch(/from the diff, not from the PR description/);
    expect(summary).toContain("**Tech impact:**");
  });

  it("asks for a labelled flowchart TD diagram, reusing the PR's own", () => {
    expect(summary).toContain("`flowchart TD`");
    expect(summary).toMatch(/arrow labelled/);
    expect(summary).toMatch(/reuse it/);
  });
});
