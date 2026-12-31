# paseo-inbox

A [Paseo](https://paseo.sh) plugin that turns PR chores into a rule-driven inbox. It polls
GitHub PR searches, matches each PR against your rules, and starts one agent per match:
draft a review, QA a UI change with screenshots, propose a fix for red CI. Agents it starts
don't post to the PR on their own: a review goes out when you click **Post**, and other
writes to the PR wait for a Send click on the agent's ask.

Design: [SPEC-048](https://github.com/fullstackhouse/fsh-monorepo/blob/main/docs/specs/SPEC-048-2026-10-29-paseo-inbox.md).

## Install

```bash
git clone https://github.com/fullstackhouse/paseo-inbox && cd paseo-inbox && npm ci
paseo plugin install "$PWD"
```

Paseo shows an **Inbox** row in the sidebar, with the number of runs waiting on your decision; runs in snoozed workspaces stay out of that number. It reviews nothing on its own until you add sources and rules; **Start review** and pasted PR links work without them.

## Configure

**Settings → Plugins → paseo-inbox → Settings** (or "Inbox settings" in the Command Center). The settings live in Paseo's own store on the host:
- **Running**, how often to check GitHub, how many reviewers run at once, the model, and the mode.
- **Agent profile**: use one of the host's agent profiles (Settings → Host → Agent profiles) instead of a model. Each run starts with the profile's current model, mode, thinking level, options and system prompt, so a new model is changed in the profile only. If the profile is deleted, runs fail and say so; they never fall back to another model. Read-only runs still need a Claude profile, always use the asking mode, and ignore the profile's provider options.
- **Open reviews in**: the main view (default; a sheet on phones) or the workspace's Explorer sidebar, beside the chat. Shown on Paseo builds that support Explorer tabs. Set it here only; a `reviewLocation` in `inbox.json` is ignored.
- **Trust** rules.
- Local checkouts, one per line.
- Sources and rules, as JSON.

Until settings hold any sources or rules, a legacy `~/.paseo/inbox.json` applies, and the screen offers to import it. The shape is the same:

```jsonc
{
  "pollSeconds": 300,          // min 60
  "maxConcurrent": 2,          // agents running at once
  "provider": "claude/opus",   // follows the newest Opus; a full id (claude/claude-opus-5-6) stays on that version. `paseo provider models claude` lists them
  "mode": "auto",              // provider mode for unattended runs (Claude: auto)
  // "profile": "Reviewer",    // an agent profile's name or id, used instead of "provider"
  "checkouts": { "acme/shop": "~/src/shop" },
  "sources": {
    "review-requested": { "github": "is:open review-requested:@me" },
    "mine":             { "github": "is:open author:@me" },
    "needs-qa":         { "github": "is:open label:needs-qa org:acme" }
  },
  "rules": [
    { "name": "draft-review", "source": "review-requested", "rerun": "on-push", "when": { "requested": "me" },
      "prompt": "Review {{pr.url}}: read the diff and the code around it, then save your review with inbox_review_draft." },
    { "name": "team-review", "source": "review-requested", "rerun": "manual",
      "prompt": "Review {{pr.url}}: read the diff and the code around it, then save your review with inbox_review_draft." },
    { "name": "qa-screenshots", "source": "needs-qa", "paths": ["**/*.tsx", "packages/ui/src/**"],
      "prompt": "/om-auto-qa-pr {{pr.number}}" },
    { "name": "fix-red-ci", "source": "mine", "when": { "checks": "failing" }, "rerun": "once",
      "prompt": "Diagnose the failing CI on {{pr.url}} and propose a fix." }
  ]
}
```

- **Sources** are `gh search prs` queries.
- **Rules**: per source, the first rule whose filters match wins. Filters are `paths` (globs over changed files), `labels` (all required), `draft`, `when.checks` (`passing`, `failing`, `pending`, `none`), and `when.requested`: `me` when your review is requested by name, `team` when some team is requested and you aren't by name. `team` doesn't check membership: on a `review-requested:@me` source it means a team you're on, on a broader one any team. `review-requested:@me` returns both kinds. In the example, requests by name start a review on their own; team-only ones wait under **Waiting for Run now**, and move to `draft-review` if someone then asks you by name. A PR gets one review per commit: once either rule has started on a commit, the other doesn't add a run for it.
- **`rerun`**: `on-push` runs again for each new head SHA, `once` runs once per PR, and `manual` only runs from **Run now**: its matches wait in **To decide**, marked **Waiting for Run now**.
- **Model per rule**: a rule can set its own `provider` or `profile` (not both), and `mode`. They win over the inbox-wide ones.
- **Placeholders**: `{{pr.url}}`, `{{pr.number}}`, `{{pr.repo}}`, `{{pr.title}}`, `{{pr.headSha}}`.
- **Checkouts**: each run gets a fresh worktree of the PR, made from the local checkout listed in `checkouts`. A PR in a repo without one shows as **No clone** under History. If a clone of it sits next to your other checkouts or in `~/src`, `~/code` and similar folders (directly or one owner folder down), its run detail offers **Use clone**, which adds the clone and starts the run.
- **Workspaces**: runs start hidden from the sidebar. Once you take one over (send its agent a message, press an ask's button, or "Ask about this"), its workspace moves into the sidebar. That needs a Paseo host with `workspaceBackgroundSet` (the FSH build); elsewhere runs stay hidden, and the sidebar's **Show background** lists them.

## Review drafts

Inbox agents get one MCP tool, `inbox_review_draft`. It takes a verdict, a confidence (0–100), a markdown summary in the house PR-description format, optional chapters (the Code tour), and inline comments on lines of the diff. A review with no blocker is an approval, with its smaller findings as comments; a "comment" verdict is for questions only. The draft is saved under `~/.paseo/plugin-data/inbox/reviews/`, and the run moves to **Needs a decision**. Tap a drafted row to open the **review screen**, which works on a phone and on desktop:

- **Header:** the PR's repo and number, title, author, branch → base, head SHA, size, the verdict with confidence, plus **Open on GitHub ↗** and **Ask the reviewer**. Ask the reviewer opens the agent that wrote the draft, so you can argue with it or have it redraft. A redraft replaces your edits.
- **Tabs:** Summary, Code tour (the reviewer's chapters with their files), Files (every file with its diff and the drafted comments under their lines, plus Expand all, Collapse all and Only commented), Description (the author's PR body), and Comments.
- **Comments:** each one can be kept, edited, dropped or restored.
- **Moving between drafts:** ‹ › steps through the other drafts waiting for you. Opened from a card, its Post button reads **Post approve** (or the verdict it carries), waits 6 seconds with Undo like the card's, and brings the next card up.
- **Reading:** syntax colours in diffs. A markdown file the PR adds opens as a document, with comments under their paragraphs (Diff is one tap away). Markdown uses Paseo’s shared renderer, including Mermaid diagrams, tables, images and links. Document comments use the FSH host’s Markdown annotation API (ship the matching host change before this plugin). Each file has a Viewed box, which unticks if the file changes; "Not viewed" opens only the files you haven't seen. Tapping a comment's path jumps to its file.
- **Your comments:** tap any diff line, or "Comment on the whole file", to add your own or to ask the reviewer about it. Regrade any comment (blocker, minor, nit, note).
- **Talking to the reviewer:** "Ask about this" (and "Ask about the summary") opens a box for your question; **Ask the reviewer** sends it to the agent, quoting the comment, and opens the agent. Its changes arrive through `inbox_review_revise`, which never touches comments you wrote or decided on.
- **Checks & activity** shows current checks, unresolved review threads, and published reviews and comments. It refreshes when you open the tab; **Refresh** fetches again and the timestamp shows the last successful update. The header’s checks status opens it too. **Your comments** contains the comments in your review draft.
- **Posting:** pick the verdict (a hint warns when it disagrees with the blockers still standing), then post. The bottom bar's button names the verdict and posts in one click, with the inline comments you didn't drop. **Post & archive** also archives the reviewer's workspace once the review is on GitHub; **Post** keeps it, to go on talking to the reviewer. The workspace stays while an agent there is still working or waiting on a permission prompt. The chat's **Post as …** confirm has the same two buttons. If the PR has new commits since the draft, Post is refused until you move the comments or re-draft (below). On GitHub the reviewer's description of the PR is folded under **What this PR does**, since the PR has its own; its ⚠️ section and the notes that fit no diff line stay open.

**Opening a review from a workspace.** A PR link in a chat opens as a tab of that chat's workspace, also when the chat is on another host (needs an FSH Paseo app that sends `sourceWorkspace`; older ones open it over the app). paseo-prs' **Review** button on a PR row opens this screen for that PR. Other plugins can do the same with `navigation.openPluginScreen({ pluginId: "paseo-inbox", screenId: "review", params: { pr } })`, where `pr` is a PR link or `owner/repo#N` (needs a Paseo host with `openPluginScreen`, the FSH build). It shows the PR's newest review. A PR with no review shows read-only: its description, files (with other reviewers' comments) and GitHub checks and activity, with **Open on GitHub** in the header and **Start review** in the bottom bar, which queues one as pasting the link would.

## Re-reviews

- **Comments follow the code.** When a PR gets new commits after a draft, **Move comments to the new head** finds each comment's line again by its exact text in the new diff, using up to three neighbouring lines to tell repeated lines apart. No AI runs, and your keep/edit/drop and grade choices stay. A comment whose line changed is marked *drifted* and goes into the review body, quoting the code it was about. The summary, chapters and verdict stay as written; the screen and the posted body say which commit they were written for. Post then sends the new head as the review's commit. **Re-draft at the new head** is still there for a fresh review.
- **Since your review.** When you reviewed the PR before, the Summary opens with a recap, and **Since abc1234** is a tab with only what changed since the commit you last reviewed: the commit a stale or moved draft was written for, or else the commit of your latest review on GitHub. The tab lists the new commits and their diffs, and leaves out files the PR doesn't change (a base-branch merge). The recap lists your past reviews on GitHub (state, comment count, link) and what happened to each of your comments, worked out without AI: **fixed** (resolved, or the new commits changed its lines), **pushed back** (the author replied and the code wasn't touched), **unanswered**, or **outdated** (GitHub says so), with the last reply. The reviewer gets the same, and adds whether each change really addresses its comment, the other changes sorted by risk (logic to read, mechanical to skim), and a call: "check N things" or "full re-look". If your commit is gone or no longer in the branch (a force-push or rebase), both say there's no clean diff and point you to a full review; the recap still shows the statuses it can.
- **What a re-review raises.** Once you posted an Inbox review of a PR, the next one checks your earlier comments and the new commits instead of starting over. New findings are blockers anywhere in the PR and minors in code changed since; no nits. After a force-push, minors only where the code answers an earlier comment. The reasoning says how many smaller findings were left out; ask the reviewer for them if you want them. If your earlier review was written by hand on GitHub, the Inbox's first one still covers everything.
- **Asked again.** A review you posted, dismissed or handed off comes back when GitHub's timeline shows your review was requested after that: the re-request button, or a new request after you reviewed. Requests to a team don't count. An unposted draft at the same head comes back as it was; otherwise a fresh run is queued at the head (a second round at the same head gets its own run and draft). The check reads the timeline only for settled PRs whose `updatedAt` changed, at most 10 per poll. A push alone still doesn't reopen a dismissed PR. **Rerun** after a posted review starts a new round too.

## Trust

Trust decides one thing: whether a review run may execute commands beyond simple read-only ones. Rules name people, as Cerber's do: `@login` (a `*` glob within the name), `@org/team`, `@org/*`; a leading `!` denies. Denials win, then the first grant. No match, and no rules at all, means untrusted. Repos can't be trusted, because a repo takes PRs from anyone.

The decision is made when a run starts and stays with its agent for good. An inbox agent without a decision counts as untrusted: its prompts are answered as below and it gets no credentials when its session opens, but its mode doesn't change.

An untrusted run is **read-only**:
- It runs in Claude's asking mode, and the inbox answers every prompt: reading files and the inbox tools pass, everything else (other shell commands, edits, web, other MCP servers) is denied.
- Some shell commands never prompt, so the inbox can't deny them. Claude Code runs [its built-in read-only set](https://code.claude.com/docs/en/permissions) without asking: `ls`, `cat`, `grep`, `find`, `git log` and the like, inside the checkout. `touch`, `node` and `curl` do prompt, and are denied. Allow rules in your own Claude settings skip the prompt too, and so do the repo's if Claude Code trusts the folder. To stop one of these commands, add an `ask` rule for it to your Claude settings; the inbox then denies it.
- Its environment holds no GitHub or git credentials and no ssh identities.

The reviewer reads the PR through `inbox_pr`: description, diff, and other reviewers' comments. This is credential hygiene, not a sandbox. The repo's own Claude hooks still run in the checkout.

## Already raised, handoff, preview, pasting a link

- **Other reviewers' comments** show in the diff where they sit. When the reviewer's finding repeats one, it's marked *already raised* and held back. "Reply in thread" posts it as a reply there instead, and "Post as new" posts it as a new comment.
- **Preview** shows exactly what Post sends: the event, the body, inline comments, replies, and what's held or folded. **Edit text** replaces the composed body until you **Reset**.
- **Hand off** (one click, no confirm) requests someone else's review, withdraws yours, and leaves a note naming them. Optionally it sends your draft as a COMMENT review, never as an approval or a request for changes.
- **Paste a PR link** at the top of the Inbox to review any PR with the manual rule (`manualRule`, default the first rule). With no rules it runs a built-in review with the default model. A repo missing from `checkouts` uses the clone of a Paseo project on that host.

## Notifications

The Inbox sends no push notifications. A drafted review waits in the Inbox, counted on its sidebar row, and on the reviewer chat's composer pill.

## Writes to GitHub

The run prompt tells agents not to post to their PR until you say so: reviews go through the review screen's **Post as …** button, which the plugin runs itself, and other writes through a Send click on the agent's ask. Trusted runs keep your `gh` login, so this is an instruction, not a block. Untrusted runs can run only simple read-only commands and get no GitHub credentials (see trust above).

## The inbox screen

The sidebar's **Inbox** row opens the split view on a wide window and the drafted reviews one card at a time on a phone, where **✕** opens the queue and **Cards** goes back. ⌘K has "Go through drafted reviews one card at a time".

- **Cards, on a phone.** Laid out like the Asks deck: **✕** (to the queue), **‹** *2 of N* **›** and **Undo** on top, the card, and **Later** and the main button under it. The deck is Needs a decision, oldest arrival first, without the drafts you put off or the ones **In review** (a chat about the PR is in your sidebar: you're already discussing it there). An empty deck counts them in its *in review · running · queued · put off* line. A card is a brief of the review: Review or Re-review, the PR, its author and how long it has waited, the title, size, files and checks, the verdict with confidence and the reviewer's deciding reason, the summary's first paragraph, and **What to check** (blockers first; tap one to open the review at its file). A re-review starts with **Since your review**: the reviewer's call ("Check 2 things") and what happened to your earlier comments. **Open review**, **Ask the reviewer** and **⋯** (post as another verdict, with a hint when approving over blockers; Open on GitHub; the reviewer's chat; Rerun; Dismiss) sit on the card.
- **Posting from a card.** The main button and a swipe right always post the drafted verdict (**Post approve**, **Post request changes**, **Post comment** on your own PR). The post waits 6 seconds behind a toast "Posting approve on #212 · Undo" while the next card comes up, then goes through `inbox.review_post` and archives the reviewer's workspace, as **Post & archive** does. A failed post says why in a toast and puts the card back in front. A draft the PR has moved past gets **Open review** instead (move the comments or re-draft there), and a draft the reviewer is still revising offers only Later and Open review.
- **Later.** Swipe left or **Later** puts a draft off on every device (`putOffAt` on the run, RPC `inbox.put_off`). The deck shows it after the other drafts; the queue keeps it in its place, oldest first, with a *later* tag, and the sidebar count still includes it. **‹** and **›** in the header move through the deck without putting anything off: nothing is saved, the queue and other devices don't change, and the deck opens at its first card again after the app restarts. A card you post or put off leaves its place to the one after it. **Undo** in the header takes back your last Later, or a post still inside its 6 seconds, and shows that card again. Once the deck is empty it says what is left (waiting for Run now, running, queued, put off), with **Open list** (the queue: To decide while put-off or in-review drafts or runs waiting for Run now are there, else History) and **Show put-off drafts**.
- **Split view, on a wide window.** The queue on the left, the selected review on the right, headed by a brief band with the verdict, the deciding reason and What to check. The bottom bar has **Ask the reviewer**, **Later** and **Post** (named for the verdict, same 6 seconds). Posting or Later selects the next row. Keys: **J/K** or the arrows move, **P** posts, **L** is Later, **O** opens GitHub, **A** asks the reviewer, **?** lists the keys. Drag the column's edge to resize it; the width is kept.
- **The queue.** The split view's left column, and the phone's list at full width. Tabs: **To decide** (drafts, then PRs waiting for Run now, each oldest first; the cards and the sidebar count hold only the drafts), **In progress** (running, queued), **History** (failed, waiting for a clone, stale, posted, merged, closed, handed off, moved, reviewed on GitHub; newest first, each with how it ended and when) and **Dismissed** (newest first; a dismissed review opens with Restore). A tab hides while empty, except To decide and the tab you are on. The search field finds runs on every tab and every host (each tab then counts its matches and the first with one opens; it waits for typing to pause); paste a PR link with no review and **Review** queues one. While a post waits out its Undo, its PR's link says it is posting instead. After **Run now** or **Rerun** in a run's detail, or **Review** on a pasted link, the queue goes to the new run, and searches for its PR when the filter or category would hide it; if you clicked another row, switched tab or typed while it started, the queue stays where you put it. History shows 100 rows at a time, with **Show more**. **⋯** has Poll now, **Select drafts to post** (checkboxes on To decide and one **Post N reviews**; a draft the PR moved past stays selected and isn't sent), Keyboard shortcuts and Settings. Poll errors show as a red banner over the rows with Poll now; a failed Review has its own banner with ✕. A row opens its review, or for a run without one its run detail: the state and whole reason, **Run now** or **Rerun**, **Use clone** when a clone of the repo was found on disk, **Dismiss**, **Open chat** and **Open on GitHub** (full screen on a phone; back, the arrow or Android's, returns to the same tab and row).

Skipped runs (no rule matched) stay out of the tabs; a search still finds them. A decision whose PR has a chat in your sidebar (from this run or an earlier one) is marked **in review**: you have started on it there, so the cards and bulk Post leave it out. Archive the workspace, or hide it again, and it is a plain decision again. (Runs move into the sidebar only on the FSH build; see Workspaces above.) Once the plugin knows your GitHub login, your own PRs say **you** instead of your login, and the **filter** button in the queue head (Everyone · To review · Mine) narrows the tabs; each choice's number is its To decide plus In progress. With project categories in the sidebar, a **category picker** in the Inbox header shows only PRs from repos that are a project in that category (matched by the project's GitHub remote). When that remote is a fork, PRs on the repo it was forked from count too: the plugin asks GitHub once a week what each project's repo was forked from. It follows the sidebar's category switcher, applies to the queue, cards and the sidebar count, and a PR whose repo is no project here shows only under **All projects**. A search, or a pasted PR link, looks past the category as it looks past the filter, so it always finds an existing run. Dismiss also archives the run's background workspaces and worktrees, including those of chats replaced by a Rerun or a moved review. It keeps any in your sidebar (you archive those yourself), any a running run uses, and a replaced chat whose agent is still working, is waiting on a permission, or can't be checked.

State lives in `~/.paseo/plugin-data/inbox/state.json`. Override paths with `PASEO_INBOX_CONFIG` and `PASEO_INBOX_DIR`.
