// PR view header — mockups for area R (review header, PR preview, queue row).
//
// Fixtures are fictional; "you" are ola-n. The pane mirrors client/ReviewScreen.tsx (author line,
// title, meta, tabs) at 1080px, the width the review pane has in a 1440 window. Styles: the `.ib-`
// block copied from the Inbox review atlas, plus the `.rv-` block at the end of screens.css.
//
// Two renderer sets: `M` draws with change marks (kit), `P` without (kit.unmarked), for the
// comparison cells and for parts that are context, not the change.

export const PR_ICONS = {
  'external-link': '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  branch: '<line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  threads: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  dot: '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  comment: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
}

// ── fixtures (fictional) ─────────────────────────────────────────────────
const ME = 'ola-n'
const R = {
  lena: { login: 'lena-v', state: 'approved' },
  sam: { login: 's-okafor', state: 'changes', stale: true },
  me: { login: ME, state: 'requested' },
  team: { login: 'northwind/billing', state: 'requested', team: true },
  tom: { login: 'tbrandt', state: 'commented' },
  kai: { login: 'kai-r', state: 'rerequested' },
  ada: { login: 'ada-p', state: 'requested' },
}

const BASE = {
  author: 'mira-k', repo: 'ledger', n: 412, opened: '8h', updated: '20m',
  title: 'feat(invoices): carry the currency on every credit note line',
  branch: 'feat/credit-note-currency', base: 'main', add: 277, del: 36, files: 20, sha: '2207acf',
  state: 'open', decision: 'required', checks: { ok: 12, total: 12 }, merge: 'clean', threads: 3,
  previews: ['pr-412.ledger.dev'],
  reviewers: [R.lena, R.sam, R.me, R.team],
  assignee: 'mira-k', labels: ['billing', 'needs-qa'], linked: ['Task: Statement rounding', '#398'],
}
const PR = {
  typical: BASE,
  blocked: { ...BASE, decision: 'changes', checks: { ok: 10, fail: 2, total: 12 }, merge: 'conflicts', threads: 5 },
  ready: { ...BASE, decision: 'approved', merge: 'ready', threads: 0, reviewers: [R.lena, { ...R.sam, state: 'approved', stale: false }, { ...R.me, state: 'approved' }] },
  nobody: { ...BASE, reviewers: [], assignee: null, labels: [], linked: [], threads: 0, merge: 'behind' },
  draft: { ...BASE, state: 'draft', decision: null, checks: { ok: 9, run: 3, total: 12 }, reviewers: [R.me], threads: 0, previews: [] },
  merged: { ...BASE, state: 'merged', decision: 'approved', merge: null, threads: 0, previews: [], reviewers: [R.lena, { ...R.sam, state: 'approved', stale: false }] },
  own: { ...BASE, author: ME, n: 417, title: 'feat(reports): schedule a monthly statement per customer', branch: 'feat/monthly-statement', add: 640, del: 57, files: 14, reviewers: [R.tom, R.lena], linked: ['Task: Monthly statements'], labels: ['reports'], assignee: ME, threads: 1, previews: [] },
  seven: { ...BASE, reviewers: [R.lena, R.sam, R.me, R.team, R.tom, R.kai, R.ada] },
}

const QUEUE = [
  { repo: 'ledger', n: 412, author: 'mira-k', age: '8h', title: 'feat(invoices): carry the currency on every credit note line', v: ['approve', 'approve 80%'], size: '313 lines', reviewers: [R.lena, R.sam, R.me], more: 1, blockers: [] },
  { repo: 'ledger', n: 409, author: 'tbrandt', age: '8h', title: 'fix(payments): retry a declined charge once before failing the run (#398)', v: ['comment', 'comment 62%'], size: '146 lines', reviewers: [R.me], blockers: ['conflicts'] },
  { repo: 'portal', n: 233, author: 'dependabot[bot]', age: '7h', title: 'chore(deps): bump zod from 3.23.8 to 3.24.1', v: ['approve', 'approve 91%'], size: '6 lines', reviewers: [], blockers: [] },
  { repo: 'ledger', n: 405, author: 's-okafor', age: '7h', title: 'feat(reports)!: drop the legacy export endpoint and its CSV writer', v: ['changes', 'changes 74%'], size: '2178 lines', reviewers: [{ ...R.tom, state: 'changes' }, R.me], blockers: ['checks', 'changes'] },
  { repo: 'portal', n: 231, author: 'lena-v', age: '3h', title: "fix(auth): a signed-out tab keeps the last user's menu until reload", v: ['approve', 'approve 85%'], size: '656 lines', reviewers: [R.tom, R.me], blockers: [] },
  { repo: 'tools', n: 58, author: 'mira-k', age: '2h', title: 'feat(cli): list the run an agent works on now first', v: ['comment', 'comment 55%'], size: '217 lines', reviewers: [{ ...R.kai, state: 'approved' }, R.me], blockers: [] },
]

export function prStates(kit) {
  const M = build(kit)

  const pane = (inner, o = {}) =>
    `<div class="frame rv-frame${o.narrow ? ' rv-frame-narrow' : ''}"><div class="ka-screen ib-win rv-win${o.narrow ? ' rv-narrow' : ''}">${inner}</div></div>`
  // Wide panes put the people facts in the right column; a narrow pane folds them back under the title.
  const review = (R_, pr, opts = {}) => { const o = { rail: !opts.narrow, stack: true, ...opts }; return pane(`<section class="ib-pane rv-pane">${o.scrolled ? '' : R_.header(pr, o)}${R_.tabs(o.tabs)}${R_.body({ ...o, railPr: pr })}${o.overlay ?? ''}</section>`, o) }

  const states = {
    R1: [
      { id: 's1', caption: 'Typical: one approval, one change request, you and a team waiting', html: review(M, PR.typical),
        notes: ['The status row stays under the title; reviewers, assignee, labels and linked issues sit in the right column, which stays put while the content scrolls.', 's-okafor reviewed before the last push, so their avatar is faded: their "changes requested" may be out of date. Names are in the hover and the popover (s5).', 'Every status chip opens the GitHub tab at its section; the stack opens the reviewers popover.'] },
      { id: 's2', caption: 'Blocked: changes requested, 2 checks failing, conflicts with main', html: review(M, PR.blocked) },
      { id: 's3', caption: 'Ready to merge: approved, green, no conflicts', html: review(M, PR.ready),
        notes: ['"Ready to merge" shows only when the decision is Approved, every required check passed and GitHub says the branch merges cleanly.'] },
      { id: 's4', caption: 'Nobody requested, no labels, behind main', html: review(M, PR.nobody) },
      { id: 's5', caption: 'Reviewers popover open', html: review(M, PR.typical, { overlay: M.popover(PR.typical) }),
        notes: ['Each line links to that reviewer\'s review in the GitHub tab. Requested-but-silent reviewers show when they were requested.'] },
      { id: 's6', caption: 'Draft PR, checks still running', html: review(M, PR.draft) },
      { id: 's7', caption: 'Merged', html: review(M, PR.merged),
        notes: ['Merge state and the thread count go; the state chip says who merged and when.'] },
      { id: 's8', caption: 'Your own PR', html: review(M, PR.own),
        notes: ['You are the author, so you are not among the reviewers; the brief and Post work as today (comment only).'] },
      { id: 's9', caption: 'Facts loading', html: review(M, PR.typical, { loading: true }) },
      { id: 's10', caption: 'GitHub unreachable: last facts, muted, with Retry', html: review(M, PR.typical, { stale: true }) },
      { id: 's11', caption: 'A narrow pane (640px): no column, the people facts move under the title', html: review(M, PR.typical, { narrow: true }),
        notes: ['Below 720px the column would squeeze the content, so reviewers, assignee, labels and linked issues fold into a row under the status row, still as a stack.'] },
    ],
    R2: [
      { id: 's1', caption: 'An open PR with no review yet', html: pane(`<section class="ib-pane rv-pane">${M.header({ ...PR.typical, decision: 'required' }, { preview: true, rail: true })}${M.previewTabs()}${M.previewBody(PR.typical)}</section>`) },
      { id: 's2', caption: 'A merged PR', html: pane(`<section class="ib-pane rv-pane">${M.header(PR.merged, { preview: true, rail: true })}${M.previewTabs()}${M.previewBody(PR.merged)}</section>`) },
      { id: 's3', caption: 'On a phone: an open PR with no review yet', html: M.phone({ ...PR.typical, decision: 'required' }, { preview: true }) },
    ],
    R4: [
      { id: 's1', caption: 'Typical: status chips wrap, reviewers fold into one tappable line', html: M.phone(PR.typical),
        notes: ['Phones have no hover, so the stack line is a button: it opens the PR details sheet (s3) with every reviewer by name.', 'The line repeats the summary in words, so you know the state of the review without opening anything.'] },
      { id: 's2', caption: 'Blocked: changes requested, 2 checks failing, conflicts with main', html: M.phone(PR.blocked) },
      { id: 's3', caption: 'PR details sheet open', html: M.phone(PR.typical, { sheet: true }),
        notes: ['A bottom sheet, as everywhere on mobile in Paseo. It holds what the right column holds on a wide pane: reviewers with names and when, assignee, labels, linked issues.'] },
      { id: 's4', caption: 'Nobody requested, no labels', html: M.phone(PR.nobody),
        notes: ['With no reviewers, assignee, labels or links the line reads "No reviewers requested" and still opens the sheet.'] },
    ],
    R5: [
      { id: 's1', caption: 'Typical card: status chips and the reviewer line above the verdict', html: M.deck(PR.typical) },
      { id: 's2', caption: 'Blocked card: the blockers come first', html: M.deck(PR.blocked),
        notes: ['Swiping right still posts the draft; the red chips are there so you see a conflict or failing checks before you do.'] },
    ],
    R3: [
      { id: 's1', caption: 'Mixed rows: reviewer stacks and blocker icons', html: M.queue(QUEUE, 0),
        notes: ['Hovering a stack lists the reviewers with their state; hovering a blocker icon names it ("Conflicts with main", "2 checks failing", "Changes requested by tbrandt").'] },
    ],
  }

  return states
}

function build(k) {
  const { ic, esc, change } = k
  const hue = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7)
  const avatar = (login, size = 20) => `<span class="ib-av ib-av-${size}" style="--h:${hue(login)}">${esc(login[0].toUpperCase())}</span>`

  const STATE = {
    approved: ['ok', 'check', 'approved'],
    changes: ['bad', 'x', 'changes requested'],
    commented: ['mute', 'comment', 'commented'],
    requested: ['wait', 'dot', 'requested'],
    rerequested: ['wait', 'refresh', 're-requested'],
  }

  // ── status row ────────────────────────────────────────────────────────
  const chip = (tone, icon, text, extra = '') => `<span class="rv-chip rv-${tone}"${extra}>${icon ? ic(icon) : ''}${text}</span>`
  function statusRow(pr, o) {
    if (o.loading) return `<div class="rv-row"${change('new')}>${[120, 90, 130, 110].map((w) => `<span class="rv-skel" style="width:${w}px"></span>`).join('')}</div>`
    const parts = []
    if (o.preview && pr.state === 'open') parts.push(chip('mute', null, 'No review yet'))
    if (pr.state === 'draft') parts.push(chip('mute', null, 'Draft'))
    else if (pr.state === 'merged') parts.push(chip('merged', 'merge', 'Merged by lena-v · 1h ago'))
    else if (pr.decision === 'required') parts.push(chip('wait', null, 'Review required'))
    else if (pr.decision === 'changes') parts.push(chip('bad', 'x', 'Changes requested'))
    else if (pr.decision === 'approved') parts.push(chip('ok', 'check', 'Approved'))
    const c = pr.checks
    if (c.fail) parts.push(chip('bad', 'x', `${c.fail} of ${c.total} checks failing`))
    else if (c.run) parts.push(chip('wait', 'loader', `${c.run} of ${c.total} checks running`))
    else parts.push(chip('okmute', 'check', `${c.total} checks`))
    if (pr.state !== 'merged') {
      if (pr.merge === 'conflicts') parts.push(chip('bad', 'warn', `Conflicts with ${esc(pr.base)}`))
      else if (pr.merge === 'behind') parts.push(chip('mute', 'branch', `Behind ${esc(pr.base)}`))
      else if (pr.merge === 'ready') parts.push(chip('okstrong', 'merge', 'Ready to merge'))
      if (pr.threads) parts.push(chip('wait', 'threads', `${pr.threads} unresolved threads`))
    }
    for (const p of pr.previews) parts.push(`<span class="ib-prev"><i></i>Ready ${esc(p)} ${ic('external-link')}</span>`)
    const stale = o.stale ? `<span class="rv-stale">updated 14 min ago · <u>Retry</u></span>` : ''
    return `<div class="rv-row${o.stale ? ' is-stale' : ''}"${change('new')}>${parts.join('')}${stale}</div>`
  }

  // ── people row ────────────────────────────────────────────────────────
  const rchip = (r) => {
    const [tone, icon, word] = STATE[r.state]
    const who = r.login === ME ? 'you' : r.login
    const face = r.team ? `<span class="rv-team">${ic('users')}</span>` : avatar(r.login, 20)
    return `<span class="rv-rchip" title="${esc(who)}: ${word}">${face}<b>${esc(who)}</b><span class="rv-st rv-${tone}">${ic(icon)}</span>${r.stale ? '<span class="rv-old">before last push</span>' : ''}</span>`
  }
  const stackAv = (r) => {
    const [tone, icon] = STATE[r.state]
    const face = r.team ? `<span class="rv-team rv-team-sm">${ic('users')}</span>` : avatar(r.login, 24)
    const who = r.login === ME ? 'you' : r.login
    return `<span class="rv-sav${r.stale ? ' is-old' : ''}" title="${esc(who)}: ${STATE[r.state][2]}${r.stale ? ', before last push' : ''}">${face}<span class="rv-badge rv-${tone}">${ic(icon)}</span></span>`
  }
  function reviewers(pr, o) {
    if (!pr.reviewers.length) return '<span class="ib-muted">No reviewers requested</span>'
    if (o.stack) {
      const n = (s) => pr.reviewers.filter((r) => STATE[r.state][0] === s || (s === 'wait' && r.state === 'rerequested')).length
      const sum = [[n('ok'), 'approved'], [n('bad'), 'changes'], [n('wait'), 'waiting']].filter(([x]) => x).map(([x, w]) => `${x} ${w}`).join(' · ')
      return `<span class="rv-stack">${pr.reviewers.slice(0, 5).map(stackAv).join('')}${pr.reviewers.length > 5 ? `<span class="rv-more">+${pr.reviewers.length - 5}</span>` : ''}</span><span class="ib-muted">${sum}</span>`
    }
    const max = o.max ?? 4
    const shown = pr.reviewers.slice(0, max)
    const rest = pr.reviewers.length - shown.length
    return shown.map(rchip).join('') + (rest > 0 ? `<span class="rv-more">+${rest}</span>` : '')
  }
  function peopleRow(pr, o) {
    if (o.loading) return `<div class="rv-row"${change('new')}>${[200, 260, 80].map((w) => `<span class="rv-skel" style="width:${w}px"></span>`).join('')}</div>`
    const groups = [`<span class="rv-group"><span class="rv-lbl">Reviewers</span>${reviewers(pr, o)}</span>`]
    if (pr.assignee) groups.push(`<span class="rv-group"><span class="rv-lbl">Assignee</span>${avatar(pr.assignee, 20)}<span>${esc(pr.assignee === ME ? 'you' : pr.assignee)}</span></span>`)
    if (pr.labels.length) groups.push(`<span class="rv-group">${pr.labels.map((l) => `<span class="rv-label" style="--h:${hue(l)}">${esc(l)}</span>`).join('')}</span>`)
    if (pr.linked.length) groups.push(`<span class="rv-group">${ic('link')}${pr.linked.map((l) => `<u class="rv-linked">${esc(l)}</u>`).join(', ')}</span>`)
    return `<div class="rv-row rv-people${o.stale ? ' is-stale' : ''}"${change('new')}>${groups.join('<span class="rv-sep"></span>')}</div>`
  }

  // ── header ────────────────────────────────────────────────────────────
  function header(pr, o = {}) {
    const own = pr.author === ME
    const old = `<div class="ib-meta"${change('removed')}><span>${esc(pr.branch)} → ${esc(pr.base)}</span><span><span class="ib-add">+${pr.add}</span> <span class="ib-del">−${pr.del}</span></span><span>${pr.files} files</span><span class="ib-ok">checks passing</span></div>`
    const actions = o.preview ? '' : `<span class="ib-head-actions"><span class="ib-btn ib-btn-icon" title="Open on GitHub">${ic('external-link')}</span><span class="ib-btn ib-btn-icon" title="Reviewer chat">${ic('message')}</span></span>`
    return `<header class="ib-head"><div class="ib-head-in rv-head-in">
      <div class="ib-head-top">${avatar(pr.author, 24)}<b>${esc(pr.author)}</b>${own ? '<span class="ib-flag ib-flag-you">you</span>' : ''}<span class="ib-muted">· ${esc(pr.repo)} #${pr.n} · </span><span class="ib-muted"${change('changed')}>opened ${esc(pr.opened)} ago · updated ${esc(pr.updated)} ago</span>
        <span class="rv-shape"${change('changed')}>${ic('branch')}${esc(pr.branch)} → ${esc(pr.base)} · <span class="ib-add">+${pr.add}</span> <span class="ib-del">−${pr.del}</span> · ${pr.files} files</span>${actions}</div>
      <h1>${esc(pr.title)}</h1>
      ${old}
      ${o.rail ? statusRow(pr, o) : statusRow(pr, o) + peopleRow(pr, o)}
      ${o.preview ? `<div class="rv-actions"><span class="ib-btn ib-btn-on">Start review</span><span class="ib-btn">Open on GitHub ↗</span></div>` : ''}
    </div></header>`
  }

  function popover(pr) {
    const line = (r, when, extra = '') => {
      const [tone, icon, word] = STATE[r.state]
      const who = r.login === ME ? 'you' : r.login
      return `<div class="rv-pl">${r.team ? `<span class="rv-team">${ic('users')}</span>` : avatar(r.login, 24)}<div><b>${esc(who)}</b><div class="ib-muted">${when}${extra}</div></div><span class="rv-pl-st rv-${tone}">${ic(icon)}${word}</span></div>`
    }
    return `<div class="rv-pop"${change('new')}>
      <div class="rv-pop-h">Reviewers <span class="ib-muted">4</span></div>
      ${line(pr.reviewers[0], 'reviewed 2h ago on 2207acf')}
      ${line(pr.reviewers[1], 'reviewed 6h ago on 81c0e4d', ' · 2 pushes since')}
      ${line(pr.reviewers[2], 'requested 8h ago by mira-k')}
      ${line(pr.reviewers[3], 'requested 8h ago · team of 5, nobody answered')}
      <div class="rv-pop-f ib-muted">Request or remove reviewers on GitHub ↗</div>
    </div>`
  }

  // ── tabs and the start of Summary (context, unchanged) ─────────────────
  const tabs = () => `<div class="ib-tabs rv-tabs">${['Summary', 'Code tour <i>4</i>', 'Files <i>20</i>', 'Comments <i>2</i>', 'GitHub'].map((t, i) => `<span class="ib-tab${i === 0 ? ' is-on' : ''}">${t}</span>`).join('')}</div>`
  const brief = `<div class="ib-brief"><div class="ib-brief-top"><span class="ib-pill ib-pill-approve">Approve 80%</span><span>No blockers.</span><span class="ib-muted ib-right">drafted 8h ago</span></div><h5>What to check</h5><ul><li><code>src/invoices/creditNote.ts:88</code> A line with no currency falls back to the invoice currency; the PR text says it never falls back.</li><li><code>src/invoices/__tests__/creditNote.test.ts:41</code> The mixed-currency case is not covered, only EUR to EUR.</li></ul></div>`
  const md = `<div class="ib-md"><h3>The problem</h3><p>A credit note took one currency from its invoice. An invoice paid in two currencies produced a credit note whose lines were all converted to the first one, and the totals drifted by a few cents.</p><h3>The fix</h3><ul><li><b>Credit note lines:</b> each line now keeps the currency it was billed in.</li><li><b>Rounding:</b> a line rounds once, in its own currency, before it is added to a total.</li><li><b>Old notes:</b> a note written before this change reads its lines in the invoice currency.</li></ul></div>`
  const md2 = `<div class="ib-md"><h3>The impact</h3><p>Credit notes on mixed-currency invoices: correct totals. Single-currency invoices: no change in the numbers.</p><h3>Testing</h3><p>Unit tests cover the per-line currency, the per-currency totals and the old-note read. One integration spec was updated for the new totals table.</p><h3>Third finding</h3><p>The totals table sorts currencies alphabetically; the invoice lists them in billing order.</p></div>`

  function rail(pr, o = {}) {
    const sec = (h, b) => `<div class="rv-rsec"><h5>${h}</h5>${b}</div>`
    if (o.loading) return `<aside class="rv-rail"${change('new')}>${['Reviewers', 'Assignee', 'Labels', 'Linked'].map((h) => sec(h, `<span class="rv-skel" style="width:${h === 'Reviewers' ? 150 : 90}px"></span>`)).join('')}</aside>`
    const none = '<span class="ib-muted">None</span>'
    const who = (l) => (l === ME ? 'you' : l)
    return `<aside class="rv-rail${o.stale ? ' is-stale' : ''}"${change('new')}>
      ${sec('Reviewers', `<div class="rv-rl rv-rstack">${reviewers(pr, { stack: true })}</div>`)}
      ${sec('Assignee', pr.assignee ? `<div class="rv-rl">${avatar(pr.assignee, 20)} ${esc(who(pr.assignee))}</div>` : none)}
      ${sec('Labels', pr.labels.length ? `<div class="rv-rl">${pr.labels.map((l) => `<span class="rv-label" style="--h:${hue(l)}">${esc(l)}</span>`).join('')}</div>` : none)}
      ${sec('Linked', pr.linked.length ? `<div class="rv-rl">${ic('link')}${pr.linked.map((l) => `<u class="rv-linked">${esc(l)}</u>`).join(', ')}</div>` : none)}
    </aside>`
  }

  function body(o = {}) {
    const content = o.scrolled ? md2 : brief + md
    return `<div class="rv-body${o.rail ? ' has-rail' : ''}"><div class="ib-content rv-content">${content}</div>${o.rail ? rail(o.railPr ?? PR.typical, o) : ''}</div>`
  }

  const previewTabs = () => `<div class="ib-tabs rv-tabs">${['Description', 'Files <i>20</i>', 'Checks &amp; activity'].map((t, i) => `<span class="ib-tab${i === 0 ? ' is-on' : ''}">${t}</span>`).join('')}</div>`
  const previewBody = (pr) => `<div class="rv-body has-rail"><div class="ib-content rv-content"><div class="ib-md"><p>Credit notes on an invoice paid in two currencies summed every line in the first currency. Each line now keeps its own.</p><h3>How to test</h3><ul><li>Open invoice INV-0042 on the preview and issue a credit note.</li><li>The totals table shows one row per currency.</li></ul></div></div>${rail(pr)}</div>`

  // ── R3 queue ─────────────────────────────────────────────────────────
  function queue(rows, selected) {
    const blocker = (b) => b === 'conflicts' ? `<span class="rv-blk rv-bad" title="Conflicts with main">${ic('warn')}</span>` : b === 'checks' ? `<span class="rv-blk rv-bad" title="2 checks failing">${ic('x')}</span>` : `<span class="rv-blk rv-bad" title="Changes requested by tbrandt">${ic('alert-circle')}</span>`
    const row = (r, i) => `<div class="ib-row${i === selected ? ' is-sel' : ''}">
      <div class="ib-row-top">${avatar(r.author, 20)}<span class="ib-repo">${esc(r.repo)} #${r.n}</span><span class="ib-age">${esc(r.age)}</span></div>
      <div class="ib-row-title">${esc(r.title)}</div>
      <div class="ib-row-meta"><span class="ib-pill ib-pill-${r.v[0]}">${esc(r.v[1])}</span><span class="ib-size">${esc(r.size)}</span>
        <span class="rv-qright">${r.blockers.length ? `<span class="rv-blks"${change('new')}>${r.blockers.map(blocker).join('')}</span>` : ''}${r.reviewers.length ? `<span class="rv-stack rv-stack-sm"${change('new')}>${r.reviewers.slice(0, 3).map((x) => `<span class="rv-sav rv-sav-sm">${avatar(x.login, 20)}<span class="rv-badge rv-${STATE[x.state][0]}">${ic(STATE[x.state][1])}</span></span>`).join('')}${r.more ? `<span class="rv-more rv-more-sm">+${r.more}</span>` : ''}</span>` : ''}</span></div>
    </div>`
    return `<div class="frame rq-frame"><div class="ka-screen ib-win rq-win"><aside class="ib-queue rq-queue">
      <div class="ib-q-head"><h2>Inbox</h2></div>
      <div class="ib-qtabs"><span class="ib-qtab is-on">To decide <i>10</i></span><span class="ib-qtab">In progress <i>3</i></span><span class="ib-qtab">Other <i>124</i></span></div>
      <div class="ib-rows">${rows.map(row).join('')}</div></aside></div></div>`
  }

  // ── phone: compact review screen, PR details sheet, deck card ─────────
  const sum = (pr) => {
    const n = (t) => pr.reviewers.filter((r) => STATE[r.state][0] === t).length
    return [[n('ok'), 'approved'], [n('bad'), 'changes'], [n('wait'), 'waiting']].filter(([x]) => x).map(([x, w]) => `${x} ${w}`).join(' · ')
  }
  const stackOnly = (pr, max = 4) => `<span class="rv-stack">${pr.reviewers.slice(0, max).map(stackAv).join('')}${pr.reviewers.length > max ? `<span class="rv-more">+${pr.reviewers.length - max}</span>` : ''}</span>`
  function peopleLine(pr) {
    const extra = [pr.assignee ? '1 assignee' : '', pr.labels.length ? `${pr.labels.length} labels` : ''].filter(Boolean).join(' · ')
    const main = pr.reviewers.length ? `${stackOnly(pr)}<span class="rp-sum">${sum(pr)}</span>` : '<span class="ib-muted">No reviewers requested</span>'
    return `<div class="rp-people"${change('new')}>${main}<span class="ib-muted rp-extra">${extra}</span><span class="rp-chev">›</span></div>`
  }
  function sheet(pr) {
    const line = (r, when) => {
      const [tone, icon, word] = STATE[r.state]
      return `<div class="rv-pl">${r.team ? `<span class="rv-team">${ic('users')}</span>` : avatar(r.login, 24)}<div><b>${esc(r.login === ME ? 'you' : r.login)}</b><div class="ib-muted">${when}</div></div><span class="rv-pl-st rv-${tone}">${ic(icon)}${word}</span></div>`
    }
    const whens = ['reviewed 2h ago', 'reviewed 6h ago · 2 pushes since', 'requested 8h ago by mira-k', 'requested 8h ago · nobody answered']
    return `<div class="rp-scrim"></div><div class="rp-sheet"${change('new')}><div class="rp-grab"></div>
      <div class="rp-sh-h">ledger #412</div>
      <h5>Reviewers</h5>${pr.reviewers.map((r, i) => line(r, whens[i] ?? 'requested 8h ago')).join('')}
      <h5>Assignee</h5><div class="rv-rl">${avatar(pr.assignee, 20)} ${esc(pr.assignee)}</div>
      <h5>Labels</h5><div class="rv-rl">${pr.labels.map((l) => `<span class="rv-label" style="--h:${hue(l)}">${esc(l)}</span>`).join('')}</div>
      <h5>Linked</h5><div class="rv-rl">${ic('link')}${pr.linked.map((l) => `<u class="rv-linked">${esc(l)}</u>`).join(', ')}</div>
      <div class="rv-pop-f ib-muted">Request or remove reviewers on GitHub ↗</div></div>`
  }
  const phoneFrame = (inner) => `<div class="frame rp-frame"><div class="ka-screen ib-win rp-win"><div class="rp-status"><span>9:41</span><span>▮▮▮</span></div>${inner}</div></div>`
  function phone(pr, o = {}) {
    const bar = `<div class="rp-bar"><span class="rp-back">‹</span><b>${esc(pr.repo)} #${pr.n}</b><span class="rp-bar-r">${ic('external-link')}${o.preview ? '' : ic('message')}</span></div>`
    const head = `<div class="rp-head">
      <div class="rp-author">${avatar(pr.author, 20)}<b>${esc(pr.author)}</b><span class="ib-muted">· opened ${esc(pr.opened)} ago · <span class="ib-add">+${pr.add}</span> <span class="ib-del">−${pr.del}</span></span></div>
      <h1>${esc(pr.title)}</h1>
      ${statusRow(pr, o)}
      ${peopleLine(pr)}
      ${o.preview ? `<div class="rv-actions"><span class="ib-btn ib-btn-on">Start review</span></div>` : ''}</div>`
    const tabsP = `<div class="ib-tabs rp-tabs">${(o.preview ? ['Description', 'Files <i>20</i>', 'Checks'] : ['Summary', 'Code tour <i>4</i>', 'Files <i>20</i>', 'Comments']).map((t, i) => `<span class="ib-tab${i === 0 ? ' is-on' : ''}">${t}</span>`).join('')}</div>`
    const content = o.preview ? `<div class="ib-md"><p>Credit notes on an invoice paid in two currencies summed every line in the first currency. Each line now keeps its own.</p></div>` : brief
    return phoneFrame(`${bar}<div class="rp-scroll">${head}${tabsP}<div class="rp-body">${content}</div></div>${o.sheet ? sheet(pr) : ''}`)
  }
  function deck(pr) {
    return phoneFrame(`<div class="rp-deckhead"><span>✕</span><b>4 to decide</b><span class="ib-muted">Undo</span></div>
      <div class="rp-card"><div class="rp-band">${avatar(pr.author, 24)}<b>Review</b><span class="ib-muted">${esc(pr.repo)} #${pr.n}</span><span class="ib-muted rp-age">${esc(pr.author)} · 8h</span></div>
        <div class="rp-cbody"><div class="rp-ctitle">${esc(pr.title)}</div>
          <div class="ib-muted rp-facts">${pr.add + pr.del} lines · ${pr.files} files</div>
          ${statusRow(pr, {})}
          <div class="rp-people rp-people-card"${change('new')}>${stackOnly(pr, 4)}<span class="rp-sum">${sum(pr)}</span></div>
          <div class="ib-brief-top"><span class="ib-pill ib-pill-approve">Approve 80%</span><span>No blockers in the code.</span></div>
          <div class="ib-muted rp-ex">Each credit note line keeps the currency it was billed in; two things to check.</div></div>
        <div class="rp-second"><u>Open review</u><u>Ask the reviewer</u><span class="rp-more">⋯</span></div></div>
      <div class="rp-foot"><span class="rp-big">Later</span><span class="rp-big rp-main">Post approve</span></div>`)
  }

  return { header, popover, tabs, body, previewTabs, previewBody, queue, phone, deck }
}
