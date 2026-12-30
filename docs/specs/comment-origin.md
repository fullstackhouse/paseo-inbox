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
  R3 -->|Review pill, Post as| R2[R2 Post confirm]
  R2 -->|Post| R4
```

## Decisions

1. **On GitHub, only the human's points are marked** (Q1 → a, A2). Raised and confirmed comments get a small line and the footer explains the rest, so no AI finding is played down as "not checked".
2. **The Comments tab keeps its order** (Q2 → a, A3). Labels show what isn't checked, and cards don't jump after Keep.
3. **Only AI comments are marked, everywhere** (owner in chat, 2026-12-30; replaces 1). A comment the human typed, asked for, kept or edited is treated as if the human wrote it. One label instead of three, and no quotes.

## R — Review comments (desktop and phone)

**Two kinds of comment.** *AI*: the AI found it and the human hasn't touched it. *yours*: everything else. The human typed it, asked for it in the chat, pressed Keep, edited or regraded it, or chose to reply with it.

**The count** covers AI comments that would post. Dropped and held-back comments don't count. Posting is never blocked by the count and asks nothing extra.

**Protection.** The AI can't change or drop a comment that is yours by itself, and a redraft keeps it. It can change one you asked for in the chat when you ask for that there.

### R1 Comments tab

- **Change.** Changed — untouched AI comments say AI; comments the human asked for, kept or edited say "yours", which replaces the small "kept" and "edited"; the bottom bar counts the AI comments. The same card shows under diff lines in Files.
- **Edge cases.** A draft saved before this change → its untouched comments say AI, even ones the human asked for; Keep fixes that. A dropped comment keeps its label and leaves the count. No AI comments left → the count disappears.
- **Permission.** None; it's the reviewer's own draft.
- **Get here.** Inbox → a drafted review → Comments.

### R2 Post confirm

- **Change.** Changed — the comment line adds how many post as AI comments.
- **Edge cases.** No AI comments → no count. No comments → "0 comments", as today.
- **Permission.** None; it's the reviewer's own draft.
- **Get here.** The reviewer's chat → Review pill → Post as.

### R3 Reviewer chat

- **Change.** Changed — a comment added because of the human's words says "yours", one the AI found says AI; an attempt to change a "yours" comment unasked is refused with the reason.
- **Edge cases.** The AI tries to drop one on a re-review → "Refused c2: you asked for this comment". The AI marks its own finding as yours by mistake → the chat shows "yours" right away; the human drops it or tells the reviewer.
- **Permission.** None; it's the reviewer's own chat.
- **Get here.** The review's Ask the reviewer button, or the agent's workspace.

### R4 Review on GitHub

- **Change.** Changed — AI comments end with a small "AI comment" line; the others look like any comment a person wrote. The footer no longer claims a human read and edited everything.
- **Edge cases.** No AI comments → no lines, and the footer doesn't mention them. The human edited the review text → their text posts as is, so their footer may differ; AI comments keep their line. Reviews already posted don't change.
- **Permission.** Whoever can read the PR.
- **Get here.** The PR on GitHub, after Post.
