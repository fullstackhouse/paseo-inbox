# Inbox cards: decide drafted reviews one at a time

Status: atlas approved (2026-12-04). Nothing built.

## Context

**Persona:** the owner, reviewer on a handful of repos, with drafted reviews piling up under **Needs a decision**. Often on a phone between other things; at the desk for the big ones.

**Top scenarios, ranked**

1. Clear the small, safe drafts in a minute: read the brief, post the drafted verdict, next.
2. Spot the drafts that need a real read (big diff, blockers, low confidence, a re-review with open points) and open those in the review screen before posting.
3. Put a draft off ("not now") and keep going.
4. Argue with the reviewer before posting.

## The idea

Asks already has a card deck on phones (Slack-style catch-up cards, swipe right presses the recommended button, swipe left puts off) and a split view on desktop. Inbox borrows the shell and changes what a card is for: an Asks card *is* the whole ask, while a review card is a **brief** of something longer. So the card has to show enough to post with confidence: the risk is on the card, and the full review is one tap away.

- **The deck is the Needs a decision queue**, oldest arrival first, same order and count as the list and the sidebar badge. Runs that are running, queued, failed or missing a checkout stay in the list.
- **A card is a brief**: verdict and confidence, the reviewer's deciding reason, the summary's first lines, what to check (blockers first), and on a re-review what changed since your review.
- **The big button always posts the drafted verdict**, as in Asks (decided, A1). Swipe right does the same. A stale draft, which GitHub posting refuses, gets **Open review** instead.
- **Posting waits 6 seconds** with **Undo**, because a posted GitHub review can't be taken back. The deck moves on at once.
- **Later** puts the draft off in the deck for good; the list and the split view keep it in its arrival place with a *later* tag.
- **Desktop** gets the Asks-style split view: the queue on the left, and on the right the full review screen with the card's brief as its header (decided, A2).

Stored: `putOffAt` on the run (`inbox.put_off`), so Later holds on every device. Posting reuses `inbox.review_post`; the 6-second wait is the client's.

## Out of scope

- Voice and read-aloud (Asks stage 2). Later, once the deck settles.
- QA and fix-CI runs: they end in asks and are decided in Asks.
