# Inbox review UI: split view cards

## Area-wide

- **Who.** One person deciding agent-drafted PR reviews, tens a day, mostly on a desktop.
- **Frame.** Paseo desktop or web, a wide window (1440×900 drawn). The queue column is resizable (default 360px); the review pane takes the rest, its content centred at 980px max (1320px on Files with the file tree).
- **Avatars.** A PR author's avatar is `github.com/<login>.png`, round: 20px on queue rows and comment threads, 24px in the review header. While it loads or when it fails, a circle with the login's first letter on a muted fill. Bots get their GitHub avatar like anyone else.
- **Shortcuts.** J/K or arrows move, P posts, L puts off, O opens GitHub, A asks the reviewer, ? opens the shortcut sheet. Each button's tooltip names its key ("Post (P)").
- **Feedback.** Posting waits 6 seconds with Undo, then posts and selects the next row; errors show as one red line under the header.
- **Theme.** Paseo theme tokens only; verdict colours: approve green, comment muted, request changes red.

## I1 Queue (P1)

- **Short.** The runs to decide, in progress and settled, one row each.
- **Change.** Changed — rows gain the author's avatar; the repo label drops the owner and the monospace font (`casteo #2456`); the age moves to the first line, right-aligned; rows on the To decide tab lose the "needs decision" pill and show the verdict pill instead; the keyboard legend under the list goes (decision 1: tooltips and the "?" sheet); a "?" button beside List is new.
- **Extended.** Three tabs with counts: To decide, In progress, Other. Rows sort oldest first. Selecting a row opens it on the right; Post and Later select the next row. A row you put off carries "later"; a PR you wrote carries "you". Outside To decide the row shows the run's state ("drafting", "queued", "posted", "skipped") in place of the verdict.
- **Get here.** Sidebar → Inbox on a wide window.
- **Shows.** Heading "Inbox", "?" button, List button, tabs with counts; rows: avatar, `repo #N`, age; title (two lines); verdict pill (approve · 80%) and size ("313 lines"). The "?" sheet, opened by the button or the `?` key, lists every shortcut. An empty In progress or Other tab leaves the right pane blank; an empty To decide tab is I4.
- **Variants.** To decide with a selected row; In progress tab; a put-off row and your own PR; the "?" sheet open; an avatar that failed to load (initial); an empty tab.
- **Edge cases.** The inbox can't be read → one red line under the tabs: "Can't reach the inbox: <error>". A tab with no rows says "Nothing to decide" or "Nothing here".

## I2 Review (P1)

- **Short.** One drafted review: read it, change it, post it or put it off.
- **Change.** Changed — the header becomes avatar + author, `repo #N` and age on one line, the title, and one meta line (branch → base, +/−, files, checks, previews); the head SHA, the verdict pill, the "drafted" pill and the text buttons Open on GitHub and Reviewer chat go (icon buttons replace the last two); the brief moves from above the tabs to the top of Summary (decision 4); seven chip tabs become five underline tabs, with counts where they help: Summary, Code tour 4, Files 20, Comments 2, GitHub (decision 2); the two-row footer becomes one row with a split Post button and a `⋯` menu holding Hand off and Dismiss (decision 3); Preview opens from the footer's comment count.
- **Extended.** The pane opens on Summary: the brief (verdict and confidence, the reviewer's reason, What to check with file links, "drafted 8h ago"), then the reviewer's summary. The Post button carries the verdict ("Post approve"); its caret lists approve, comment and request changes. On your own PR GitHub allows only comment, so the menu holds that alone and says why. Conditions that change what Post does show as one banner under the header: new commits since the draft (Move comments / Re-draft; Post waits), dismissed (Restore), read-only run (author not trusted). Rare facts that were pills (PR merged or closed, comments from others) move to the GitHub tab.
- **Get here.** Select a drafted row in I1, or J/K onto it.
- **Shows.** Header; tabs; tab content; footer: Ask the reviewer, "2 comments · Preview", `⋯`, Later, Post approve ▾. After posting, the footer is "Posted approve ↗" and "Next review ›".
- **Variants.** Summary (main); Files; the verdict menu open; the `⋯` menu open; GitHub tab with others' comments and their avatars; Comments tab; Preview dialog; new commits since the draft; your own PR; re-drafting at the new head (the old draft stays readable, Post waits); posted; dismissed.
- **Edge cases.** Posting fails → the row stays, a red line under the header: "Couldn't post: <GitHub's message>". A draft written on an older commit can't be posted until its comments are moved or it is re-drafted; Post is disabled with the banner saying why. The reviewer's verdict disagrees with its own findings → an amber line above the footer: "The verdict disagrees with the findings still standing. Ask the reviewer".

## I3 Run detail (P1)

- **Short.** A run with no review to decide: what it is doing or why it stopped.
- **Change.** Changed — gains the author line (avatar, author, `repo #N`, age) above the title.
- **Extended.** Shown for queued, drafting, failed and skipped runs. A drafting run switches to I2 once the draft is saved.
- **Get here.** Select a row on In progress or Other in I1.
- **Shows.** Author line, title, the run's reason or state, Open chat (when an agent exists), Open on GitHub.
- **Variants.** Drafting; skipped with a reason.
- **Edge cases.** A failed run shows its error as the reason, e.g. "GitHub rate limit: retrying at 14:05".

## I4 Nothing to decide (P1)

- **Short.** The To decide tab is empty.
- **Change.** Unchanged.
- **Extended.** Shows how many runs are still in progress, so you know more are coming.
- **Get here.** Post or put off the last row in To decide.
- **Shows.** A check icon, "Nothing to decide", "3 in progress", Open list.
- **Variants.** With runs in progress.
- **Edge cases.** None beyond I1's.
