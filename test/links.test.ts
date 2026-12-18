import { describe, expect, it } from "vitest";
import type { PaseoApi } from "@getpaseo/client";
import { PrFollows } from "../server/follows";
import { fetchLinkedPage } from "../server/linkedPage";
import type { HostChangeRequestRead } from "../server/host-sdk";
import { imagePaths, pageCandidates, pageTitle, repoPage, resolveImagePath, withImages } from "../shared/linkedPage";
import { deployChips, deployEntries, memberLabel, type Deployment } from "../shared/upstream";

const REPO = "acme/shop";
const deployment = (over: Partial<Deployment>): Deployment => ({
  environment: "preview",
  description: null,
  createdAt: "2026-12-18T10:00:00Z",
  state: "SUCCESS",
  logUrl: "https://github.com/acme/shop/actions/runs/1",
  url: "https://pr-7.shop.example",
  ...over,
});
const atlas = (name: string, slug = name.toLowerCase().replace(/\s+/g, "-")) =>
  deployment({ environment: `atlas/${slug}/pr-7`, description: `Atlas · ${name}`, url: `https://pr-7.shop.example/prototypes/${slug}/` });
const shots = (over: Partial<Deployment> = {}) =>
  deployment({ environment: "screenshots/pr-7", description: "Screenshots", url: "https://github.com/acme/shop/blob/qa-evidence-pr-7/README.md", ...over });

const chipText = (entries: ReturnType<typeof deployEntries>) =>
  deployChips(entries).map((chip) => (chip.kind === "link" ? chip.entry.label : `${chip.label} (${chip.entries.length}): ${chip.entries.map(memberLabel).join(", ")}`));

describe("link labels", () => {
  it("labels a link by its description, else by host as before", () => {
    const entries = deployEntries([deployment({}), shots()], REPO);
    expect(entries.map((entry) => [entry.label, entry.described])).toEqual([
      ["pr-7.shop.example", false],
      ["Screenshots", true],
    ]);
    expect(deployEntries([deployment({ description: "  " })])[0]).toMatchObject({ label: "pr-7.shop.example", described: false });
  });

  it("keeps one link per described environment, the newest winning, even with a new URL", () => {
    const entries = deployEntries([
      shots({ createdAt: "2026-12-18T09:00:00Z", url: "https://github.com/acme/shop/blob/old/README.md" }),
      shots({ createdAt: "2026-12-18T11:00:00Z" }),
    ], REPO);
    expect(entries).toEqual([{ state: "ready", label: "Screenshots", link: "https://github.com/acme/shop/blob/qa-evidence-pr-7/README.md", described: true, inline: true }]);
  });

  it("shows a described deployment that's still running by its label, opening its log; a failed one too", () => {
    const entries = deployEntries([deployment({}), shots({ state: "IN_PROGRESS", url: null, logUrl: "https://ci/shots" }), atlas("Order routing")].map((d, i) => (i === 2 ? { ...d, state: "FAILURE", logUrl: "https://ci/atlas" } : d)), REPO);
    expect(entries).toEqual([
      { state: "ready", label: "pr-7.shop.example", link: "https://pr-7.shop.example", described: false, inline: false },
      { state: "failed", label: "Atlas · Order routing", link: "https://ci/atlas", described: true, inline: false },
      { state: "deploying", label: "Screenshots", link: "https://ci/shots", described: true, inline: false },
    ]);
  });
});

describe("described deployments without a URL", () => {
  it("shows a failed one by its label, opening its log", () => {
    expect(deployEntries([shots({ state: "FAILURE", url: null, logUrl: "https://ci/x" })], REPO)).toEqual([
      { state: "failed", label: "Screenshots", link: "https://ci/x", described: true, inline: false },
    ]);
  });

  it("doesn't let one GitHub just created, with no status yet, hide the ready link", () => {
    expect(deployEntries([shots(), shots({ createdAt: "2026-12-18T12:00:00Z", state: null, url: null })], REPO).map((entry) => [entry.state, entry.label])).toEqual([["ready", "Screenshots"]]);
  });
});

describe("link chips", () => {
  it("puts undescribed links first, then single links by label, then groups by label with their links by name", () => {
    const entries = deployEntries(
      [atlas("Order routing"), shots(), atlas("Break question"), deployment({}), atlas("Kiosk visual design"), atlas("Clock-out"), deployment({ environment: "docs", description: "Docs · Guide", url: "https://docs.example/pr-7" })],
      REPO,
    );
    expect(chipText(entries)).toEqual(["pr-7.shop.example", "Docs · Guide", "Screenshots", "Atlas (4): Break question, Clock-out, Kiosk visual design, Order routing"]);
  });

  it("keeps a group of one as a plain chip with its full label", () => {
    expect(chipText(deployEntries([deployment({}), atlas("Kiosk visual design"), shots()], REPO))).toEqual(["pr-7.shop.example", "Atlas · Kiosk visual design", "Screenshots"]);
  });

  it("never folds a host label, and shows nothing without links", () => {
    expect(chipText(deployEntries([deployment({ url: "https://a · b.example" }), deployment({ url: "https://a · c.example" })]))).toHaveLength(2);
    expect(deployChips([])).toEqual([]);
  });
});

describe("same-repo pages", () => {
  it("opens inline only a markdown page or folder in the PR's own repo on GitHub", () => {
    expect(repoPage("https://github.com/acme/shop/blob/qa-evidence-pr-7/README.md", REPO)).toEqual({ kind: "blob", segments: ["qa-evidence-pr-7", "README.md"] });
    expect(repoPage("https://github.com/Acme/Shop/tree/main/docs/qa?x=1#top", REPO)).toEqual({ kind: "tree", segments: ["main", "docs", "qa"] });
    expect(repoPage("https://github.com/acme/shop/tree/qa-evidence-pr-7", REPO)).toEqual({ kind: "tree", segments: ["qa-evidence-pr-7"] });
    expect(repoPage("https://github.com/acme/other/blob/main/README.md", REPO)).toBeNull();
    expect(repoPage("https://github.com/acme/shop/blob/main/src/app.ts", REPO)).toBeNull();
    expect(repoPage("https://github.com/acme/shop/pull/7", REPO)).toBeNull();
    expect(repoPage("https://pr-7.shop.example/prototypes/kiosk/", REPO)).toBeNull();
    expect(repoPage("http://github.com/acme/shop/blob/main/README.md", REPO)).toBeNull();
  });

  it("refuses dot segments, which GitHub's API would resolve into another repo", () => {
    for (const path of ["main/../../../other/private/contents/notes.md", "main/%2e%2e/%2E%2E/x.md", "main/..%2F..%2Fx.md", "main/./README.md"])
      expect(repoPage(`https://github.com/acme/shop/blob/${path}`, REPO)).toBeNull();
  });

  it("marks inline links on entries, only when ready", () => {
    expect(deployEntries([shots()], REPO)[0]?.inline).toBe(true);
    expect(deployEntries([shots({ state: "IN_PROGRESS", logUrl: null })], REPO)[0]).toMatchObject({ state: "deploying", inline: false });
    expect(deployEntries([shots()], "acme/other")[0]?.inline).toBe(false);
    expect(deployEntries([shots()])[0]?.inline).toBe(false);
    expect(deployEntries([shots({ state: "FAILURE", logUrl: "https://ci/1" })], REPO)[0]?.inline).toBe(false);
  });

  it("tries each ref/path split, shortest ref first, since a ref may hold slashes", () => {
    expect(pageCandidates({ kind: "blob", segments: ["feat", "x", "docs", "a.md"] })).toEqual([
      { ref: "feat", path: "x/docs/a.md" },
      { ref: "feat/x", path: "docs/a.md" },
      { ref: "feat/x/docs", path: "a.md" },
    ]);
    expect(pageCandidates({ kind: "tree", segments: ["main"] })).toEqual([{ ref: "main", path: "" }]);
  });
});

describe("page images", () => {
  it("resolves image paths relative to the page, from the root with a leading slash", () => {
    expect(resolveImagePath("README.md", "./02-counter.png")).toBe("02-counter.png");
    expect(resolveImagePath("qa/round-2/README.md", "after/clock%20in.png")).toBe("qa/round-2/after/clock in.png");
    expect(resolveImagePath("qa/round-2/README.md", "../before/a.png?raw=true")).toBe("qa/before/a.png");
    expect(resolveImagePath("qa/README.md", "/assets/a.png")).toBe("assets/a.png");
    expect(resolveImagePath("README.md", "../a.png")).toBeNull();
    expect(resolveImagePath("README.md", "https://example.com/a.png")).toBeNull();
    expect(resolveImagePath("README.md", "data:image/png;base64,AA")).toBeNull();
  });

  it("swaps repo images for data URIs, and a missing one for its caption and Image not found", () => {
    const markdown = "# PR #7\n\n| Before | After |\n|---|---|\n| ![Idle](before/idle.png) | ![Idle, after](<after/idle.png> \"t\") |\n\n![Logo](https://example.com/l.png)";
    expect(imagePaths(markdown, "qa/README.md")).toEqual(["qa/before/idle.png", "qa/after/idle.png"]);
    expect(withImages(markdown, "qa/README.md", [{ path: "qa/before/idle.png", dataUri: "data:image/png;base64,AA" }])).toBe(
      "# PR #7\n\n| Before | After |\n|---|---|\n| ![Idle](data:image/png;base64,AA) | *Idle, after* · Image not found |\n\n![Logo](https://example.com/l.png)",
    );
  });

  it("titles a page by its first heading, else its file name", () => {
    expect(pageTitle("intro\n# Screenshots #\n## Round 2", "README.md")).toBe("Screenshots");
    expect(pageTitle("no heading", "qa/index.md")).toBe("index.md");
  });
});

describe("fetchLinkedPage", () => {
  const b64 = (text: string) => Buffer.from(text).toString("base64");
  const fakeGh = (files: Record<string, unknown>) => {
    const calls: string[] = [];
    const run = async (args: string[]) => {
      const path = args[1]!;
      calls.push(path);
      if (path in files) return JSON.stringify(files[path]);
      throw new Error("gh: Not Found (HTTP 404)");
    };
    return { run, calls };
  };

  it("reads a folder's README at the right ref split, with its images; a missing image is left out", async () => {
    const { run, calls } = fakeGh({
      "repos/acme/shop/contents/qa?ref=feat%2Fx": [{ type: "file", name: "README.md", path: "qa/README.md" }],
      "repos/acme/shop/contents/qa/README.md?ref=feat%2Fx": { type: "file", path: "qa/README.md", sha: "s1", encoding: "base64", content: b64("# Shots\n![A](a.png) ![B](b.png)") },
      "repos/acme/shop/contents/qa/a.png?ref=feat%2Fx": { type: "file", path: "qa/a.png", sha: "s2", encoding: "none", content: "" },
      "repos/acme/shop/git/blobs/s2": { content: "iVBO\nRw==" },
    });
    const page = await fetchLinkedPage(REPO, "https://github.com/acme/shop/tree/feat/x/qa", run);
    expect(page).toEqual({ title: "Shots", path: "qa/README.md", ref: "feat/x", markdown: "# Shots\n![A](a.png) ![B](b.png)", images: [{ path: "qa/a.png", dataUri: "data:image/png;base64,iVBORw==" }], tooLarge: [] });
    expect(calls[0]).toBe("repos/acme/shop/contents/x/qa?ref=feat");
  });

  it("leaves out images over the size limits, listing them as too large", async () => {
    const image = (name: string, size: number) => ({ [`repos/acme/shop/contents/${name}?ref=main`]: { type: "file", path: name, sha: name, size, encoding: "base64", content: "QQ==" } });
    const { run } = fakeGh({
      "repos/acme/shop/contents/README.md?ref=main": { type: "file", path: "README.md", sha: "p", encoding: "base64", content: b64("![a](a.png) ![b](b.png) ![c](c.png) ![d](d.png)") },
      ...image("a.png", 4),
      ...image("b.png", 9),
      ...image("c.png", 5),
      ...image("d.png", 1),
    });
    const page = await fetchLinkedPage(REPO, "https://github.com/acme/shop/blob/main/README.md", run, { images: 3, imageBytes: 8, totalBytes: 8 });
    expect(page.images.map((image) => image.path)).toEqual(["a.png"]);
    expect(page.tooLarge).toEqual(["d.png", "b.png", "c.png"]);
    expect(withImages("![c](c.png)", page.path, page.images, page.tooLarge)).toBe("*c* · Image too large to show here");
  });

  it("refuses links outside the PR's repo and pages GitHub doesn't have", async () => {
    const { run, calls } = fakeGh({});
    await expect(fetchLinkedPage(REPO, "https://github.com/evil/shop/blob/main/README.md", run)).rejects.toThrow(/Not a markdown page in acme\/shop/);
    expect(calls).toEqual([]);
    await expect(fetchLinkedPage(REPO, "https://github.com/acme/shop/blob/gone/README.md", run)).rejects.toThrow(/no such page/);
  });
});

describe("PrFollows deployment descriptions", () => {
  const A = "https://github.com/acme/shop/pull/7";
  const hostWith = (deployments: unknown[]) => {
    let current = deployments;
    const api = {
      changeRequests: {
        subscribe: async () => ({
          initial: { results: [{ url: A, ok: true, number: 7, title: "T", state: "open", isDraft: false, checksState: "passing", headSha: "s", deployments: current } as HostChangeRequestRead], branches: [] },
          unsubscribe: async () => undefined,
        }),
      },
    } as unknown as PaseoApi;
    return { api, set: (next: unknown[]) => (current = next) };
  };
  const hostShots = { environment: "screenshots/pr-7", state: "SUCCESS", createdAt: "2026-12-18T10:00:00Z", url: "https://github.com/acme/shop/blob/qa-evidence-pr-7/README.md" };

  it("reads descriptions from GitHub once per new deployment when the host doesn't send them", async () => {
    const host = hostWith([hostShots]);
    let reads = 0;
    const follows = new PrFollows(() => host.api, Date.now, async () => {
      reads++;
      return [shots({ createdAt: hostShots.createdAt })];
    });
    expect(await follows.deployments(A)).toEqual([{ state: "ready", label: "Screenshots", link: hostShots.url, described: true, inline: true }]);
    await follows.deployments(A);
    expect(reads).toBe(1);
  });

  it("uses the host's descriptions when it sends them, and falls back to hosts when GitHub fails", async () => {
    const sent = hostWith([{ ...hostShots, description: "Screenshots" }]);
    const never = async () => {
      throw new Error("should not be asked");
    };
    expect((await new PrFollows(() => sent.api, Date.now, never).deployments(A))?.[0]?.label).toBe("Screenshots");
    const silent = hostWith([hostShots]);
    expect((await new PrFollows(() => silent.api, Date.now, never).deployments(A))?.[0]?.label).toBe("github.com");
  });
});
