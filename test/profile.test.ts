import { describe, expect, it } from "vitest";
import { findProfile, profileChoices, profileExtras, type AgentProfile } from "../shared/profile";

const reviewer: AgentProfile = { id: "p1", name: "Reviewer", provider: "claude", model: "opus", modeId: "auto" };

describe("agent profiles", () => {
  it("finds a profile by id or by name in any case", () => {
    expect(findProfile([reviewer], "p1").name).toBe("Reviewer");
    expect(findProfile([reviewer], " reviewer ").id).toBe("p1");
  });

  it("says what is wrong when the profile is gone, ambiguous or has no model", () => {
    expect(() => findProfile([reviewer], "Planner")).toThrow('No agent profile "Planner" on this host; it has Reviewer');
    expect(() => findProfile([], "Planner")).toThrow("it has none");
    expect(() => findProfile([reviewer, { ...reviewer, id: "p2" }], "Reviewer")).toThrow("Several agent profiles");
    expect(() => findProfile([{ ...reviewer, model: undefined }], "p1")).toThrow('"Reviewer" has no model');
  });

  it("carries thinking, options and the system prompt, leaving out what the profile doesn't set", () => {
    expect(profileExtras(reviewer)).toEqual({});
    expect(profileExtras({ ...reviewer, thinkingOptionId: "high", featureValues: { fast: false, old: 1 }, options: { fast: true }, systemPrompt: "Be brief" })).toEqual({
      thinkingOptionId: "high",
      options: { fast: true, old: 1 },
      systemPrompt: "Be brief",
    });
  });

  it("offers None and every profile, and keeps showing a saved one the host lost", () => {
    expect(profileChoices([reviewer], undefined)).toEqual({ value: "", options: [{ label: "None", value: "" }, { label: "Reviewer", value: "p1" }] });
    expect(profileChoices([reviewer], "reviewer").value).toBe("p1");
    const lost = profileChoices([reviewer], "p9");
    expect(lost.value).toBe("p9");
    expect(lost.options.at(-1)).toEqual({ label: "p9 (not found)", value: "p9" });
  });
});
