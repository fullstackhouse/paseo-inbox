# PR view header: map

Put the PR facts a reviewer needs before reading a line of the review in the header of the PR view: who reviews it and what each of them said, whether it can merge, what blocks it, its labels, assignees and linked issues. Today the header shows the author, branch, size, one checks word and previews; reviewers, merge state, unresolved threads and labels are a tab away (GitHub) or not shown at all.

## Baseline

paseo-inbox `main` at 23d75ae (2026-12-04): `client/ReviewScreen.tsx` header (author line, title, meta line with `Deployments`), `client/PrPreview.tsx` header, `client/InboxSplit.tsx` queue rows.

## Navigation

Unchanged. Sidebar → Inbox opens the split view; selecting a drafted run opens its review (I2 in the Inbox review atlas), whose header is R1. A PR opened by link with no run opens the preview (R2). The queue rows (R3) sit in the Inbox's left column. On a phone the Inbox opens as cards (R5) or a list; Open review on a card, or a list row, opens the review full screen (R4), whose reviewer line opens the PR details sheet.

## Flow

```mermaid
flowchart LR
  R3[R3 Queue row] -->|select| R1[R1 Review header]
  R1 -->|reviewer stack: click| R1
  R1 -->|status chip: click| G[GitHub tab]
  R2[R2 PR preview] -->|Start review| R1
  R5[R5 Phone card] -->|Open review| R4[R4 Phone review]
  R4 -->|reviewer line: tap| R4
```

## R — PR view

Views: R1 Review header, R2 PR preview, R3 Queue row, R4 Phone review, R5 Phone card.

Cards: [pr-view-ui-header.md](./pr-view-ui-header.md).

## Decisions (2026-12-05)

1. **A right column on panes 720px and wider (A1; status moved into it in 5).** Reviewers, assignee, labels and linked issues sit in a GitHub-style column beside the content and stay visible while you scroll; the status row (state, checks, merge, threads, previews) stays under the title, because blockers have to be seen before reading. Below 720px the column folds into a people row under the status row. The threshold moved down from 1180px to 960px so the default 1080px review pane gets the column, then to 720px so the column stays visible with the app sidebar open and in a workspace tab.
2. **Reviewers as an avatar stack with state badges (A2; named rows in the column since 7).** Overlapping avatars with ✓ / ✕ / ● / ↻ badges and a summary "1 approved · 1 change requested · 2 waiting"; names on hover and in the reviewers popover. The same stack is used in the column, in the narrow-pane row and in the queue rows (R3).
3. **Linked shows the tracker task from the Notion bot's PR comment, then GitHub closing issues (Jacek's review).** `closingIssuesReferences` returns GitHub issues only, so a tracker key in the title or branch would not show. The Notion integration already comments on every linked PR with the task's link and title, and `pr_upstream` already reads issue comments. Rejected: parsing `ABC-123` keys from the title, branch or body (no link target without per-repo config; false positives such as `UTF-8`).
4. **Merge state reads "Behind main", without a commit count (Jacek's review).** `mergeStateStatus` gives `BEHIND` and no number; a count would take a compare call per PR, and the queue rows would still lack it. Rejected: the count on the opened PR only.

## Decisions (2026-12-07): changed while building R1/R2

Built in #92 and tried in a running Paseo on an open PR with no review, a merged PR and a PR with a finished review. Where these differ from the decisions above or from the mockups, these win. The mockups still show the design from #90; the cards are current.

5. **Status and checks are the column's first sections; the chips under the title are gone where there is a column (revises 1).** Under the title they pushed the tabs down, and next to the new state icon a "Merged" chip said the same thing twice. The column has the room: Status (review decision, merge state, unresolved threads) and Checks (count, previews, Retry when stale), one line each with an icon. Panes without a column keep the chips, since there is nowhere else to put them.
6. **The PR state is an icon before the author, as on GitHub, never a chip.** Green open, grey draft, purple merged, red closed. Merged uses the host's `statusMerged` (fullstackhouse/paseo#395), and GitHub's purple on hosts without it.
7. **The column names each reviewer; the stack stays where there is no room (revises 2).** The stack and "1 approved" did not say who, and a review older than the head drew its avatar at 45%, which read as disabled with the reason only in a tooltip. Each row is now avatar, name and state icon; the state in words, when, and "before last push" show on hover. The narrow row and the queue keep the stack.
8. **Branches sit under the title as "main ← feature-branch".** In the author line, as "head → base", they were cut off on narrow panes; GitHub reads base first.
9. **The PR preview uses the review screen's layout.** Open on GitHub is an icon on the author line, the tabs are underlined, and Start review sits in a bottom bar where the review screen keeps Post. The mockup's buttons under the status row looked unlike the review screen. A merged or closed PR shows "Merged 2h ago" in the bar and no Start review.
10. **The reviewers popover is an inline list.** In the narrow row, clicking the stack expands the names under it; a popover anchored to the stack is left for later.

## Later phases (scope only)

- Requesting a reviewer from the popover (a GitHub write; today the plugin writes only reviews).
