import { describe, expect, it } from "vitest";
import { authorInitial, avatarUrl, commentsLine, prRefLabel, repoName, reviewTabs } from "../shared/pane";

describe("review pane labels", () => {
  it("drops the owner from the repo", () => {
    expect(repoName("fullstackhouse/casteo")).toBe("casteo");
    expect(repoName("casteo")).toBe("casteo");
    expect(prRefLabel({ repo: "fullstackhouse/casteo", number: 2456 })).toBe("casteo #2456");
  });

  it("builds the avatar url at 2x and the fallback initial", () => {
    expect(avatarUrl("mira-k", 20)).toBe("https://github.com/mira-k.png?size=40");
    expect(avatarUrl("@mira-k", 24)).toBe("https://github.com/mira-k.png?size=48");
    expect(authorInitial("mira-k")).toBe("M");
    expect(authorInitial("")).toBe("?");
  });

  it("lists five tabs, with the conditional Since tab after the code tour", () => {
    expect(reviewTabs({ chapters: 4, files: 20, comments: 2 }).map((tab) => tab.label)).toEqual(["Summary", "Code tour 4", "Files 20", "Comments 2", "GitHub"]);
    expect(reviewTabs({ chapters: 0, files: 3, comments: 0, since: { base: "abcdef123", files: 2 } }).map((tab) => tab.label)).toEqual(["Summary", "Since abcdef1 · 2", "Files 3", "Comments", "GitHub"]);
  });

  it("words the comments link", () => {
    expect(commentsLine(1, 0, false)).toBe("1 comment · Preview");
    expect(commentsLine(2, 1, true)).toBe("2 comments (1 in the body) · Preview (edited)");
  });
});
