// Area R — where a review comment's origin shows: the Comments tab, the
// reviewer's chat and the posted review on GitHub. Anatomy from client/CommentCard.tsx,
// ReviewScreen.tsx (tabs, decision bar) and DraftChangeCard.tsx.
// Each frame holds the desktop pane (780) and the phone (390). Fictional data only.

const C = {
  tax: { id: 'c1', sev: 'blocker', path: 'src/checkout/totals.ts', line: 88, by: 'ai', body: 'Tax is applied after the discount here and before it in the cart, so totals differ by up to 1 cent.' },
  round: { id: 'c2', sev: 'minor', path: 'src/checkout/currency.ts', line: 41, by: 'asked', asked: 'why do we round every line and not the sum?', body: 'Each line is rounded, not the sum, so a refund may not match the charge.' },
  zero: { id: 'c3', sev: 'minor', path: 'tests/totals.test.ts', line: 12, by: 'ai', body: 'No test covers currencies without decimals, such as JPY.' },
  docs: { id: 'c4', sev: 'nit', path: 'docs/checkout.md', line: 30, by: 'ai', body: 'The example still shows the old field name.' },
  mine: { id: 'h1', sev: null, path: 'src/checkout/totals.ts', line: 120, by: 'yours', body: 'Nice cleanup, this was hard to follow before.' },
}
const ALL = [C.tax, C.round, C.zero, C.docs, C.mine]

function build({ ic, esc, change }) {
  const e = esc
  const both = (desk, phone) => `<div class="frame ka-frame co-frame"><div class="co-pair"><div class="co-pane">${desk}</div><div class="co-pane co-phone">${phone}</div></div></div>`
  const twice = (draw) => both(draw(false), draw(true))

  // ── pieces ──
  const grade = (s) => `<span class="co-pill co-${s || 'note'}">${s || 'note'}</span>`
  const origin = (by) => (by === 'ai' ? '' : `<span class="co-pill co-yours"${by === 'yours' ? '' : change('new')}>yours</span>`)
  const chips = (c) => (c.by === 'yours' ? ['Edit', 'Delete'] : [...(c.by === 'ai' ? ['Keep'] : []), 'Edit', 'Drop', 'Ask about this'])
  const card = (c) => `<div class="co-card${c.by !== 'ai' ? ' is-mine' : ''}">
    <div class="co-row">${grade(c.sev)}${origin(c.by)}<span class="co-path">${e(c.path)}:${c.line}</span></div>
    <div class="co-body">${e(c.body)}</div>
    <div class="co-row">${chips(c).map((x) => `<span class="co-chip">${x}</span>`).join('')}</div></div>`
  const bar = (list, phone) => `<div class="co-bar">${phone ? '' : '<span class="co-btn">Ask the reviewer</span>'}<u>${list.length} comments · Preview</u><i></i><span class="co-btn co-post">Post request changes</span></div>`
  const tabs = (n) => `<div class="co-tabs"><span>Summary</span><span>Code tour</span><span>Files 14</span><b>Comments ${n}</b><span>GitHub</span></div>`
  const review = (list, phone) => `${tabs(list.length)}<div class="co-list">${list.map((c) => card(c)).join('')}</div>${bar(list, phone)}`

  const said = (t) => `<div class="co-said">${e(t)}</div>`
  const tool = (title, rows) => `<div class="co-card"><div class="co-muted">${title}</div>${rows}<div class="co-row co-end"><span class="co-chip">Open review</span></div></div>`
  const added = (c) => `<div class="co-row"><b>+ Added</b><span class="co-muted">${c.id}</span><span class="co-path">${e(c.path)}:${c.line}</span>${grade(c.sev)}${origin(c.by)}</div><div class="co-body">${e(c.body)}</div>`

  // ── GitHub ── only comments a human raised carry a line
  const badge = { blocker: '🚨', minor: '⚠️', nit: '🎨' }
  const ghComment = (c) => `<div class="co-ghc"><div class="co-ghp">${e(c.path)}:${c.line}</div><div class="co-ghb"><b>mira-k</b><p>${c.sev ? `${badge[c.sev]} <b>${c.sev}</b> — ` : ''}${e(c.body)}</p>${c.by !== 'ai' ? `<small${change('new')}>👤 Raised by a human</small>` : ''}</div></div>`
  const OLD = 'Drafted with an AI reviewer; read, edited and sent by a human.'
  const gh = (list, footer) => `<div class="co-gh"><div class="co-ghr"><div class="co-ghh"><b>mira-k</b> requested changes</div><div class="co-ghb"><p>Totals change for carts with several currencies, and nothing tests it.</p><small${change('removed')}>${OLD}</small><small${change('changed')}>${footer}</small></div></div>${list.map((c) => ghComment(c)).join('')}</div>`
  const MIXED = 'Drafted with an AI reviewer and sent by a human. Comments a human raised say so.'

  return { twice, review, said, tool, added, gh, MIXED }
}

export function reviewStates(kit) {
  const { twice, review, said, tool, added, gh, MIXED } = build(kit)
  const { change } = kit
  return {
    R1: { name: 'Comments tab', states: [
      { id: 's1', caption: 'Five comments: one asked for in the chat, one typed', html: twice((p) => review(ALL, p)) },
    ], unused: 's2, s4 (no count, decision 4), s3 (no quotes, decision 3)' },
    R3: { name: 'Reviewer chat', states: [
      { id: 's1', caption: 'A question becomes a comment', html: twice(() => `<div class="co-chat">${said(C.round.asked)}${tool('Review draft revised', added(C.round))}</div>`), notes: ['The AI says it was asked when it adds the comment.'] },
      { id: 's2', caption: 'A re-review tries to drop it', html: twice(() => `<div class="co-chat">${said('The PR has new commits. Check them against your draft.')}${tool('Review draft revised', `${added(C.docs)}<div class="co-warn"${change('new')}>Refused c2: you asked for this comment</div>`)}</div>`) },
    ] },
    R4: { name: 'Review on GitHub', states: [
      { id: 's1', caption: 'Two comments raised by a human', html: twice(() => gh(ALL, MIXED)) },
      { id: 's3', caption: 'Only AI comments', html: twice(() => gh([C.tax, C.docs], 'Drafted with an AI reviewer and sent by a human.')) },
    ], unused: 's2 (everything confirmed: confirming is no longer shown, decision 4)' },
  }
}
