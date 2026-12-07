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

1. **A right column on panes 720px and wider (A1).** Reviewers, assignee, labels and linked issues sit in a GitHub-style column beside the content and stay visible while you scroll; the status row (state, checks, merge, threads, previews) stays under the title, because blockers have to be seen before reading. Below 720px the column folds into a people row under the status row. The threshold moved down from 1180px to 960px so the default 1080px review pane gets the column, then to 720px so the column stays visible with the app sidebar open and in a workspace tab.
2. **Reviewers as an avatar stack with state badges (A2).** Overlapping avatars with ✓ / ✕ / ● / ↻ badges and a summary "1 approved · 1 changes · 2 waiting"; names on hover and in the reviewers popover. The same stack is used in the column, in the narrow-pane row and in the queue rows (R3).
3. **Linked shows the tracker task from the Notion bot's PR comment, then GitHub closing issues (Jacek's review).** `closingIssuesReferences` returns GitHub issues only, so a tracker key in the title or branch would not show. The Notion integration already comments on every linked PR with the task's link and title, and `pr_upstream` already reads issue comments. Rejected: parsing `ABC-123` keys from the title, branch or body (no link target without per-repo config; false positives such as `UTF-8`).
4. **Merge state reads "Behind main", without a commit count (Jacek's review).** `mergeStateStatus` gives `BEHIND` and no number; a count would take a compare call per PR, and the queue rows would still lack it. Rejected: the count on the opened PR only.

## Later phases (scope only)

- Requesting a reviewer from the popover (a GitHub write; today the plugin writes only reviews).
