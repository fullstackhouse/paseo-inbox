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
  const { deck } = build(kit)
  const { big, quick, re } = FIX
  return {
    C1: {
      name: 'Review card',
      states: [
        { id: 's1', caption: 'Three cards — ‹ 1 of 3 ›, Back off on the first', html: deck(re, { at: 1, of: 3 }), notes: ['‹ and › move on without saving anything: the list, the sidebar count and other devices stay the same.'] },
        { id: 's2', caption: 'After › — 2 of 3, both arrows on', html: deck(big, { at: 2, of: 3 }) },
        { id: 's4', caption: 'One card left — 1 of 1, both arrows off', html: deck(quick, { at: 1, of: 1 }) },
        { id: 's6', caption: 'The last card — 3 of 3, Next off', html: deck(quick, { at: 3, of: 3 }) },
        { id: 's7', caption: 'Posted 3 of 3 — the card before it is up, 2 of 2', html: deck(big, { at: 2, of: 2, undo: true, toast: 'Posting approve on #212' }), notes: ['Undo brings #212 back on screen, at 3 of 3.'] },
      ],
      unused: 's3, s5 (Q1 decided: (c); the footer stays as today and Next no longer cycles)',
    },
  }
}

function build({ ic, esc: e, change }) {
  const pill = (c) => {
    const v = VERDICT[c.verdict]
    return `<span class="ic-pill ic-pill-${v.tone}">${e(v.label)} ${c.conf}%</span>`
  }
  const checkList = (c) =>
    c.check.length
      ? `<div class="ic-sec"><div class="ic-h">What to check</div>${c.check.map((x) => `<div class="ic-item"><span class="ic-dot ic-dot-${x.sev}"></span><div><code>${e(x.loc)}</code><p>${e(x.text)}</p></div></div>`).join('')}</div>`
      : ''
  const card = (c) => `<div class="ic-card">
      <div class="ic-band"><span class="ic-kind">${ic('git-pull-request')}${e(c.kind)}</span><span class="ic-ref">${e(c.repo)}#${c.n}</span><span class="ic-age">${e(c.author)} · ${e(c.waited)}</span></div>
      <div class="ic-cbody">
        <h2 class="ic-title">${e(c.title)}</h2>
        <div class="ic-facts"><span>${c.lines} lines</span><i>·</i><span>${c.files} file${c.files > 1 ? 's' : ''}</span><i>·</i><span class="ic-ok">checks ✓</span></div>
        <div class="ic-verdict">${pill(c)}<span>${e(c.reason)}</span></div>
        <div class="ic-excerpt">${e(c.excerpt)}</div>
        ${checkList(c)}
      </div>
      <div class="ic-second"><button type="button" class="ic-link">Open review</button><button type="button" class="ic-link">Ask the reviewer</button><button type="button" class="ic-iconbtn" aria-label="More">${ic('more-horizontal')}</button></div>
    </div>`
  const arrow = (name, label, on) => `<button type="button" class="ic-iconbtn${on ? '' : ' dn-off'}" aria-label="${label}">${ic(name)}</button>`
  const top = (at, of, undo) =>
    `<div class="ic-top"><button type="button" class="ic-iconbtn" aria-label="Back to the list">${ic('x')}</button><span class="ic-left dn-pager"${change('changed')}>${arrow('chevron-left', 'Back', at > 1)}${at} of ${of}${arrow('chevron-right', 'Next', at < of)}</span><button type="button" class="ic-undo${undo ? '' : ' is-off'}">${ic('undo')}Undo</button></div>`
  const postLabel = (c) => `Post ${c.verdict}`
  function deck(c, { at, of, undo = false, toast = null }) {
    const bar = `<div class="ic-bar"><div class="ic-btns"><button type="button" class="ic-btn ic-btn-later">Later</button><button type="button" class="ic-btn ic-btn-main is-post">${e(postLabel(c))}</button></div></div>`
    const note = toast ? `<div class="ic-toast"><span>${e(toast)}</span><b>Undo</b><i class="ic-count"></i></div>` : ''
    return `<div class="frame ic-frame ic-pframe"><div class="ic-screen ic-ph">${top(at, of, undo)}<div class="ic-stage">${card(c)}</div>${bar}${note}</div></div>`
  }
  return { deck }
}
