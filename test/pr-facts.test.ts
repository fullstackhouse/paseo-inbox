import { describe, expect, it } from "vitest";
import { queueBlockers, queueChips, queueReviewers, reviewersOf, reviewerSummary, statusChips, trackerTasks } from "../shared/prFacts";
import type { PrUpstream } from "../shared/upstream";

const review = (author: string, state: string, at: string, commit = "head") => ({ id: at, author, state, body: "", url: "", at, commit });
const facts = (over: Partial<NonNullable<PrUpstream["facts"]>> = {}): NonNullable<PrUpstream["facts"]> => ({
  baseRef: "main",
  reviewDecision: null,
  mergeState: "unknown",
  requested: [],
  assignees: [],
  labels: [],
  linked: [],
  ...over,
});

describe("reviewersOf", () => {
  it("keeps each person's latest approve or request-changes over a later comment, and marks reviews at an older head", () => {
    const reviewers = reviewersOf(
      {
        headSha: "head",
        reviews: [
          review("ola", "CHANGES_REQUESTED", "2026-11-01T10:00:00Z", "old"),
          review("ola", "COMMENTED", "2026-11-02T10:00:00Z"),
          review("kim", "APPROVED", "2026-11-01T11:00:00Z"),
          review("ben", "COMMENTED", "2026-11-01T12:00:00Z"),
          review("dee", "APPROVED", "2026-11-01T09:00:00Z"),
          review("dee", "DISMISSED", "2026-11-01T13:00:00Z"),
          review("author", "COMMENTED", "2026-11-01T14:00:00Z"),
        ],
        facts: facts({ requested: [{ kind: "user", name: "ben" }, { kind: "user", name: "you" }, { kind: "team", name: "billing" }] }),
      },
      "author",
    );
    expect(reviewers.map(({ name, state, stale, team }) => [name, state, stale, team])).toEqual([
      ["ola", "changes", true, false],
      ["kim", "approved", false, false],
      ["dee", "commented", false, false],
      ["ben", "rerequested", false, false],
      ["you", "requested", false, false],
      ["billing", "requested", false, true],
    ]);
    expect(reviewerSummary(reviewers)).toBe("1 approved · 1 change requested · 1 commented · 3 waiting");
    expect(reviewerSummary([reviewers[0]!, { ...reviewers[0]!, name: "lee" }])).toBe("2 changes requested");
  });
});

describe("statusChips", () => {
  const upstream = (over: Partial<PrUpstream> = {}) =>
    ({ state: "open", checks: [], threads: [], facts: facts(), ...over }) as Pick<PrUpstream, "state" | "checks" | "threads" | "facts">;
  const check = (status: "failure" | "pending" | "success" | "skipped") => ({ id: status + Math.random(), name: "", status, url: null, workflow: null });
  const fallback = { checks: "none" as const, isDraft: false };

  it("puts blockers in reading order and says what blocks", () => {
    expect(
      statusChips(
        upstream({
          checks: [check("failure"), check("failure"), check("success"), check("skipped")],
          threads: [{ id: "t", path: "a", line: 1, resolved: false, outdated: false, comments: [] }],
          facts: facts({ reviewDecision: "changes_requested", mergeState: "conflicts" }),
        }),
        fallback,
      ).map((chip) => [chip.id, chip.tone, chip.label]),
    ).toEqual([
      ["state", "danger", "Changes requested"],
      ["checks", "danger", "2 of 3 checks failing"],
      ["merge", "danger", "Conflicts with main"],
      ["threads", "warning", "1 unresolved thread"],
    ]);
  });

  it("is short and muted when fine, and ready to merge only when GitHub says clean and nothing waits on a review", () => {
    expect(statusChips(upstream({ checks: [check("success")], facts: facts({ reviewDecision: "approved", mergeState: "clean" }) }), fallback).map((chip) => chip.label)).toEqual(["Approved", "1 check passed", "Ready to merge"]);
    expect(statusChips(upstream({ facts: facts({ reviewDecision: "review_required", mergeState: "clean" }) }), fallback).map((chip) => chip.label)).toEqual(["Review required"]);
    expect(statusChips(upstream({ facts: facts({ mergeState: "behind" }) }), fallback).map((chip) => chip.label)).toEqual(["Behind main"]);
  });

  it("leaves the PR state to the icon and drops merge state once merged, and falls back to the inbox's checks before GitHub answers", () => {
    expect(statusChips(upstream({ state: "merged", facts: facts({ mergeState: "conflicts" }) }), fallback).map((chip) => chip.label)).toEqual([]);
    expect(statusChips(undefined, { checks: "pending", isDraft: true }).map((chip) => chip.label)).toEqual(["Checks pending"]);
  });
});

describe("trackerTasks", () => {
  it("reads only the Notion bot's links, once per URL", () => {
    const comment = (author: string, body: string) => ({ id: body, author, body, url: "", at: "" });
    expect(
      trackerTasks([
        comment("notion-workspace[bot]", '<a href="https://app.notion.com/p/a">Task A</a>'),
        comment("notion-workspace[bot]", '<a href="https://app.notion.com/p/a">Task A</a>'),
        comment("someone", '<a href="https://app.notion.com/p/b">Not linked by Notion</a>'),
      ]),
    ).toEqual([{ kind: "task", url: "https://app.notion.com/p/a", label: "Task A" }]);
  });
});

describe("queue row facts", () => {
  const pr = {
    author: "author",
    headSha: "head",
    checks: "failing" as const,
    mergeState: "conflicts" as const,
    reviewRequests: { users: ["you"], teams: ["acme/devs"] },
    reviews: [review("tbrandt", "CHANGES_REQUESTED", "2026-11-01T10:00:00Z", "old"), review("kim", "APPROVED", "2026-11-01T11:00:00Z")],
  };

  it("draws the same reviewer states as the opened PR, requests included", () => {
    expect(queueReviewers(pr).map(({ name, state, stale, team }) => [name, state, stale, team])).toEqual([
      ["tbrandt", "changes", true, false],
      ["kim", "approved", false, false],
      ["you", "requested", false, false],
      ["acme/devs", "requested", false, true],
    ]);
  });

  it("has no stack for an item saved before the poller read reviews", () => {
    expect(queueReviewers({ ...pr, reviews: undefined })).toEqual([]);
  });

  it("lists conflicts, failing checks and changes requested by someone else; your own request is not a blocker", () => {
    const reviewers = queueReviewers(pr);
    expect(queueBlockers(pr, reviewers, "you").map((blocker) => blocker.label)).toEqual(["Merge conflicts", "Checks failing", "Changes requested by tbrandt"]);
    expect(queueBlockers({ checks: "passing", mergeState: "behind" }, reviewers, "TBrandt")).toEqual([]);
  });

  it("gives the card blockers first: changes requested, checks, then merge state", () => {
    const reviewers = queueReviewers(pr);
    expect(queueChips({ ...pr, isDraft: false }, reviewers).map((chip) => [chip.label, chip.tone])).toEqual([
      ["Changes requested", "danger"],
      ["Checks failing", "danger"],
      ["Merge conflicts", "danger"],
    ]);
    expect(queueChips({ checks: "passing", isDraft: false, mergeState: "behind" }, []).map((chip) => chip.label)).toEqual(["Checks passing", "Behind base"]);
    expect(queueChips({ checks: "none", isDraft: false }, [])).toEqual([]);
  });
});
