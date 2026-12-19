import { describe, expect, it } from "vitest";
import type { PaseoApi } from "@getpaseo/client";
import { EARLIER_PENDING_MS, PrFollows } from "../server/follows";
import type { HostChangeRequestRead } from "../server/host-sdk";
import { fetchEarlierDeployments, fetchPrDeployments } from "../server/upstream";
import { commitsAgo, deployChips, deployEntries, deployRefetch, earlierText, type Deployment } from "../shared/upstream";

const deployment = (over: Partial<Deployment>): Deployment => ({
  environment: "preview",
  description: null,
  createdAt: "2026-11-18T10:00:00Z",
  state: "SUCCESS",
  logUrl: "https://github.com/acme/shop/actions/runs/1",
  url: "https://pr-7.shop.example",
  ...over,
});

describe("deployEntries", () => {
  it("renders nothing without deployments", () => {
    expect(deployEntries([])).toEqual([]);
  });

  it("keeps one entry per URL, the newest deployment winning, labelled by host", () => {
    expect(
      deployEntries([
        deployment({ createdAt: "2026-11-18T10:00:00Z", state: "FAILURE", logUrl: "https://ci/old" }),
        deployment({ createdAt: "2026-11-18T11:00:00Z", state: "SUCCESS" }),
        deployment({ url: "https://docs-pr-7.shop.example/guide", state: "IN_PROGRESS", logUrl: "https://ci/docs" }),
      ]),
    ).toEqual([
      { state: "deploying", label: "docs-pr-7.shop.example", link: "https://ci/docs", described: false, inline: false },
      { state: "ready", label: "pr-7.shop.example", link: "https://pr-7.shop.example", described: false, inline: false },
    ]);
  });

  it("maps states and links: ready → URL, deploying/failed → log (URL when there is none)", () => {
    const one = (over: Partial<Deployment>) => deployEntries([deployment(over)]);
    for (const state of ["IN_PROGRESS", "QUEUED", "PENDING"]) expect(one({ state })[0]).toMatchObject({ state: "deploying", link: "https://github.com/acme/shop/actions/runs/1" });
    for (const state of ["FAILURE", "ERROR"]) expect(one({ state })[0]?.state).toBe("failed");
    expect(one({ state: "FAILURE", logUrl: null })[0]?.link).toBe("https://pr-7.shop.example");
    expect(one({ state: "SUCCESS" })[0]?.link).toBe("https://pr-7.shop.example");
  });

  it("shows inactive URLs only when nothing else is there", () => {
    const inactive = deployment({ url: "https://old.shop.example", state: "INACTIVE" });
    expect(deployEntries([inactive, deployment({})]).map((entry) => entry.label)).toEqual(["pr-7.shop.example"]);
    expect(deployEntries([inactive, deployment({ url: "https://x.shop.example", state: null })])).toEqual([
      { state: "inactive", label: "old.shop.example", link: "https://old.shop.example", described: false, inline: false },
      { state: "inactive", label: "x.shop.example", link: "https://x.shop.example", described: false, inline: false },
    ]);
  });

  it("collapses URL-less deployments into one Deploying entry while any runs, else ignores them", () => {
    const bare = (over: Partial<Deployment>) => deployment({ url: null, environment: "shop-cd", ...over });
    expect(deployEntries([bare({ state: "SUCCESS" }), bare({ state: "FAILURE" }), bare({ state: "INACTIVE" })])).toEqual([]);
    expect(
      deployEntries([
        bare({ state: "IN_PROGRESS", createdAt: "2026-11-18T10:00:00Z", logUrl: "https://ci/a" }),
        bare({ state: "QUEUED", createdAt: "2026-11-18T11:00:00Z", logUrl: "https://ci/b" }),
        bare({ state: "SUCCESS" }),
      ]),
    ).toEqual([{ state: "deploying", label: "shop-cd", link: "https://ci/b", described: false, inline: false }]);
  });

  it("polls only while something deploys", () => {
    expect(deployRefetch(undefined)).toBe(false);
    expect(deployRefetch(deployEntries([deployment({})]))).toBe(false);
    expect(deployRefetch(deployEntries([deployment({ state: "PENDING" })]))).toBe(30_000);
  });
});

describe("deployEntries from earlier commits (SPEC-060 decision 4)", () => {
  const shots = (over: Partial<Deployment> = {}) =>
    deployment({ environment: "screenshots/pr-7", description: "Screenshots", url: "https://github.com/acme/shop/blob/qa-evidence-pr-7/README.md", ...over });
  const preview = deployment({});

  it("falls back to the newest ready described link of an earlier commit, marked with how far back it is", () => {
    const entries = deployEntries(
      [preview, shots({ commitsAgo: 4, createdAt: "2026-11-18T08:00:00Z", url: "https://shots.example/old" }), shots({ commitsAgo: 2, createdAt: "2026-11-18T09:00:00Z" })],
      "acme/shop",
    );
    expect(entries).toEqual([
      { state: "ready", label: "pr-7.shop.example", link: "https://pr-7.shop.example", described: false, inline: false },
      { state: "ready", label: "Screenshots", link: "https://github.com/acme/shop/blob/qa-evidence-pr-7/README.md", described: true, inline: true, earlier: { commitsAgo: 2 } },
    ]);
  });

  it("lets a head deployment with the same label win, even one still deploying or failed", () => {
    const earlier = shots({ commitsAgo: 1, createdAt: "2026-11-18T12:00:00Z", url: "https://shots.example/old" });
    expect(deployEntries([shots({ url: "https://shots.example/new" }), earlier])).toEqual([
      { state: "ready", label: "Screenshots", link: "https://shots.example/new", described: true, inline: false },
    ]);
    for (const state of ["IN_PROGRESS", "FAILURE"]) {
      const entries = deployEntries([shots({ state, url: null }), earlier]);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ label: "Screenshots", state: state === "FAILURE" ? "failed" : "deploying" });
      expect(entries[0]?.earlier).toBeUndefined();
    }
  });

  it("never shows an earlier link that isn't ready: a closed PR's retired links stay gone", () => {
    for (const state of ["INACTIVE", "FAILURE", "IN_PROGRESS", null]) expect(deployEntries([preview, shots({ commitsAgo: 1, state })]).map((entry) => entry.label)).toEqual(["pr-7.shop.example"]);
    expect(deployEntries([shots({ commitsAgo: 1, state: "INACTIVE" })])).toEqual([]);
    // Per label, the newest ready one: a retired newer one doesn't hide an older ready one (a closed PR shows none at all).
    expect(deployEntries([shots({ commitsAgo: 1, state: "INACTIVE", createdAt: "2026-11-18T12:00:00Z" }), shots({ commitsAgo: 3, url: "https://shots.example/older" })])).toEqual([
      { state: "ready", label: "Screenshots", link: "https://shots.example/older", described: true, inline: false, earlier: { commitsAgo: 3 } },
    ]);
  });

  it("never falls back to an undescribed deployment: previews redeploy every push", () => {
    expect(deployEntries([deployment({ commitsAgo: 1 }), deployment({ commitsAgo: 2, url: null, state: "IN_PROGRESS" })])).toEqual([]);
    expect(deployEntries([shots({ commitsAgo: 1, url: null })])).toEqual([]);
  });

  it("keys by label, so an earlier link fills a group beside the head's members", () => {
    const atlas = (slug: string, over: Partial<Deployment>) => deployment({ environment: `atlas/${slug}/pr-7`, description: `Atlas · ${slug}`, url: `https://atlas.example/${slug}`, ...over });
    const chips = deployChips(deployEntries([atlas("checkout", {}), atlas("checkout", { commitsAgo: 1 }), atlas("orders", { commitsAgo: null })]));
    expect(chips).toEqual([
      {
        kind: "group",
        label: "Atlas",
        entries: [
          { state: "ready", label: "Atlas · checkout", link: "https://atlas.example/checkout", described: true, inline: false },
          { state: "ready", label: "Atlas · orders", link: "https://atlas.example/orders", described: true, inline: false, earlier: { commitsAgo: null } },
        ],
      },
    ]);
  });

  it("says how far back: N commits ago, or earlier commit when the commit left the PR", () => {
    expect(earlierText({ commitsAgo: 2 })).toBe("2 commits ago");
    expect(earlierText({ commitsAgo: 1 })).toBe("1 commit ago");
    expect(earlierText({ commitsAgo: null })).toBe("earlier commit");
  });

  it("counts commits back from the head in the PR's commit list; unknown for a force-pushed-away one", () => {
    const ago = commitsAgo(["a", "b", "c", "d"], "d");
    expect(["d", "c", "a", "gone"].map(ago)).toEqual([0, 1, 3, null]);
    expect(commitsAgo(["a", "b"], "elsewhere")("a")).toBeNull();
  });
});

const earlierResponse = (headRefOid: string, deployments: unknown[], state = "OPEN") =>
  JSON.stringify({ data: { repository: { pullRequest: { state, headRefOid, commits: { nodes: ["c1", "c2", "c3"].map((oid) => ({ commit: { oid } })) }, timelineItems: { nodes: deployments.map((deployment) => (deployment ? { deployment } : {})) } } } } });
const timelineNode = (commitOid: string, description: string | null, state: string, url: string | null) => ({
  commitOid,
  environment: description ? "screenshots/pr-7" : "Preview",
  description,
  createdAt: "2026-11-18T10:00:00Z",
  latestStatus: { state, logUrl: null },
  statuses: { nodes: [{ environmentUrl: url }] },
});

describe("fetchEarlierDeployments", () => {
  it("reads the PR's DeployedEvents in one call, leaving out the head's and counting how far back each commit is", async () => {
    const calls: string[][] = [];
    const result = await fetchEarlierDeployments("acme/shop", 7, async (args) => {
      calls.push(args);
      return earlierResponse("c3", [
        timelineNode("c1", "Screenshots", "SUCCESS", "https://shots.example/1"),
        null,
        timelineNode("gone", "Screenshots", "SUCCESS", "https://shots.example/x"),
        timelineNode("c3", "Screenshots", "SUCCESS", "https://shots.example/3"),
      ]);
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.join(" ")).toContain("DEPLOYED_EVENT");
    expect(result.map((deployment) => [deployment.url, deployment.commitsAgo])).toEqual([
      ["https://shots.example/1", 2],
      ["https://shots.example/x", null],
    ]);
  });

  it("returns none for a closed or merged PR, whose links are being retired", async () => {
    for (const state of ["CLOSED", "MERGED"])
      expect(await fetchEarlierDeployments("acme/shop", 7, async () => earlierResponse("c3", [timelineNode("c1", "Screenshots", "SUCCESS", "https://shots.example/1")], state))).toEqual([]);
  });
});

describe("PrFollows earlier deployments", () => {
  const A = "https://github.com/acme/shop/pull/7";
  const hostAt = (headSha: string, state = "open") =>
    ({
      changeRequests: {
        subscribe: async () => ({
          initial: { results: [{ url: A, ok: true, number: 7, title: "T", state, isDraft: false, checksState: "passing", headSha, deployments: [] } as HostChangeRequestRead], branches: [] },
          unsubscribe: async () => undefined,
        }),
      },
    }) as unknown as PaseoApi;

  it("adds them to the host's head deployments, read once per head", async () => {
    let reads = 0;
    const follows = new PrFollows(() => hostAt("c3"), Date.now, undefined, async () => {
      reads++;
      return [{ ...deployment({ environment: "screenshots/pr-7", description: "Screenshots", url: "https://shots.example/1" }), commitsAgo: 2 }];
    });
    expect(await follows.deployments(A)).toEqual([{ state: "ready", label: "Screenshots", link: "https://shots.example/1", described: true, inline: false, earlier: { commitsAgo: 2 } }]);
    await follows.deployments(A);
    expect(reads).toBe(1);
  });

  it("reads none for a closed or merged PR, and reads again when it reopens at the same head", async () => {
    let push: (state: string) => void = () => undefined;
    const api = {
      changeRequests: {
        subscribe: async (_target: unknown, onUpdate: (update: { results: HostChangeRequestRead[]; branches: unknown[] }) => void) => {
          const at = (state: string) => ({ url: A, ok: true, number: 7, title: "T", state, isDraft: false, checksState: "passing", headSha: "c3", deployments: [] }) as HostChangeRequestRead;
          push = (state) => onUpdate({ results: [at(state)], branches: [] });
          return { initial: { results: [at("open")], branches: [] }, unsubscribe: async () => undefined };
        },
      },
    } as unknown as PaseoApi;
    let reads = 0;
    const follows = new PrFollows(() => api, Date.now, undefined, async () => {
      reads++;
      return [{ ...deployment({ environment: "screenshots/pr-7", description: "Screenshots", url: "https://shots.example/1" }), commitsAgo: 1 }];
    });
    expect(await follows.deployments(A)).toHaveLength(1);
    for (const state of ["closed", "merged"]) {
      push(state);
      expect(await follows.deployments(A)).toEqual([]);
    }
    expect(reads).toBe(1);
    push("open");
    expect(await follows.deployments(A)).toHaveLength(1);
    expect(reads).toBe(2);
    // Closed and reopened while nobody asked: the push alone forgets what was read before.
    push("closed");
    push("open");
    await follows.deployments(A);
    expect(reads).toBe(3);
  });

  it("reads again after 30s while an earlier described deployment still deploys, so it shows once ready", async () => {
    let now = 0;
    const reads = [
      [{ ...deployment({ environment: "screenshots/pr-7", description: "Screenshots", url: null, state: "IN_PROGRESS" }), commitsAgo: 1 }],
      [{ ...deployment({ environment: "screenshots/pr-7", description: "Screenshots", url: "https://shots.example/1" }), commitsAgo: 1 }],
    ];
    let calls = 0;
    const follows = new PrFollows(() => hostAt("c3"), () => now, undefined, async () => reads[Math.min(calls++, 1)]!);
    expect(await follows.deployments(A)).toEqual([]);
    now = EARLIER_PENDING_MS / 3;
    expect(await follows.deployments(A)).toEqual([]);
    expect(calls).toBe(1);
    now = EARLIER_PENDING_MS + 1;
    expect((await follows.deployments(A))?.[0]).toMatchObject({ label: "Screenshots", earlier: { commitsAgo: 1 } });
    now = 120_000;
    await follows.deployments(A);
    expect(calls).toBe(2);
  });

  it("shows the head's alone when GitHub can't be read", async () => {
    const follows = new PrFollows(() => hostAt("c3"), Date.now, undefined, async () => {
      throw new Error("rate limited");
    });
    expect(await follows.deployments(A)).toEqual([]);
  });
});

describe("fetchPrDeployments", () => {
  it("reads the head commit's deployments, URL from the first status that has one, and the earlier commits' links", async () => {
    const calls: string[][] = [];
    const node = (createdAt: string, state: string | null, urls: (string | null)[], description?: string) => ({
      environment: description ? "screenshots/pr-7" : "Preview",
      description: description ?? "",
      createdAt,
      latestStatus: state ? { state, logUrl: "https://vercel.example/logs" } : null,
      statuses: { nodes: urls.map((environmentUrl) => ({ environmentUrl })) },
    });
    const headResponse = JSON.stringify({
      data: {
        repository: {
          pullRequest: {
            commits: {
              nodes: [
                {
                  commit: {
                    deployments: {
                      nodes: [node("2026-11-18T10:00:00Z", "SUCCESS", [null, "https://shop-abc.vercel.app"]), node("2026-11-18T09:00:00Z", null, []), node("2026-11-18T09:30:00Z", "SUCCESS", ["https://github.com/acme/shop/blob/qa-evidence-pr-7/README.md"], "Screenshots")],
                    },
                  },
                },
              ],
            },
          },
        },
      },
    });
    const result = await fetchPrDeployments("acme/shop", 7, async (args) => {
      calls.push(args);
      if (args.join(" ").includes("DEPLOYED_EVENT")) return earlierResponse("c3", [timelineNode("c2", "Atlas", "SUCCESS", "https://atlas.example")]);
      return headResponse;
    });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("number=7");
    // The head's links still show when the earlier read fails.
    const failing = await fetchPrDeployments("acme/shop", 7, async (args) => {
      if (args.join(" ").includes("DEPLOYED_EVENT")) throw new Error("timeline unavailable");
      return headResponse;
    });
    expect(failing).toEqual(result.filter((entry) => !entry.earlier));
    expect(result).toEqual([
      { state: "ready", label: "shop-abc.vercel.app", link: "https://shop-abc.vercel.app", described: false, inline: false },
      { state: "ready", label: "Atlas", link: "https://atlas.example", described: true, inline: false, earlier: { commitsAgo: 1 } },
      { state: "ready", label: "Screenshots", link: "https://github.com/acme/shop/blob/qa-evidence-pr-7/README.md", described: true, inline: true },
    ]);
  });
});
