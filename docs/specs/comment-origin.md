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

## Open questions

- **Q1. What the PR author sees on GitHub.** Tomek opens a review with three comments: an AI finding nobody checked, a point the reviewer raised, and an AI finding the reviewer confirmed.
  - **(a) Mark only the human's points (recommended).** Raised and confirmed comments get a small line; the review's footer explains the rest. *Trade-off:* an author who skips the footer won't know why some comments have no line.
  - **(b) Mark every comment.** AI findings nobody checked say so too. *Trade-off:* invites the author to skip a real bug because it says "not checked".
  - **(c) Only a count in the footer.** Comments look as they do today. *Trade-off:* the author can't tell which comments the count means.
- **Q2. The order of the Comments tab.** Mira has five comments to go through before posting, two of them not checked yet.
  - **(a) Keep today's order, with labels (recommended).** Cards stay where they are after Keep. *Trade-off:* in a long review Mira scrolls to find the unchecked ones.
  - **(b) Unchecked ones first, in their own group.** What still needs checking is on top. *Trade-off:* a card jumps to the other group after Keep.

## R — Review comments (desktop and phone)

**The four labels in Paseo.** *You asked*: the AI wrote it because of something the human said in the chat, and quotes those words. *Confirmed*: the AI found it, and the human pressed Keep, edited or regraded it, or chose to reply with it. *AI only*: nobody touched it. *yours*: the human typed it, as today.

**What counts as not checked:** only AI only comments that would post. Dropped and held-back comments don't count. Posting is never blocked by the count and asks nothing extra.

**The quote stays private.** It shows in Paseo only and never reaches GitHub.

**Protection.** The AI can't change or drop a You asked comment by itself, and a redraft keeps it. It can change one when the human asks for that in the chat; the new quote replaces the old one.

**On GitHub** the words are "a human", as in today's footer: "the reviewer" already means the AI there.

### R1 Comments tab

- **Change.** Changed — every comment has an origin label; a You asked comment quotes the human's words; "Confirmed" replaces the small "kept" and "edited"; the bottom bar counts the comments not checked. The same card shows under diff lines in Files.
- **Edge cases.** A long quote → one line, a tap shows it all. A draft saved before this change → its untouched comments say AI only, even ones the human asked for. A dropped comment keeps its label and leaves the count. Everything checked → the count disappears.
- **Permission.** None; it's the reviewer's own draft.
- **Get here.** Inbox → a drafted review → Comments.

### R2 Post confirm

- **Change.** Changed — the comment line adds how many the human hasn't checked.
- **Edge cases.** All checked → no count. No comments → "0 comments", as today.
- **Permission.** None; it's the reviewer's own draft.
- **Get here.** The reviewer's chat → Review pill → Post as.

### R3 Reviewer chat

- **Change.** Changed — a comment added because of the human's words says You asked and quotes them; an attempt to change such a comment unasked is refused with the reason.
- **Edge cases.** The AI tries to drop it on a re-review → "Refused c2: you asked for this comment". A wrong quote → the human drops the comment or tells the reviewer; there's no label editor.
- **Permission.** None; it's the reviewer's own chat.
- **Get here.** The review's Ask the reviewer button, or the agent's workspace.

### R4 Review on GitHub

- **Change.** Changed — comments a human raised or confirmed end with a small line saying so; the footer says what the other comments are instead of claiming all were read.
- **Edge cases.** Nothing checked → the footer says a human sent it without checking each comment. Everything checked → the footer says that. The human edited the review text → their text posts as is, so their footer may differ; comments keep their lines. Reviews already posted don't change.
- **Permission.** Whoever can read the PR.
- **Get here.** The PR on GitHub, after Post.
