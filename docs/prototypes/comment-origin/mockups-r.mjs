// Area R — where a review comment's origin shows: the Comments tab, the Post confirm, the
// reviewer's chat and the posted review on GitHub. Anatomy from client/CommentCard.tsx,
// ReviewScreen.tsx (tabs, decision bar), PostReviewPopover.tsx and DraftChangeCard.tsx.
// Each frame holds the desktop pane (780) and the phone (390). Fictional data only.

const C = {
  tax: { id: 'c1', sev: 'blocker', path: 'src/checkout/totals.ts', line: 88, by: 'ai', body: 'Tax is applied after the discount here and before it in the cart, so totals differ by up to 1 cent.' },
  round: { id: 'c2', sev: 'minor', path: 'src/checkout/currency.ts', line: 41, by: 'asked', asked: 'why do we round every line and not the sum?', body: 'Each line is rounded, not the sum, so a refund may not match the charge.' },
  zero: { id: 'c3', sev: 'minor', path: 'tests/totals.test.ts', line: 12, by: 'confirmed', body: 'No test covers currencies without decimals, such as JPY.' },
  docs: { id: 'c4', sev: 'nit', path: 'docs/checkout.md', line: 30, by: 'ai', body: 'The example still shows the old field name.' },
  mine: { id: 'h1', sev: null, path: 'src/checkout/totals.ts', line: 120, by: 'yours', body: 'Nice cleanup, this was hard to follow before.' },
}
const ALL = [C.tax, C.round, C.zero, C.docs, C.mine]
const CHECKED = ALL.map((c) => (c.by === 'ai' ? { ...c, by: 'confirmed' } : c))

function build({ ic, esc, change }) {
  const e = esc
  const both = (desk, phone) => `<div class="frame ka-frame co-frame"><div class="co-pair"><div class="co-pane">${desk}</div><div class="co-pane co-phone">${phone}</div></div></div>`
  const twice = (draw) => both(draw(false), draw(true))

  // ── pieces ──
  const grade = (s) => `<span class="co-pill co-${s || 'note'}">${s || 'note'}</span>`
  const origin = (by) => by === 'ai' ? `<span class="co-pill co-o-ai"${change('new')}>AI</span>` : `<span class="co-pill co-yours"${by === 'yours' ? '' : change('new')}>yours</span>`
  const chips = (c) => {
    if (c.dropped) return ['Restore']
    if (c.by === 'yours') return ['Edit', 'Delete']
    return [...(c.by === 'ai' ? ['Keep'] : []), 'Edit', 'Drop', 'Ask about this']
  }
  const card = (c, o = {}) => `<div class="co-card${c.by !== 'ai' ? ' is-mine' : ''}${c.dropped ? ' is-dropped' : ''}">
    <div class="co-row">${grade(c.sev)}${origin(c.by)}<span class="co-path">${e(c.path)}:${c.line}</span>${c.was ? `<span class="co-muted"${change('removed')}>${c.was}</span>` : ''}${c.dropped ? '<span class="co-muted">dropped</span>' : ''}</div>
    <div class="co-body">${e(c.body)}</div>
    <div class="co-row">${chips(c).map((x) => `<span class="co-chip">${x}</span>`).join('')}</div></div>`
  const bar = (list, phone) => {
    const live = list.filter((c) => !c.dropped)
    const open = live.filter((c) => c.by === 'ai').length
    return `<div class="co-bar">${phone ? '' : '<span class="co-btn">Ask the reviewer</span>'}<u>${live.length} comment${live.length === 1 ? '' : 's'}${open ? `<span${change('new')}> · ${open} from AI</span>` : ''} · Preview</u><i></i><span class="co-btn co-post">Post request changes</span></div>`
  }
  const tabs = (n) => `<div class="co-tabs"><span>Summary</span><span>Code tour</span><span>Files 14</span><b>Comments ${n}</b><span>GitHub</span></div>`
  const review = (list, phone, o = {}) => `${tabs(list.length)}<div class="co-list">${list.map((c) => card(c, o)).join('')}</div>${bar(list, phone)}`

  const confirm = (open, n = 5) => `<div class="co-chatbg"><div class="co-pop">
    <div>Post the review as <b class="co-danger">request-changes</b>?</div>
    <div class="co-muted">${n} comments${open ? `<span${change('new')}> · ${open} from AI</span>` : ''}</div>
    <div class="co-muted">To change the verdict or the comments, open the review.</div>
    <div class="co-row co-end"><span class="co-chip">Cancel</span><span class="co-btn">Post</span><span class="co-btn co-post">Post &amp; archive</span></div></div>
    <div class="co-composer"><span class="co-chip">${ic('check')}Review</span></div></div>`

  const said = (t) => `<div class="co-said">${e(t)}</div>`
  const tool = (title, rows) => `<div class="co-card"><div class="co-muted">${title}</div>${rows}<div class="co-row co-end"><span class="co-chip">Open review</span></div></div>`
  const added = (c) => `<div class="co-row"><b>+ Added</b><span class="co-muted">${c.id}</span><span class="co-path">${e(c.path)}:${c.line}</span>${grade(c.sev)}${origin(c.by)}</div><div class="co-body">${e(c.body)}</div>`

  // ── GitHub ── only AI comments carry a line
  const badge = { blocker: '🚨', minor: '⚠️', nit: '🎨' }
  const ghComment = (c) => `<div class="co-ghc"><div class="co-ghp">${e(c.path)}:${c.line}</div><div class="co-ghb"><b>mira-k</b><p>${c.sev ? `${badge[c.sev]} <b>${c.sev}</b> — ` : ''}${e(c.body)}</p>${c.by === 'ai' ? `<small${change('new')}>🤖 AI comment</small>` : ''}</div></div>`
  const OLD = 'Drafted with an AI reviewer; read, edited and sent by a human.'
  const gh = (list, footer) => `<div class="co-gh"><div class="co-ghr"><div class="co-ghh"><b>mira-k</b> requested changes</div><div class="co-ghb"><p>Totals change for carts with several currencies, and nothing tests it.</p><small${change('removed')}>${OLD}</small><small${change('changed')}>${footer}</small></div></div>${list.map((c) => ghComment(c)).join('')}</div>`
  const MIXED = 'Drafted with an AI reviewer and sent by a human. Comments marked AI are the AI’s own findings.'

  return { twice, review, confirm, said, tool, added, gh, MIXED }
}

export function reviewStates(kit) {
  const { twice, review, confirm, said, tool, added, gh, MIXED } = build(kit)
  const { change } = kit
  const nothing = [C.tax, C.docs]
  return {
    R1: { name: 'Comments tab', states: [
      { id: 's1', caption: 'Five comments, two from AI', html: twice((p) => review(ALL.map((c) => (c.id === 'c3' ? { ...c, was: 'kept' } : c)), p)), notes: ['Keep on an AI comment turns its label into yours, in place.'] },
      { id: 's2', caption: 'No AI comments left: the count is gone', html: twice((p) => review(CHECKED, p)) },
      { id: 's4', caption: 'An AI finding dropped: it leaves the count', html: twice((p) => review([{ ...C.docs, dropped: true }, C.tax, C.round], p)) },
    ], unused: 's3 (quotes dropped, decision 3)' },
    R2: { name: 'Post confirm', states: [
      { id: 's1', caption: 'Two comments from AI', html: twice(() => confirm(2)), notes: ['The count is information: Post works the same.'] },
      { id: 's2', caption: 'No AI comments', html: twice(() => confirm(0)) },
    ] },
    R3: { name: 'Reviewer chat', states: [
      { id: 's1', caption: 'A question becomes a comment', html: twice(() => `<div class="co-chat">${said(C.round.asked)}${tool('Review draft revised', added(C.round))}</div>`), notes: ['The AI says it was asked when it adds the comment.'] },
      { id: 's2', caption: 'A re-review tries to drop it', html: twice(() => `<div class="co-chat">${said('The PR has new commits. Check them against your draft.')}${tool('Review draft revised', `${added(C.docs)}<div class="co-warn"${change('new')}>Refused c2: you asked for this comment</div>`)}</div>`) },
    ] },
    R4: { name: 'Review on GitHub', states: [
      { id: 's1', caption: 'Some comments from AI', html: twice(() => gh(ALL, MIXED)) },
      { id: 's2', caption: 'No AI comments', html: twice(() => gh(CHECKED, 'Drafted with an AI reviewer and sent by a human.')) },
      { id: 's3', caption: 'Only AI comments', html: twice(() => gh(nothing, MIXED)) },
    ] },
  }
}
