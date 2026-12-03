// Areas C and S — the card deck on a phone (C1–C3) and the split view at the desk (S1).
// Anatomy follows the Asks deck (top bar, header band, Later + big button) and the Inbox's
// review screen (verdict pill, Summary / Code tour / Files tabs, bottom bar with Post).
// Phone frames 390 px, desktop frame 1200 px, on surface0. Fictional data only.

export const INBOX_CARD_ICONS = {
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  'more-horizontal': '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  'external-link': '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  'message-square': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  'git-pull-request': '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" x2="6" y1="9" y2="21"/>',
  'layers': '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
}

const VERDICT = {
  approve: { label: 'Approve', tone: 'success' },
  'request changes': { label: 'Request changes', tone: 'error' },
  comment: { label: 'Comment', tone: 'info' },
}

// ── fixtures (fictional) ───────────────────────────────────────────────
const FIX = {
  quick: {
    kind: 'Review', repo: 'acme/shop-api', n: 212, author: 'mira-k', waited: '1 h',
    title: 'Fix typo in deploy docs', lines: 14, files: 1, checks: 'ok', preview: 'docs preview',
    verdict: 'approve', conf: 94, reason: 'Docs only; the wording now matches deploy.sh.',
    excerpt: 'Corrects two typos in the deploy guide and renames the staging variable to match the script. No behaviour changes.',
    check: [],
  },
  big: {
    kind: 'Review', repo: 'acme/shop-api', n: 198, author: 'tomek-w', waited: '3 h',
    title: 'Rework checkout totals', lines: 640, files: 14, checks: 'ok', preview: 'preview',
    verdict: 'request changes', conf: 71, reason: 'Totals change for multi-currency carts and nothing covers it.',
    excerpt: 'Moves discount, tax and rounding into one totals module. The structure is cleaner, but tax and discount now apply in a different order than in the cart.',
    check: [
      { sev: 'blocker', loc: 'src/checkout/totals.ts:88', text: 'Tax is applied after the discount here and before it in cart.ts; totals differ by up to 1 cent.' },
      { sev: 'blocker', loc: 'src/checkout/currency.ts:41', text: 'Rounds each line, not the sum; refunds will not match the charge.' },
      { sev: 'comment', loc: 'tests/totals.test.ts:12', text: 'No case for zero-decimal currencies.' },
    ],
  },
  re: {
    kind: 'Re-review', repo: 'acme/shop-api', n: 187, author: 'devon-r', waited: '5 h',
    title: 'Retry failed webhook deliveries', lines: 96, files: 5, checks: 'ok', preview: 'preview',
    verdict: 'approve', conf: 82, reason: 'Backoff is fixed; two new spots need a second look.',
    excerpt: 'The retry loop now backs off and gives up after five attempts. The new commits touch the queue worker.',
    since: {
      commits: 2, call: 'Check 2 things',
      earlier: [['fixed', 'Cap the retry count'], ['pushed back', 'Keep the 30 s timeout: the receiver is slow'], ['unanswered', 'Log the response status']],
    },
    check: [
      { sev: 'comment', loc: 'src/webhooks/worker.ts:57', text: 'The retry timer is not cleared when the job is cancelled.' },
      { sev: 'comment', loc: 'src/webhooks/send.ts:23', text: 'A 410 response is still retried.' },
    ],
  },
  own: {
    kind: 'Review', repo: 'acme/shop-web', n: 205, author: 'you', waited: '20 m', own: true,
    title: 'Bump Node to 22', lines: 8, files: 3, checks: 'ok', preview: 'preview',
    verdict: 'comment', conf: 88, reason: 'Nothing blocks it; one CI image still pins Node 20.',
    excerpt: 'Moves the build and the Docker image to Node 22. The lockfile changes are mechanical.',
    check: [],
  },
}

const postLabel = (c) => (c.own ? 'Post comment' : `Post ${c.verdict}`)

// States (every view is New, so no marks). No open questions remain, so no comparison rows.
export function inboxCardStates(kit) {
  return build(kit).states
}

function build({ ic, esc }) {
  const e = esc

  // ── pieces ───────────────────────────────────────────────────────────
  const pill = (c) => {
    const v = VERDICT[c.verdict]
    return `<span class="ic-pill ic-pill-${v.tone}">${e(v.label)} ${c.conf}%</span>`
  }
  const facts = (c) => `<div class="ic-facts"><span>${c.lines} lines</span><i>·</i><span>${c.files} file${c.files > 1 ? 's' : ''}</span><i>·</i>${
    c.checks === 'fail' ? '<span class="ic-danger">checks ✗</span>' : '<span class="ic-ok">checks ✓</span>'
  }${c.preview ? `<i>·</i><span>${e(c.preview)}</span>` : ''}</div>`
  const checkList = (c) => {
    if (!c.check.length) return `<div class="ic-sec"><div class="ic-h">What to check</div><div class="ic-none">${ic('check')}Nothing to check</div></div>`
    return `<div class="ic-sec"><div class="ic-h">What to check</div>${c.check
      .map((x) => `<div class="ic-item"><span class="ic-dot ic-dot-${x.sev}"></span><div><code>${e(x.loc)}</code><p>${e(x.text)}</p></div></div>`)
      .join('')}</div>`
  }
  const since = (c) =>
    c.since
      ? `<div class="ic-sec"><div class="ic-h">Since your review <span class="ic-muted">· ${c.since.commits} commits</span></div>
        <div class="ic-call">${e(c.since.call)}</div>
        ${c.since.earlier.map(([s, t]) => `<div class="ic-prev"><span class="ic-chip ic-chip-${s === 'fixed' ? 'ok' : s === 'pushed back' ? 'warn' : 'muted'}">${e(s)}</span><span>${e(t)}</span></div>`).join('')}</div>`
      : ''

  // opts: btn (override label), noReason, hideChecks
  function card(c, o = {}) {
    const revising = c.revising
    const label = o.btn || (c.newCommits ? 'Open review' : postLabel(c))
    const main = revising ? '' : `<button type="button" class="ic-btn ic-btn-main ${label.startsWith('Post') ? 'is-post' : ''}">${e(label)}</button>`
    const body = revising
      ? `<div class="ic-revising">${ic('refresh-cw')}<span>The reviewer is revising this draft</span></div>`
      : `${c.newCommits ? `<div class="ic-revising">${ic('refresh-cw')}<span>New commits since this draft</span></div>` : ''}${since(c)}<div class="ic-excerpt">${e(c.excerpt)}</div>${checkList(c)}`
    const second = `<div class="ic-second"><button type="button" class="ic-link">Open review</button>${revising ? '' : '<button type="button" class="ic-link">Ask the reviewer</button>'}<button type="button" class="ic-iconbtn" aria-label="More">${ic('more-horizontal')}</button></div>`
    return {
      html: `<div class="ic-card${o.drag ? ' is-drag' : ''}">
        <div class="ic-band"><span class="ic-kind">${ic('git-pull-request')}${e(c.kind)}</span><span class="ic-ref">${e(c.repo)}#${c.n}</span><span class="ic-age">${e(c.author)} · ${e(c.waited)}</span></div>
        <div class="ic-cbody">
          <h2 class="ic-title">${e(c.title)}</h2>
          ${facts(c)}
          <div class="ic-verdict">${pill(c)}<span>${e(c.reason)}</span></div>
          ${body}
        </div>
        ${second}
        ${o.drag ? `<div class="ic-stamp">${e(postLabel(c))}</div>` : ''}
      </div>`,
      main,
      revising,
    }
  }

  const toast = (t, { undo = true, countdown = true } = {}) =>
    `<div class="ic-toast"><span>${e(t)}</span>${undo ? '<b>Undo</b>' : ''}${countdown ? '<i class="ic-count"></i>' : ''}</div>`

  const top = (n, undo) => `<div class="ic-top"><button type="button" class="ic-iconbtn" aria-label="Back to the list">${ic('x')}</button><span class="ic-left">${e(n)}</span><button type="button" class="ic-undo${undo ? '' : ' is-off'}">${ic('undo')}Undo</button></div>`

  const phone = (inner, extra = '') => `<div class="frame ic-frame ic-pframe"><div class="ic-screen ic-ph ${extra}">${inner}</div></div>`
  const desk = (inner) => `<div class="frame ic-frame ic-dframe"><div class="ic-screen ic-dk">${inner}</div></div>`

  // The phone deck: top bar, card, Later + main button, optional toast / sheet.
  function deck(c, { left, undo = false, o = {}, extra = '', after = '' } = {}) {
    const k = card(c, o)
    const bar = `<div class="ic-bar"><div class="ic-btns"><button type="button" class="ic-btn ic-btn-later">Later</button>${k.main}</div></div>`
    return phone(`${top(left, undo)}<div class="ic-stage">${k.html}</div>${bar}${after}`, extra)
  }

  // ── menu (C2) ────────────────────────────────────────────────────────
  const sheet = (items) =>
    `<div class="ic-scrim"></div><div class="ic-sheet" role="menu"><i class="ic-grab"></i>${items
      .map((i) => (i === '-' ? '<div class="ic-sep"></div>' : `<div class="ic-menuitem${i[2] === 'danger' ? ' is-danger' : ''}" role="menuitem">${ic(i[0])}<span>${e(i[1])}${i[3] ? `<em>${e(i[3])}</em>` : ''}</span></div>`))
      .join('')}</div>`
  const OPEN_GH = ['external-link', 'Open on GitHub ↗']
  const OPEN_CHAT = ['message-square', "Open the reviewer's chat"]
  const RERUN = ['refresh-cw', 'Rerun']
  const DISMISS = ['trash', 'Dismiss', 'danger']

  // ── caught up (C3) ───────────────────────────────────────────────────
  const caught = ({ line, putOff, undo, toastText, unconfigured }) => {
    const mid = unconfigured
      ? `<div class="ic-done"><div class="ic-bigicon">${ic('settings')}</div><h2>Inbox has no rules yet</h2><div class="ic-muted">Add a rule to start getting drafted reviews.</div></div><div class="ic-btns ic-btns-col"><button type="button" class="ic-btn ic-btn-main is-post">Open settings</button></div>`
      : `<div class="ic-done"><div class="ic-bigicon is-ok">${ic('check-circle')}</div><h2>Nothing to decide</h2><div class="ic-muted">${e(line)}</div></div>
        <div class="ic-btns ic-btns-col"><button type="button" class="ic-btn ic-btn-main is-post">Open list</button>${putOff ? '<button type="button" class="ic-btn ic-btn-later">Show put-off drafts</button>' : ''}</div>`
    return phone(`${top(unconfigured ? '' : '0 to decide', undo)}${mid}${toastText ? toast(toastText) : ''}`, 'ic-center')
  }

  // ── split view (S1) ──────────────────────────────────────────────────
  const QUEUE = [
    { c: FIX.re, age: '5 h' },
    { c: FIX.big, age: '3 h' },
    { c: FIX.quick, age: '1 h' },
    { c: FIX.own, age: '20 m' },
  ]
  const queue = (selected, tab = 'decide', rows = QUEUE) => {
    const counts = { decide: rows.length, progress: 3, other: 5 }
    const tabs = [['decide', 'To decide'], ['progress', 'In progress'], ['other', 'Other']]
      .map(([id, l]) => `<button type="button" role="tab"${id === tab ? ' aria-selected="true"' : ''}>${l} <span class="ic-count-n">${id === 'decide' ? rows.length : counts[id]}</span></button>`)
      .join('')
    const list = rows.length
      ? rows.map(({ c, age }) => `<div class="ic-row${selected === c.n ? ' is-sel' : ''}"><div class="ic-row-top"><span class="ic-ref">${e(c.repo)}#${c.n}</span></div>
          <div class="ic-row-title">${e(c.title)}</div><div class="ic-row-meta">${pill(c)}<span>${c.lines} lines · ${e(age)}</span></div></div>`).join('')
      : '<div class="ic-qempty">Nothing to decide</div>'
    return `<aside class="ic-queue"><div class="ic-qhead"><h1>Inbox</h1><span class="ic-muted">Cards</span></div><div class="ic-tabs" role="tablist">${tabs}</div><div class="ic-qlist">${list}</div>
      <div class="ic-keys"><kbd>J</kbd><kbd>K</kbd> move <kbd>P</kbd> post <kbd>L</kbd> later <kbd>O</kbd> GitHub <kbd>A</kbd> ask</div></aside>`
  }
  const brief = (c) => `<div class="ic-brief">
      <div class="ic-brief-top">${pill(c)}<span class="ic-brief-reason">${e(c.reason)}</span></div>
      ${c.newCommits ? `<div class="ic-reasonline">New commits since this draft</div>` : ''}
      <div class="ic-brief-check"><div class="ic-h">What to check</div>${c.check.length ? c.check.map((x) => `<div class="ic-item"><span class="ic-dot ic-dot-${x.sev}"></span><div><code>${e(x.loc)}</code> ${e(x.text)}</div></div>`).join('') : `<div class="ic-none">${ic('check')}Nothing to check</div>`}</div>
    </div>`
  const SUMMARY = {
    198: ['Totals moved into one module. Discount, tax and rounding now run in a fixed order.', 'The order differs from cart.ts, so a cart can show one total and charge another. Refunds round per line and will not add up to the charge.'],
    212: ['Two typos fixed in docs/deploy.md and the staging variable renamed to DEPLOY_ENV.', 'Nothing else changes; the preview renders the guide as expected.'],
    187: ['Retries now back off and stop after five attempts.', 'The two new commits touch the queue worker; check cancellation and 410 handling.'],
  }
  const review = (c, { tool = '' } = {}) => {
    const s = SUMMARY[c.n] || ['Mechanical changes.']
    return `<section class="ic-review">
      <header class="ic-rhead"><div><div class="ic-ref">${e(c.repo)}#${c.n} · ${e(c.author)} · ${e(c.waited)}</div><h2 class="ic-rtitle">${e(c.title)}</h2></div><button type="button" class="ic-link">Open on GitHub ${ic('external-link')}</button></header>
      ${brief(c)}
      <div class="ic-tabs ic-rtabs" role="tablist"><button type="button" role="tab" aria-selected="true">Summary</button><button type="button" role="tab">Code tour ${c.n === 198 ? 3 : 1}</button><button type="button" role="tab">Files ${c.files}</button><button type="button" role="tab">Description</button></div>
      <div class="ic-rbody">${s.map((p) => `<p>${e(p)}</p>`).join('')}</div>
      <footer class="ic-rbar"><button type="button" class="ic-btn ic-btn-later">Ask the reviewer</button><span class="ic-grow"></span><button type="button" class="ic-btn ic-btn-later">Later</button><button type="button" class="ic-btn ic-btn-main is-post">${e(postLabel(c))}</button></footer>
      ${tool}
    </section>`
  }
  const split = (selected, right, { tab, rows, tool = '' } = {}) => desk(`<div class="ic-split">${queue(selected, tab, rows)}<div class="ic-right">${right}</div></div>${tool}`)
  // the right side next to the queue is the card's brief over the review screen
  const rightFor = (c) => review(c)

  const emptyRight = `<div class="ic-done ic-done-wide"><div class="ic-bigicon is-ok">${ic('check-circle')}</div><h2>Nothing to decide</h2><div class="ic-muted">2 running · 1 queued</div><button type="button" class="ic-btn ic-btn-main is-post">Open list</button></div>`

  // ── states ───────────────────────────────────────────────────────────
  const states = {
    C1: [
      { id: 's1', caption: 'Small draft: docs approve at 94%', html: deck(FIX.quick, { left: '4 to decide' }),
        notes: ['Main button posts the draft as drafted. Swipe right does the same; swipe left is Later.'] },
      { id: 's2', caption: 'Big draft: request changes, 2 blockers, Post request changes', html: deck(FIX.big, { left: '3 to decide' }),
        notes: ['The blockers sit under What to check; Post still posts the drafted verdict.'] },
      { id: 's3', caption: 'Re-review: since your review, Post approve', html: deck(FIX.re, { left: '4 to decide' }) },
      { id: 's4', caption: 'Your own PR: Post comment', html: deck(FIX.own, { left: '1 to decide' }),
        notes: ['GitHub only takes a comment on your own PR.'] },
      { id: 's5', caption: 'Dragging right: the card shows Post approve', html: deck(FIX.quick, { left: '4 to decide', o: { drag: true } }) },
      { id: 's6', caption: 'Just posted: next card, toast counting down', html: deck(FIX.big, { left: '3 to decide', undo: true, after: toast('Posting approve on #212 · Undo', { undo: true }) }),
        notes: ['The toast waits 6 seconds, then the post goes through; Undo brings #212 back to the front.'] },
      { id: 's7', caption: 'New commits since the draft', html: deck({ ...FIX.quick, newCommits: true }, { left: '4 to decide' }),
        notes: ['The review screen then offers Move comments or Re-draft.'] },
      { id: 's8', caption: 'Checks failing', html: deck({ ...FIX.quick, checks: 'fail' }, { left: '4 to decide' }) },
      { id: 's9', caption: 'Posting failed: the card is back at the front', html: deck(FIX.quick, { left: '4 to decide', after: toast("Couldn't post on #212: the PR was closed.", { undo: false, countdown: false }) }) },
      { id: 's10', caption: 'The reviewer is revising this draft', html: deck({ ...FIX.big, revising: true }, { left: '3 to decide' }) },
    ],
    C2: [
      { id: 's1', caption: 'Bottom sheet on an approve draft', html: deck(FIX.quick, { left: '4 to decide', after: sheet([['check', 'Post as request changes'], ['check', 'Post as comment'], OPEN_GH, OPEN_CHAT, RERUN, '-', DISMISS]) }, ), },
      { id: 's2', caption: 'On a draft with blockers: approving over them is flagged', html: deck(FIX.big, { left: '3 to decide', after: sheet([['check', 'Post as approve', undefined, 'Approving over 2 blockers'], ['check', 'Post as comment'], OPEN_GH, OPEN_CHAT, RERUN, '-', DISMISS]) }) },
      { id: 's3', caption: 'Your own PR: no verdict items', html: deck(FIX.own, { left: '1 to decide', after: sheet([OPEN_GH, OPEN_CHAT, RERUN, '-', DISMISS]) }) },
    ],
    C3: [
      { id: 's1', caption: 'Empty after the last post, Undo still counting', html: caught({ line: '2 running · 1 queued', undo: true, toastText: 'Posting approve on #205 · Undo' }) },
      { id: 's2', caption: 'Empty with drafts put off', html: caught({ line: '2 running · 1 queued · 3 put off', putOff: true }) },
      { id: 's3', caption: 'Inbox not configured', html: caught({ unconfigured: true }) },
    ],
    S1: [
      { id: 's1', caption: 'Checkout rework selected: brief band, Summary tab', html: split(198, rightFor(FIX.big)) },
      { id: 's2', caption: 'A small approve selected: Nothing to check, P posts', html: split(212, rightFor(FIX.quick)),
        notes: ['P posts the drafted verdict; J/K or the arrows move; L is Later; O opens GitHub; A asks the reviewer.'] },
      { id: 's3', caption: 'To decide is empty', html: split(null, emptyRight, { rows: [] }) },
      { id: 's4', caption: 'P on a stale draft', html: split(198, rightFor({ ...FIX.big, newCommits: true }), { tool: toast('#198 has new commits since this draft. Move the comments or re-draft first.', { undo: false, countdown: false }) }) },
    ],
  }
  return { states }
}
