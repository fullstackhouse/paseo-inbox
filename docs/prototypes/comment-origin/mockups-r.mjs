// Area R — where a review comment's origin shows: the Comments tab, the Post confirm, the
// reviewer's chat and the posted review on GitHub. Anatomy from client/CommentCard.tsx,
// ReviewScreen.tsx (tabs, decision bar), PostReviewPopover.tsx and DraftChangeCard.tsx.
// Each frame holds the desktop pane (780) and the phone (390). Fictional data only.

const C = {
  tax: { id: 'c1', sev: 'blocker', path: 'src/checkout/totals.ts', line: 88, by: 'ai', body: 'Tax is applied after the discount here and before it in the cart, so totals differ by up to 1 cent.' },
  round: { id: 'c2', sev: 'minor', path: 'src/checkout/currency.ts', line: 41, by: 'asked', quote: 'why do we round every line and not the sum?', body: 'Each line is rounded, not the sum, so a refund may not match the charge.' },
  zero: { id: 'c3', sev: 'minor', path: 'tests/totals.test.ts', line: 12, by: 'confirmed', body: 'No test covers currencies without decimals, such as JPY.' },
  docs: { id: 'c4', sev: 'nit', path: 'docs/checkout.md', line: 30, by: 'ai', body: 'The example still shows the old field name.' },
  mine: { id: 'h1', sev: null, path: 'src/checkout/totals.ts', line: 120, by: 'yours', body: 'Nice cleanup, this was hard to follow before.' },
}
const ALL = [C.tax, C.round, C.zero, C.docs, C.mine]
const CHECKED = ALL.map((c) => (c.by === 'ai' ? { ...c, by: 'confirmed' } : c))
const LONG = { ...C.round, quote: 'why do we round every line and not the sum? I remember we had a problem with refunds last spring where the customer got one cent less, and support had to fix each one by hand' }

function build({ ic, esc, change }) {
  const e = esc
  const both = (desk, phone) => `<div class="frame ka-frame co-frame"><div class="co-pair"><div class="co-pane">${desk}</div><div class="co-pane co-phone">${phone}</div></div></div>`
  const twice = (draw) => both(draw(false), draw(true))
  const single = (html) => `<div class="frame ka-frame co-frame"><div class="co-pair"><div class="co-pane co-cell">${html}</div></div></div>`

  // ── pieces ──
  const grade = (s) => `<span class="co-pill co-${s || 'note'}">${s || 'note'}</span>`
  const ORIGIN = { ai: 'AI only', asked: 'You asked', confirmed: 'Confirmed' }
  const origin = (by) => (by === 'yours' ? '<span class="co-pill co-yours">yours</span>' : `<span class="co-pill co-o-${by}"${change('new')}>${by === 'confirmed' ? ic('check') : ''}${ORIGIN[by]}</span>`)
  const quote = (q, open) => `<div class="co-quote${open ? ' is-open' : ''}"${change('new')}>“${e(q)}”</div>`
  const chips = (c) => {
    if (c.dropped) return ['Restore']
    if (c.by === 'yours') return ['Edit', 'Delete']
    return [...(c.by === 'ai' || c.by === 'asked' ? ['Keep'] : []), 'Edit', 'Drop', 'Ask about this']
  }
  const card = (c, o = {}) => `<div class="co-card${c.by === 'yours' ? ' is-mine' : ''}${c.dropped ? ' is-dropped' : ''}">
    <div class="co-row">${grade(c.sev)}${origin(c.by)}<span class="co-path">${e(c.path)}:${c.line}</span>${c.was ? `<span class="co-muted"${change('removed')}>${c.was}</span>` : ''}${c.dropped ? '<span class="co-muted">dropped</span>' : ''}</div>
    ${c.quote ? quote(c.quote, o.open) : ''}
    <div class="co-body">${e(c.body)}</div>
    <div class="co-row">${chips(c).map((x) => `<span class="co-chip">${x}</span>`).join('')}</div></div>`
  const bar = (list, phone) => {
    const live = list.filter((c) => !c.dropped)
    const open = live.filter((c) => c.by === 'ai').length
    return `<div class="co-bar">${phone ? '' : '<span class="co-btn">Ask the reviewer</span>'}<u>${live.length} comment${live.length === 1 ? '' : 's'}${open ? `<span${change('new')}> · ${open} not checked</span>` : ''} · Preview</u><i></i><span class="co-btn co-post">Post request changes</span></div>`
  }
  const tabs = (n) => `<div class="co-tabs"><span>Summary</span><span>Code tour</span><span>Files 14</span><b>Comments ${n}</b><span>GitHub</span></div>`
  const review = (list, phone, o = {}) => `${tabs(list.length)}<div class="co-list">${o.grouped ? group(list) : list.map((c) => card(c, o)).join('')}</div>${bar(list, phone)}`
  const group = (list) => {
    const open = list.filter((c) => c.by === 'ai')
    const rest = list.filter((c) => c.by !== 'ai')
    return `${open.length ? `<div class="co-h">Not checked by you · ${open.length}</div>${open.map((c) => card(c)).join('')}` : ''}<div class="co-h">Yours and confirmed · ${rest.length}</div>${rest.map((c) => card(c)).join('')}`
  }

  const confirm = (open, n = 5) => `<div class="co-chatbg"><div class="co-pop">
    <div>Post the review as <b class="co-danger">request-changes</b>?</div>
    <div class="co-muted">${n} comments${open ? `<span${change('new')}> · ${open} not checked by you</span>` : ''}</div>
    <div class="co-muted">To change the verdict or the comments, open the review.</div>
    <div class="co-row co-end"><span class="co-chip">Cancel</span><span class="co-btn">Post</span><span class="co-btn co-post">Post &amp; archive</span></div></div>
    <div class="co-composer"><span class="co-chip">${ic('check')}Review</span></div></div>`

  const said = (t) => `<div class="co-said">${e(t)}</div>`
  const tool = (title, rows) => `<div class="co-card"><div class="co-muted">${title}</div>${rows}<div class="co-row co-end"><span class="co-chip">Open review</span></div></div>`
  const added = (c) => `<div class="co-row"><b>+ Added</b><span class="co-muted">${c.id}</span><span class="co-path">${e(c.path)}:${c.line}</span>${grade(c.sev)}${c.by === 'asked' ? origin('asked') : ''}</div>${c.quote ? quote(c.quote) : ''}<div class="co-body">${e(c.body)}</div>`

  // ── GitHub ── mode: 'human' marks raised and confirmed, 'every' marks all, 'count' marks none
  const LINE = { asked: 'Raised by a human', yours: 'Raised by a human', confirmed: 'Found by AI, confirmed by a human', ai: 'Found by AI, not checked by a human' }
  const badge = { blocker: '🚨', minor: '⚠️', nit: '🎨' }
  const ghComment = (c, mode) => `<div class="co-ghc"><div class="co-ghp">${e(c.path)}:${c.line}</div><div class="co-ghb"><b>mira-k</b><p>${c.sev ? `${badge[c.sev]} <b>${c.sev}</b> — ` : ''}${e(c.body)}</p>${mode === 'every' || (mode === 'human' && c.by !== 'ai') ? `<small${change('new')}>${LINE[c.by]}</small>` : ''}</div></div>`
  const OLD = 'Drafted with an AI reviewer; read, edited and sent by a human.'
  const gh = (list, footer, mode = 'human') => `<div class="co-gh"><div class="co-ghr"><div class="co-ghh"><b>mira-k</b> requested changes</div><div class="co-ghb"><p>Totals change for carts with several currencies, and nothing tests it.</p><small${change('removed')}>${OLD}</small><small${change('changed')}>${footer}</small></div></div>${list.map((c) => ghComment(c, mode)).join('')}</div>`
  const MIXED = 'Drafted with an AI reviewer and sent by a human. Comments a human raised or confirmed say so; the others are AI findings.'

  return { e, twice, single, card, review, confirm, said, tool, added, gh, MIXED }
}

export function reviewStates(kit) {
  const { twice, review, confirm, said, tool, added, gh, MIXED } = build(kit)
  const { change } = kit
  const nothing = [C.tax, C.docs]
  return {
    R1: { name: 'Comments tab', states: [
      { id: 's1', caption: 'Five comments, two not checked', html: twice((p) => review(ALL.map((c) => (c.id === 'c3' ? { ...c, was: 'kept' } : c)), p)), notes: ['Keep on an AI only comment turns its label into Confirmed in place.', 'Keep on a You asked comment only hides the button; the label stays.'] },
      { id: 's2', caption: 'Everything checked: the count is gone', html: twice((p) => review(CHECKED, p)) },
      { id: 's3', caption: 'A long quote, opened with a tap', html: twice((p) => review([LONG], p, { open: true })) },
      { id: 's4', caption: 'An AI finding dropped: it leaves the count', html: twice((p) => review([{ ...C.docs, dropped: true }, C.tax, C.round], p)) },
    ] },
    R2: { name: 'Post confirm', states: [
      { id: 's1', caption: 'Two comments not checked', html: twice(() => confirm(2)), notes: ['The count is information: Post works the same.'] },
      { id: 's2', caption: 'Everything checked', html: twice(() => confirm(0)) },
    ] },
    R3: { name: 'Reviewer chat', states: [
      { id: 's1', caption: 'A question becomes a comment', html: twice(() => `<div class="co-chat">${said(C.round.quote)}${tool('Review draft revised', added(C.round))}</div>`), notes: ['The AI passes the quote when it adds the comment.'] },
      { id: 's2', caption: 'A re-review tries to drop it', html: twice(() => `<div class="co-chat">${said('The PR has new commits. Check them against your draft.')}${tool('Review draft revised', `${added(C.docs)}<div class="co-warn"${change('new')}>Refused c2: you asked for this comment</div>`)}</div>`) },
    ] },
    R4: { name: 'Review on GitHub', states: [
      { id: 's1', caption: 'Some comments checked, some not', html: twice(() => gh(ALL, MIXED)) },
      { id: 's2', caption: 'Everything checked', html: twice(() => gh(CHECKED, 'Drafted with an AI reviewer. A human raised or confirmed every comment.')) },
      { id: 's3', caption: 'Nothing checked', html: twice(() => gh(nothing, 'Drafted with an AI reviewer and sent by a human, who didn’t check each comment.')) },
    ] },
  }
}

export function reviewComparisons(kit) {
  const { single, review, gh, MIXED } = build(kit.unmarked)
  const three = [C.tax, C.round, C.zero]
  const kept = ALL.map((c) => (c.id === 'c1' ? { ...c, by: 'confirmed' } : c))
  return {
    Q1: [{ id: 's1', step: 'Tomek opens the review.', cells: {
      a: single(gh(three, MIXED)),
      b: single(gh(three, 'Drafted with an AI reviewer and sent by a human.', 'every')),
      c: single(gh(three, 'Drafted with an AI reviewer and sent by a human. A human raised or confirmed 2 of 3 comments.', 'count')),
    } }],
    Q2: [
      { id: 's1', step: 'Mira opens the Comments tab.', cells: { a: single(review(ALL, true)), b: single(review(ALL, true, { grouped: true })) } },
      { id: 's2', step: 'Mira presses Keep on the first comment.', cells: { a: single(review(kept, true)), b: single(review(kept, true, { grouped: true })) } },
    ],
  }
}
