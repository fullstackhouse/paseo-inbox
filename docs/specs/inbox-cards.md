# Inbox cards: decide drafted reviews one at a time

Status: design (atlas). Nothing built.

## Context

**Persona:** the owner, reviewer on a handful of repos, with drafted reviews piling up under **Needs a decision**. Often on a phone between other things; at the desk for the big ones.

**Top scenarios, ranked**

1. Clear the small, safe drafts in a minute: read the brief, post the drafted verdict, next.
2. Spot the drafts that need a real read (big diff, blockers, low confidence, a re-review with open points) and go through them in the review screen, not on a swipe.
3. Put a draft off ("not now") and keep going.
4. Argue with the reviewer before posting.

## The idea

Asks already has a card deck on phones (Slack-style catch-up cards, swipe right presses the recommended button, swipe left puts off) and a split view on desktop. Inbox borrows the shell and changes what a card is for: an Asks card *is* the whole ask, while a review card is a **brief** of something longer. So the card's job is triage. It must make the small drafts one tap, and push the risky ones into the thorough review screen instead of letting a swipe post them.

- **The deck is the Needs a decision queue**, oldest arrival first, same order and count as the list and the sidebar badge. Runs that are running, queued, failed or missing a checkout stay in the list.
- **A card is a brief**: verdict and confidence, the reviewer's deciding reason, the summary's first lines, what to check (blockers first), and on a re-review what changed since your review.
- **The big button depends on risk** (open question Q1, recommended option drawn). A *quick* draft gets **Post approve** (or the verdict it carries). Anything else gets **Read review**, with the reason on the card ("640 lines · 2 blockers").
- **Posting waits 6 seconds** with **Undo**, because a posted GitHub review can't be taken back. The deck moves on at once.
- **Later** puts the draft off in the deck for good; the list keeps it at the back of Needs a decision.
- **Desktop** gets the Asks-style split view: the queue on the left, and on the right the full review screen with the card's brief as its header (open question Q2).

Stored: `putOffAt` on the run (`inbox.put_off`), so Later holds on every device. Posting reuses `inbox.review_post`; the 6-second wait is the client's.

## Out of scope

- Voice and read-aloud (Asks stage 2). Later, once the deck settles.
- QA and fix-CI runs: they end in asks and are decided in Asks.
