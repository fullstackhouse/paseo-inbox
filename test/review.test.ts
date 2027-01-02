import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { postPullReview } from "../server/github";
import { Inbox } from "../server/inbox";
import { postDraft } from "../server/post";
import { ReviewStore } from "../server/reviews";
import { callTool } from "../server/tools";
import { emptyState, type State } from "../shared/inbox";
import {
  addHumanComment,
  composeReview,
  crossRepoBareRefs,
  postSummary,
  deleteHumanComment,
  draftHeadline,
  placement,
  raisedByHuman,
  replaceDraft,
  ReviewInputSchema,
  reviseDraft,
  ReviseInputSchema,
  toDraft,
  updateComment,
  effectiveVerdict,
  verdictChoices,
  verdictMismatch,
  walkthrough,
  withGrade,
  type PrDetails,
} from "../shared/review";
import { draftCardFor } from "../shared/timeline";
import { config, later, NOW, pr } from "./fixtures";

const PATH = "src/basket/BasketPage.tsx";
// Lines 10-14 of the new file are in the diff.
const files = [
  { path: PATH, patch: "@@ -10,3 +10,5 @@\n a\n+b\n+c\n d\n+e" },
  { path: "README.md", patch: "@@ -1 +1 @@\n-x\n+y" },
  { path: "logo.png" },
];
const input = ReviewInputSchema.parse({
  verdict: "request-changes",
  confidence: 80,
  reasoning: "One blocker.",
  summary: "The basket loses items on refresh.",
  chapters: [{ title: "Basket state", body: "Where it breaks.", files: [PATH, PATH, "gone.ts"] }],
  comments: [
    { path: PATH, line: 11, severity: "blocker", body: "State is never persisted." },
    { path: PATH, line: 99, severity: "minor", body: "Off the diff." },
    { path: PATH, line: null, body: "Is this file still needed?" },
    { path: PATH, line: 12, severity: "major", body: "Old grade." },
  ],
});
const run = { id: "acme/shop#7|draft-review|aaaaaaa111", itemKey: "acme/shop#7", version: "aaaaaaa111" };
const draft = toDraft(input, run, NOW);

describe("schema", () => {
  it("defaults to ungraded, file-level allowed, old 'major' reads as minor", () => {
    expect(draft.comments.map((comment) => [comment.id, comment.severity, comment.line, comment.author])).toEqual([
      ["c1", "blocker", 11, "ai"],
      ["c2", "minor", 99, "ai"],
      ["c3", null, null, "ai"],
      ["c4", "minor", 12, "ai"],
    ]);
  });
});

describe("placement and composeReview", () => {
  it("puts diff-line comments inline and folds file-level and off-diff ones into the body", () => {
    expect(draft.comments.map((comment) => placement(comment, files))).toEqual(["inline", "outside", "file", "inline"]);
    const { payload, inline, folded } = composeReview(draft, files);
    expect([inline, folded]).toEqual([2, 2]);
    expect(payload.event).toBe("REQUEST_CHANGES");
    expect(payload.commit_id).toBe("aaaaaaa111");
    expect(payload.comments).toEqual([
      { path: PATH, line: 11, side: "RIGHT", body: "🚨 **blocker** — State is never persisted." },
      { path: PATH, line: 12, side: "RIGHT", body: "⚠️ **minor** — Old grade." },
    ]);
    expect(payload.body).toContain("The basket loses items on refresh.");
    expect(payload.body).toContain("1. **Basket state** — `src/basket/BasketPage.tsx`");
    expect(payload.body).toContain(`### Additional notes\n\n- \`${PATH}:99\` — ⚠️ **minor** — Off the diff.\n- \`${PATH}\` — Is this file still needed?`);
    expect(payload.body).toContain("sent by a human");
  });
  it("skips dropped comments and honours the human's verdict", () => {
    const edited = { ...updateComment(draft, "c1", { status: "dropped" }), verdictOverride: "approve" as const };
    const { payload } = composeReview(edited, files);
    expect(payload.event).toBe("APPROVE");
    expect(payload.comments.map((comment) => comment.line)).toEqual([12]);
  });
  it("leaves ungraded remarks bare", () => expect(withGrade("Why?", null)).toBe("Why?"));
});

describe("postSummary", () => {
  // Two raised comments: one held back, one the human replies with. Neither goes in the review.
  const raised = { ...draft, comments: [...draft.comments, { ...draft.comments[0]!, id: "r1", raised: 5, reply: false }, { ...draft.comments[0]!, id: "r2", raised: 6, reply: true }] };
  it("counts what composeReview posts, with the folded count once the files are known", () => {
    expect(postSummary(raised, files)).toEqual({ posted: 4, folded: 2, replies: 1, held: 1, dropped: 0 });
    expect(postSummary(raised, null)).toEqual({ posted: 4, folded: null, replies: 1, held: 1, dropped: 0 });
    expect(postSummary(updateComment(raised, "c1", { status: "dropped" }), files)).toMatchObject({ posted: 3, folded: 2, dropped: 1 });
  });
});

describe("walkthrough", () => {
  it("dedupes files, drops unchanged ones, and collects the rest under Other changes", () => {
    expect(walkthrough(draft, files)).toEqual([
      { title: "Basket state", body: "Where it breaks.", files: [PATH] },
      { title: "Other changes", body: "", files: ["README.md", "logo.png"], other: true },
    ]);
  });
});

describe("human edits", () => {
  it("adds and deletes your own comments only", () => {
    const mine = addHumanComment(draft, { path: PATH, line: 13, body: "Mine." });
    expect(mine.comments.at(-1)).toMatchObject({ id: "h1", author: "human", status: "kept", severity: null });
    expect(deleteHumanComment(mine, "h1").comments).toHaveLength(4);
    expect(() => deleteHumanComment(mine, "c1")).toThrow("Only your own comments");
  });
  it("regrades, edits and refuses a posted draft", () => {
    expect(updateComment(draft, "c2", { severity: "nit" }).comments[1]).toMatchObject({ severity: "nit", status: "edited" });
    expect(updateComment(draft, "c3", { body: " better " }).comments[2]).toMatchObject({ body: "better", status: "edited" });
    expect(() => updateComment({ ...draft, postedUrl: "u" }, "c1", { status: "kept" })).toThrow("Already posted");
  });
  it("flags a verdict that disagrees with the findings", () => {
    expect(verdictMismatch(draft)).toBeNull();
    expect(verdictMismatch({ ...draft, verdictOverride: "approve" })).toBe("Approving over 1 blocker");
    expect(verdictMismatch(updateComment(draft, "c1", { status: "dropped" }))).toBe("Requesting changes with no blocker left");
  });
  it("offers and posts only comment on your own PR, which GitHub can't approve or block", () => {
    expect(verdictChoices(false)).toEqual(["approve", "comment", "request-changes"]);
    expect(verdictChoices(true)).toEqual(["comment"]);
    expect(effectiveVerdict({ ...draft, verdictOverride: "approve" }, true)).toBe("comment");
    expect(verdictMismatch({ ...draft, verdictOverride: "approve" }, true)).toBeNull();
    expect(composeReview(draft, [], true).payload.event).toBe("COMMENT");
    expect(composeReview(draft, []).payload.event).toBe("REQUEST_CHANGES");
  });
  it("headline counts by grade", () => expect(draftHeadline(draft)).toBe("request-changes · 80% · 1 blocker, 2 minor, 1 note"));
  it("headline says comment on your own PR", () => expect(draftHeadline(draft, true)).toBe("comment · 80% · 1 blocker, 2 minor, 1 note"));
});

describe("reviewer revisions", () => {
  const touched = addHumanComment(updateComment(draft, "c2", { status: "kept" }), { path: PATH, line: 13, body: "Mine." });

  it("re-saving keeps everything the human wrote or decided on", () => {
    const again = replaceDraft(touched, ReviewInputSchema.parse({ verdict: "approve", confidence: 90, summary: "New.", comments: [{ path: PATH, line: 14, body: "Fresh." }] }), run, NOW);
    expect(again.comments.map((comment) => [comment.id, comment.body])).toEqual([
      ["c2", "Off the diff."],
      ["h1", "Mine."],
      ["c5", "Fresh."],
    ]);
    expect(again.summary).toBe("New.");
  });
  it("re-saving a posted draft is refused", () => {
    expect(() => replaceDraft({ ...draft, postedUrl: "https://x/1" }, input, run, NOW)).toThrow("already posted");
  });
  it("revise applies edits, refuses the human's comments, adds with fresh ids", () => {
    const { draft: revised, applied, refused } = reviseDraft(
      touched,
      ReviseInputSchema.parse({ verdict: "approve", edit: [{ id: "c1", severity: "minor" }, { id: "c2", body: "x" }], drop: ["h1", "c4"], add: [{ path: PATH, line: 10, body: "New." }] }),
    );
    expect(applied).toEqual(["edited c1", "removed c4", "added c5", "set verdict"]);
    expect(refused).toEqual(["c2: the human wrote or decided on it", "h1: the human wrote or decided on it"]);
    expect(revised.comments.map((comment) => comment.id)).toEqual(["c1", "c2", "c3", "h1", "c5"]);
    expect(revised.comments[0]!.severity).toBe("minor");
    expect(revised.verdict).toBe("approve");
  });
  describe("a comment the human asked for", () => {
    const added = reviseDraft(draft, ReviseInputSchema.parse({ add: [{ path: PATH, line: 11, severity: "minor", body: "Why round each line?", asked: true }] })).draft;
    const revise = (revision: object, from = added) => reviseDraft(from, ReviseInputSchema.parse(revision));

    it("is refused when the reviewer changes or drops it on its own", () => {
      const { draft: same, applied, refused } = revise({ edit: [{ id: "c5", body: "x" }], drop: ["c5"] });
      expect(applied).toEqual([]);
      expect(refused).toEqual(["c5: the human asked for this comment", "c5: the human asked for this comment"]);
      expect(same.comments).toEqual(added.comments);
    });
    it("changes when the human asks, and stays theirs", () => {
      const { draft: revised, refused } = revise({ edit: [{ id: "c5", body: "Round the sum." }], onRequest: ["c5"] });
      expect(refused).toEqual([]);
      expect(revised.comments.at(-1)).toMatchObject({ body: "Round the sum.", asked: true });
      expect(revise({ drop: ["c5"], onRequest: ["c5"] }).applied).toEqual(["removed c5"]);
    });
    it("onRequest doesn't open a comment the human typed or edited", () => {
      const edited = addHumanComment(updateComment(added, "c5", { body: "My words." }), { path: PATH, line: 13, body: "Mine." });
      expect(revise({ drop: ["c5", "h1"], onRequest: ["c5", "h1"] }, edited).refused).toEqual(["c5: the human wrote or decided on it", "h1: the human wrote or decided on it"]);
    });
    it("can be corrected: a wrong mark comes off when the human says so, a missing one goes on", () => {
      expect(revise({ edit: [{ id: "c5", asked: false }] }).refused).toHaveLength(1);
      const { draft: fixed } = revise({ edit: [{ id: "c5", asked: false }, { id: "c1", asked: true }], onRequest: ["c5"] });
      expect(fixed.comments.filter(raisedByHuman).map((comment) => comment.id)).toEqual(["c1"]);
    });
    it("survives a redraft", () => {
      const again = replaceDraft(added, ReviewInputSchema.parse({ verdict: "approve", confidence: 90, summary: "New." }), run, NOW);
      expect(again.comments.map((comment) => comment.id)).toEqual(["c5"]);
    });
    it("posts marked, like one they typed; the reviewer's findings don't, even kept or edited", () => {
      const all = addHumanComment(updateComment(updateComment(added, "c1", { status: "kept" }), "c4", { body: "Reworded." }), { path: PATH, line: null, body: "Nice." });
      const { payload } = composeReview(all, files);
      expect(payload.comments.map((comment) => comment.body)).toEqual([
        "🚨 **blocker** — State is never persisted.",
        "⚠️ **minor** — Reworded.",
        "⚠️ **minor** — Why round each line?\n\n<sub>👤 Raised by a human</sub>",
      ]);
      expect(payload.body).toContain("Nice. <sub>👤 Raised by a human</sub>");
      expect(payload.body).toContain("<sub>Drafted with an AI reviewer and sent by a human. Comments a human raised say so.</sub>");
      expect(composeReview(draft, files).payload.body).toContain("<sub>Drafted with an AI reviewer and sent by a human.</sub>");
      // Only comments that post count.
      expect(composeReview(updateComment(added, "c5", { status: "dropped" }), files).payload.body).not.toContain("raised say so");
    });
    it("marks a reply in another reviewer's thread too", () => {
      const replying = { ...added, comments: added.comments.map((comment) => (comment.id === "c5" ? { ...comment, raised: 7, reply: true } : comment)) };
      expect(composeReview(replying, files).replies).toEqual([{ commentId: 7, body: "⚠️ **minor** — Why round each line?\n\n<sub>👤 Raised by a human</sub>" }]);
    });
  });
  it("saves and revises the re-review recap", () => {
    const recap = { look: "check", check: ["Rounding"], comments: [{ thread: "PRRT_1", addressed: "partly" }] };
    const saved = replaceDraft(null, ReviewInputSchema.parse({ ...input, recap }), run, NOW);
    expect(saved.recap).toMatchObject({ look: "check", comments: [{ thread: "PRRT_1", addressed: "partly", note: "" }], changes: [] });
    const { draft: revised, applied } = reviseDraft(saved, ReviseInputSchema.parse({ recap: { look: "full", why: "Rebased." } }));
    expect(applied).toEqual(["set recap"]);
    expect(revised.recap).toMatchObject({ look: "full", why: "Rebased." });
  });
});

/** An inbox with one running review run, agent `agent-1`, at PR head `aaaaaaa111`. */
function setup(me?: string) {
  let state: State = emptyState();
  const reviews = new ReviewStore(mkdtempSync(join(tmpdir(), "inbox-reviews-")));
  const inbox = new Inbox({
    ...(me ? { me: async () => me } : {}),
    draftOf: (runId) => {
      const draft = reviews.get(runId);
      return draft ? { posted: Boolean(draft.postedUrl), verdict: draft.verdict } : null;
    },
    loadConfig: () => config(),
    search: async (query) => (query.includes("review-requested") ? [pr()] : []),
    start: async () => ({ agentId: "agent-1", workspaceId: "ws" }),
    load: () => state,
    save: (next) => (state = next),
    now: () => NOW,
  });
  return { inbox, reviews, state: () => state };
}
const raw = { verdict: "request-changes", confidence: 80, summary: "s", comments: [{ path: PATH, line: 11, severity: "blocker", body: "b" }, { path: PATH, line: 99, body: "off" }] };
const details = (headSha: string): PrDetails => ({ body: "", author: "ola", baseRef: "main", headRef: "x", headSha, additions: 1, deletions: 0, changedFiles: 1, createdAt: NOW, closedAt: null, mergedAt: null, files: files.map((file) => ({ status: "modified", additions: 1, deletions: 0, ...file })), threads: [], title: "t", requestedReviewers: [] });

describe("MCP tools", () => {
  it("draft saves for the calling run; revise reports refusals; others are refused", async () => {
    const { inbox, reviews, state } = setup();
    await inbox.poll();
    expect((await callTool(inbox, reviews, "agent-1", "inbox_review_draft", raw, NOW)).isError).toBeFalsy();
    const runId = state().runs[0]!.id;
    expect(state().runs[0]).toMatchObject({ state: "needs-decision", reason: "review drafted: request-changes · 80% · 1 blocker, 1 note" });
    reviews.save(updateComment(reviews.get(runId)!, "c1", { status: "kept" }));
    expect((await callTool(inbox, reviews, "agent-1", "inbox_review_revise", { drop: ["c1"] })).text).toBe("Nothing changed. Refused: c1: the human wrote or decided on it. Those are the human's to change; say so in your reply. If they just told you to change one they asked for, send it again with its id in onRequest.");
    expect((await callTool(inbox, reviews, "agent-1", "inbox_review_revise", { drop: ["c2"] })).text).toBe("Applied: removed c2.");
    // Fully refused is still a completed call, so the chat shows the card with the reason.
    const point = { path: PATH, line: 11, body: "Why?", asked: true };
    await callTool(inbox, reviews, "agent-1", "inbox_review_revise", { add: [point] });
    const refused = await callTool(inbox, reviews, "agent-1", "inbox_review_revise", { drop: ["c2"] });
    expect(refused.isError).toBeFalsy();
    expect(draftCardFor({ name: "mcp__inbox__inbox_review_revise", status: "completed", detail: { type: "mcp", input: { drop: ["c2"] }, output: refused.text } })?.refused).toEqual(["c2: you asked for this comment"]);
    // A redraft counts what it kept (c1, c2), not the new comment it marks itself.
    expect((await callTool(inbox, reviews, "agent-1", "inbox_review_draft", { ...raw, comments: [point] })).text).toContain("Kept 2 comment(s)");
    expect((await callTool(inbox, reviews, "someone-else", "inbox_review_draft", raw)).text).toBe("Only agents started by paseo-inbox can use the inbox tools");
  });

  describe("a replaced reviewer", () => {
    const KEY = "acme/shop#7";
    const RULE = "draft-review";
    const text = `Your review run on ${KEY} was replaced, so you can't use the inbox tools or change its draft. Tell the human to find this PR in the Inbox.`;

    /** Each start gets the next agent: agent-1 has drafted at head aaaaaaa111. */
    async function reviewed() {
      let state: State = emptyState();
      let head = "aaaaaaa111";
      let started = 0;
      let clock = 0;
      const flags = { failStart: false, checkouts: true, ready: true };
      const reviews = new ReviewStore(mkdtempSync(join(tmpdir(), "inbox-reviews-")));
      const inbox = new Inbox({
        loadConfig: () => config({ maxConcurrent: 9, ...(flags.checkouts ? {} : { checkouts: {} }) }),
        search: async (query) => (query.includes("review-requested") ? [pr({ headSha: head })] : []),
        draftOf: (id) => {
          const draft = reviews.get(id);
          return draft ? { posted: Boolean(draft.postedUrl), verdict: draft.verdict } : null;
        },
        start: async () => {
          if (flags.failStart) throw new Error("boom");
          started += 1;
          return { agentId: `agent-${started}`, workspaceId: `w${started}` };
        },
        ready: () => flags.ready,
        load: () => state,
        save: (next) => (state = next),
        now: () => later(clock++),
      });
      const draft = (agent: string) => callTool(inbox, reviews, agent, "inbox_review_draft", raw, NOW);
      /** Every tool refuses `agent` with the same text, and neither runs nor drafts change. */
      const refused = async (agent: string) => {
        const before = JSON.stringify([state, state.runs.map((run) => reviews.get(run.id))]);
        for (const [tool, args] of [["inbox_review_draft", raw], ["inbox_review_revise", { drop: ["c1"] }], ["inbox_pr", {}]] as const) {
          expect(await callTool(inbox, reviews, agent, tool, args, NOW)).toEqual({ isError: true, text });
        }
        expect(JSON.stringify([state, state.runs.map((run) => reviews.get(run.id))])).toBe(before);
      };
      await inbox.poll();
      expect((await draft("agent-1")).isError).toBeFalsy();
      return { inbox, reviews, flags, draft, refused, rerun: () => inbox.runNow(KEY, RULE), state: () => state, push: (sha: string) => (head = sha) };
    }

    it("is refused after a Rerun, and the new one isn't", async () => {
      const { rerun, refused, draft } = await reviewed();
      await rerun();
      await refused("agent-1");
      expect((await draft("agent-2")).isError).toBeFalsy();
    });

    it("is refused after its review moved and was then rerun, but not before the Rerun", async () => {
      const { inbox, rerun, refused, draft, state, push } = await reviewed();
      push("bbbbbbb222");
      inbox.moved(state().runs[0]!.id, "bbbbbbb222");
      expect((await draft("agent-1")).isError).toBeFalsy();
      expect(state().runs.map((run) => [run.version, run.state])).toEqual([["aaaaaaa111", "done"], ["bbbbbbb222", "needs-decision"]]);
      await rerun();
      await refused("agent-1");
    });

    it("is still refused when its older run was touched last", async () => {
      const { inbox, rerun, refused, state, push } = await reviewed();
      const old = state().runs[0]!.id;
      push("bbbbbbb222");
      inbox.moved(old, "bbbbbbb222");
      await rerun();
      inbox.markHandedOff(old, "kuba", "https://github.com/x");
      await refused("agent-1");
    });

    it("can work again once its review replaces the run that replaced it", async () => {
      const { inbox, rerun, refused, draft, state, push } = await reviewed();
      push("bbbbbbb222");
      await inbox.poll();
      await draft("agent-2");
      inbox.moved(state().runs[0]!.id, "bbbbbbb222");
      await refused("agent-2");
      expect((await draft("agent-1")).isError).toBeFalsy();
      await rerun();
      await refused("agent-1");
    });

    it("is still refused after a later push or round", async () => {
      const { inbox, reviews, rerun, refused, draft, state, push } = await reviewed();
      await rerun();
      await draft("agent-2");
      push("ccccccc333");
      await inbox.poll();
      await refused("agent-1");
      await draft("agent-3");
      const id = state().runs.at(-1)!.id;
      reviews.save({ ...reviews.get(id)!, postedUrl: "https://github.com/x" });
      await rerun();
      expect(state().runs.at(-1)).toMatchObject({ round: 2, agentId: "agent-4" });
      await refused("agent-1");
    });

    it.each([
      ["is queued", { ready: false }],
      ["failed to start", { failStart: true }],
      ["waits for a clone", { checkouts: false }],
    ])("is refused while the new run %s", async (_state, change) => {
      const { rerun, refused, flags } = await reviewed();
      Object.assign(flags, change);
      await rerun();
      await refused("agent-1");
    });
  });

  it("refuses a bare #N the draft writes elsewhere as another repo's owner/repo#N", async () => {
    const { inbox, reviews, state } = setup();
    await inbox.poll();
    const shortened = { ...raw, summary: "Builds on acme/widgets#12. Merge after #12 lands." };
    const refused = await callTool(inbox, reviews, "agent-1", "inbox_review_draft", shortened, NOW);
    expect(refused).toMatchObject({ isError: true });
    expect(refused.text).toContain("#12 (written elsewhere as acme/widgets#12)");
    expect(reviews.get(state().runs[0]!.id)).toBeNull();
    expect((await callTool(inbox, reviews, "agent-1", "inbox_review_draft", { ...raw, summary: "Builds on acme/widgets#12. Merge after acme/widgets#12 lands." }, NOW)).isError).toBeFalsy();
    const revise = await callTool(inbox, reviews, "agent-1", "inbox_review_revise", { add: [{ path: PATH, line: 11, body: "Same bug as #12." }] });
    expect(revise).toMatchObject({ isError: true });
    expect(reviews.get(state().runs[0]!.id)!.comments.some((comment) => comment.body === "Same bug as #12.")).toBe(false);
  });
});

describe("crossRepoBareRefs", () => {
  const draft = (summary: string, comments: { body: string; author?: "ai" | "human"; status?: "draft" | "dropped" }[] = []) => ({
    summary,
    reasoning: "",
    chapters: [],
    comments: comments.map((comment, index) => ({ id: `c${index + 1}`, path: PATH, line: 11, side: "RIGHT" as const, severity: null, raised: null, reply: false, author: "ai" as const, status: "draft" as const, ...comment })),
  });

  it("flags a shortened reference to another repo, across fields and URL forms", () => {
    expect(crossRepoBareRefs(draft("After acme/widgets#12 merges.", [{ body: "Wait for #12." }]), "acme/shop")).toEqual(["acme/widgets#12"]);
    expect(crossRepoBareRefs(draft("See https://github.com/acme/widgets/pull/12 first; #12 adds the column."), "acme/shop")).toEqual(["acme/widgets#12"]);
  });

  it("leaves same-repo and unrelated references alone", () => {
    expect(crossRepoBareRefs(draft("Follows #12 and acme/shop#12."), "acme/shop")).toEqual([]);
    expect(crossRepoBareRefs(draft("Needs acme/widgets#12; also fixes #13."), "acme/shop")).toEqual([]);
    expect(crossRepoBareRefs(draft("Needs acme/widgets#12 and acme/widgets#12 again."), "acme/shop")).toEqual([]);
    expect(crossRepoBareRefs(draft("Needs acme/widgets#12. Colour `#12` and &#12; are not links."), "acme/shop")).toEqual([]);
    expect(crossRepoBareRefs(draft("Needs acme/widgets#12.", [{ body: "#12", author: "human" }, { body: "#12", status: "dropped" }]), "acme/shop")).toEqual([]);
  });
});

describe("postDraft", () => {
  it("posts a draft the PR moved past on its own commit, against that commit's diff", async () => {
    const { inbox, reviews, state } = setup();
    await inbox.poll();
    await callTool(inbox, reviews, "agent-1", "inbox_review_draft", raw, NOW);
    const runId = state().runs[0]!.id;
    const post = vi.fn(async (_repo: string, _number: number, _payload: unknown) => "https://github.com/acme/shop/pull/7#pullrequestreview-1");
    const filesAt = vi.fn(async () => details("aaaaaaa111").files);
    const moved = { ...details("bbbbbbb222"), files: [] };
    expect(await postDraft(inbox, reviews, runId, post, async () => moved, NOW, undefined, filesAt)).toMatchObject({ inline: 1, folded: 1 });
    expect(filesAt).toHaveBeenCalledWith("acme/shop", 7, "aaaaaaa111", moved);
    expect(post.mock.calls[0]![2]).toMatchObject({ commit_id: "aaaaaaa111", comments: [{ path: PATH, line: 11 }] });
    expect(state().runs[0]).toMatchObject({ state: "done" });
  });

  it("posts your own PR's review as a comment, whatever the draft's verdict", async () => {
    const { inbox, reviews, state } = setup("Ola");
    await inbox.poll();
    await callTool(inbox, reviews, "agent-1", "inbox_review_draft", raw, NOW);
    const runId = state().runs[0]!.id;
    expect(inbox.view().postable).toEqual({ [runId]: "comment" });
    expect(state().runs[0]!.reason).toMatch(/^review drafted: comment · 80%/);
    const post = vi.fn(async (_repo: string, _number: number, _payload: unknown) => "u");
    await postDraft(inbox, reviews, runId, post, async () => details("aaaaaaa111"), NOW);
    expect(post.mock.calls[0]![2]).toMatchObject({ event: "COMMENT" });
    expect(reviews.get(runId)).toMatchObject({ postedVerdict: "comment" });
  });

  it("folds every comment into the body when the moved-past diff is unknown", async () => {
    const { inbox, reviews, state } = setup();
    await inbox.poll();
    await callTool(inbox, reviews, "agent-1", "inbox_review_draft", raw, NOW);
    const post = vi.fn(async () => "u");
    expect(await postDraft(inbox, reviews, state().runs[0]!.id, post, async () => details("bbbbbbb222"), NOW)).toMatchObject({ inline: 0, folded: 2 });
  });

  it("checks GitHub's live head, folds what can't go inline, posts once", async () => {
    const { inbox, reviews, state } = setup();
    await inbox.poll();
    await callTool(inbox, reviews, "agent-1", "inbox_review_draft", raw, NOW);
    const runId = state().runs[0]!.id;
    const post = vi.fn(async () => "https://github.com/acme/shop/pull/7#pullrequestreview-1");
    expect(await postDraft(inbox, reviews, runId, post, async () => details("aaaaaaa111"), NOW)).toEqual({ url: "https://github.com/acme/shop/pull/7#pullrequestreview-1", inline: 1, folded: 1, replies: 0, failedReplies: 0 });
    expect(reviews.get(runId)).toMatchObject({ postedVerdict: "request-changes" });
    expect(state().runs[0]).toMatchObject({ state: "done" });
    await expect(postDraft(inbox, reviews, runId, post, async () => details("aaaaaaa111"))).rejects.toThrow("Already posted");
    // A posted draft can't be replaced by the agent either.
    expect((await callTool(inbox, reviews, "agent-1", "inbox_review_draft", raw)).isError).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe("postPullReview", () => {
  it("POSTs the payload on stdin and returns the review URL", async () => {
    const runGh = vi.fn(async () => JSON.stringify({ id: 1, html_url: "https://github.com/acme/shop/pull/7#pullrequestreview-1" }));
    expect(await postPullReview("acme/shop", 7, { event: "APPROVE" }, runGh)).toBe("https://github.com/acme/shop/pull/7#pullrequestreview-1");
    expect(runGh).toHaveBeenCalledWith(["api", "--method", "POST", "repos/acme/shop/pulls/7/reviews", "--input", "-"], '{"event":"APPROVE"}');
  });
});
