# Inbox tabs

The Inbox has two ways to see the same runs on a wide window: the split view (queue left, review
right) and the List. The split view is where reviews get decided, but three things send you to
the List or leave you guessing. Dismissed reviews have no place of their own: they sit in
**Other** with 362 posted, merged and closed runs, and only the List's search finds one. **Other**
says nothing about what it holds: failed runs and runs waiting for a clone (which need you) share
it with settled history (which doesn't). **In progress 0** takes room it never uses. And some
actions live only in the List: search, paste a PR link to review it, Poll now, the All / To
review / Mine filter, bulk Post, and Run now, Rerun and Dismiss on a run without a draft. Source:
the owner's feedback on the split view, 2026-12-18.

The proposal: the split view gets the List's tools and the List goes.

## Baseline

The plugin at main 8ffc08a (2026-12-18): `client/InboxSplit.tsx` (queue tabs from
`shared/deck.ts` `splitTabs`: To decide = needs-decision; In progress = running, queued; Other =
manual, no-checkout, failed, stale, done), `client/InboxScreen.tsx` (`InboxList`), and
`client/InboxDeck.tsx` (phone cards). Earlier design: [inbox-ui-split](../../docs/design/inbox-ui-split.md),
[inbox-cards](../../docs/specs/inbox-cards.md).

## Navigation

Unchanged: the sidebar's Inbox row opens the Inbox screen, with its count of runs to decide; the
project category picker stays in the screen header. Removed: the **List** button on the split
view and the **Split view** button on the List. Settings → Plugins → paseo-inbox is unchanged;
the queue's ⋯ menu links to it.

## Flow

```mermaid
flowchart LR
  A1[A1 Inbox] -->|row with a draft| A1
  A1 -->|row without a draft| A2[A2 Run detail]
  A2 -->|Rerun / Run now| A1
  B2[B2 Cards] -->|list button| B1[B1 Inbox list]
  B1 -->|row without a draft| B3[B3 Run detail]
  B1 -->|Cards| B2
```

## Decisions

Numbered and append-only: each entry opens with the bold answer and cites its question and ask ids.

1. **Dismissed reviews get their own Dismissed tab** (Q1 → a, A1). It sits beside History, newest
   first, with no count outside a search; selecting one opens the review with Restore.
2. **Other is renamed History, with the same contents minus dismissed** (Q2 → b, A2). Failed
   runs, runs waiting for a clone or for Run now, and settled runs (posted, merged, closed,
   handed off, moved, reviewed on GitHub, stale) share it, newest first; a failed run keeps its
   red pill. No To start or Done tab.
3. **The All / To review / Mine filter is a funnel button in the queue head** (Q3 → a, A3). Its
   menu offers Everyone, To review and Mine; while one is on, the button shows its name.
4. **Phones drop the List too: the phone list is the same queue** (Q5 → a, A5). The cards stay
   the default; the list button opens the queue at full width, and a row opens its review or
   run detail full screen, where Run now and Dismiss now live.
5. **Bulk post is a Select mode started from the ⋯ menu** (Q4 → a, entered from ⋯, owner's
   reply on A4). ⋯ → **Select drafts to post** shows checkboxes on To decide; the footer reads
   "Post 9 reviews" with Cancel. No Select button above the rows.

## Open questions

None.

## A — Inbox on a wide window

Desktop and wide tablet windows (not `layout.compact`). The queue column keeps its width and
resize handle. Tabs sort To decide oldest first (as today); History and Dismissed newest first.
Every tab but To decide hides while it is empty; a tab you are on stays until you leave it. A
search or a pasted link covers every tab and every host, ignoring the filter and the project
category, as the List's search does today.

### A1 Inbox

- **Change.** Changed — the tabs become To decide, In progress, History (was Other, without
  dismissed runs) and Dismissed; every tab but To decide hides while empty; History and
  Dismissed carry no count (four counted tabs don't fit the default 340px queue); a search field (search, or paste a PR link to review
  it) joins the queue head; a filter button (Everyone, To review, Mine) and a ⋯ menu (Poll now
  with "Polled 3m ago", Select drafts to post, Keyboard shortcuts, Settings) replace the List
  button and the "?" button; Select drafts to post shows checkboxes on To decide for one bulk
  post; poll errors show as a banner
  over the rows; History and Dismissed rows carry their outcome pill (Posted, Merged, Agent
  failed, No clone…) and when it happened.
- **Edge cases.**
  - Nothing to decide → the right pane says "Nothing to decide", with "2 in progress" when runs
    are drafting; no Open list button.
  - No sources configured → the queue says "Inbox has nothing to watch yet. Add a GitHub search
    in Settings." with **Open settings**.
  - A search matches nothing → "No run matches “kiosk break”."
  - A pasted PR link with no run → "No review of casteo #3910 yet." with **Review**; Review
    queues it, and the queue goes to it: In progress, or History when the repo has no clone.
  - A search hit on another tab → every tab, History and Dismissed too, shows its match count and
    the first tab with a match opens.
  - The filter is on and hides every row → "Nothing to decide for Mine. Show everyone".
  - A poll fails → a red banner over the rows: "Couldn't search fullstackhouse/casteo: rate
    limited. Retrying in 5 min." with **Poll now**.
  - Bulk post: one of the selected drafts went stale before it posted → "Posted 8 of 9. casteo
    #3898 has new commits: open it to post." The stale one stays selected.
  - The tabs don't fit the queue (In progress shows, or you narrowed the queue) → the tab row
    scrolls sideways, with a fade at its edge; the selected tab stays in view.
- **Permission.** None: everyone who sees the Inbox.
- **Get here.** The sidebar's Inbox row on a wide window.

### A2 Run detail

- **Change.** Changed — the pane for a run without a review (failed, waiting for a clone,
  waiting for Run now, running, skipped) gains the List's row actions: **Run now** or **Rerun**,
  **Use clone** when one was found on disk, and **Dismiss**; a failed run shows its whole
  reason, not two lines.
- **Edge cases.**
  - No clone of the repo on this machine → "No clone of fullstackhouse/casteo on studio. Add
    one under Settings → Inbox → Repos on this machine." with **Open settings**.
  - A clone was found → "Found a clone at ~/src/casteo." with **Use clone**.
  - Rerun fails to start → the reason in red under the buttons; the run stays.
  - A dismissed run without a saved draft (dismissed while drafting) → "Dismissed 2d ago. No
    draft was saved." with **Rerun**; Restore needs a draft.
  - Run from another host → the actions run on that host; the host tag shows in the header.
- **Permission.** None: everyone who sees the Inbox.
- **Get here.** A1: select a row on In progress, History or Dismissed that has no review.

### A3 List

- **Change.** Removed — everything it held moves into A1 and A2: search and paste-to-review,
  Poll now, the filter, bulk Post, the run actions and the full failure reason. The settled fold
  ("Show done, stale and skipped") becomes the History and Dismissed tabs.
- **Edge cases.** A remembered "list" choice from an older build → the split view opens.
- **Permission.** None: everyone who sees the Inbox.

## B — Inbox on a phone

Phone and narrow windows (`layout.compact`), 390 px. The cards stay the default; the queue is
A1's queue at full width, with A1's tabs, rules and edge cases. A screen opened from the queue
covers it full screen; back returns to the queue at the same row and tab.

### B1 Inbox list

- **Change.** Changed — today's List gives way to A1's queue at full width: the queue head
  (Inbox, a **Cards** button, the filter button, ⋯), the search field and the tabs To decide,
  In progress, History, Dismissed; rows as in A1; ⋯ → Select drafts to post shows checkboxes and
  a bottom bar "Post 9 reviews". Gone: Poll now and the "Polled" line as their own row (now in
  ⋯), the All / To review / Mine chips (now the filter), the section headings, the settled fold
  and the buttons on each row (Run now, Rerun, Dismiss, Use it, Open chat).
- **Edge cases.**
  - Every A1 edge case, drawn at phone width: nothing to decide, not set up, no match, a pasted
    link with no review, a poll error, a filter that hides every row.
  - The tab row is wider than the phone (during a search, when every tab carries a count, or
    with larger text) → it scrolls sideways with a fade; the selected tab stays in view.
  - Select mode with the keyboard open → the bottom bar sits above the keyboard.
  - Back from a review you posted → the queue shows without that row; the next row is where it
    was.
- **Permission.** None: everyone who sees the Inbox.
- **Get here.** B2: the ✕ in the cards' header, or **Open list** on the caught-up screen.

### B2 Cards

- **Change.** Changed — the header's ✕ and the caught-up screen's **Open list** open B1 instead
  of the List; Open list lands on History, since To decide is empty there.
- **Edge cases.** Unchanged from today (see [deck-next](./deck-next.md)): the first and last card,
  one card left, nothing left.
- **Permission.** None: everyone who sees the Inbox.
- **Get here.** The sidebar's Inbox row on a phone; **Cards** in B1.

### B3 Run detail

- **Change.** New — on a phone, a run without a review opens a full screen with what A2 shows:
  the PR's author line and title, the run's state and whole reason, and its actions (Run now or
  Rerun, Use clone, Dismiss, Open chat, Open on GitHub). Today the List's row opened the chat or
  GitHub, and the actions sat on the row.
- **Edge cases.** As A2: no clone on this machine, a clone found, waiting for Run now, dismissed
  without a draft, a run from another host, a rerun that couldn't start. Long reasons wrap; the
  actions stay at the bottom.
- **Permission.** None: everyone who sees the Inbox.
- **Get here.** B1: a row on In progress, History or Dismissed that has no review.
