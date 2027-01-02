# Comment origin: whose point each review comment is

A drafted review mixes comments the AI found on its own with comments it wrote because the human said something in the chat. The draft stores both the same way. The human can't tell which ones they haven't checked, and the PR author can't tell which points a person cares about. In one real review, 5 of 9 comments came from the human's questions.

A side effect: the AI can rewrite or drop a comment the human asked for on a later re-review, because only comments the human typed, kept or edited are protected.

## Baseline

paseo-inbox at main a1e1f19 (2026-12-30). A comment card shows "yours" on comments the human typed, and a small "kept" or "edited" on the AI's. Nothing marks a comment the human asked for in chat. The posted review ends with "Drafted with an AI reviewer; read, edited and sent by a human.", also when nobody opened a comment.

## Navigation

Unchanged. Nothing is added to the Inbox's lists or settings.

## Flow

```mermaid
flowchart LR
  R3[R3 Reviewer chat] -->|Open review| R1[R1 Comments tab]
  R1 -->|Post| R4[R4 Review on GitHub]
  R3 -->|Review pill, Post as| R4
```

## Decisions

1. **On GitHub, only the human's points are marked** (Q1 → a, A2). Raised and confirmed comments get a small line and the footer explains the rest, so no AI finding is played down as "not checked".
2. **The Comments tab keeps its order** (Q2 → a, A3). Labels show what isn't checked, and cards don't jump after Keep.
3. **Only AI comments are marked, everywhere** (owner in chat, 2026-12-30; replaces 1). A comment the human typed, asked for, kept or edited is treated as if the human wrote it. One label instead of three, and no quotes.
4. **Mark only the comments a human raised** (A4; replaces 3). In 455 posted reviews with 781 comments (measured 2027-01-02 on the saved drafts), nobody pressed Keep and 99% went out untouched; roughly 1 in 10 comments came from the chat. An AI label would sit on nearly everything, so the rare ones are marked. No count next to Post, and Keep and Edit mean what they mean today.

## R — Review comments (desktop and phone)

**Raised by a human** means the human typed the comment, or asked for it in the chat and the AI wrote it up. Everything else is the AI's finding, also after Keep or Edit, and carries no mark.

**Protection.** The AI can't change or drop a comment the human asked for by itself, and a redraft keeps it. It can when the human asks for that in the chat. Built as `asked` on a comment and `onRequest` on a revision (`shared/review.ts`).

Retired: R2 (the Post confirm stays as it is, decision 4).

### R1 Comments tab

- **Change.** Changed — a comment the human asked for in the chat says "yours", like one they typed, and has no Keep button. The same card shows under diff lines in Files.
- **Edge cases.** A draft saved before this change → a comment the human asked for has no label.
- **Permission.** None; it's the reviewer's own draft.
- **Get here.** Inbox → a drafted review → Comments.

### R3 Reviewer chat

- **Change.** Changed — a comment added because of the human's words says "yours"; an attempt to change it unasked is refused with the reason.
- **Edge cases.** The AI tries to drop one on a re-review → "Refused c2: you asked for this comment". The AI marks its own finding as yours by mistake → "yours" shows here right away; the human tells the reviewer, which corrects the mark, and the chat shows "not yours".
- **Permission.** None; it's the reviewer's own chat.
- **Get here.** The review's Ask the reviewer button, or the agent's workspace.

### R4 Review on GitHub

- **Change.** Changed — comments a human raised end with a small "Raised by a human" line; the footer no longer claims a human read and edited everything.
- **Edge cases.** No comment raised by a human → no lines, and the footer doesn't mention them. The human edited the review text → their text posts as is, so their footer may differ; comments keep their line. Reviews already posted don't change.
- **Permission.** Whoever can read the PR.
- **Get here.** The PR on GitHub, after Post.
