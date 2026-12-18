// Inbox tabs — mockups for area A (the Inbox on a wide window).
//
// Fixtures are fictional. The shell mirrors the Paseo window: a thin titlebar, the queue column
// (client/InboxSplit.tsx) and the right pane (client/ReviewScreen.tsx, drawn compact: it does not
// change here). Today's List (A3) follows client/InboxScreen.tsx `InboxList`. Styles: the `.ib-`
// block (copied from the inbox-review atlas) plus the `.it-` block at the end of screens.css.
//
// Two renderer sets share the code: `M` draws with change marks (kit), `P` without (kit.unmarked:
// removed parts hidden). A1 marks the queue; A2 marks the run pane; A3 (Removed) carries no marks.

export const INBOX_TABS_ICONS = {
  'external-link': '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  list: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>',
  refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
  keyboard: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="M6 8h.01"/><path d="M10 8h.01"/><path d="M14 8h.01"/><path d="M18 8h.01"/><path d="M8 12h.01"/><path d="M12 12h.01"/><path d="M16 12h.01"/><path d="M7 16h10"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
}

// ── fixtures (fictional) ─────────────────────────────────────────────────
const ME = 'mkowal'
const VERDICT = { approve: ['Approve', 'approve', 'approve'], comment: ['Comment', 'comment', 'comment'], changes: ['Request changes', 'changes', 'request changes'] }

const D = {
  r3871: { repo: 'casteo', n: 3871, author: 'mira-k', title: 'feat(kiosk): let a guest check in at the kiosk without a booking', age: '2d', v: 'approve', pct: 91, lines: 1200, rev: ['olaw', 'tbrzoza'] },
  r512: { repo: 'orbit-shop', n: 512, author: 'olaw', title: 'fix(cart): a coupon removed at checkout gives the discount back', age: '1d', v: 'approve', pct: 92, lines: 146, host: 'work-box', rev: ['kasia-p'] },
  r3898: { repo: 'casteo', n: 3898, author: 'tbrzoza', title: 'refactor(schedule): one query for the week view instead of seven', age: '20h', v: 'approve', pct: 90, lines: 640, rev: ['mira-k', 'olaw', 'kasia-p'] },
  r3902: { repo: 'casteo', n: 3902, author: ME, title: 'feat(rooms): show which room is free next on the floor plan', age: '9h', v: 'comment', pct: 64, lines: 418, rev: ['mira-k'] },
  r518: { repo: 'orbit-shop', n: 518, author: 'dependabot[bot]', title: 'chore(deps): bump next from 14.2.3 to 14.2.15', age: '7h', v: 'approve', pct: 95, lines: 12, host: 'work-box' },
  r3905: { repo: 'casteo', n: 3905, author: 'kasia-p', title: 'fix(kiosk): the printer queue survives a lost connection', age: '5h', v: 'changes', pct: 78, lines: 233, rev: ['olaw'] },
  r3907: { repo: 'casteo', n: 3907, author: 'mira-k', title: 'feat(billing): send the monthly invoice as a PDF attachment', age: '3h', v: 'approve', pct: 93, lines: 880 },
  r521: { repo: 'orbit-shop', n: 521, author: 'olaw', title: 'fix(search): a product with an accent in its name is found without it', age: '1h', v: 'approve', pct: 90, lines: 96, host: 'work-box' },
  r3909: { repo: 'casteo', n: 3909, author: 'tbrzoza', title: 'docs(api): describe the booking webhook payload', age: '40m', v: 'approve', pct: 96, lines: 58 },
}
const DECIDE = Object.values(D)
// Approves at 90% or more: picked in Select mode.
const PICKED = new Set([3871, 512, 3898, 518, 3907, 521, 3909])

const MINE = [
  D.r3902,
  { repo: 'orbit-shop', n: 509, author: ME, title: 'fix(auth): the reset link expires after one use', age: '6h', v: 'comment', pct: 71, lines: 204, host: 'work-box', rev: ['olaw'] },
  { repo: 'casteo', n: 3912, author: ME, title: 'feat(kiosk): a QR code on the receipt opens the booking', age: '2h', v: 'comment', pct: 68, lines: 371, rev: ['tbrzoza', 'mira-k'] },
]

const PROGRESS = [
  { repo: 'casteo', n: 3914, author: 'kasia-p', title: 'feat(rooms): a room can be booked for half a day', age: '3m', state: ['drafting', 'running'], lines: 512 },
  { repo: 'orbit-shop', n: 526, author: 'mira-k', title: 'fix(stock): a returned item goes back on the shelf count', age: '1m', state: ['queued', 'muted'], lines: 88, host: 'work-box' },
]

// Runs that still need a start: they sit in History with their pill.
const START = [
  { repo: 'casteo', n: 3911, author: 'mira-k', title: 'feat(rooms): book a room for a recurring meeting', age: '25m', out: ['Agent failed', 'danger'], when: '25m ago', lines: 734 },
  { repo: 'orbit-shop', n: 524, author: 'olaw', title: 'fix(orders): an order paid twice is refunded once, not twice', age: '1h', out: ['No clone', 'warning'], when: '1h ago', lines: 162 },
  { repo: 'casteo', n: 3913, author: 'tbrzoza', title: 'chore(db): drop the unused legacy booking tables', age: '2h', out: ['Waiting for Run now', 'muted'], when: '2h ago', lines: 5800 },
]

const DONE = [
  { repo: 'casteo', n: 3889, author: 'olaw', title: 'fix(kiosk): the welcome screen wakes up on a tap', out: ['Posted', 'success'], when: '12m ago', lines: 74 },
  { repo: 'orbit-shop', n: 505, author: 'mira-k', title: 'feat(catalog): filter products by brand', out: ['Merged', 'merged'], when: '1h ago', lines: 1310, host: 'work-box' },
  { repo: 'casteo', n: 3880, author: 'tbrzoza', title: 'feat(rooms): drag a booking to another room', out: ['Closed', 'danger'], when: '3h ago', lines: 455 },
  { repo: 'casteo', n: 3876, author: 'kasia-p', title: 'fix(billing): VAT on a discounted line rounds once', out: ['Handed off', 'muted'], when: '5h ago', lines: 120 },
  { repo: 'orbit-shop', n: 499, author: 'olaw', title: 'chore(ci): cache the Playwright browsers between runs', out: ['Reviewed on GitHub', 'success'], when: '1d ago', lines: 31, host: 'work-box' },
  { repo: 'casteo', n: 3861, author: 'mira-k', title: 'feat(kiosk): the receipt shows the room on a map', out: ['Stale', 'warning'], when: '2d ago', lines: 602 },
  { repo: 'casteo', n: 3858, author: ME, title: 'docs(rooms): how a recurring booking is stored', out: ['Posted', 'success'], when: '2d ago', lines: 44 },
]

// History, newest first: settled runs and the ones that wait for a start.
const HISTORY = [DONE[0], START[0], DONE[1], START[1], START[2], DONE[2], DONE[3], DONE[4], DONE[5]]
const AT = { failed: 1, noclone: 3, manual: 4 }

const DISMISSED = [
  { repo: 'casteo', n: 3884, author: 'mira-k', title: "feat(kiosk): print the visitor badge with the host's name", out: ['Dismissed', 'muted'], when: '2d ago', lines: 389 },
  { repo: 'orbit-shop', n: 507, author: 'kasia-p', title: 'fix(cart): the mini cart counts a bundle as one item', out: ['Dismissed', 'muted'], when: '3d ago', lines: 97, host: 'work-box' },
  { repo: 'casteo', n: 3850, author: 'olaw', title: 'chore(i18n): add the Czech kiosk strings', out: ['Dismissed', 'muted'], when: '5d ago', lines: 1840, nodraft: true },
  { repo: 'casteo', n: 3842, author: 'tbrzoza', title: 'refactor(auth): one session store for the kiosk and the web app', out: ['Dismissed', 'muted'], when: '1w ago', lines: 760 },
]

// The PRs drawn in the right pane.
const PRS = {
  3871: {
    author: 'mira-k', repo: 'casteo', n: 3871, age: '2d', title: 'feat(kiosk): let a guest check in at the kiosk without a booking',
    branch: 'feat/kiosk-walk-in', add: 912, del: 288, files: 23, verdict: 'approve', pct: 91, reason: 'No blockers.', drafted: '2d ago',
    check: [['src/kiosk/checkin.ts:142', 'A walk-in guest gets no host; the badge prints "Host: undefined".'], ['src/kiosk/__tests__/checkin.spec.ts:60', 'Only the happy path is covered, not a full building.']],
    summary: [['The problem', 'A guest without a booking had to queue at the front desk, even when a room was free.'], ['The fix', 'The kiosk offers "Walk in": it books the next free room for 30 minutes and prints the badge.']],
  },
  3884: {
    author: 'mira-k', repo: 'casteo', n: 3884, age: '4d', title: "feat(kiosk): print the visitor badge with the host's name",
    branch: 'feat/badge-host', add: 301, del: 88, files: 9, verdict: 'approve', pct: 88, reason: 'One question for the author.', drafted: '4d ago',
    check: [['src/kiosk/badge.ts:31', "A host with a long name runs off the badge; the PR says it's cut at 24 characters."]],
    summary: [['The problem', 'A visitor badge showed only the visitor, so the front desk called around to find the host.'], ['The fix', "The badge prints the host's name and room under the visitor's name."]],
  },
  3889: {
    author: 'olaw', repo: 'casteo', n: 3889, age: '1d', title: 'fix(kiosk): the welcome screen wakes up on a tap',
    branch: 'fix/kiosk-wake', add: 52, del: 22, files: 3, verdict: 'approve', pct: 94, reason: 'No blockers.', drafted: '1d ago',
    check: [['src/kiosk/idle.ts:18', 'The idle timer restarts on every tap, as the PR text says.']],
    summary: [['The problem', 'The kiosk stayed dark after a tap until someone moved in front of the camera.'], ['The fix', 'A tap anywhere wakes the welcome screen.']],
  },
  3902: {
    author: ME, repo: 'casteo', n: 3902, age: '9h', title: 'feat(rooms): show which room is free next on the floor plan', own: true,
    branch: 'feat/rooms-next-free', add: 301, del: 117, files: 8, verdict: 'comment', pct: 64, reason: 'Two questions for the author.', drafted: '9h ago',
    check: [['src/rooms/floorPlan.tsx:77', 'A room booked back to back never shows as free, even for 5 minutes.']],
    summary: [['The problem', 'The floor plan showed only which rooms are taken now.'], ['The fix', 'Each room shows when it is free next; a room free within 15 minutes is outlined.']],
  },
  3898: {
    author: 'tbrzoza', repo: 'casteo', n: 3898, age: '20h', title: 'refactor(schedule): one query for the week view instead of seven',
    branch: 'refactor/week-query', add: 402, del: 238, files: 11, verdict: 'approve', pct: 90, reason: 'No blockers.', drafted: '20h ago',
    check: [['src/schedule/week.ts:54', 'The week starts on Sunday for a US account; the query assumes Monday.']],
    summary: [['The problem', 'The week view ran one query per day, seven per page load.'], ['The fix', 'One query fetches the week and groups the bookings by day.']],
  },
  512: {
    author: 'olaw', repo: 'orbit-shop', n: 512, age: '1d', title: 'fix(cart): a coupon removed at checkout gives the discount back',
    branch: 'fix/coupon-refund', add: 98, del: 48, files: 4, verdict: 'approve', pct: 92, reason: 'No blockers.', drafted: '1d ago',
    check: [['src/cart/coupon.ts:23', 'Removing the last coupon resets the shipping discount too.']],
    summary: [['The problem', 'A coupon removed at checkout kept its discount on the total.'], ['The fix', 'Removing a coupon recalculates the total from the lines.']],
  },
  3911: { author: 'mira-k', repo: 'casteo', n: 3911, age: '25m', title: 'feat(rooms): book a room for a recurring meeting' },
  524: { author: 'olaw', repo: 'orbit-shop', n: 524, age: '1h', title: 'fix(orders): an order paid twice is refunded once, not twice' },
  3913: { author: 'tbrzoza', repo: 'casteo', n: 3913, age: '2h', title: 'chore(db): drop the unused legacy booking tables' },
  3850: { author: 'olaw', repo: 'casteo', n: 3850, age: '6d', title: 'chore(i18n): add the Czech kiosk strings' },
  3914: { author: 'kasia-p', repo: 'casteo', n: 3914, age: '3m', title: 'feat(rooms): a room can be booked for half a day' },
  526: { author: 'mira-k', repo: 'orbit-shop', n: 526, age: '1m', title: 'fix(stock): a returned item goes back on the shelf count', host: 'work-box' },
}

const FAILED_REASON =
  'The agent stopped after 30 min without saving a draft. Last output: `npm test` exited with code 1 in packages/kiosk — 3 failing tests: guest-checkin.spec.ts › prints a badge, › rejects an expired booking, › falls back to the front desk. Rerunning starts a fresh agent at the same head (a91c3e7).'

// Tab sets. `mark` is the change against today's tabs (To decide, In progress, Other):
// History is Other renamed, without dismissed runs.
const TABS = {
  proposal: [
    { id: 'decide', label: 'To decide', n: 14 },
    { id: 'progress', label: 'In progress', n: 0, mark: 'removed' },
    { id: 'history', label: 'History', n: 353, mark: 'changed' },
    { id: 'dismissed', label: 'Dismissed', n: 12, mark: 'new' },
  ],
}
// In progress keeps today's tab while it has runs; only the empty "In progress 0" goes.
export const inboxTabs = (over = {}, drop = []) =>
  TABS.proposal
    .filter((t) => !drop.includes(t.id))
    .map((t) => (over[t.id] === undefined ? t : { ...t, n: over[t.id] }))
    .map((t) => (t.id === 'progress' && t.n > 0 ? { ...t, mark: undefined } : t))

// Fixtures and renderers shared with the phone mockups (mockups-b.mjs).
export const INBOX_FIXTURES = { ME, D, DECIDE, PICKED, MINE, PROGRESS, START, DONE, HISTORY, AT, DISMISSED, PRS }
export const inboxRenderers = (k) => build(k)

export function inboxTabsMockups(kit) {
  const M = build(kit)
  const P = build(kit.unmarked)

  const decideQueue = (o = {}) => M.queue({ tab: 'decide', tabs: inboxTabs(), rows: DECIDE, selected: 0, ...o })

  const A1 = {
    name: 'Inbox',
    states: [
      {
        id: 's1',
        caption: 'To decide with a review open; empty tabs are hidden',
        html: M.win(decideQueue(), P.review(PRS[3871])),
        notes: ['In progress is empty, so its tab is hidden; it comes back while a run drafts (s16).', 'History and Dismissed carry no count, so the three tabs fit the default 340 px queue; with In progress showing the row scrolls (s14, s17).', 'To decide sorts oldest first, as today.'],
      },
      {
        id: 's2',
        caption: 'The ⋯ menu: Poll now, select drafts to post, keyboard shortcuts, settings',
        html: M.win(decideQueue({ menu: 'more' }), P.review(PRS[3871])),
        notes: ['Select drafts to post enters Select mode on To decide (s11).', 'Keyboard shortcuts opens the sheet the "?" button opened; the ? key still opens it.', 'Settings opens Settings → Plugins → paseo-inbox.'],
      },
      {
        id: 's3',
        caption: 'The filter menu: everyone, to review, mine',
        html: M.win(decideQueue({ menu: 'filter' }), P.review(PRS[3871])),
      },
      {
        id: 's4',
        caption: 'The filter on Mine: the button says so',
        html: M.win(M.queue({ tab: 'decide', tabs: inboxTabs({ decide: 3, history: 59, dismissed: 2 }), rows: MINE, selected: 0, filter: 'Mine' }), P.review(PRS[3902])),
        notes: ['The counts follow the filter. The filter stays on until you change it.'],
      },
      {
        id: 's5',
        caption: 'The filter hides every row to decide',
        html: M.win(M.queue({ tab: 'decide', tabs: inboxTabs({ decide: 0, history: 59, dismissed: 2 }), rows: [], filter: 'Mine', empty: 'filter' }), P.none({ progress: 0 })),
      },
      {
        id: 's6',
        caption: 'Dismissed tab: a dismissed review with Restore',
        html: M.win(M.queue({ tab: 'dismissed', tabs: inboxTabs(), rows: DISMISSED, selected: 0 }), P.review(PRS[3884], { banner: 'dismissed', post: 'off' })),
        notes: ['Newest first. Restore puts the review back in To decide and keeps it open.'],
      },
      {
        id: 's7',
        caption: 'History tab: newest first, each row with how it ended or what it waits for',
        html: M.win(M.queue({ tab: 'history', tabs: inboxTabs(), rows: HISTORY, selected: 0 }), P.review(PRS[3889], { post: 'posted' })),
        notes: ['History holds what Other held minus dismissed runs: failed, no clone, waiting for Run now, posted, merged, closed, handed off, moved, reviewed on GitHub and stale. A failed run keeps its red pill.'],
      },
      {
        id: 's8',
        caption: 'A search: each tab counts its matches, the first tab with one opens',
        html: M.win(M.queue({ tab: 'decide', tabs: inboxTabs({ decide: 2, history: 3, dismissed: 1 }), rows: [D.r3871, D.r3905], selected: 0, search: 'kiosk', showEmptyTabs: false }), P.review(PRS[3871])),
        notes: ['A search covers every tab and every host and ignores the filter and the project category. Esc or × clears it.'],
      },
      {
        id: 's9',
        caption: 'A search that matches nothing',
        html: M.win(M.queue({ tab: 'decide', tabs: inboxTabs({ decide: 0 }, ['history', 'dismissed']), rows: [], search: 'kiosk break', empty: 'search' }), ''),
      },
      {
        id: 's10',
        caption: 'A pasted PR link with no run yet',
        html: M.win(M.queue({ tab: 'decide', tabs: inboxTabs({ decide: 0 }, ['history', 'dismissed']), rows: [], search: 'https://github.com/fullstackhouse/casteo/pull/3910', empty: 'link' }), ''),
        notes: ['Review (or Enter) queues the run, and the queue goes to it: In progress, or History when the repo has no clone.'],
      },
      {
        id: 's11',
        caption: 'Select mode: nine drafts picked for one post',
        html: M.win(M.queue({ tab: 'decide', tabs: inboxTabs(), rows: DECIDE, selected: 0, select: { picked: PICKED, count: 9 } }), P.review(PRS[3871])),
        notes: ['Entered from ⋯ → Select drafts to post: a checkbox on every draft. Two of the nine are below the fold. Esc or Cancel leaves Select mode.'],
      },
      {
        id: 's12',
        caption: 'Bulk post where one draft went stale',
        html: M.win(M.queue({ tab: 'decide', tabs: inboxTabs({ decide: 6 }), rows: [D.r3898, D.r3902, D.r3905, { repo: 'casteo', n: 3915, author: 'olaw', title: 'fix(rooms): a cancelled booking frees the room at once', age: '30m', v: 'comment', pct: 70, lines: 140 }], selected: 0, select: { picked: new Set([3898]), count: 1 }, banner: 'partial' }), P.review(PRS[3898], { banner: 'stale', post: 'off' })),
        notes: ['The stale one stays selected; opening it shows why Post waits.'],
      },
      {
        id: 's13',
        caption: 'A poll failed: a red banner over the rows',
        html: M.win(decideQueue({ banner: 'poll' }), P.review(PRS[3871])),
        notes: ['Poll now in the banner retries at once; the banner goes when a poll succeeds.'],
      },
      {
        id: 's14',
        caption: 'Nothing to decide while two reviews draft',
        html: M.win(M.queue({ tab: 'decide', tabs: inboxTabs({ decide: 0, progress: 2 }), rows: [] }), M.none({ progress: 2 })),
        notes: ['"2 in progress" opens the In progress tab. With In progress showing, the four tabs run over the default width, so the row scrolls with a fade.'],
      },
      {
        id: 's15',
        caption: 'No sources set up yet',
        html: M.win(M.queue({ tab: 'decide', tabs: inboxTabs({ decide: 0 }, ['history', 'dismissed']), rows: [], empty: 'setup' }), ''),
      },
      {
        id: 's16',
        caption: 'In progress shows while runs draft (a wider queue)',
        html: M.win(M.queue({ tab: 'progress', tabs: inboxTabs({ decide: 12, progress: 2 }), rows: PROGRESS, selected: 0, qw: 520 }), P.run(PRS[3914], { kind: 'drafting' }), { qw: 520 }),
      },
      {
        id: 's17',
        caption: 'In progress showing on the default width: the tab row scrolls sideways',
        html: M.win(M.queue({ tab: 'dismissed', tabs: inboxTabs({ decide: 12, progress: 2 }), rows: DISMISSED, selected: 0, scrollTabs: true }), P.review(PRS[3884], { banner: 'dismissed', post: 'off' })),
        notes: ['The selected tab scrolls into view; a fade marks the side with more tabs.'],
      },
    ],
  }

  const historyQueue = (selected) => P.queue({ tab: 'history', tabs: inboxTabs(), rows: HISTORY, selected })
  const A2 = {
    name: 'Run detail',
    states: [
      { id: 's1', caption: 'A failed run: the whole reason, Rerun and Dismiss', html: M.win(historyQueue(AT.failed), M.run(PRS[3911], { kind: 'failed' })) },
      { id: 's2', caption: 'Waiting for a clone that is not on this machine', html: M.win(historyQueue(AT.noclone), M.run(PRS[524], { kind: 'noclone' })) },
      { id: 's3', caption: 'Waiting for a clone, and one was found on disk', html: M.win(historyQueue(AT.noclone), M.run(PRS[524], { kind: 'clone' })) },
      { id: 's4', caption: 'Waiting for Run now', html: M.win(historyQueue(AT.manual), M.run(PRS[3913], { kind: 'manual' })), notes: ['Run now moves the run to In progress and keeps it selected.'] },
      { id: 's5', caption: 'Dismissed while drafting: no draft to restore', html: M.win(P.queue({ tab: 'dismissed', tabs: inboxTabs(), rows: DISMISSED, selected: 2 }), M.run(PRS[3850], { kind: 'dismissed' })) },
      {
        id: 's6',
        caption: 'A run from another host: its host in the header',
        html: M.win(P.queue({ tab: 'progress', tabs: inboxTabs({ decide: 12, progress: 2 }), rows: PROGRESS, selected: 1, qw: 520 }), M.run(PRS[526], { kind: 'queued', host: 'work-box' }), { qw: 520 }),
        notes: ['Every action here runs on work-box.'],
      },
      { id: 's7', caption: 'Rerun could not start', html: M.win(historyQueue(AT.failed), M.run(PRS[3911], { kind: 'failed', startError: true })), notes: ['The run stays in History; the message clears on the next try.'] },
    ],
  }

  const A3 = {
    name: 'List',
    states: [
      {
        id: 's1',
        caption: "Today's List: search, Poll now, the filter and row actions move to the queue and run pane",
        html: P.list({}),
        notes: ['Search and paste-to-review → the queue’s search field; Poll now → the ⋯ menu; All / To review / Mine → the filter button; Run now, Rerun, Dismiss, Use it → the run pane (A2).'],
      },
      {
        id: 's2',
        caption: "Today's List with drafts picked: bulk Post moves to Select in To decide",
        html: P.list({ picked: true }),
        notes: ['"Show done, stale and skipped" becomes the History and Dismissed tabs. A remembered "list" choice opens the split view.'],
      },
    ],
  }

  return { A1, A2, A3 }
}

// ── renderers, bound to a kit (marked or unmarked) ────────────────────────
function build(k) {
  const { ic, esc, change } = k
  const mk = (kind) => (kind ? change(kind) : '')

  const hue = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7)
  const avatar = (login, size = 20) => `<span class="ib-av ib-av-${size}" style="--h:${hue(login)}">${esc(login[0].toUpperCase())}</span>`
  const pill = (kind, text) => `<span class="ib-pill ib-pill-${kind}">${esc(text)}</span>`
  const verdictPill = (v, pct) => pill(VERDICT[v][1], `${VERDICT[v][0]} ${pct}%`)
  const outPill = ([label, tone]) => `<span class="it-pill it-pill-${tone}">${esc(label)}</span>`
  const host = (name, attr = '') => `<span class="it-host"${attr}>${esc(name)}</span>`
  const stack = (logins) => (logins?.length ? `<span class="it-stack">${logins.map((l) => avatar(l, 18)).join('')}</span>` : '')
  const hit = (text, q) => {
    const t = esc(text)
    if (!q) return t
    const i = text.toLowerCase().indexOf(q.toLowerCase())
    return i < 0 ? t : `${esc(text.slice(0, i))}<mark class="it-hit">${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`
  }
  const checkbox = (on) => `<span class="it-check${on ? ' is-on' : ''}">${on ? ic('check') : ''}</span>`

  // ── the window: titlebar, queue, right pane ───────────────────────────
  const win = (queue, pane, o = {}) => {
    // The queue's default width is 340 (shared/deck.ts DEFAULT_QUEUE_WIDTH).
    const cols = ` style="grid-template-columns:${o.qw ?? 340}px minmax(0,1fr)"`
    return `<div class="frame ka-frame ib-frame"><div class="ka-screen ib-win"><div class="ib-title">Inbox</div><div class="ib-body"${cols}>${queue}<section class="ib-pane">${pane}</section></div></div></div>`
  }

  // ── queue column ──────────────────────────────────────────────────────
  function row(r, i, o) {
    const sel = i === o.selected
    const mine = r.author === ME
    const pickable = o.select && r.v
    const meta = r.out
      ? `${outPill(r.out)}<span class="ib-muted">${esc(r.when)}</span>`
      : r.state
        ? `<span class="it-pill it-pill-${r.state[1]}">${r.state[0] === 'drafting' ? ic('loader') : ''}${esc(r.state[0])}</span>`
        : verdictPill(r.v, r.pct)
    return `<div class="ib-row it-row${sel ? ' is-sel' : ''}${pickable ? ' it-row-pick' : ''}">
      ${pickable ? checkbox(o.select.picked.has(r.n)) : ''}
      <div class="it-row-body">
        <div class="ib-row-top">${avatar(r.author)}<span class="ib-repo it-repo">${esc(r.repo)} #${r.n}${mine ? ' · you' : ''}</span>${r.host ? host(r.host) : ''}${r.out ? '' : `<span class="ib-age">${esc(r.age)}</span>`}</div>
        <div class="ib-row-title">${hit(r.title, o.q)}</div>
        <div class="ib-row-meta">${meta}<span class="ib-size">${r.lines} lines</span>${stack(r.rev)}</div>
        ${o.rowExtra ? o.rowExtra(r, i) : ''}
      </div>
    </div>`
  }

  function tabRow(o) {
    const shown = o.tabs.filter((t) => t.mark === 'removed' || t.n > 0 || t.id === 'decide' || t.id === o.tab)
    // Rough text width (13px semibold): does the row overflow the queue and scroll?
    // History and Dismissed carry no count, except as match counts during a search.
    const counted = (t) => Boolean(o.search) || !['history', 'dismissed'].includes(t.id)
    const text = (t) => (counted(t) ? `${t.label} ${t.n}` : t.label)
    const live = shown.filter((t) => t.mark !== 'removed')
    const over = live.reduce((w, t) => w + text(t).length * 7.9, 0) + 14 * (live.length - 1) + 20 > (o.qw ?? 340)
    const cls = o.scrollTabs ? ' is-scrolled' : over ? ' is-over' : ''
    return `<div class="it-qtabs${cls}"><div class="it-qtabs-in">${shown
      .map((t) => `<span class="ib-qtab it-qtab${o.tab === t.id ? ' is-on' : ''}"${mk(t.mark)}>${esc(t.label)}${counted(t) ? ` <i>${t.n}</i>` : ''}</span>`)
      .join('')}</div></div>`
  }

  function banner(kind) {
    if (kind === 'poll')
      return `<div class="it-banner it-banner-danger"${change('new')}>${ic('alert-circle')}<span>Couldn't search fullstackhouse/casteo: rate limited. Retrying in 5 min.</span><span class="ib-btn ib-btn-sm">Poll now</span></div>`
    if (kind === 'partial')
      return `<div class="it-banner it-banner-warn"${change('new')}>${ic('warn')}<span>Posted 8 of 9. casteo #3898 has new commits: open it to post.</span><span class="ib-btn ib-btn-sm ib-btn-ghost it-x">${ic('x')}</span></div>`
    return ''
  }

  function empty(kind, o) {
    if (kind === 'filter')
      return `<div class="it-empty"${change('new')}><span>Nothing to decide for Mine.</span><span class="it-link">Show everyone</span></div>`
    if (kind === 'search') return `<div class="it-empty"${change('new')}><span>No run matches “${esc(o.search)}”.</span></div>`
    if (kind === 'link')
      return `<div class="it-empty"${change('new')}><span>No review of casteo #3910 yet.</span><span class="ib-btn ib-btn-sm ib-btn-primary">Review</span></div>`
    if (kind === 'setup')
      return `<div class="it-empty"${change('new')}><span>Inbox has nothing to watch yet. Add a GitHub search in Settings.</span><span class="ib-btn ib-btn-sm ib-btn-primary">${ic('settings')}Open settings</span></div>`
    return `<div class="ib-q-empty">${o.tab === 'decide' ? 'Nothing to decide' : 'Nothing here'}</div>`
  }

  function menu(kind) {
    if (kind === 'more')
      return `<div class="it-menu it-menu-more"${change('new')}>
        <div class="ib-mi">${ic('refresh')}<span>Poll now</span><span class="it-mi-note">Polled 3m ago</span></div>
        <div class="ib-mi"${change('new')}>${ic('check-circle')}<span>Select drafts to post</span></div>
        <div class="ib-mi">${ic('keyboard')}<span>Keyboard shortcuts</span><kbd>?</kbd></div>
        <div class="ib-mi">${ic('settings')}<span>Settings</span></div>
      </div>`
    if (kind === 'filter')
      return `<div class="it-menu it-menu-filter"${change('new')}>
        ${[['Everyone', 14, true], ['To review', 11], ['Mine', 3]].map(([label, n, on]) => `<div class="ib-mi${on ? ' is-on' : ''}"><span>${label}</span><span class="it-mi-note">${n}</span>${on ? ic('check') : '<span class="it-mi-gap"></span>'}</div>`).join('')}
      </div>`
    return ''
  }

  function queue(o) {
    const q = o.search && !o.search.startsWith('http') ? o.search : ''
    const filterOn = Boolean(o.filter)
    const head = `<div class="it-q-head">
      <h2>Inbox</h2><span class="ib-right"></span>
      <span class="ib-btn ib-btn-sm ib-btn-icon-sm"${change('removed')} title="Keyboard shortcuts (?)">${ic('help')}</span>
      <span class="ib-btn ib-btn-sm"${change('removed')}>${ic('list')}List</span>
      <span class="ib-btn ib-btn-sm it-filter${filterOn ? ' is-filter-on' : ''}${o.menu === 'filter' ? ' is-active' : ''}${filterOn ? '' : ' ib-btn-icon-sm'}"${change('new')} title="Show: everyone, to review, mine">${ic('filter')}${filterOn ? esc(o.filter) : ''}</span>
      <span class="ib-btn ib-btn-sm ib-btn-icon-sm${o.menu === 'more' ? ' is-active' : ''}"${change('new')} title="More">${ic('more')}</span>
    </div>`
    const search = `<div class="it-search${o.search ? ' has-text' : ''}"${change('new')}>${ic('search')}${o.search ? `<span class="it-search-text">${esc(o.search)}</span><span class="it-search-x">${ic('x')}</span>` : '<span class="it-search-ph">Search, or paste a PR link to review it</span>'}</div>`
    const foot = o.select
      ? `<div class="it-qfoot"${change('new')}>
          <div class="it-qfoot-top"><span class="it-check is-on is-part"></span><span>${o.select.count} of 12 drafts selected</span><span class="ib-right"></span><span class="it-link">Select all</span></div>
          <div class="it-qfoot-row"><span class="ib-btn">Cancel</span><span class="ib-btn ib-btn-primary">Post ${o.select.count} review${o.select.count === 1 ? '' : 's'}</span></div>
        </div>`
      : ''
    const rows = o.rows.length ? o.rows.map((r, i) => row(r, i, { ...o, q })).join('') : empty(o.empty, o)
    return `<aside class="ib-queue it-queue">
      ${head}${search}${tabRow(o)}${banner(o.banner)}
      <div class="ib-rows">${rows}</div>
      ${foot}${menu(o.menu)}
    </aside>`
  }

  // ── review pane, compact (unchanged by this spec) ─────────────────────
  function review(pr, o = {}) {
    const [word, kind] = pr.own ? ['comment', 'comment'] : [VERDICT[pr.verdict][2], VERDICT[pr.verdict][1]]
    const ban =
      o.banner === 'dismissed'
        ? `<div class="ib-banner"><span class="ib-banner-text">You dismissed this review (2d ago). Restore it to edit and post it.</span><span class="ib-btn ib-btn-sm ib-btn-on">${ic('undo')}Restore</span></div>`
        : o.banner === 'stale'
          ? `<div class="ib-banner ib-banner-warn"><span class="ib-banner-text">${ic('warn')}The PR has new commits since this was drafted. Post waits.</span><span class="ib-btn ib-btn-sm">Re-draft</span></div>`
          : ''
    const off = o.post === 'off'
    const postBtn =
      o.post === 'posted'
        ? `<span class="ib-btn ib-btn-posted">${ic('check')}Posted ${esc(word)} ${ic('external-link')}</span>`
        : `<span class="ib-split ib-split-${kind}${off ? ' is-off' : ''}"><span class="ib-post">Post ${esc(word)}</span><span class="ib-caret">${ic('chevron-down')}</span></span>`
    return `<header class="ib-head"><div class="ib-head-in">
        <div class="ib-head-top">${avatar(pr.author, 24)}<b>${esc(pr.author)}</b>${pr.own ? '<span class="ib-flag ib-flag-you">you</span>' : ''}<span class="ib-muted">· ${esc(pr.repo)} #${pr.n} · ${esc(pr.age)}</span>
          <span class="ib-head-actions"><span class="ib-btn ib-btn-icon" title="Open on GitHub">${ic('external-link')}</span><span class="ib-btn ib-btn-icon" title="Reviewer chat">${ic('message')}</span></span></div>
        <h1>${esc(pr.title)}</h1>
        <div class="ib-meta"><span>${esc(pr.branch)} → main</span><span><span class="ib-add">+${pr.add}</span> <span class="ib-del">−${pr.del}</span></span><span>${pr.files} files</span><span class="ib-ok">checks passing</span></div>
        ${ban}
      </div></header>
      <div class="ib-tabwrap"><div class="ib-tabwrap-in"><div class="ib-tabs">${['Summary', 'Code tour <i>4</i>', `Files <i>${pr.files}</i>`, 'Comments <i>2</i>', 'GitHub'].map((t, i) => `<span class="ib-tab${i === 0 ? ' is-on' : ''}">${t}</span>`).join('')}</div></div></div>
      <div class="ib-scroll"><div class="ib-content">
        <div class="ib-brief"><div class="ib-brief-top">${verdictPill(pr.own ? 'comment' : pr.verdict, pr.pct)}<span>${esc(pr.reason)}</span><span class="ib-muted ib-right"></span><span class="ib-muted">drafted ${esc(pr.drafted)}</span></div>
          <h5>What to check</h5><ul>${pr.check.map(([where, text]) => `<li><code>${esc(where)}</code> ${esc(text)}</li>`).join('')}</ul></div>
        <div class="ib-md">${pr.summary.map(([h, p]) => `<h3>${esc(h)}</h3><p>${esc(p)}</p>`).join('')}</div>
      </div></div>
      <footer class="ib-foot"><div class="ib-foot-in"><div class="ib-foot-row">
        <span class="ib-btn ib-btn-ghost${off ? ' is-off' : ''}">Ask the reviewer</span><span class="ib-count">2 comments · <u>Preview</u></span><span class="ib-right"></span>
        ${o.post === 'posted' ? '' : `<span class="ib-btn ib-btn-icon${off ? ' is-off' : ''}">${ic('more')}</span><span class="ib-btn${off ? ' is-off' : ''}">Later</span>`}${postBtn}
      </div></div></footer>`
  }

  // ── run detail: the pane for a run without a review ───────────────────
  function run(pr, o = {}) {
    const kinds = {
      failed: { pill: ['Agent failed', 'danger'], text: FAILED_REASON, full: true, actions: [['Rerun', 'primary', 'new', 'play'], ['Dismiss', '', 'new'], ['Open chat', '', null, 'message']] },
      noclone: { pill: ['No local checkout', 'warning'], text: 'No clone of fullstackhouse/orbit-shop on studio. Add one under Settings → Inbox → Repos on this machine.', actions: [['Open settings', 'primary', 'new', 'settings'], ['Dismiss', '', 'new']] },
      clone: { pill: ['No local checkout', 'warning'], text: 'Found a clone at ~/src/orbit-shop.', actions: [['Use clone', 'primary', 'new', 'folder'], ['Dismiss', '', 'new']] },
      manual: { pill: ['Waiting for Run now', 'muted'], text: 'The rule “Large PRs (over 3000 lines)” waits for you to start it.', actions: [['Run now', 'primary', 'new', 'play'], ['Dismiss', '', 'new']] },
      dismissed: { pill: ['Dismissed', 'muted'], text: 'Dismissed 2d ago. No draft was saved.', actions: [['Rerun', 'primary', 'new', 'play']] },
      drafting: { pill: ['drafting', 'running'], text: 'The reviewer is reading the diff. The review opens here when the draft is saved.', actions: [['Open chat', '', null, 'message']] },
      queued: { pill: ['queued', 'muted'], text: 'Waiting for a free agent slot on work-box (2 of 2 busy).', actions: [['Dismiss', '', 'new']] },
    }
    const s = kinds[o.kind]
    const btn = ([label, style, mark, icon]) => `<span class="ib-btn${style === 'primary' ? ' ib-btn-primary' : ''}"${mk(mark)}>${icon ? ic(icon) : ''}${esc(label)}</span>`
    return `<div class="it-run${o.phone ? ' it-run-ph' : ''}">
      <div class="ib-head-top it-run-author">${avatar(pr.author, 24)}<b>${esc(pr.author)}</b><span class="ib-muted">· ${esc(pr.repo)} #${pr.n} · ${esc(pr.age)}</span>${o.host ? host(o.host, change('new')) : ''}</div>
      <h1>${esc(pr.title)}</h1>
      <div class="it-run-status">${s.pill[1] === 'running' ? `<span class="it-pill it-pill-running">${ic('loader')}${esc(s.pill[0])}</span>` : outPill(s.pill)}</div>
      <p class="it-run-reason${s.full ? ' is-danger' : ''}"${s.full ? change('changed') : ''}>${esc(s.text)}</p>
      <div class="it-run-actions">${s.actions.map(btn).join('')}<span class="ib-btn">Open on GitHub ${ic('external-link')}</span></div>
      ${o.startError ? `<p class="it-run-error"${change('new')}>Couldn't start: claude is not available on studio (command not found). Install it or pick another provider in Settings → Inbox.</p>` : ''}
    </div>`
  }

  const none = (o) => `<div class="ib-none"><span class="ib-none-icon">${ic('check')}</span><b>Nothing to decide</b>${o.progress ? `<span class="it-link">${o.progress} in progress</span>` : ''}<span class="ib-btn"${change('removed')}>Open list</span></div>`

  // ── today's List (A3), drawn without marks ────────────────────────────
  function list(o) {
    const chip = (label, on = false, small = true) => `<span class="it-lchip${on ? ' is-on' : ''}${small ? ' is-sm' : ''}">${esc(label)}</span>`
    const card = (r, extra = {}) => {
      const picked = o.picked && extra.pick && PICKED.has(r.n)
      return `<div class="it-lcard">
        <div class="it-lcard-top">${extra.pick ? checkbox(picked) : ''}<div class="it-lcard-main">
          <div class="it-lcard-line">${avatar(r.author)}<code class="ib-muted">${esc(r.repo)}#${r.n}${r.author === ME ? '' : `  ·  ${esc(r.author)}`}</code>${r.author === ME ? '<span class="it-you">you</span>' : ''}<span class="ib-right"></span><code><span class="ib-add">+${Math.round(r.lines * 0.7)}</span> <span class="ib-del">−${Math.round(r.lines * 0.3)}</span></code>${r.host ? host(r.host) : host('studio')}<span class="ib-muted">${esc(r.age)}</span></div>
          <div class="it-lcard-title">${esc(r.title)}</div>
          ${extra.failure ? '' : `<div class="it-lcard-meta">${extra.meta ?? verdictPill(r.v, r.pct)}<span class="ib-muted">${esc(extra.detail ?? 'No blockers.')}</span></div>`}
        </div></div>
        ${extra.failure ? `<div class="it-lfail">${outPill(['Agent failed', 'danger'])}<div><p class="it-clamp2">${esc(FAILED_REASON)}</p><span class="it-more">Show more</span></div></div>` : ''}
        ${extra.actions ? `<div class="it-lactions">${extra.actions.map(([l, on]) => chip(l, on)).join('')}</div>` : ''}
      </div>`
    }
    const section = (title, n, body, right = '') => `<div class="it-lsec"><div class="it-lsec-h"><span>${esc(title.toUpperCase())}  ${n}</span><span class="ib-right"></span>${right}</div>${body}</div>`
    const decideRight = o.picked ? `${chip('Select none')}${chip('Post 9 reviews', true)}` : chip('Select all 12 drafts')
    return `<div class="frame ka-frame ib-frame"><div class="ka-screen ib-win"><div class="ib-title">Inbox</div><div class="it-list"><div class="it-list-in">
      <div class="it-ltop">${chip('Split view', false, false)}<span class="ib-muted ib-right">Polled 3m ago</span>${chip('All projects ▾', false, false)}${chip('Poll now', false, false)}</div>
      <div class="it-lsearch"><span class="it-lsearch-in">Search, or paste a PR link to review it</span>${chip('Review', false, false)}</div>
      <div class="it-chips">${chip('All 14', true)}${chip('To review 11')}${chip('Mine 3')}</div>
      ${section('Needs a decision', 14, (o.picked ? [D.r3871, D.r512, D.r3898, D.r3902] : [D.r3871, D.r3902]).map((r) => card(r, { pick: true, detail: r.author === ME ? 'Two questions for the author.' : 'No blockers.', actions: [['Rerun'], ['Dismiss']] })).join(''), decideRight)}
      ${section('Running', 1, card(PROGRESS[0], { meta: '<span class="it-spin">' + ic('loader') + '</span>', detail: 'Drafting for 3 min', actions: [['Open chat', true]] }))}
      ${section('Failed', 1, card(START[0], { failure: true, actions: [['Open chat', true], ['Rerun'], ['Dismiss']] }))}
      ${section('No local checkout', 1, card(START[1], { meta: '', detail: 'Found a clone at ~/src/orbit-shop', actions: [['Use it', true], ['Dismiss']] }))}
      ${section('Waiting for Run now', 1, card(START[2], { meta: '', detail: 'Large PRs (over 3000 lines)', actions: [['Run now'], ['Dismiss']] }))}
      <div>${chip('Show done, stale and skipped (353)', false, false)}</div>
    </div></div></div></div>`
  }

  return { win, queue, review, run, none, list, row, tabRow, banner, empty, checkbox, outPill, host, avatar }
}
