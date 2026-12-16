// Area C — the card deck on a phone, with Next. Anatomy as in docs/prototypes/inbox-cards (top bar,
// header band, card body, footer) and client/InboxDeck.tsx. Phone frames 390 px. Fictional data only.

export const DECK_NEXT_ICONS = {
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  'more-horizontal': '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  'git-pull-request': '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" x2="6" y1="9" y2="21"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'chevron-left': '<path d="m15 18-6-6 6-6"/>',
}

const VERDICT = {
  approve: { label: 'Approve', tone: 'success' },
  'request changes': { label: 'Request changes', tone: 'error' },
}

const FIX = {
  big: {
    kind: 'Review', repo: 'acme/shop-api', n: 198, author: 'tomek-w', waited: '3 h',
    title: 'Rework checkout totals', lines: 640, files: 14,
    verdict: 'request changes', conf: 71, reason: 'Totals change for multi-currency carts and nothing covers it.',
    excerpt: 'Moves discount, tax and rounding into one totals module. Tax and discount now apply in a different order than in the cart.',
    check: [
      { sev: 'blocker', loc: 'src/checkout/totals.ts:88', text: 'Tax is applied after the discount here and before it in cart.ts.' },
      { sev: 'blocker', loc: 'src/checkout/currency.ts:41', text: 'Rounds each line, not the sum; refunds will not match the charge.' },
    ],
  },
  quick: {
    kind: 'Review', repo: 'acme/shop-api', n: 212, author: 'mira-k', waited: '1 h',
    title: 'Fix typo in deploy docs', lines: 14, files: 1,
    verdict: 'approve', conf: 94, reason: 'Docs only; the wording now matches deploy.sh.',
    excerpt: 'Corrects two typos in the deploy guide and renames the staging variable to match the script.',
    check: [],
  },
  re: {
    kind: 'Re-review', repo: 'acme/shop-web', n: 187, author: 'devon-r', waited: '5 h',
    title: 'Retry failed webhook deliveries', lines: 96, files: 5,
    verdict: 'approve', conf: 82, reason: 'Backoff is fixed; two new spots need a second look.',
    excerpt: 'The retry loop now backs off and gives up after five attempts.',
    check: [{ sev: 'comment', loc: 'src/webhooks/worker.ts:57', text: 'The retry timer is not cleared when the job is cancelled.' }],
  },
}

export function deckNextMockups(kit) {
  const marked = build(kit)
  const plain = build(kit.unmarked)
  const { big, quick, re } = FIX
  return {
    C1: {
      name: 'Review card',
      states: [
        { id: 's1', caption: 'Three cards to decide: Later, › and the main button', html: marked.deck(re, { left: '3 to decide' }), notes: ['› moves on without saving anything: the list, the sidebar count and other devices stay the same.'] },
        { id: 's2', caption: 'After › — the next card is up and Undo is lit; the count stays 3', html: marked.deck(big, { left: '3 to decide', undo: true }) },
        { id: 's3', caption: 'A long verdict — "Post request changes" still fits beside ›', html: marked.deck(big, { left: '3 to decide' }), notes: ['On a narrower phone the label shrinks a little instead of being cut off.'] },
        { id: 's4', caption: 'One card left — no ›', html: marked.deck(quick, { left: '1 to decide', next: false }) },
        { id: 's5', caption: 'Pressed › on every card — the first one skipped is up again', html: marked.deck(re, { left: '3 to decide', undo: true }), notes: ['A new draft that arrives meanwhile is dealt ahead of the skipped cards.'] },
      ],
    },
    Q1: [
      { id: 's1', step: 'You are on #198 and want #212 first.', cells: { a: plain.deck(big, { left: '3 to decide' }), b: plain.deck(big, { left: '3 to decide', footer: 'text' }), c: plain.deck(big, { left: '1 of 3', footer: 'none', arrows: true }) } },
      { id: 's2', step: 'You moved on: #212 is up.', cells: { a: plain.deck(quick, { left: '3 to decide', undo: true }), b: plain.deck(quick, { left: '3 to decide', undo: true, footer: 'text' }), c: plain.deck(quick, { left: '2 of 3', undo: true, footer: 'none', arrows: true }) } },
    ],
    Q2: [
      { id: 's1', step: 'You move on from #198 with one thumb.', cells: { a: plain.deck(big, { left: '3 to decide', pressed: true }), b: plain.deck(big, { left: '3 to decide', drag: 'up' }) } },
    ],
    Q3: [
      { id: 's1', step: 'You skip #198 and close the app.', cells: { a: plain.deck(quick, { left: '3 to decide', undo: true }), b: plain.deck(quick, { left: '3 to decide', undo: true }) } },
      { id: 's2', step: 'An hour later you open the cards again.', cells: { a: plain.deck(big, { left: '3 to decide' }), b: plain.deck(quick, { left: '3 to decide' }) } },
    ],
  }
}

function build({ ic, esc: e, change = () => '', marks = true }) {
  const mark = (kind) => (marks ? change(kind) : '')
  const pill = (c) => {
    const v = VERDICT[c.verdict]
    return `<span class="ic-pill ic-pill-${v.tone}">${e(v.label)} ${c.conf}%</span>`
  }
  const checkList = (c) =>
    c.check.length
      ? `<div class="ic-sec"><div class="ic-h">What to check</div>${c.check.map((x) => `<div class="ic-item"><span class="ic-dot ic-dot-${x.sev}"></span><div><code>${e(x.loc)}</code><p>${e(x.text)}</p></div></div>`).join('')}</div>`
      : ''
  const card = (c, drag) => `<div class="ic-card${drag ? ' dn-drag-up' : ''}">
      <div class="ic-band"><span class="ic-kind">${ic('git-pull-request')}${e(c.kind)}</span><span class="ic-ref">${e(c.repo)}#${c.n}</span><span class="ic-age">${e(c.author)} · ${e(c.waited)}</span></div>
      <div class="ic-cbody">
        <h2 class="ic-title">${e(c.title)}</h2>
        <div class="ic-facts"><span>${c.lines} lines</span><i>·</i><span>${c.files} file${c.files > 1 ? 's' : ''}</span><i>·</i><span class="ic-ok">checks ✓</span></div>
        <div class="ic-verdict">${pill(c)}<span>${e(c.reason)}</span></div>
        <div class="ic-excerpt">${e(c.excerpt)}</div>
        ${checkList(c)}
      </div>
      <div class="ic-second"><button type="button" class="ic-link">Open review</button><button type="button" class="ic-link">Ask the reviewer</button><button type="button" class="ic-iconbtn" aria-label="More">${ic('more-horizontal')}</button></div>
      ${drag ? '<div class="dn-stamp">Next</div>' : ''}
    </div>`
  const top = (left, undo, arrows) => {
    const middle = arrows
      ? `<span class="ic-left dn-pager"><button type="button" class="ic-iconbtn" aria-label="Back">${ic('chevron-left')}</button>${e(left)}<button type="button" class="ic-iconbtn" aria-label="Next">${ic('chevron-right')}</button></span>`
      : `<span class="ic-left">${e(left)}</span>`
    return `<div class="ic-top"><button type="button" class="ic-iconbtn" aria-label="Back to the list">${ic('x')}</button>${middle}<button type="button" class="ic-undo${undo ? '' : ' is-off'}">${ic('undo')}Undo</button></div>`
  }
  const postLabel = (c) => `Post ${c.verdict}`
  // footer: 'icon' (› between Later and Post), 'text' ("Next" between them), 'none' (Later and Post only).
  function deck(c, { left, undo = false, next = true, footer = 'icon', arrows = false, pressed = false, drag = null } = {}) {
    const later = `<button type="button" class="ic-btn ic-btn-later ${footer === 'icon' ? 'dn-hug' : ''}"${footer === 'icon' ? mark('changed') : ''}>Later</button>`
    const nextBtn = !next || footer === 'none'
      ? ''
      : footer === 'text'
        ? `<button type="button" class="ic-btn ic-btn-later">Next</button>`
        : `<button type="button" class="ic-btn dn-next${pressed ? ' is-pressed' : ''}" aria-label="Next"${mark('new')}>${ic('chevron-right')}</button>`
    const main = `<button type="button" class="ic-btn ic-btn-main is-post dn-main">${e(postLabel(c))}</button>`
    const bar = `<div class="ic-bar"><div class="ic-btns${footer === 'text' ? ' dn-three' : ''}">${later}${nextBtn}${main}</div></div>`
    return `<div class="frame ic-frame ic-pframe"><div class="ic-screen ic-ph">${top(left, undo, arrows)}<div class="ic-stage">${card(c, drag === 'up')}</div>${bar}</div></div>`
  }
  return { deck }
}
