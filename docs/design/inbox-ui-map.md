# Inbox review UI: map

Simplify the Inbox's desktop split view (queue on the left, review on the right) and show PR authors' avatars. Today the review pane stacks about 25 controls above and below the content, and states the verdict four times (pill, brief, verdict chips, Post button).

## Baseline

paseo-inbox `main` at b21fa22 (2026-12-04): the split view from #83 (`client/InboxSplit.tsx`, `client/ReviewScreen.tsx` with `split`, `client/ReviewBrief.tsx`).

## Navigation

Unchanged. The sidebar's Inbox row (with the needs-decision count) opens the Inbox screen. On a wide window it opens as the split view; the queue's List button switches to the list (`InboxScreen`), and a phone gets the cards deck. Settings stay under Settings → Plugins → paseo-inbox.

## Flow

```mermaid
flowchart LR
  I1[I1 Queue] -->|select a drafted run| I2[I2 Review]
  I1 -->|select a run without a review| I3[I3 Run detail]
  I1 -->|queue empty| I4[I4 Nothing to decide]
  I2 -->|Post or Later: next row| I2
  I2 -->|last row posted| I4
  I3 -->|review saved| I2
  I4 -->|In progress tab| I1
```

## I — Inbox split view

- **I1 Queue** (P1) — the left column: tabs To decide / In progress / Other, one row per run. Rows gain the author's avatar and lose the "needs decision" pill (the tab already says it); the keyboard legend leaves the column. Get here: sidebar → Inbox on a wide window. Permission: none (local plugin).
- **I2 Review** (P1) — the right pane for a drafted review: header, brief, tabs, post bar. One meta line with the author's avatar; one place for the verdict (the Post button); five tabs instead of seven; one footer row. Get here: select a row in I1 that has a draft. Permission: none.
- **I3 Run detail** (P1) — the right pane for a run without a review (queued, drafting, failed, skipped): title, reason, Open chat, Open on GitHub. Gains the author line with avatar. Get here: select such a row in I1. Permission: none.
- **I4 Nothing to decide** (P1) — the right pane when the To decide tab is empty. Unchanged. Get here: post or put off the last row. Permission: none.

## Open questions

- **Q1. Where the brief (verdict, reason, what to check) sits.** Story: Ola opens #2456, reads the brief, then goes through the 20 files.
  - **Steps.**
    - Ola selects #2456.
    - She opens the Files tab.
  - **(a) Above the tabs, always visible.** As today. *Trade-off:* the brief takes a third of the pane on every tab, so Files starts below the fold.
  - **(b) The top of the Summary tab (recommended).** The pane opens on Summary, so the brief is the first thing read; other tabs start at the top. "What to check" items still jump to their file. *Trade-off:* on Files the checklist is one tab away.
- **Q2. How you pick the verdict.** Story: the reviewer drafted "approve"; Ola wants to post "comment" instead.
  - **Steps.**
    - Ola reads the footer.
    - She changes the verdict and posts.
  - **(a) A chip row above the Post button.** As today: approve / comment / request-changes chips, plus Hand off and Dismiss on the same row. *Trade-off:* two footer rows; the verdict shows twice.
  - **(b) A split Post button (recommended).** "Post approve" with a caret that opens approve / comment / request changes; one footer row. *Trade-off:* changing the verdict is two clicks instead of one.
- **Q3. Which tabs the review keeps.** Story: Ola checks CI and the PR description before posting.
  - **Steps.**
    - Ola looks at the tab bar.
    - She opens the PR's description and checks.
  - **(a) Seven tabs.** As today: Summary, Code tour, Files, Description, Checks & activity, Your comments, Preview. *Trade-off:* a wrapping chip bar; Preview duplicates the footer.
  - **(b) Five tabs (recommended).** Summary, Code tour, Files, Comments, GitHub (description, checks and activity on one page). Preview opens from the footer's comment count. *Trade-off:* description and checks share a scrolling page.
- **Q4. Where the keyboard shortcuts are shown.** Story: Ola wants to post with the keyboard.
  - **Steps.**
    - Ola looks for the post shortcut.
  - **(a) A legend under the queue.** As today. *Trade-off:* always on screen, read once.
  - **(b) In the buttons' tooltips and a "?" sheet (recommended).** Hovering Post shows "Post (P)"; "?" lists every key. *Trade-off:* not visible until you hover or press "?".

## Later phases (scope only)

- The phone cards deck (`InboxDeck`) and the list view get the same avatars and verdict pill in a later pass.
