# Inbox cards — UI map

Spec: [inbox-cards.md](./inbox-cards.md).

## Baseline

paseo-inbox main at `aa9cf1b` (2026-12-03): the Inbox screen is a sectioned list (Needs a decision, Running, Queued…), a row opens the review screen. Shell borrowed from paseo-asks main at `6380f5f` (card deck on phones, split view on desktop).

## Navigation

No new menu entry. The sidebar's **Inbox** row opens the Inbox screen as today. On a phone it opens on **Cards**; **List** switches to today's list. On a wide window it opens the split view. ⌘K gains "Go through drafted reviews one card at a time". Settings stay under Settings → Plugins → paseo-inbox.

## Flow

```mermaid
flowchart LR
  E1[E1 Inbox list] -->|Cards| C1
  C1[C1 Review card] -->|⋯| C2[C2 Card menu]
  C1 -->|Read review| E2[E2 Review screen]
  E2 -->|posted / back| C1
  C1 -->|Post · Later · last card| C3[C3 Caught up]
  C3 -->|Open list| E1
  C1 -->|List| E1
  S1[S1 Split view] -->|full screen| E2
```

## C — Cards on a phone

Views: C1 Review card, C2 Card menu, C3 Caught up.

## S — Split view on desktop

Views: S1 Split view.

## E — Existing screens (cards only)

Views: E1 Inbox list, E2 Review screen.

## Open questions

- **Q1. What the big button (and swipe right) does on a card.** Story: four drafts wait; the owner is on a phone.
  - **Steps.**
    - A 14-line docs fix, Approve at 94%, no comments, checks green.
    - A 640-line checkout rework, Request changes at 71%, 2 blockers.
    - A re-review: 2 new commits since your review, the reviewer approves at 82% and says "Check 2 things".
  - **(a) Always post the drafted verdict.** Same as Asks: one gesture for every card, Undo for 6 seconds. *Trade-off:* a swipe can post a 640-line approve nobody read.
  - **(b) Always open the review.** The card only queues; posting happens in the review screen. *Trade-off:* the 14-line fix costs a screen change and a scroll.
  - **(c) Post quick drafts, open the rest (recommended).** Quick = approve or comment, confidence 80% or more, no blockers, at most 200 changed lines, checks not failing, and on a re-review nothing left to check. Otherwise the button is **Read review** and the card says why. *Trade-off:* the button changes from card to card; the reason line has to make that obvious.
- **Q2. What the right side of the desktop split view shows.** Story: at the desk, the owner works down the same queue.
  - **Steps.**
    - Select the checkout rework in the queue.
    - Post it.
  - **(a) The card, as on the phone.** Same brief and buttons; **Read review** opens the review screen full width. *Trade-off:* one more hop for every real read, on a screen that has the room.
  - **(b) The review screen, headed by the card's brief (recommended).** The Summary tab opens under a brief band (verdict, reason, what to check); Files, Code tour and the rest are one tab away; J/K moves through the queue. *Trade-off:* the right pane is busier than an Asks card.

## Later phases

- Voice: answer and hear a card read aloud, as in Asks stage 2.
