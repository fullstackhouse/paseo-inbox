# Inbox cards — areas C and S, the deck and the split view

Map: [inbox-cards-ui-map.md](./inbox-cards-ui-map.md). Spec: [inbox-cards.md](./inbox-cards.md).

## Area-wide

- **Who.** The owner, deciding drafted reviews. Phone for C (390 px), desktop for S (about 1200 px).
- **Queue.** Needs a decision, oldest arrival first, minus drafts put off with Later. Same count as the sidebar badge (which still counts put-off drafts).
- **Main button.** Always posts the drafted verdict: **Post approve**, **Post request changes**, **Post comment** (decision 1). Swipe right does the same. The card makes the risk visible instead of blocking it: What to check lists blockers first, and the facts row shows size and checks. Only two cases have no Post: a stale draft (`inbox.review_post` refuses it) and a draft the reviewer is still revising; both get **Open review**.
- **Posting.** Every Post waits 6 seconds behind a toast "Posting approve on #212 · Undo". The deck moves on at once; Undo brings the card back. After 6 seconds it goes through `inbox.review_post`, which still refuses a stale draft.
- **Your own PR.** GitHub only takes a comment there, so the button reads **Post comment**.
- **Feedback.** Errors arrive as a toast naming the PR, and the card comes back to the front of the deck.

## C1 Review card (P1)

- **Short.** One drafted review as a brief, posted from the card or opened for a full read.
- **Change.** New.
- **Extended.** Laid out like the Asks card deck. Top bar: ✕ (back to the list), ‹ *2 of N* › (Back and Next through the deck on this device, not put off; see [deck-next](../../.ai/specs/deck-next.md)), **Undo** (takes back the last Later or a Post still inside its 6 seconds). The card: a header band with the kind (*Review* or *Re-review*), repo and number, the author, and how long it has waited. Then the title, the facts row (size, files, checks, preview), the verdict with confidence and the reviewer's deciding reason, the summary's first section, and **What to check**: blockers first, then other comments, each as path:line and one line of text; on a re-review **Since your review** comes first, with the reviewer's call ("Check 2 things") and what happened to your earlier comments. Under the card: **Later** and the main button. A row inside the card holds **Open review**, **Ask the reviewer** and ⋯. Tapping a comment opens the review screen at it.
- **Get here.** The Inbox row in the sidebar on a phone; **Cards** on the list; ⌘K "Go through drafted reviews one card at a time".
- **Shows.** Top bar. Header band. Title. Facts row. Verdict pill and reason. Summary excerpt. What to check. Secondary row. Later and the main button.
- **Scenarios.** Post a 14-line docs approve in one swipe. Post the checkout rework's request changes after reading its 2 blockers on the card, or open it first. Put off a draft you need to think about.
- **Variants.**
  - Small draft: Approve 94%, no comments, checks green; main button **Post approve**.
  - Big draft: Request changes 71%, 640 lines, 2 blockers; main button **Post request changes**, the blockers listed under What to check.
  - Re-review: Approve 82%, Since your review (2 commits), "Check 2 things" listed, main button **Post approve**, your 3 earlier comments as fixed, pushed back, unanswered.
  - Your own PR: verdict *comment*, **Post comment**.
  - Dragging right: the card tilts and shows "Post approve".
  - Just posted: the next card is up, toast "Posting approve on #212 · Undo" counting down.
- **Edge cases.**
  - The PR got new commits since the draft → the card says "New commits since this draft", the main button is **Open review**, and the review screen offers Move comments or Re-draft.
  - Checks failing → the facts row shows `checks ✗` in the danger tone; Post still works.
  - Posting fails after the 6 seconds → toast "Couldn't post on #212: the PR was closed." and the card returns to the front.
  - The reviewer is still revising (an Ask about this in flight) → the card says "The reviewer is revising this draft" and offers only **Later** and **Open review**.

## C2 Card menu (P1, menu on C1)

- **Short.** The less common moves on a card.
- **Change.** New.
- **Extended.** Items in order: **Post as approve / request changes / comment** (the two verdicts the draft doesn't carry; posting goes through the same 6 seconds, and an override that disagrees with the blockers says so: "Approving over 2 blockers"), **Open on GitHub ↗**, **Open the reviewer's chat**, **Rerun**, a separator, **Dismiss** in the destructive tone. A bottom sheet on a phone.
- **Get here.** ⋯ on C1.
- **Shows.** Up to six items with a separator before Dismiss.
- **Variants.**
  - Bottom sheet on an approve draft.
  - On a draft with blockers: *Post as approve* carries the hint "Approving over 2 blockers".
- **Edge cases.**
  - Your own PR → only *Post as comment* among verdicts, and it is already the main button, so no verdict items.

## C3 Caught up (P1)

- **Short.** The deck is empty.
- **Change.** New.
- **Extended.** Says nothing is left to decide and what is still moving: running, queued, put off. **Open list** goes to the list; **Show put-off drafts** brings them back into the deck for this pass.
- **Get here.** Post, Later or Dismiss on the last card; open Cards with an empty queue.
- **Shows.** A check mark, "Nothing to decide", a line "2 running · 1 queued · 3 put off", Open list, Show put-off drafts.
- **Variants.**
  - Empty after the last post, the Undo toast still counting.
  - Empty with drafts put off.
- **Edge cases.**
  - Inbox not configured → "Inbox has no rules yet" and **Open settings** instead.

## S1 Split view (P1)

- **Short.** The queue beside the selected review, at the desk.
- **Change.** New.
- **Extended.** Left: the queue column (resizable, width kept), tabs *To decide*, *In progress* (running, queued, in review), *Other* (failed, no checkout, done), with counts. Each row: repo#N, title, verdict pill, size and age. Right: the review screen for the selected draft, under a brief band with the verdict, the deciding reason and What to check. The bottom bar holds Ask the reviewer, Later and Post (named for the verdict); Open on GitHub stays in the review header. Posting or Later selects the next row. Keys: J/K or arrows move, P posts the drafted verdict (after the same 6 seconds), L is Later, O opens on GitHub, A asks the reviewer.
- **Get here.** The Inbox row on a wide window.
- **Shows.** Queue tabs and rows. Brief band. Review tabs (Summary first). Bottom bar with Post.
- **Variants.**
  - The checkout rework selected: brief band with 2 blockers, Summary tab.
  - A small approve selected: brief band says "Nothing to check", P posts.
  - To decide is empty: the right side says "Nothing to decide" with the In progress count.
- **Edge cases.**
  - Pressing P on a stale draft → toast "#198 has new commits since this draft. Move the comments or re-draft first."
