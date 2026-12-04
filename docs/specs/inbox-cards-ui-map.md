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
  C1 -->|Open review| E2[E2 Review screen]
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

None.

## Decisions (map, 2026-12-04)

1. **The big button and swipe right always post the drafted verdict**, with 6 seconds to Undo, as in Asks; the card shows the risk (blockers, size, checks) rather than gating it (A1).
2. **The desktop split view's right side is the review screen, headed by the card's brief** (verdict, reason, What to check); J/K moves through the queue (A2).

## Later phases

- Voice: answer and hear a card read aloud, as in Asks stage 2.
