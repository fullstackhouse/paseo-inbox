# PR view header: cards

## Area-wide

- **Who.** One person deciding agent-drafted PR reviews, tens a day, mostly on a desktop. Before reading the draft they want to know: does my review matter (who else has looked), can this merge at all, and is anything broken.
- **Frame.** Desktop: the review pane of the Paseo desktop split view, 1080px wide (a 1440 window minus the 360px queue), content column 980px max. Phone: 390 × 844 (R4, R5).
- **Layout.** On panes 720px and wider a 240px right column holds every fact, beside the content and visible while it scrolls, and scrolls on its own when the facts outgrow the window: Status (review decision, merge state, unresolved threads), Checks (with previews), then the people (reviewers, assignee, labels, linked issues). Nothing sits between the branch line and the tabs. Below 720px the status facts become a row of chips under the title and the people fold into a row under that.
- **Order of facts.** Blockers first. Status reads top to bottom (the narrow row left to right): review decision, checks, merge state, unresolved threads, previews. The PR state (open, draft, merged, closed) is the icon before the author, never a chip. A fact that is fine is short and muted ("12 checks passed", in green in the column); a fact that blocks is coloured and says what ("2 of 12 checks failing").
- **Reviewer states.** ✓ green approved, ✕ red changes requested, 💬 muted commented, ● amber requested and not answered yet, ↻ amber re-requested after a review. The right column lists reviewers by name: avatar, name and state icon, nothing more; the state in words, when, and "before last push" show on hover. Your own entry says "you", a team request shows a people icon. Where there is no room for names (the narrow row, the queue, the card) they are an avatar stack with state badges and a summary ("1 approved · 1 change requested · 2 waiting"); past five the rest collapse into "+N", and names show on hover and when the stack is tapped. In the stack a review older than the head draws its avatar faded.
- **Clicks.** Every status chip opens the GitHub tab at its section (checks, threads, activity). In the narrow row the reviewer stack or "+N" lists the reviewers under the row. Labels and linked issues open on GitHub.
- **Data.** Checks, deployments and threads come from the host's PR service as today. The new facts ride on two calls that already exist, with more fields on the same request. The one new cost: R1 and R2 load `inbox.pr_upstream` when the review or preview opens, where before it waited for the GitHub tab, so each open makes its `gh` calls (pr view, checks, threads, reviews, comments). The review screen keeps the result for 45 s, so stepping back and forth with j/k doesn't repeat them.
  - **R1, R2 (one PR, opened).** `inbox.pr_upstream`'s `gh pr view --json headRefOid,state,isDraft` (`server/upstream.ts`) adds `reviewDecision,mergeStateStatus,reviewRequests,assignees,closingIssuesReferences`. Each reviewer's latest state comes from the reviews `pr_upstream` already reads over REST: the last submitted review per author, plus `reviewRequests` for those who haven't answered. The tracker task in Linked is the link the Notion integration's bot (`notion-workspace[bot]`) posts as a PR comment, an `<a href>` with the task title; `pr_upstream` already reads the PR's issue comments, so it costs no call. No bot comment, no task row.
  - **R3, R5 (every run in the queue).** The poller's details call in `GithubSource` (`server/github.ts`, `gh pr view --json headRefOid,files,statusCheckRollup,additions,deletions,reviewRequests`) adds `latestReviews,mergeStateStatus,mergeable` (R3 needs no `reviewDecision`: its blockers come from the reviews, checks and merge state). That call is cached per `updatedAt`, so a merge state that changes only because the base moved shows on the row at the next PR update; R1 reads it fresh.
- **Theme.** Paseo theme tokens only, as in the Inbox review atlas.

## R1 Review header (P1)

- **Short.** The top of a drafted review: the PR, its state and its people, before the brief.
- **Change.** Changed — the meta line becomes a status row (PR state + review decision, checks with counts, merge state, unresolved threads, previews), new; a right column with Reviewers (named rows), Assignee, Labels and Linked is new beside the content; "checks passing" becomes "12 checks" with a count; the author line starts with the PR state icon as GitHub draws it (green open, grey draft, purple merged, red closed) and ends with size and files in muted text; the branches move under the title as "main ← feature-branch"; the age reads "opened 8h ago · updated 20m ago".
- **Extended.** The review decision is GitHub's: "Review required", "Changes requested", "Approved". Merge state names the base: "Conflicts with main", "Behind main" (no count: `mergeStateStatus` says only that it is behind), "Ready to merge" only when approved, green and mergeable. Unresolved threads count everyone's open threads on the PR, yours included. When a reviewer's review is older than the head, the hover text says "before last push"; the stack also fades the avatar. The banners (new commits since the draft, dismissed, read-only run) stay under the rows.
- **Get here.** Select a drafted row in the Inbox queue (R3), or open a review from a chat's Review pill.
- **Shows.** Author line: PR state icon, avatar, author, `repo #N`, opened/updated ages, +/−, files, Open on GitHub and Reviewer chat icons. Title. Branch line: `main ← feature-branch`. Then the tabs. Right column, top to bottom: Status (one line per fact, icon and words; dropped when nothing applies), Checks (the count line, then previews), Reviewers (one row each: avatar, name, state), Assignee, Labels, Linked (the tracker task, then closing issues: "Task: Statement rounding", `#398`); an empty section reads "None".
- **Variants.** Typical (one approval, one changes requested, you and a team waiting); blocked (conflicts, failing checks); ready to merge; nobody requested; reviewers popover open; draft PR; merged; your own PR; facts loading; a narrow pane (640px).
- **Edge cases.** GitHub can't be read → the column keeps the last facts, muted, with "updated 14 min ago · Retry" under Checks (at the end of the chip row on a narrow pane). A reviewer who left the org shows their login with the fallback avatar. A PR with no labels, assignee or linked issue drops those groups; no reviewers reads "No reviewers requested" under Reviewers. Below 720px the column's sections fold into one people row under the status row.

## R2 PR preview (P1)

- **Short.** A PR opened by link that has no run yet: the same header, then Start review.
- **Change.** Changed — gains R1's author line, status row and right column; the "no review yet" text and the state pill go into the status row; the head SHA goes.
- **Extended.** The preview reads the same facts as R1 through `inbox.pr_upstream_preview`. Open on GitHub is an icon on the author line; Start review sits in the bottom bar.
- **Get here.** Paste a PR link into the Inbox search, or open a PR link from a chat.
- **Shows.** Author line with the Open on GitHub icon, title, status row, underlined tabs Description / Files / Checks & activity, the right column beside the description, and a bottom bar with "No review yet" and Start review, where the review screen keeps Post. A merged or closed PR has no Start review: the bar reads "Merged 2h ago" or "Closed 2h ago". Both screens share the tabs and the icon button, so the tabs never read as buttons.
- **Variants.** An open PR waiting on you; a merged PR; on a phone, laid out as R4 with Start review under the reviewer line.
- **Edge cases.** The PR can't be read → "Can't read northwind/ledger#412: <GitHub's message>" in place of the rows, Retry.

## R3 Queue row (P2)

- **Short.** One run in the Inbox queue, now with what blocks the PR.
- **Change.** Changed — the meta line gains a reviewer stack (up to three avatars with state badges, "+N") and one blocker icon when the PR has one (conflicts, failing checks, changes requested by someone else).
- **Extended.** The row stays three lines. The stack is the same reviewer state as R1, drawn small; hovering it lists the reviewers. Blockers are one icon each with a tooltip: ⚠ conflicts, ✕ checks failing, ⓘ changes requested by someone else ("Changes requested by tbrandt").
- **Get here.** The Inbox's left column.
- **Shows.** Avatar, `repo #N`, age; title; verdict pill, size, reviewer stack, blocker icons.
- **Variants.** A list with mixed rows.
- **Edge cases.** No reviewers → no stack. Facts not loaded yet → the row draws without the stack.

## R4 Phone review (P1)

- **Short.** R1 on a phone: the review full screen, with the PR's facts above the tabs.
- **Change.** Changed — the author line shortens to author, age and size; the status row from R1 wraps under the title; a reviewer line (avatar stack, summary, a count of assignees and labels, ›) is new and opens the PR details sheet, also new.
- **Extended.** Phones have no hover, so names live in the sheet, not on the stack. The sheet holds what R1's right column holds, with each reviewer's name, state and when they reviewed or were requested. The line is a 44px tap target.
- **Get here.** Open review on a card (R5), or tap a row in the Inbox list on a phone.
- **Shows.** Top bar: back, `repo #N`, Open on GitHub, Reviewer chat. Author line, title, status chips, reviewer line, tabs Summary / Code tour / Files / Comments, the brief. Sheet: Reviewers, Assignee, Labels, Linked, "Request or remove reviewers on GitHub ↗".
- **Variants.** Typical; blocked; PR details sheet open; nobody requested.
- **Edge cases.** Same as R1: stale facts are muted with Retry at the end of the status row; with no people facts the line reads "No reviewers requested" and still opens the sheet.

## R5 Phone card (P1)

- **Short.** One drafted review in the phone's cards deck, now with what blocks the PR and who reviews it.
- **Change.** Changed — the facts line "N lines · N files · checks ✓" keeps lines and files; the checks word becomes R1's status chips; a reviewer stack with its summary is new, above the verdict.
- **Extended.** The card stays one screen; the body scrolls as today. Blockers come first so a swipe right that posts the draft happens after you've seen them. Tapping the stack opens the same PR details sheet as R4. The card has only the poller's facts, so its chips are "Changes requested", the checks and "Merge conflicts" / "Behind base" (the poller doesn't read the base branch name), and its sheet lists only the reviewers.
- **Get here.** Inbox on a phone, Cards view.
- **Shows.** Header ✕, "N to decide", Undo. Card: avatar, Review, `repo #N`, author · age; title; lines and files; status chips; reviewer stack and summary; verdict pill and reason; excerpt; Open review, Ask the reviewer, ⋯. Footer: Later, Post.
- **Variants.** Typical; blocked.
- **Edge cases.** Facts not loaded yet → the card draws without the chips and the stack. No reviewers → no stack line.
