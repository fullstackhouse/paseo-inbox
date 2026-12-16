# Deck next

On the phone cards, the only way past a card without posting it is **Later**. Later puts the draft
off on every device and sends it to the back of Needs a decision. The owner sometimes only wants to
look at the next card first, then come back. Next moves on without recording anything. Source: the
owner's request on 2026-12-16 ("go next card without dropping the current one to later"), first
built in [#124](https://github.com/fullstackhouse/paseo-inbox/pull/124).

## Baseline

The plugin at main 8002f07 (2026-12-16): the deck footer has **Later** and the main button, and
the header has ✕, *N to decide* and **Undo** ([deck spec](../../docs/specs/inbox-cards-ui-deck.md)).

## Navigation

Unchanged. Phone: the Inbox row in the sidebar opens the cards. Next lives on the card screen only.
The split view on a wide window already moves with J/K and a click on any row.

## Decisions

Numbered and append-only: each entry opens with the bold answer and cites its question and ask ids.

## Open questions

- **Q1. Where Next sits.** You open #198 *Rework checkout totals*, but want to post the small docs
  fix #212 first and come back to #198.
  - **(a) A › button in the footer, between Later and Post (recommended).** One tap, in the same
    row as the other moves. *Trade-off:* an icon has no word on it, so you learn it the first time.
  - **(b) A "Next" text button in the footer.** It says what it does. *Trade-off:* three text
    buttons leave the main button too little room for "Post request changes".
  - **(c) ‹ › arrows in the header around "1 of 3".** It adds Back and a position. *Trade-off:*
    the header gets busy, and "1 of 3" changes as cards arrive and leave.
- **Q2. A swipe for Next.** You move on from #198 with one thumb.
  - **(a) Buttons only (recommended).** Left stays Later and right stays Post. *Trade-off:* Next
    always takes a tap.
  - **(b) Swipe up moves on.** One move, like left and right. *Trade-off:* the card's body
    scrolls up, so a long card would move on by mistake.
- **Q3. After you reopen the app.** You skip #198 with Next, close the app, and open the cards an
  hour later.
  - **(a) Skips are forgotten: the oldest card is first again (recommended).** Nothing is saved,
    so the deck stays oldest first. *Trade-off:* a card you skipped comes back first.
  - **(b) Skips are kept on this phone.** #198 stays at the back. *Trade-off:* a skip that stays
    looks like Later, but only on one device.

## C — Cards (phone)

Phone, 390 px. Next works only on this device: the list, the sidebar count and the other devices
never see it. Swipe left and Later still put the draft off everywhere, and swipe right and the
main button still post.

### C1 Review card

- **Change.** Changed — a › (Next) button between Later and the main button; Later is as wide as
  its word; Undo also takes back the last Next.
- **Edge cases.**
  - Only one card left → no ›: there is nowhere to move on to.
  - You have pressed Next on every card → Next keeps cycling, and the card you skipped first is up
    again. The count stays the same.
  - A new draft arrives → it is dealt ahead of the cards you skipped.
  - Next, then Undo → the card you left is back on top.
  - A long verdict on a narrow phone → "Post request changes" shrinks a little to fit, never cut
    off.
  - A post on another card fails → that card comes back in front, ahead of the skipped ones (as
    today).
- **Permission.** None: everyone who sees the Inbox.
- **Get here.** Inbox row in the sidebar on a phone; **Cards** on the list.
