import { describe, expect, it } from "vitest";
import { categoryLabel, githubRepos, matchesCategory, narrowView, repoCategories, UNCATEGORIZED } from "../shared/categories";
import type { InboxView, Run } from "../shared/inbox";
import { NOW, pr } from "./fixtures";

const github = (path: string) => ({ host: "github.com", path });

// acme/shop is a project in "work" on one host and in no category on another; acme/blog is in "side"; the
// GitLab project and the plain folder name no GitHub repo.
const byRepo = repoCategories([
  { category: "work", remote: github("acme/shop") },
  { category: UNCATEGORIZED, remote: github("acme/shop") },
  { category: "side", remote: github("Acme/Blog") },
  { category: "work", remote: { host: "gitlab.com", path: "acme/api" } },
  { category: "work", remote: null },
]);

describe("repoCategories", () => {
  it("files each GitHub repo under every category it is a project in", () => {
    expect(byRepo.get("acme/shop")).toEqual(new Set(["work", UNCATEGORIZED]));
    expect(byRepo.get("acme/blog")).toEqual(new Set(["side"]));
  });

  it("leaves out projects with no GitHub remote", () => {
    expect([...byRepo.keys()].sort()).toEqual(["acme/blog", "acme/shop"]);
  });
  it("files the repos a fork came from under the fork's categories", () => {
    const withUpstreams = repoCategories([{ category: "work", remote: github("me/Shop") }, { category: "side", remote: github("upstream/shop") }], { "me/shop": ["upstream/shop", "Root/Shop"] });
    expect(withUpstreams.get("me/shop")).toEqual(new Set(["work"]));
    expect(withUpstreams.get("upstream/shop")).toEqual(new Set(["work", "side"]));
    expect(withUpstreams.get("root/shop")).toEqual(new Set(["work"]));
  });
});

describe("githubRepos", () => {
  it("lists each GitHub repo once, lower-cased and sorted", () => {
    expect(githubRepos([{ category: "work", remote: github("acme/shop") }, { category: "side", remote: github("Acme/Shop") }, { category: "work", remote: github("acme/blog") }, { category: "work", remote: { host: "gitlab.com", path: "acme/api" } }, { category: "work", remote: null }, { category: "work", remote: github("../user") }])).toEqual(["acme/blog", "acme/shop"]);
  });
});

describe("matchesCategory", () => {
  const shop = pr({ repo: "acme/shop" });
  const blog = pr({ repo: "ACME/blog" });
  const unknown = pr({ repo: "other/thing" });

  it("shows every run, unknown repos too, with no filter", () => {
    expect(matchesCategory(null, unknown, byRepo)).toBe(true);
    expect(matchesCategory(null, undefined, byRepo)).toBe(true);
  });

  it("shows a run when its repo is a project in the picked category, ignoring case", () => {
    expect(matchesCategory("work", shop, byRepo)).toBe(true);
    expect(matchesCategory(UNCATEGORIZED, shop, byRepo)).toBe(true);
    expect(matchesCategory("side", blog, byRepo)).toBe(true);
    expect(matchesCategory("work", blog, byRepo)).toBe(false);
  });

  it("keeps a repo that is no project here out of every category, Uncategorized included", () => {
    expect(matchesCategory("work", unknown, byRepo)).toBe(false);
    expect(matchesCategory(UNCATEGORIZED, unknown, byRepo)).toBe(false);
    expect(matchesCategory("work", undefined, byRepo)).toBe(false);
  });
});

describe("narrowView", () => {
  const run = (id: string): Run => ({ id, itemKey: id, source: "review", rule: "draft-review", version: "a", state: "queued", createdAt: NOW, updatedAt: NOW });
  const view: InboxView = { items: {}, runs: [run("r1"), run("r2")], lastPollAt: null, errors: [] };

  it("keeps only the runs that pass", () => {
    expect(narrowView(view, (each) => each.id === "r2").runs.map((each) => each.id)).toEqual(["r2"]);
  });

  it("returns the view itself when every run passes", () => {
    expect(narrowView(view, () => true)).toBe(view);
  });
});

describe("categoryLabel", () => {
  const categories = [{ id: "work", name: "Work" }];

  it("names the filter as the sidebar switcher does", () => {
    expect(categoryLabel(null, categories)).toBe("All projects");
    expect(categoryLabel(UNCATEGORIZED, categories)).toBe("Uncategorized");
    expect(categoryLabel("work", categories)).toBe("Work");
    expect(categoryLabel("deleted", categories)).toBe("All projects");
  });
});
