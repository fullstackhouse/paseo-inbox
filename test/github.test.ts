import { describe, expect, it, vi } from "vitest";
import { capPatches, ForkLookup, GithubSource, PrDetailsCache, prOutcome, queryArgs, summarizeChecks } from "../server/github";
import { prState } from "../shared/review";

import { fetchPrUpstream } from "../server/upstream";
import { PrUpstreamSchema } from "../shared/upstream";
import { pullRequestPanelData } from "../client/pullRequestPanelData";

describe("summarizeChecks", () => {
  it("prefers failing, then pending, then passing", () => {
    expect(summarizeChecks([])).toBe("none");
    expect(
      summarizeChecks([
        { status: "COMPLETED", conclusion: "SUCCESS" },
        { status: "COMPLETED", conclusion: "SKIPPED" },
      ]),
    ).toBe("passing");
    expect(
      summarizeChecks([
        { status: "IN_PROGRESS", conclusion: null },
        { status: "COMPLETED", conclusion: "SUCCESS" },
      ]),
    ).toBe("pending");
    expect(
      summarizeChecks([{ status: "IN_PROGRESS" }, { status: "COMPLETED", conclusion: "FAILURE" }]),
    ).toBe("failing");
    expect(summarizeChecks([{ state: "ERROR" }])).toBe("failing");
    expect(summarizeChecks([{ state: "PENDING" }])).toBe("pending");
  });
});

describe("fetchPrUpstream", () => {
  const page = <T>(nodes: T[], cursor: string | null = null) => ({
    nodes,
    pageInfo: { hasNextPage: cursor !== null, endCursor: cursor },
  });
  const comment = (id: number) => ({
    id,
    user: { login: "ola" },
    body: `Comment ${id}`,
    html_url: `https://github.com/acme/shop/pull/7#${id}`,
    created_at: "2026-11-12T10:00:00Z",
  });
  const threadComment = (id: string, state = "COMMENTED") => ({
    id,
    author: { login: "ola" },
    body: id,
    url: `https://github.com/acme/shop/pull/7#${id}`,
    createdAt: "2026-11-12T10:00:00Z",
    pullRequestReview: { state, databaseId: 123 },
  });
  const thread = (id: string, comments = page([threadComment(id)])) => ({
    id,
    path: "file.ts",
    line: 4,
    isResolved: false,
    isOutdated: false,
    comments,
  });
  const check = (id: string, conclusion: string | null, status = "COMPLETED") => ({
    __typename: "CheckRun",
    id,
    name: id,
    status,
    conclusion,
    detailsUrl: `https://github.com/check/${id}`,
    checkSuite: { workflowRun: { workflow: { name: "CI" } } },
  });
  const context = (state: string) => ({
    __typename: "StatusContext",
    id: state,
    context: state,
    state,
    targetUrl: null,
  });
  const empty = async (args: string[]) => {
    if (args[0] === "pr")
      return JSON.stringify({ headRefOid: "abc", state: "OPEN", isDraft: false });
    const query = args.find((arg) => arg.startsWith("query=")) ?? "";
    if (query.includes("InboxChecks"))
      return JSON.stringify({
        data: { repository: { object: { statusCheckRollup: { contexts: page([]) } } } },
      });
    if (query.includes("InboxThreads"))
      return JSON.stringify({ data: { repository: { pullRequest: { reviewThreads: page([]) } } } });
    return "[[]]";
  };

  it("drops a job a newer run of its workflow replaced", async () => {
    const job = (id: string, name: string, conclusion: string, run: number) => ({ ...check(id, conclusion), name, checkSuite: { workflowRun: { databaseId: run, workflow: { name: "Auto-merge" } } } });
    const run = vi.fn(async (args: string[]) => {
      const query = args.find((arg) => arg.startsWith("query=")) ?? "";
      if (query.includes("InboxChecks"))
        return JSON.stringify({
          data: { repository: { object: { statusCheckRollup: { contexts: page([job("old", "automerge", "CANCELLED", 10), job("new", "automerge", "SKIPPED", 11), check("test", "SUCCESS")]) } } } },
        });
      return empty(args);
    });
    const result = await fetchPrUpstream("acme/shop", 7, run);
    expect(result.checks.map((item) => `${item.id}:${item.status}`)).toEqual(["new:skipped", "test:success"]);
  });

  it("paginates checks, published reviews and bot comments and normalizes check states", async () => {
    const run = vi.fn(async (args: string[]) => {
      const query = args.find((arg) => arg.startsWith("query=")) ?? "";
      if (query.includes("InboxChecks"))
        return JSON.stringify({
          data: {
            repository: {
              object: {
                statusCheckRollup: {
                  contexts: args.includes("cursor=checks-2")
                    ? page([
                        context("SUCCESS"),
                        context("FAILURE"),
                        context("ERROR"),
                        context("PENDING"),
                        context("EXPECTED"),
                      ])
                    : page(
                        [
                          check("ok", "SUCCESS"),
                          check("failed", "FAILURE"),
                          check("running", null, "IN_PROGRESS"),
                          check("skipped", "SKIPPED"),
                          check("neutral", "NEUTRAL"),
                          check("cancelled", "CANCELLED"),
                          check("timeout", "TIMED_OUT"),
                          check("action", "ACTION_REQUIRED"),
                        ],
                        "checks-2",
                      ),
                },
              },
            },
          },
        });
      if (args.some((arg) => arg.includes("/reviews?")))
        return JSON.stringify([
          [
            { ...comment(1), state: "APPROVED", submitted_at: "2026-11-12T10:00:00Z" },
            { ...comment(2), state: "PENDING", submitted_at: null },
          ],
          [{ ...comment(3), state: "CHANGES_REQUESTED", submitted_at: "2026-11-12T11:00:00Z" }],
        ]);
      if (args.some((arg) => arg.includes("/issues/")))
        return JSON.stringify([
          [{ ...comment(4), user: { login: "github-actions[bot]" } }],
          [{ ...comment(5), user: null }],
        ]);
      return empty(args);
    });
    const result = await fetchPrUpstream("acme/shop", 7, run);
    expect(PrUpstreamSchema.safeParse(result).success).toBe(true);
    expect(result.checks.map((item) => item.status)).toEqual([
      "success",
      "failure",
      "pending",
      "skipped",
      "skipped",
      "failure",
      "failure",
      "failure",
      "success",
      "failure",
      "failure",
      "pending",
      "pending",
    ]);
    expect(result.checks[0]?.workflow).toBe("CI");
    expect(result.reviews.map((review) => review.id)).toEqual(["1", "3"]);
    expect(result.comments.map((item) => item.author)).toEqual([
      "github-actions[bot]",
      "Deleted user",
    ]);
    expect(
      run.mock.calls
        .filter(([args]) =>
          args.some((arg) => arg.includes("/reviews?") || arg.includes("/issues/")),
        )
        .every(([args]) => args.includes("--paginate") && args.includes("--slurp")),
    ).toBe(true);
    expect(
      run.mock.calls
        .filter(([args]) => args.some((arg) => arg.includes("InboxChecks")))
        .every(([args]) => args.includes("sha=abc")),
    ).toBe(true);
  });

  it("paginates threads and long discussions, omitting private drafts", async () => {
    const run = vi.fn(async (args: string[]) => {
      const query = args.find((arg) => arg.startsWith("query=")) ?? "";
      if (query.includes("InboxThreads"))
        return JSON.stringify({
          data: {
            repository: {
              pullRequest: {
                reviewThreads: args.includes("cursor=threads-2")
                  ? page([
                      { ...thread("resolved"), isResolved: true, isOutdated: true, line: null },
                      thread("private", page([threadComment("private", "PENDING")])),
                    ])
                  : page(
                      [{ ...thread("long", page([{ ...threadComment("first"), originalCommit: { oid: "c0ffee" } }], "comments-2")), originalLine: 3, startLine: null, originalStartLine: 2, diffSide: "RIGHT" }],
                      "threads-2",
                    ),
              },
            },
          },
        });
      if (query.includes("InboxThreadComments")) {
        expect(args).toContain("id=long");
        expect(args).toContain("cursor=comments-2");
        return JSON.stringify({
          data: {
            node: { comments: page([threadComment("second"), threadComment("draft", "PENDING")]) },
          },
        });
      }
      return empty(args);
    });
    const result = await fetchPrUpstream("acme/shop", 7, run);
    expect(result.threads.map((item) => item.id)).toEqual(["long", "resolved"]);
    expect(result.threads[0]?.comments.map((item) => item.id)).toEqual(["first", "second"]);
    expect(result.threads[0]?.comments[0]?.reviewId).toBe("123");
    expect(result.threads[1]).toMatchObject({ resolved: true, outdated: true, line: null });
    // Where the comment was written: its commit and line there, for "did the code change since?".
    expect(result.threads[0]).toMatchObject({ commit: "c0ffee", originalLine: 3, startLine: null, originalStartLine: 2, side: "RIGHT" });
    expect(result.threads[1]).not.toHaveProperty("commit");
    const panel = pullRequestPanelData(
      { number: 7, title: "Change", url: "https://github.com/acme/shop/pull/7", repo: "acme/shop" },
      {
        ...result,
        reviews: [
          {
            id: "123",
            author: "ola",
            state: "CHANGES_REQUESTED",
            body: "Fix this",
            url: "https://github.com/acme/shop/pull/7#review-123",
            at: "2026-11-12T10:00:00Z",
          },
        ],
      },
    );
    const review = panel.activity.find((item) => item.kind === "review")!;
    const root = panel.activity.find((item) => item.threadId === "long")!;
    expect(root.reviewId).toBe(review.id);
    expect(review.reviewState).toBe("changes_requested");
    expect(root.location).toMatchObject({
      path: "file.ts",
      line: 4,
      isResolved: false,
      isOutdated: false,
    });
    expect(panel.activity.find((item) => item.threadId === "resolved")?.location).toMatchObject({
      isResolved: true,
      isOutdated: true,
    });
  });

  it("reads the header's facts from the same pr view call, and the task from the Notion bot's comment", async () => {
    const run = vi.fn(async (args: string[]) => {
      if (args[0] === "pr")
        return JSON.stringify({
          headRefOid: "abc",
          state: "OPEN",
          isDraft: false,
          baseRefName: "main",
          reviewDecision: "CHANGES_REQUESTED",
          mergeStateStatus: "BLOCKED",
          mergeable: "CONFLICTING",
          reviewRequests: [{ __typename: "User", login: "ola" }, { __typename: "Team", name: "Billing", slug: "billing" }],
          assignees: [{ id: "x", login: "kim", name: "Kim" }],
          labels: [{ id: "l", name: "needs-qa", description: "", color: "fbca04" }],
          closingIssuesReferences: [
            { id: "i", number: 12, url: "https://github.com/acme/shop/issues/12", repository: { id: "r", name: "shop", owner: { id: "o", login: "acme" } } },
            { id: "j", number: 3, url: "https://github.com/acme/docs/issues/3", repository: { id: "r2", name: "docs", owner: { id: "o", login: "acme" } } },
          ],
        });
      if (args.some((arg) => arg.includes("/reviews?")))
        return JSON.stringify([[{ ...comment(1), state: "APPROVED", submitted_at: "2026-11-12T10:00:00Z", commit_id: "old" }]]);
      if (args.some((arg) => arg.includes("/issues/")))
        return JSON.stringify([
          [
            {
              ...comment(4),
              user: { login: "notion-workspace[bot]" },
              body: '<a href="https://app.notion.com/p/Round-totals-once-abc?pvs=8&amp;n=github_linkback">Round totals once &amp; for all</a>',
            },
          ],
        ]);
      return empty(args);
    });
    const result = await fetchPrUpstream("acme/shop", 7, run);
    expect(PrUpstreamSchema.safeParse(result).success).toBe(true);
    expect(run.mock.calls.filter(([args]) => args[0] === "pr")).toHaveLength(1);
    expect(result.reviews[0]?.commit).toBe("old");
    expect(result.facts).toEqual({
      baseRef: "main",
      reviewDecision: "changes_requested",
      mergeState: "conflicts",
      requested: [{ kind: "user", name: "ola" }, { kind: "team", name: "billing" }],
      assignees: ["kim"],
      labels: [{ name: "needs-qa", color: "fbca04" }],
      linked: [
        { kind: "task", url: "https://app.notion.com/p/Round-totals-once-abc?pvs=8&n=github_linkback", label: "Round totals once & for all" },
        { kind: "issue", url: "https://github.com/acme/shop/issues/12", label: "#12" },
        { kind: "issue", url: "https://github.com/acme/docs/issues/3", label: "acme/docs#3" },
      ],
    });
  });

  it("refetches unchanged heads and handles a PR without checks", async () => {
    const run = vi.fn(async (args: string[]) =>
      args.some((arg) => arg.includes("InboxChecks"))
        ? JSON.stringify({ data: { repository: { object: { statusCheckRollup: null } } } })
        : empty(args),
    );
    expect((await fetchPrUpstream("acme/shop", 7, run)).checks).toEqual([]);
    await fetchPrUpstream("acme/shop", 7, run);
    expect(run.mock.calls.filter(([args]) => args[0] === "pr")).toHaveLength(2);
    expect(
      run.mock.calls.filter(([args]) => args.some((arg) => arg.includes("/reviews?"))),
    ).toHaveLength(2);
  });

  it("surfaces request and partial GraphQL errors instead of empty success", async () => {
    const rejected = async (args: string[]) => {
      if (args.some((arg) => arg.includes("/issues/"))) throw new Error("GitHub rate limit");
      return empty(args);
    };
    await expect(fetchPrUpstream("acme/shop", 7, rejected)).rejects.toThrow("GitHub rate limit");
    const partial = async (args: string[]) =>
      args.some((arg) => arg.includes("InboxThreads"))
        ? JSON.stringify({ data: { repository: null }, errors: [{ message: "Forbidden" }] })
        : empty(args);
    await expect(fetchPrUpstream("acme/shop", 7, partial)).rejects.toThrow("Forbidden");
  });

  it("rejects a repeated pagination cursor", async () => {
    const run = async (args: string[]) =>
      args.some((arg) => arg.includes("InboxChecks"))
        ? JSON.stringify({
            data: { repository: { object: { statusCheckRollup: { contexts: page([], "same") } } } },
          })
        : empty(args);
    await expect(fetchPrUpstream("acme/shop", 7, run)).rejects.toThrow("invalid pagination cursor");
  });
});

describe("queryArgs", () => {
  it("keeps quoted qualifier values together", () => {
    expect(queryArgs('is:open label:"needs qa" org:acme')).toEqual([
      "is:open",
      "label:needs qa",
      "org:acme",
    ]);
  });
});

describe("GithubSource", () => {
  const hit = (updatedAt: string) => ({
    number: 7,
    title: "Add the basket page",
    url: "https://github.com/Acme/Shop/pull/7",
    isDraft: false,
    updatedAt,
    labels: [{ name: "needs-qa" }],
    repository: { nameWithOwner: "Acme/Shop" },
    author: { login: "ola" },
  });
  const details = {
    headRefOid: "abc",
    files: [{ path: "src/a.tsx" }],
    statusCheckRollup: [{ status: "COMPLETED", conclusion: "FAILURE" }],
    additions: 5,
    deletions: 1,
    reviewRequests: [
      { __typename: "Team", name: "devs", slug: "acme/devs" },
      { __typename: "User", login: "dawid" },
    ],
    latestReviews: [
      { author: { login: "kim" }, state: "CHANGES_REQUESTED", submittedAt: "2026-11-03T09:00:00Z", commit: { oid: "old" } },
      { author: null, state: "COMMENTED", submittedAt: "2026-11-03T10:00:00Z" },
    ],
    mergeStateStatus: "BEHIND",
    mergeable: "CONFLICTING",
  };

  it("maps a search to PRs and fetches details only when the PR changed", async () => {
    let updatedAt = "2026-11-04T10:00:00Z";
    const run = vi.fn(async (args: string[]) =>
      JSON.stringify(args[0] === "search" ? [hit(updatedAt)] : details),
    );
    const source = new GithubSource(run);
    const [pr] = await source.search("is:open label:needs-qa");
    expect(pr).toEqual({
      key: "acme/shop#7",
      repo: "Acme/Shop",
      number: 7,
      url: "https://github.com/Acme/Shop/pull/7",
      title: "Add the basket page",
      headSha: "abc",
      isDraft: false,
      labels: ["needs-qa"],
      files: ["src/a.tsx"],
      checks: "failing",
      author: "ola",
      additions: 5,
      deletions: 1,
      updatedAt: "2026-11-04T10:00:00Z",
      reviewRequests: { users: ["dawid"], teams: ["acme/devs"] },
      reviews: [{ author: "kim", state: "CHANGES_REQUESTED", at: "2026-11-03T09:00:00Z", commit: "old" }],
      mergeState: "conflicts",
    });
    expect(run.mock.calls[0]![0].slice(0, 2)).toEqual(["search", "prs"]);
    expect(run.mock.calls[0]![0].slice(-3)).toEqual(["--", "is:open", "label:needs-qa"]);
    await source.search("is:open label:needs-qa");
    expect(run).toHaveBeenCalledTimes(3);
    updatedAt = "2026-11-04T11:00:00Z";
    await source.search("is:open label:needs-qa");
    expect(run).toHaveBeenCalledTimes(5);
  });

  it("passes an excluding qualifier as a search term, not a flag", async () => {
    const run = vi.fn(async (args: string[]) => JSON.stringify(args[0] === "search" ? [] : details));
    await new GithubSource(run).search("is:open review-requested:@me -repo:acme/shop");
    const args = run.mock.calls[0]![0];
    expect(args.indexOf("-repo:acme/shop")).toBeGreaterThan(args.indexOf("--"));
    expect(args.indexOf("--")).toBeGreaterThan(args.indexOf("--limit"));
  });

  it("reads details again on the next poll while GitHub is still computing the merge state", async () => {
    const answers = [
      { ...details, mergeStateStatus: "UNKNOWN", mergeable: "UNKNOWN" },
      { ...details, mergeStateStatus: "DIRTY", mergeable: "CONFLICTING" },
    ];
    const run = vi.fn(async (args: string[]) =>
      JSON.stringify(args[0] === "search" ? [hit("2026-11-04T10:00:00Z")] : answers.shift()),
    );
    const source = new GithubSource(run);
    const [first] = await source.search("is:open");
    expect(first!.mergeState).toBe("unknown");
    const [second] = await source.search("is:open");
    expect(second!.mergeState).toBe("conflicts");
    await source.search("is:open");
    expect(run.mock.calls.filter(([args]) => args[0] === "pr")).toHaveLength(2);
  });
});

describe("PrDetailsCache", () => {
  const pull = (sha: string) => ({
    body: "## Why",
    user: { login: "ola" },
    base: { ref: "main" },
    head: { ref: "feat/x", sha },
    additions: 5,
    deletions: 1,
    changed_files: 1,
    created_at: "2026-11-04T10:00:00Z",
  });
  const files = [
    [
      {
        filename: "src/a.tsx",
        status: "modified",
        additions: 5,
        deletions: 1,
        patch: "@@ -1 +1 @@\n-a\n+b",
      },
    ],
    [{ filename: "logo.png", status: "added", additions: 0, deletions: 0 }],
  ];

  it("reads description and every file page, and refetches files only after a push", async () => {
    let sha = "abc";
    const run = vi.fn(async (args: string[]) =>
      JSON.stringify(
        args.some((arg) => arg.includes("/files"))
          ? files
          : args.some((arg) => arg.includes("/comments"))
            ? [[]]
            : pull(sha),
      ),
    );
    const cache = new PrDetailsCache(run);
    const details = await cache.get("acme/shop", 7);
    expect(details).toMatchObject({
      body: "## Why",
      author: "ola",
      baseRef: "main",
      headRef: "feat/x",
      headSha: "abc",
      changedFiles: 1,
    });
    expect(details.files.map((file) => [file.path, file.patch !== undefined])).toEqual([
      ["src/a.tsx", true],
      ["logo.png", false],
    ]);
    await cache.get("acme/shop", 7);
    // pull + files + threads; a second read skips files (same head) but re-reads threads.
    expect(run).toHaveBeenCalledTimes(5);
    sha = "def";
    await cache.get("acme/shop", 7);
    expect(run).toHaveBeenCalledTimes(8);
  });

  it("reports when the PR was merged or closed", async () => {
    const merged = { ...pull("abc"), closed_at: "2026-11-16T17:13:42Z", merged_at: "2026-11-16T17:13:41Z" };
    const run = vi.fn(async (args: string[]) =>
      JSON.stringify(args.some((arg) => arg.includes("/files")) ? [[]] : args.some((arg) => arg.includes("/comments")) ? [[]] : merged),
    );
    const details = await new PrDetailsCache(run).get("acme/shop", 7);
    expect(prState(details)).toEqual({ state: "merged", at: "2026-11-16T17:13:41Z" });
    expect(prState({ ...details, mergedAt: null })).toEqual({ state: "closed", at: "2026-11-16T17:13:42Z" });
    expect(prState({ ...details, mergedAt: null, closedAt: null })).toEqual({ state: "open", at: "2026-11-04T10:00:00Z" });
  });
});

describe("capPatches", () => {
  const file = (path: string, size: number) => ({ path, status: "modified", additions: 1, deletions: 0, patch: size ? "x".repeat(size) : undefined });

  it("drops the largest patches until the rest fit, keeping the order", () => {
    const files = [file("big", 60), file("small", 10), file("none", 0), file("mid", 30)];
    capPatches(files, 50);
    expect(files.map((f) => [f.path, f.patch?.length])).toEqual([
      ["big", undefined],
      ["small", 10],
      ["none", undefined],
      ["mid", 30],
    ]);
  });

  it("keeps every patch under the budget", () => {
    const files = [file("a", 20), file("b", 30)];
    capPatches(files, 50);
    expect(files.every((f) => f.patch)).toBe(true);
  });
});

describe("prOutcome", () => {
  const view = (body: object) => async () => JSON.stringify(body);
  it("maps the PR's state and finds a submitted review by the signed-in login", async () => {
    expect(await prOutcome("acme/shop", 7, "Dawid", undefined, view({ state: "MERGED", latestReviews: [{ author: { login: "dawid" }, state: "APPROVED" }] }))).toEqual({ state: "merged", reviewedByMe: true });
    expect(await prOutcome("acme/shop", 7, "dawid", undefined, view({ state: "CLOSED", latestReviews: [] }))).toEqual({ state: "closed", reviewedByMe: false });
    expect(await prOutcome("acme/shop", 7, "dawid", undefined, view({ state: "OPEN", latestReviews: [{ author: { login: "ana" }, state: "COMMENTED" }, { author: { login: "dawid" }, state: "PENDING" }] }))).toEqual({ state: "open", reviewedByMe: false });
    expect(await prOutcome("acme/shop", 7, "", undefined, view({ state: "OPEN", latestReviews: [{ author: null, state: "COMMENTED" }] }))).toEqual({ state: "open", reviewedByMe: false });
  });
  it("counts only reviews submitted since the run was created: an earlier round's review isn't this run's outcome", async () => {
    const reviews = view({ state: "OPEN", latestReviews: [{ author: { login: "dawid" }, state: "APPROVED", submittedAt: "2026-11-10T10:00:00Z" }] });
    expect(await prOutcome("acme/shop", 7, "dawid", "2026-11-12T00:00:00Z", reviews)).toEqual({ state: "open", reviewedByMe: false });
    expect(await prOutcome("acme/shop", 7, "dawid", "2026-11-09T00:00:00Z", reviews)).toEqual({ state: "open", reviewedByMe: true });
  });
});

describe("ForkLookup", () => {
  it("names a fork's parent and the network's root, lower-cased, and asks GitHub once", async () => {
    const run = vi.fn(async () => JSON.stringify({ parent: { full_name: "Acme/Shop" }, source: { full_name: "origin/shop" } }));
    const forks = new ForkLookup(run);
    expect(await forks.of("Me/Shop")).toEqual(["acme/shop", "origin/shop"]);
    expect(await forks.of("me/shop")).toEqual(["acme/shop", "origin/shop"]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(["api", "repos/me/shop"]);
  });

  it("names nothing for a repo that is no fork", async () => {
    expect(await new ForkLookup(async () => JSON.stringify({ full_name: "acme/shop", parent: null })).of("acme/shop")).toEqual([]);
  });

  it("shares one lookup between callers asking at once", async () => {
    const run = vi.fn(async () => JSON.stringify({ parent: { full_name: "acme/shop" } }));
    const forks = new ForkLookup(run);
    expect(await Promise.all([forks.of("me/shop"), forks.of("me/shop")])).toEqual([["acme/shop"], ["acme/shop"]]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("asks again after a failed lookup", async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(JSON.stringify({ parent: { full_name: "acme/shop" }, source: { full_name: "acme/shop" } }));
    const forks = new ForkLookup(run);
    await expect(forks.of("me/shop")).rejects.toThrow("offline");
    expect(await forks.of("me/shop")).toEqual(["acme/shop"]);
  });

  it("answers for many repos: forks by repo, no-forks left out, failures listed", async () => {
    const run = vi.fn(async (args: string[]) => {
      if (args[1] === "repos/me/shop") return JSON.stringify({ parent: { full_name: "Acme/Shop" } });
      if (args[1] === "repos/me/blog") throw new Error("rate limited");
      return JSON.stringify({ parent: null });
    });
    expect(await new ForkLookup(run).many(["Me/Shop", "me/blog", "acme/api"])).toEqual({ upstreams: { "me/shop": ["acme/shop"] }, failed: ["me/blog"] });
  });
});
