// Inbox review UI — mockups for area I (the desktop split view).
//
// Fixtures are fictional. The shell mirrors the real Paseo window: a thin titlebar, the queue column
// (client/InboxSplit.tsx), the review pane (client/ReviewScreen.tsx header, tabs, ReviewBrief's
// BriefBand, footer). The `.ib-` block at the end of screens.css styles it with Paseo's dark tokens
// (tokens.css, from packages/app/src/styles/theme.ts).
//
// Two renderer sets share the code: `M` draws with change marks (kit), `P` without (kit.unmarked:
// removed parts hidden). A view's main state uses M for the part that changed; the pane drawn next
// to a changed queue uses P so one frame does not carry two views' marks.

export const INBOX_ICONS = {
  'external-link': '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  list: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  skip: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
}

// ── fixtures (fictional) ─────────────────────────────────────────────────
const VERDICT = { approve: ['approve', 'approve'], comment: ['comment', 'comment'], changes: ['request changes', 'changes'] }

const ROWS = {
  r412: { repo: 'ledger', owner: 'northwind', n: 412, author: 'mira-k', title: 'feat(invoices): carry the currency on every credit note line', v: 'approve', pct: 80, size: '313 lines', age: '8h' },
  r409: { repo: 'ledger', owner: 'northwind', n: 409, author: 'tbrandt', title: 'fix(payments): retry a declined charge once before failing the run (#398)', v: 'comment', pct: 62, size: '146 lines', age: '8h' },
  r233: { repo: 'portal', owner: 'northwind', n: 233, author: 'dependabot[bot]', title: 'chore(deps): bump zod from 3.23.8 to 3.24.1', v: 'approve', pct: 91, size: '6 lines', age: '7h' },
  r405: { repo: 'ledger', owner: 'northwind', n: 405, author: 's-okafor', title: 'feat(reports)!: drop the legacy export endpoint and its CSV writer', v: 'changes', pct: 74, size: '2178 lines', age: '7h' },
  r231: { repo: 'portal', owner: 'northwind', n: 231, author: 'lena-v', title: "fix(auth): a signed-out tab keeps the last user's menu until reload", v: 'approve', pct: 85, size: '656 lines', age: '3h' },
  r58: { repo: 'tools', owner: 'northwind', n: 58, author: 'mira-k', title: 'feat(cli): list the run an agent works on now first', v: 'comment', pct: 55, size: '217 lines', age: '2h' },
  r417: { repo: 'ledger', owner: 'northwind', n: 417, author: 'ola-n', title: 'feat(reports): schedule a monthly statement per customer', v: 'comment', pct: 70, size: '897 lines', age: '2h' },
  r236: { repo: 'portal', owner: 'northwind', n: 236, author: 'tbrandt', title: 'fix(forms): a pasted phone number keeps its country code', v: 'approve', pct: 88, size: '1659 lines', age: '1h' },
  r421: { repo: 'ledger', owner: 'northwind', n: 421, author: 'lena-v', title: 'refactor(db): move the audit trail writer behind one service', v: 'approve', pct: 77, size: '3050 lines', age: '43m' },
  r239: { repo: 'portal', owner: 'northwind', n: 239, author: 's-okafor', title: 'fix(ui): every dropdown stops at the room it has', v: 'approve', pct: 83, size: '158 lines', age: '12m' },
}

const PROGRESS = [
  { repo: 'ledger', owner: 'northwind', n: 424, author: 'tbrandt', title: 'fix(payments): a refund over the captured amount fails before the call', state: 'drafting', size: '84 lines', age: '2m' },
  { repo: 'portal', owner: 'northwind', n: 240, author: 'dependabot[bot]', title: 'chore(deps): bump vite from 5.4.2 to 5.4.8', state: 'queued', size: '12 lines', age: '1m' },
  { repo: 'tools', owner: 'northwind', n: 61, author: 'mira-k', title: 'feat(cli): print the run id on exit', state: 'queued', size: '31 lines', age: '1m' },
]
const OTHER = [
  { repo: 'ledger', owner: 'northwind', n: 398, author: 'tbrandt', title: 'fix(payments): a declined card says why', state: 'posted', size: '203 lines', age: '1d' },
  { repo: 'portal', owner: 'northwind', n: 221, author: 'lena-v', title: 'chore(generated): refresh the API client', state: 'skipped', size: '4210 lines', age: '1d' },
  { repo: 'ledger', owner: 'northwind', n: 390, author: 'mira-k', title: 'docs(ledger): explain the rounding rule', state: 'posted', size: '18 lines', age: '2d' },
]

// The PRs shown in the review pane.
const PRS = {
  412: {
    author: 'mira-k', repo: 'ledger', n: 412, age: '8h', title: 'feat(invoices): carry the currency on every credit note line',
    branch: 'feat/credit-note-currency', base: 'main', sha: '2207acf', add: 277, del: 36, files: 20, checks: 'passing',
    previews: ['pr-412.ledger.dev'], verdict: 'approve', pct: 80, reason: 'No blockers.', drafted: '8h ago',
    check: [
      ['src/invoices/creditNote.ts:88', 'A line with no currency falls back to the invoice currency; the PR text says it never falls back.'],
      ['src/invoices/__tests__/creditNote.test.ts:41', 'The mixed-currency case is not covered, only EUR to EUR.'],
    ],
    summary: [
      ['The problem', ['A credit note took one currency from its invoice. An invoice paid in two currencies produced a credit note whose lines were all converted to the first one, and the totals drifted by a few cents.']],
      ['The fix', [
        '<b>Credit note lines:</b> each line now keeps the currency it was billed in. The totals are summed per currency and shown as one row each.',
        '<b>Rounding:</b> a line rounds once, in its own currency, before it is added to a total.',
        '<b>Old notes:</b> a note written before this change reads its lines in the invoice currency, as it did.',
      ]],
      ['The impact', ['Credit notes on mixed-currency invoices: correct totals. Single-currency invoices: no change in the numbers.']],
      ['Testing', ['Unit tests cover the per-line currency, the per-currency totals and the old-note read. One integration spec was updated for the new totals table.']],
    ],
  },
  409: {
    author: 'tbrandt', repo: 'ledger', n: 409, age: '8h', title: 'fix(payments): retry a declined charge once before failing the run (#398)',
    branch: 'fix/retry-declined', base: 'main', sha: '9be41c0', add: 96, del: 12, files: 7, checks: 'passing',
    previews: [], verdict: 'comment', pct: 62, reason: 'Two questions for the author.', drafted: '8h ago',
    check: [['src/payments/charge.ts:131', 'The retry reuses the idempotency key; a second decline would be swallowed.']],
    summary: [
      ['The problem', ['A card declined for a temporary reason failed the whole run on the first try.']],
      ['The fix', ['<b>Retry:</b> a decline with a soft code is retried once after 2 seconds.', '<b>Run state:</b> the run fails only after the retry declines as well.']],
      ['The impact', ['Payment runs: fewer false failures. Hard declines behave as before.']],
    ],
  },
  417: {
    author: 'ola-n', repo: 'ledger', n: 417, age: '2h', title: 'feat(reports): schedule a monthly statement per customer', own: true,
    branch: 'feat/monthly-statement', base: 'main', sha: '4d7a1e2', add: 640, del: 57, files: 14, checks: 'pending',
    previews: [], verdict: 'comment', pct: 70, reason: 'Nothing blocks the merge.', drafted: '2h ago',
    check: [['src/reports/schedule.ts:57', 'The schedule uses the server time zone, not the customer’s.']],
    summary: [
      ['The problem', ['Statements were sent by hand on the first of the month.']],
      ['The fix', ['<b>Schedule:</b> a job per customer sends the statement on the first working day.', '<b>Opt out:</b> a customer can turn the statement off on their profile.']],
      ['The impact', ['Finance stops sending statements by hand.']],
    ],
  },
}

export function inboxStates(kit) {
  const M = build(kit)
  const P = build(kit.unmarked)

  // ── the shell: titlebar + queue + pane ────────────────────────────────
  const win = (queue, pane, overlay = '') =>
    `<div class="frame ib-frame"><div class="ka-screen ib-win"><div class="ib-title">Inbox</div><div class="ib-body">${queue}<section class="ib-pane">${pane}</section></div>${overlay}</div></div>`

  const decide = (rows, opts = {}) => M.queue({ tab: 'decide', rows, counts: [10, 3, 124], ...opts })

  const states = {
    // ── I1 Queue ─────────────────────────────────────────────────────────
    I1: [
      {
        id: 's1',
        caption: 'To decide, first row selected',
        html: win(decide([ROWS.r412, ROWS.r409, ROWS.r233, ROWS.r405, ROWS.r231, ROWS.r58, ROWS.r236, ROWS.r421, ROWS.r239], { selected: 0 }), P.review(PRS[412])),
        notes: ['Marks sit on the first two rows; the rest follow the same row.'],
      },
      {
        id: 's2',
        caption: 'In progress tab, a drafting run selected',
        html: win(M.queue({ tab: 'progress', rows: PROGRESS, selected: 0, counts: [10, 3, 124], marks: 0 }), P.run(PROGRESS[0])),
        notes: ['Selecting a row without a review opens its run detail (I3).'],
      },
      {
        id: 's3',
        caption: 'A put-off row and your own PR',
        html: win(decide([ROWS.r412, ROWS.r409, { ...ROWS.r233, later: true }, ROWS.r405, ROWS.r231, { ...ROWS.r417, you: true }, ROWS.r236, ROWS.r421, ROWS.r239], { selected: 0 }), P.review(PRS[412])),
      },
      {
        id: 's4',
        caption: 'The "?" sheet open',
        html: win(decide([ROWS.r412, ROWS.r409, ROWS.r233, ROWS.r405, ROWS.r231, ROWS.r58, ROWS.r236, ROWS.r421, ROWS.r239], { selected: 0, marks: 0, sheetOpen: true }), P.review(PRS[412]), M.sheet()),
        notes: ['Opens from the "?" button beside List or the ? key; Esc closes it.'],
      },
      {
        id: 's5',
        caption: 'An avatar that failed to load',
        html: win(decide([ROWS.r412, { ...ROWS.r409, failed: true }, ROWS.r233, ROWS.r405, ROWS.r231, ROWS.r58, ROWS.r236, ROWS.r421, ROWS.r239], { selected: 1 }), P.review(PRS[409], { failed: true })),
        notes: ['The failed avatar is a flat muted circle with the login’s first letter; a loaded one is a photo (drawn as a gradient). The header avatar falls back the same way.'],
      },
      {
        id: 's6',
        caption: 'An empty tab',
        html: win(M.queue({ tab: 'progress', rows: [], counts: [10, 0, 124], marks: 0 }), ''),
        notes: ['Nothing is selected, so the review pane stays empty.'],
      },
    ],

    // ── I2 Review ────────────────────────────────────────────────────────
    I2: [
      { id: 's1', caption: 'Summary (main)', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), M.review(PRS[412], { tab: 'summary', tip: true })) },
      { id: 's2', caption: 'Files', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), P.review(PRS[412], { tab: 'files' })) },
      { id: 's3', caption: 'The verdict menu open', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), M.review(PRS[412], { tab: 'summary', menu: 'verdict' })) },
      { id: 's4', caption: 'The ⋯ menu open', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), M.review(PRS[412], { tab: 'summary', menu: 'more' })) },
      { id: 's5', caption: 'GitHub tab with comments from others', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), P.review(PRS[412], { tab: 'github' })) },
      { id: 's6', caption: 'Comments tab', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), P.review(PRS[412], { tab: 'comments' })) },
      { id: 's7', caption: 'Preview dialog', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), P.review(PRS[412], { tab: 'summary' }), P.preview(PRS[412])) },
      { id: 's8', caption: 'New commits since the draft', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), P.review(PRS[412], { tab: 'summary', banner: 'stale', post: 'disabled' })) },
      { id: 's9', caption: 'Your own PR', html: win(P.queue({ tab: 'decide', rows: [ROWS.r412, ROWS.r409, { ...ROWS.r417, you: true }, ROWS.r405, ROWS.r231, ROWS.r58, ROWS.r236, ROWS.r421, ROWS.r239], selected: 2, counts: [10, 3, 124] }), P.review(PRS[417], { tab: 'summary', menu: 'own', own: true })) },
      { id: 's10', caption: 'Re-drafting at the new head', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), P.review(PRS[412], { tab: 'summary', banner: 'drafting', post: 'disabled' })) },
      { id: 's11', caption: 'Posted', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), P.review(PRS[412], { tab: 'summary', post: 'posted' })) },
      { id: 's12', caption: 'Dismissed', html: win(P.queue({ tab: 'decide', rows: queueRows(), selected: 0, counts: [10, 3, 124] }), P.review(PRS[412], { tab: 'summary', banner: 'dismissed', post: 'dismissed' })) },
    ],

    // ── I3 Run detail ────────────────────────────────────────────────────
    I3: [
      { id: 's1', caption: 'Drafting', html: win(P.queue({ tab: 'progress', rows: PROGRESS, selected: 0, counts: [10, 3, 124] }), M.run(PROGRESS[0])) },
      { id: 's2', caption: 'Skipped, with a reason', html: win(P.queue({ tab: 'other', rows: OTHER, selected: 1, counts: [10, 3, 124] }), M.run(OTHER[1], { reason: 'The PR only changes generated files, so no review was drafted.' })) },
    ],

    // ── I4 Nothing to decide ─────────────────────────────────────────────
    I4: [
      { id: 's1', caption: 'Nothing to decide, three in progress', html: win(P.queue({ tab: 'decide', rows: [], counts: [0, 3, 124] }), P.empty()) },
    ],
  }
  return states

  function queueRows() {
    return [ROWS.r412, ROWS.r409, ROWS.r233, ROWS.r405, ROWS.r231, ROWS.r58, ROWS.r236, ROWS.r421, ROWS.r239]
  }
}

// ── renderers, bound to a kit (marked or unmarked) ────────────────────────
function build(k) {
  const { ic, esc, change } = k

  const hue = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7)
  // A photo avatar is drawn as a gradient; a failed load is flat muted. Both carry the initial.
  const avatar = (login, size = 20, failed = false) =>
    `<span class="ib-av ib-av-${size}${failed ? ' is-fallback' : ''}"${failed ? '' : ` style="--h:${hue(login)}"`}>${esc(login[0].toUpperCase())}</span>`
  const pill = (kind, text) => `<span class="ib-pill ib-pill-${kind}">${esc(text)}</span>`
  const verdictPill = (v, pct, cap = false) => {
    const [label, kind] = VERDICT[v]
    return pill(kind, `${cap ? label[0].toUpperCase() + label.slice(1) : label} ${cap ? '' : '· '}${pct}%`)
  }

  // ── queue column ──────────────────────────────────────────────────────
  function row(r, i, o) {
    const marked = i < (o.marks ?? 2)
    const m = (kind) => (marked ? change(kind) : '')
    const sel = i === o.selected
    const state = r.state ? `<span class="ib-state ib-state-${r.state}">${r.state === 'drafting' ? ic('loader') : ''}${esc(r.state)}</span>` : ''
    const flag = r.later ? '<span class="ib-flag">later</span>' : ''
    const you = r.you ? '<span class="ib-flag ib-flag-you">you</span>' : ''
    return `<div class="ib-row${sel ? ' is-sel' : ''}">
      <div class="ib-row-top"><span${m('new')}>${avatar(r.author, 20, r.failed)}</span><span class="ib-repo"${m('changed')}>${esc(r.repo)} #${r.n}</span>${marked ? `<span class="ib-repo-old"${marked ? change('removed') : ''}>${esc(r.owner)}/${esc(r.repo)}#${r.n}</span>` : ''}${flag}${you}<span class="ib-age"${m('changed')}>${esc(r.age)}</span></div>
      <div class="ib-row-title">${esc(r.title)}</div>
      <div class="ib-row-meta">${r.state ? state : `${marked && o.tab === 'decide' ? `<span class="ib-pill ib-pill-outline"${change('removed')}>needs decision</span>` : ''}<span${m('new')}>${verdictPill(r.v, r.pct)}</span>`}<span class="ib-size">${esc(r.size)}</span></div>
    </div>`
  }

  function queue(o) {
    const tabs = [['decide', 'To decide'], ['progress', 'In progress'], ['other', 'Other']]
    const empty = o.rows.length === 0 ? `<div class="ib-q-empty">${o.tab === 'decide' ? 'Nothing to decide' : 'Nothing here'}</div>` : ''
    return `<aside class="ib-queue">
      <div class="ib-q-head"><h2>Inbox</h2><span class="ib-q-btns"><span class="ib-btn ib-btn-sm ib-btn-icon-sm${o.sheetOpen ? ' is-active' : ''}"${o.marks === 0 ? '' : change('new')} title="Shortcuts (?)">${ic('help')}</span><span class="ib-btn ib-btn-sm">${ic('list')}List</span></span></div>
      <div class="ib-qtabs">${tabs.map(([id, label], i) => `<span class="ib-qtab${o.tab === id ? ' is-on' : ''}">${label} <i>${o.counts[i]}</i></span>`).join('')}</div>
      <div class="ib-rows">${o.rows.map((r, i) => row(r, i, o)).join('')}${empty}</div>
      <div class="ib-legend"${change('removed')}>${[['J K', 'move'], ['P', 'post'], ['L', 'later'], ['O', 'GitHub'], ['A', 'ask']].map(([key, what]) => `<span><kbd>${key}</kbd>${what}</span>`).join('')}</div>
    </aside>`
  }

  // ── review pane ───────────────────────────────────────────────────────
  const diffLine = ([kind, no, text]) => `<div class="ib-dl ib-dl-${kind}"><span>${no}</span><code>${esc(text)}</code></div>`
  const fileCard = (path, add, del, lines) => `<div class="ib-file"><div class="ib-file-head">${ic('file')}<code>${esc(path)}</code><span class="ib-add">+${add}</span><span class="ib-del">−${del}</span></div>${lines.map(diffLine).join('')}</div>`

  function brief(pr) {
    return `<div class="ib-brief"${change('new')}>
      <div class="ib-brief-top">${verdictPill(pr.verdict, pr.pct, true)}<span>${esc(pr.reason)}</span><span class="ib-muted ib-right">drafted ${esc(pr.drafted)}</span></div>
      <h5>What to check</h5>
      <ul>${pr.check.map(([where, text]) => `<li><code>${esc(where)}</code> ${esc(text)}</li>`).join('')}</ul>
    </div>`
  }

  const summaryBody = (pr) =>
    pr.summary.map(([h, items]) => `<h3>${esc(h)}</h3>${items.length === 1 && !items[0].startsWith('<b>') ? `<p>${esc(items[0])}</p>` : `<ul>${items.map((t) => `<li>${t}</li>`).join('')}</ul>`}`).join('')

  const tabBar = (pr, active) => {
    const tabs = [['summary', 'Summary'], ['tour', 'Code tour <i>4</i>'], ['files', `Files <i>${pr.files}</i>`], ['comments', 'Comments <i>2</i>'], ['github', 'GitHub']]
    const oldTabs = ['Summary', 'Code tour 4', `Files ${pr.files}`, 'Description', 'Checks & activity', 'Your comments 2', 'Preview']
    return `<div class="ib-tabs-old"${change('removed')}>${oldTabs.map((t, i) => `<span class="ib-chip${i === 0 ? ' is-on' : ''}">${esc(t)}</span>`).join('')}</div>
      <div class="ib-tabs"${change('new')}>${tabs.map(([id, label]) => `<span class="ib-tab${id === active ? ' is-on' : ''}">${label}</span>`).join('')}</div>`
  }

  function banner(kind, pr) {
    if (kind === 'stale')
      return `<div class="ib-banner ib-banner-warn"><span class="ib-banner-text">${ic('warn')}The PR moved on since this was drafted (${pr.sha} → 9be41c0). Move the comments to the new head to keep your decisions, or re-draft. Post waits.</span><span class="ib-btn ib-btn-sm ib-btn-on">Move comments</span><span class="ib-btn ib-btn-sm">Re-draft</span></div>`
    if (kind === 'drafting')
      return `<div class="ib-banner"><span class="ib-banner-text"><span class="ib-spin">${ic('loader')}</span>Re-drafting at the new head. Post waits until the new draft is saved.</span></div>`
    if (kind === 'dismissed')
      return `<div class="ib-banner"><span class="ib-banner-text">You dismissed this review (2h ago). Restore it to edit and post it.</span><span class="ib-btn ib-btn-sm ib-btn-on">Restore</span></div>`
    return ''
  }

  function header(pr, o) {
    const previews = pr.previews.map((p) => `<span class="ib-prev"><i></i>Ready ${esc(p)} ${ic('external-link')}</span>`).join('')
    return `<header class="ib-head"><div class="ib-head-in">
      <div class="ib-head-top">
        <span${change('new')}>${avatar(pr.author, 24, o.failed)}</span><b>${esc(pr.author)}</b>${pr.own ? '<span class="ib-flag ib-flag-you">you</span>' : ''}<span class="ib-muted">· ${esc(pr.repo)} #${pr.n} · ${esc(pr.age)}</span>
        <span class="ib-repo-old"${change('removed')}>northwind/${esc(pr.repo)}#${pr.n}</span>
        <span class="ib-head-actions"${change('new')}><span class="ib-btn ib-btn-icon" title="Open on GitHub">${ic('external-link')}</span><span class="ib-btn ib-btn-icon" title="Reviewer chat">${ic('message')}</span></span>
      </div>
      <h1>${esc(pr.title)}</h1>
      <div class="ib-meta"${change('changed')}><span>${esc(pr.branch)} → ${esc(pr.base)}</span><span class="ib-sha"${change('removed')}>${esc(pr.sha)}</span><span><span class="ib-add">+${pr.add}</span> <span class="ib-del">−${pr.del}</span></span><span>${pr.files} files</span><span class="ib-${pr.checks === 'passing' ? 'ok' : 'warnc'}">checks ${pr.checks}</span>${previews}</div>
      <div class="ib-oldpills"${change('removed')}>${verdictPill(pr.verdict, pr.pct)}${pill('comment', `drafted ${pr.drafted}`)}<span class="ib-right"></span><span class="ib-btn ib-btn-sm">Open on GitHub ↗</span><span class="ib-btn ib-btn-sm">Reviewer chat</span></div>
      ${banner(o.banner, pr)}
    </div></header>`
  }

  function tabContent(pr, o) {
    const tab = o.tab ?? 'summary'
    if (tab === 'files') {
      const tree = `<div class="ib-tree"><div class="ib-tree-h">${ic('folder')}src</div>
        <div class="ib-tree-i is-on">${ic('file')}invoices/creditNote.ts<span class="ib-add">+41</span></div>
        <div class="ib-tree-i">${ic('file')}invoices/totals.ts<span class="ib-add">+28</span></div>
        <div class="ib-tree-i">${ic('file')}invoices/format.ts<span class="ib-add">+9</span></div>
        <div class="ib-tree-h">${ic('folder')}__tests__</div>
        <div class="ib-tree-i">${ic('file')}creditNote.test.ts<span class="ib-add">+96</span></div>
        <div class="ib-tree-i">${ic('file')}totals.test.ts<span class="ib-add">+54</span></div></div>`
      const cards = `<div class="ib-files">${fileCard('src/invoices/creditNote.ts', 41, 6, [['ctx', 84, 'const lines = invoice.lines.map(toCreditLine)'], ['del', 85, 'const currency = invoice.currency'], ['add', 85, 'const currency = line.currency ?? invoice.currency'], ['add', 86, 'const amount = round(line.amount, currency)'], ['ctx', 87, 'return { ...line, currency, amount }']])}${fileCard('src/invoices/totals.ts', 28, 4, [['ctx', 12, 'export function totals(lines: CreditLine[]) {'], ['del', 13, '  return sum(lines.map((l) => l.amount))'], ['add', 13, '  return groupBy(lines, (l) => l.currency).map(sumGroup)'], ['ctx', 14, '}']])}</div>`
      return `<div class="ib-content ib-content-wide"><div class="ib-split-files">${tree}${cards}</div></div>`
    }
    if (tab === 'github') {
      const thread = (who, when, text, extra = '') => `<div class="ib-thread">${avatar(who, 20)}<div><div class="ib-thread-h"><b>${esc(who)}</b><span class="ib-muted">${esc(when)}</span>${extra}</div><p>${esc(text)}</p></div></div>`
      return `<div class="ib-content">
        <div class="ib-metapills">${pill('comment', '3 comments from others')}${pill('success', 'checks passing')}</div>
        <h3>Description</h3><p>Credit notes on an invoice paid in two currencies summed every line in the first currency. Each line now keeps its own.</p>
        <h3>Checks</h3><div class="ib-checks"><span>${ic('check-circle')}build<i>2m 10s</i></span><span>${ic('check-circle')}test<i>4m 02s</i></span><span>${ic('check-circle')}lint<i>41s</i></span><span>${ic('check-circle')}deploy preview<i>1m 18s</i></span></div>
        <h3>Activity</h3>
        ${thread('s-okafor', '3h ago', 'Does the totals table handle a currency with no minor unit?', pill('changes', 'changes requested'))}
        ${thread('lena-v', '2h ago', 'Tested on the preview with a EUR and a PLN line; the totals match.')}
        ${thread('northwind-ci[bot]', '2h ago', 'Preview deployed: pr-412.ledger.dev')}
      </div>`
    }
    if (tab === 'comments') {
      const card = (where, code, text) => `<div class="ib-ccard"><div class="ib-ccard-h"><code>${esc(where)}</code><span class="ib-right"></span><span class="ib-btn ib-btn-sm">Edit</span><span class="ib-btn ib-btn-sm">Drop</span></div>${code ? `<div class="ib-ccode">${code.map(diffLine).join('')}</div>` : ''}<p>${esc(text)}</p></div>`
      return `<div class="ib-content">${card('src/invoices/creditNote.ts:85', [['add', 85, 'const currency = line.currency ?? invoice.currency']], 'The fallback hides a missing currency. Fail the line instead?')}${card('In the review body', null, 'Nice change. The note on old credit notes belongs in the changelog too.')}</div>`
    }
    // Summary: the brief first, then the reviewer's summary.
    return `<div class="ib-content">${brief(pr)}<div class="ib-md">${summaryBody(pr)}</div></div>`
  }

  function menu(kind, pr) {
    if (kind === 'verdict') {
      const item = (v, on) => `<div class="ib-mi${on ? ' is-on' : ''}"><i class="ib-dot ib-dot-${VERDICT[v][1]}"></i>${VERDICT[v][0][0].toUpperCase()}${VERDICT[v][0].slice(1)}${on ? ic('check') : ''}</div>`
      return `<div class="ib-menu ib-menu-verdict"${change('new')}>${item('approve', true)}${item('comment')}${item('changes')}</div>`
    }
    if (kind === 'own') return `<div class="ib-menu ib-menu-verdict"${change('new')}><div class="ib-mi is-on"><i class="ib-dot ib-dot-comment"></i>Comment${ic('check')}</div><div class="ib-mnote">GitHub only lets you comment on your own PR.</div></div>`
    if (kind === 'more') return `<div class="ib-menu ib-menu-more"${change('new')}><div class="ib-mi">Hand off</div><div class="ib-mi">Dismiss</div></div>`
    return ''
  }

  function footer(pr, o) {
    const post = o.post ?? 'normal'
    const [word, kind] = o.own ? ['comment', 'comment'] : VERDICT[pr.verdict]
    const off = post === 'disabled' || post === 'dismissed'
    const oldRows = `<div class="ib-foot-old"${change('removed')}><span class="ib-chip is-on">approve</span><span class="ib-chip">comment</span><span class="ib-chip">request-changes</span><span class="ib-right"></span><span class="ib-btn ib-btn-sm">Hand off</span><span class="ib-btn ib-btn-sm">Dismiss, next</span></div>`
    if (post === 'posted')
      return `<footer class="ib-foot"><div class="ib-foot-in">${oldRows}<div class="ib-foot-row"><span class="ib-btn ib-btn-ghost is-off">Ask the reviewer</span><span class="ib-right"></span><span class="ib-btn ib-btn-posted">${ic('check')}Posted ${esc(word)} ${ic('external-link')}</span><span class="ib-btn ib-btn-primary">Next review ${ic('chevron-right')}</span></div></div></footer>`
    return `<footer class="ib-foot"><div class="ib-foot-in">
      ${oldRows}
      <div class="ib-foot-row">
        <span class="ib-btn ib-btn-ghost${post === 'dismissed' ? ' is-off' : ''}">Ask the reviewer</span>
        <span class="ib-count"${change('changed')}>2 comments · <u>Preview</u></span>
        <span class="ib-count-old"${change('removed')}>2 comments (1 in the body)</span>
        <span class="ib-right"></span>
        <span class="ib-btn ib-btn-icon${off ? ' is-off' : ''}"${change('new')} title="More">${ic('more')}</span>
        <span class="ib-btn${off ? ' is-off' : ''}">Later</span>
        <span class="ib-split ib-split-${kind}${off ? ' is-off' : ''}"${change('new')}><span class="ib-post">Post ${esc(word)}</span><span class="ib-caret">${ic('chevron-down')}</span></span>
        ${o.tip ? '<span class="ib-tip">Post (P)</span>' : ''}
      </div>
      ${menu(o.menu, pr)}
    </div></footer>`
  }

  function review(pr, o = {}) {
    return `${header(pr, o)}<div class="ib-tabwrap"><div class="ib-tabwrap-in">${tabBar(pr, o.tab ?? 'summary')}</div></div><div class="ib-scroll">${tabContent(pr, o)}</div>${footer(pr, o)}`
  }

  // ── run detail (I3) and the empty pane (I4) ───────────────────────────
  function run(r, o = {}) {
    const drafting = r.state === 'drafting'
    return `<div class="ib-run"><div class="ib-run-in">
      <div class="ib-head-top"${change('new')}>${avatar(r.author, 24)}<b>${esc(r.author)}</b><span class="ib-muted">· ${esc(r.repo)} #${r.n} · ${esc(r.age)}</span></div>
      <h1>${esc(r.title)}</h1>
      <div class="ib-run-card">${drafting ? `<span class="ib-spin">${ic('loader')}</span><div><b>Drafting</b><p class="ib-muted">The reviewer is reading the diff. This opens the review when the draft is saved.</p></div>` : `${ic('skip')}<div><b>Skipped</b><p class="ib-muted">${esc(o.reason ?? '')}</p></div>`}</div>
      <div class="ib-run-actions">${drafting ? `<span class="ib-btn">${ic('message')}Open chat</span>` : ''}<span class="ib-btn">Open on GitHub ${ic('external-link')}</span></div>
    </div></div>`
  }

  const empty = () => `<div class="ib-none"><span class="ib-none-icon">${ic('check')}</span><b>Nothing to decide</b><span class="ib-muted">3 in progress</span><span class="ib-btn">Open list</span></div>`

  // ── overlays ──────────────────────────────────────────────────────────
  const sheet = () => `<div class="ib-scrim"><div class="ib-dialog ib-dialog-sm"${change('new')}>
    <div class="ib-dialog-h"><b>Keyboard shortcuts</b><span class="ib-right"></span><span class="ib-btn ib-btn-icon ib-btn-ghost">${ic('x')}</span></div>
    ${[['J  K', 'or ↑ ↓', 'Move between runs'], ['P', '', 'Post'], ['L', '', 'Later (put off)'], ['O', '', 'Open on GitHub'], ['A', '', 'Ask the reviewer'], ['?', '', 'This sheet']].map(([key, alt, what]) => `<div class="ib-key"><span><kbd>${key.replace('  ', '</kbd><kbd>')}</kbd>${alt ? `<span class="ib-muted">${alt}</span>` : ''}</span><span>${what}</span></div>`).join('')}
  </div></div>`

  const preview = (pr) => `<div class="ib-scrim"><div class="ib-dialog">
    <div class="ib-dialog-h"><b>Preview</b><span class="ib-muted">what GitHub will receive</span><span class="ib-right"></span><span class="ib-btn ib-btn-icon ib-btn-ghost">${ic('x')}</span></div>
    <div class="ib-pv"><div class="ib-pv-h">${verdictPill(pr.verdict, pr.pct, true)}<span class="ib-muted">review body</span></div><p>Nice change. The note on old credit notes belongs in the changelog too.</p></div>
    <div class="ib-pv"><div class="ib-pv-h"><code>src/invoices/creditNote.ts:85</code></div><p>The fallback hides a missing currency. Fail the line instead?</p></div>
    <div class="ib-dialog-f"><span class="ib-btn">Close</span><span class="ib-split ib-split-approve"><span class="ib-post">Post approve</span><span class="ib-caret">${ic('chevron-down')}</span></span></div>
  </div></div>`

  return { queue, review, run, empty, sheet, preview }
}
