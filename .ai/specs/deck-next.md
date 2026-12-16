# Deck next

On the phone cards, the only way past a card without posting it is **Later**. Later puts the draft
off on every device and sends it to the back of Needs a decision. The owner sometimes only wants to
look at the next card first, then come back. Next and Back move through the deck without recording
anything. Source: the owner's request on 2026-12-16 ("go next card without dropping the current
one to later"), first built in [#124](https://github.com/fullstackhouse/paseo-inbox/pull/124).

## Baseline

The plugin at main 8002f07 (2026-12-16): the deck footer has **Later** and the main button, and
the header has ✕, *N to decide* and **Undo** ([deck spec](../../docs/specs/inbox-cards-ui-deck.md)).

## Navigation

Unchanged. Phone: the Inbox row in the sidebar opens the cards. Back and Next live on the card screen only.
The split view on a wide window already moves with J/K and a click on any row.

## Decisions

Numbered and append-only: each entry opens with the bold answer and cites its question and ask ids.

1. **Back and Next sit in the header, around the card's position: ‹ 2 of 27 ›** (Q1 → c, A3).
   The deck keeps its order, oldest first, and you move through it like pages. › is off on the
   last card and ‹ on the first. The footer stays Later and the main button, as today. Undo stays
   for Later and posts: going back is ‹.
2. **No swipe for Next: the header arrows only** (Q2 → a, A4). Swipe left stays Later and swipe
   right stays Post; an up-swipe would fight the card's own scrolling.
3. **The deck opens at its first card** (Q3 → a, A5). Where you were is not saved: a lasting move
   is what Later is for.

## Open questions

None.

## C — Cards (phone)

Phone, 390 px. Back and Next work only on this device: the list, the sidebar count and the other
devices never see them. Swipe left and Later still put the draft off everywhere, and swipe right
and the main button still post.

### C1 Review card

- **Change.** Changed — the header's *N to decide* becomes ‹ *2 of N* ›: Back, the card's
  position and Next.
- **Edge cases.**
  - The first card → ‹ is off. The last card → › is off.
  - Only one card left → "1 of 1", both arrows off.
  - You post or put off a card → the one after it takes its place ("3 of 3" becomes "2 of 2" when
    it was the last).
  - A new draft arrives → it joins at the end, and the card you are on stays up; the count grows.
  - Undo of a Later or a post → that card comes back on screen, at its place in the deck.
  - A post fails → that card comes back on screen at the front, "1 of N" (as today).
  - Nothing left → "0 to decide" and the caught-up screen (as today).
- **Permission.** None: everyone who sees the Inbox.
- **Get here.** Inbox row in the sidebar on a phone; **Cards** on the list.
