// Inbox tabs — mockups for area B (the Inbox on a phone, 390 px).
//
// B1 is A1's queue at full width (client/InboxSplit.tsx anatomy, renderers and fixtures from
// mockups-a.mjs); its removed marks are today's phone List (client/InboxScreen.tsx `InboxList`). B2
// is the card deck (client/InboxDeck.tsx), drawn with the deck-next atlas's card renderer and its
// `.ic-` CSS. B3 is A2's run pane as a full screen. Fictional data only.

import { INBOX_FIXTURES, inboxRenderers, inboxTabs } from './mockups-a.mjs'

export const INBOX_PHONE_ICONS = {
  'git-pull-request': '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" x2="6" y1="9" y2="21"/>',
  cards: '<rect width="18" height="13" x="3" y="8" rx="2"/><path d="M6 4.5h12"/>',
  'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
}

const { D, DECIDE, PICKED, MINE, PROGRESS, START, HISTORY, DISMISSED, PRS } = INBOX_FIXTURES

// The phone shows no In progress 0; the tabs carry no desktop marks (the whole row is new here).
const phTabs = (over = {}, drop = []) => inboxTabs(over, drop).filter((t) => t.mark !== 'removed').map((t) => ({ ...t, mark: undefined }))

export function inboxPhoneMockups(kit) {
  const M = phone(kit)
  const P = phone(kit.unmarked)

  const decide = (o = {}) => M.list({ tab: 'decide', tabs: phTabs(), rows: DECIDE, ...o })

  const B1 = {
    name: 'Inbox list',
    states: [
      {
        id: 's1',
        caption: 'To decide: the queue at full width, oldest first',
        html: decide({ old: true }),
        notes: ['A row opens its review full screen, or its run detail (B3) when it has no review. Back returns to the same row and tab.'],
      },
      { id: 's2', caption: 'The ⋯ sheet: Poll now, select drafts to post, settings', html: decide({ sheet: 'more' }), notes: ['Keyboard shortcuts is left out on a phone.'] },
      { id: 's3', caption: 'The filter sheet: everyone, to review, mine', html: decide({ sheet: 'filter' }) },
      {
        id: 's4',
        caption: 'History tab: newest first, a failed run keeps its red pill',
        html: M.list({ tab: 'history', tabs: phTabs(), rows: HISTORY }),
      },
      { id: 's5', caption: 'Dismissed tab: newest first', html: M.list({ tab: 'dismissed', tabs: phTabs(), rows: DISMISSED }), notes: ['A row opens the review with Restore.'] },
      {
        id: 's6',
        caption: 'A search: each tab counts its matches',
        html: M.list({ tab: 'decide', tabs: phTabs({ decide: 2, history: 3, dismissed: 1 }), rows: [D.r3871, D.r3905], search: 'kiosk' }),
        notes: ['A search covers every tab and every host and ignores the filter.'],
      },
      {
        id: 's7',
        caption: 'A pasted PR link with no review yet',
        html: M.list({ tab: 'decide', tabs: phTabs({ decide: 0 }, ['history', 'dismissed']), rows: [], search: 'https://github.com/fullstackhouse/casteo/pull/3910', empty: 'link' }),
      },
      {
        id: 's8',
        caption: 'Select mode: nine drafts picked, a bottom bar to post them',
        html: decide({ select: { picked: PICKED, count: 9 } }),
        notes: ['Entered from ⋯ → Select drafts to post. With the keyboard open the bar sits above it.'],
      },
      { id: 's9', caption: 'A poll failed: a red banner over the rows', html: decide({ banner: 'poll' }) },
      {
        id: 's10',
        caption: 'Nothing to decide while two reviews draft',
        html: M.list({ tab: 'decide', tabs: phTabs({ decide: 0, progress: 2 }), rows: [], none: 2 }),
        notes: ['"2 in progress" opens the In progress tab.'],
      },
      { id: 's11', caption: 'No sources set up yet', html: M.list({ tab: 'decide', tabs: phTabs({ decide: 0 }, ['history', 'dismissed']), rows: [], empty: 'setup' }) },
      {
        id: 's12',
        caption: 'In progress showing during a search: the tab row scrolls sideways',
        html: M.list({ tab: 'dismissed', tabs: phTabs({ decide: 12, progress: 1, history: 24, dismissed: 3 }), rows: DISMISSED.slice(0, 3), search: 'casteo', scrollTabs: true }),
        notes: ['The selected tab scrolls into view; a fade marks the side with more tabs.'],
      },
      {
        id: 's13',
        caption: 'The filter on Mine',
        html: M.list({ tab: 'decide', tabs: phTabs({ decide: 3, history: 59, dismissed: 2 }), rows: MINE, filter: 'Mine' }),
      },
      {
        id: 's14',
        caption: 'The filter hides every row to decide',
        html: M.list({ tab: 'decide', tabs: phTabs({ decide: 0, history: 59, dismissed: 2 }), rows: [], filter: 'Mine', empty: 'filter' }),
      },
    ],
  }

  const B2 = {
    name: 'Cards',
    states: [
      { id: 's1', caption: 'A card; the ✕ in the header opens the queue', html: M.deck({ at: 2, of: 14 }), notes: ['The ✕ opened the List before; it now opens B1 on To decide.'] },
      { id: 's2', caption: 'Caught up: Open list lands on History', html: M.caughtUp(), notes: ['To decide is empty here, so the queue opens on History.'] },
    ],
  }

  const B3 = {
    name: 'Run detail',
    states: [
      { id: 's1', caption: 'A failed run: the whole reason, Rerun, Dismiss, Open chat', html: P.runScreen(PRS[3911], { kind: 'failed' }), notes: ['Back returns to History at this row.'] },
      { id: 's2', caption: 'Waiting for a clone that is not on this machine', html: P.runScreen(PRS[524], { kind: 'noclone' }) },
      { id: 's3', caption: 'Waiting for a clone, and one was found on disk', html: P.runScreen(PRS[524], { kind: 'clone' }) },
      { id: 's4', caption: 'Waiting for Run now', html: P.runScreen(PRS[3913], { kind: 'manual' }) },
      { id: 's5', caption: 'Dismissed while drafting: no draft to restore', html: P.runScreen(PRS[3850], { kind: 'dismissed' }) },
      { id: 's6', caption: 'A run from another host: its host by the author', html: P.runScreen(PRS[526], { kind: 'queued', host: 'work-box' }), notes: ['Every action here runs on work-box.'] },
      { id: 's7', caption: 'Rerun could not start', html: P.runScreen(PRS[3911], { kind: 'failed', startError: true }) },
    ],
  }

  return { B1, B2, B3 }
}

// ── phone renderers, bound to a kit (marked or unmarked) ───────────────────
function phone(k) {
  const { ic, esc, change } = k
  const R = inboxRenderers(k)
  const screen = (body, cls = '') => `<div class="frame ka-frame ic-frame"><div class="ic-screen it-ph${cls}"><div class="it-status"><b>9:41</b></div>${body}</div></div>`
  const chip = (label, on = false) => `<span class="it-lchip is-sm${on ? ' is-on' : ''}">${esc(label)}</span>`

  // ── B1: the queue at full width ───────────────────────────────────────
  function sheet(kind) {
    const item = (icon, label, note = '', attr = '') => `<div class="ic-menuitem"${attr}>${ic(icon)}<span class="ib-right">${esc(label)}</span>${note ? `<span class="ib-muted">${esc(note)}</span>` : ''}</div>`
    const body =
      kind === 'more'
        ? `${item('refresh', 'Poll now', 'Polled 3m ago')}${item('check-circle', 'Select drafts to post')}${item('settings', 'Settings')}`
        : `<div class="it-sheet-h">Show</div>${[['Everyone', 14, true], ['To review', 11], ['Mine', 3]].map(([label, n, on]) => `<div class="ic-menuitem${on ? ' it-on' : ''}"><span class="ib-right">${label}</span><span class="ib-muted">${n}</span>${on ? ic('check') : '<span class="it-mi-gap"></span>'}</div>`).join('')}`
    return `<div class="ic-scrim"></div><div class="ic-sheet"${change('new')}><span class="ic-grab"></span>${body}</div>`
  }

  function list(o) {
    const q = o.search && !o.search.startsWith('http') ? o.search : ''
    const filterOn = Boolean(o.filter)
    const head = `<div class="it-q-head it-ph-head"><h2>Inbox</h2><span class="ib-right"></span>
      <span class="ib-btn ib-btn-sm"${change('changed')}>${ic('cards')}Cards</span>
      <span class="ib-btn ib-btn-sm it-filter${filterOn ? ' is-filter-on' : ' ib-btn-icon-sm'}${o.sheet === 'filter' ? ' is-active' : ''}"${change('new')}>${ic('filter')}${filterOn ? esc(o.filter) : ''}</span>
      <span class="ib-btn ib-btn-sm ib-btn-icon-sm${o.sheet === 'more' ? ' is-active' : ''}"${change('new')}>${ic('more')}</span>
    </div>`
    const pollRow = `<div class="it-ph-old"${change('removed')}><span class="ib-muted ib-right">Polled 3m ago</span>${chip('Poll now')}</div>`
    const search = `<div class="it-ph-search"><div class="it-search${o.search ? ' has-text' : ''}">${ic('search')}${o.search ? `<span class="it-search-text">${esc(o.search)}</span><span class="it-search-x">${ic('x')}</span>` : '<span class="it-search-ph">Search, or paste a PR link to review it</span>'}</div><span${change('removed')}>${chip('Review')}</span></div>`
    const chips = `<div class="it-chips it-ph-old"${change('removed')}>${chip('All 14', true)}${chip('To review 11')}${chip('Mine 3')}</div>`
    const tabs = `<div${change('new')}>${R.tabRow({ ...o, qw: 390 })}</div>`
    const heading = o.tab === 'decide' && o.rows.length ? `<div class="it-ph-sec"${change('removed')}>NEEDS A DECISION  ${o.tabs[0].n}</div>` : ''
    // Today's row buttons, drawn on the first two rows only.
    const rowExtra = (r, i) => (o.old && i < 2 ? `<div class="it-ph-rowbtns"${change('removed')}>${chip('Rerun')}${chip('Dismiss')}</div>` : '')
    const rows = o.rows.length
      ? o.rows.map((r, i) => R.row(r, i, { ...o, q, rowExtra, selected: -1 })).join('')
      : o.none
        ? `<div class="it-ph-none"><span class="ib-none-icon">${ic('check')}</span><b>Nothing to decide</b><span class="it-link">${o.none} in progress</span></div>`
        : R.empty(o.empty, o)
    const fold = o.old ? `<div class="it-ph-old it-ph-fold"${change('removed')}>${chip('Show done, stale and skipped (353)')}</div>` : ''
    const foot = o.select
      ? `<div class="it-qfoot"${change('new')}>
          <div class="it-qfoot-top"><span class="it-check is-on is-part"></span><span>${o.select.count} of 12 drafts selected</span><span class="ib-right"></span><span class="it-link">Select all</span></div>
          <div class="it-qfoot-row"><span class="ib-btn">Cancel</span><span class="ib-btn ib-btn-primary">Post ${o.select.count} reviews</span></div>
        </div>`
      : ''
    const body = `<div class="it-ph-queue">${head}${pollRow}${search}${chips}${tabs}${R.banner(o.banner)}${heading}<div class="ib-rows">${rows}${fold}</div>${foot}</div>${o.sheet ? sheet(o.sheet) : ''}`
    return screen(body)
  }

  // ── B2: the card deck (deck-next's card, this atlas's fixtures) ───────
  const card = (c) => `<div class="ic-card">
      <div class="ic-band"><span class="ic-kind">${ic('git-pull-request')}Review</span><span class="ic-ref">${esc(c.repo)}#${c.n}</span><span class="ic-age">${esc(c.author)} · ${esc(c.waited)}</span></div>
      <div class="ic-cbody">
        <h2 class="ic-title">${esc(c.title)}</h2>
        <div class="ic-facts"><span>${c.lines} lines</span><i>·</i><span>${c.files} files</span><i>·</i><span class="ic-ok">checks ✓</span></div>
        <div class="ic-verdict"><span class="ic-pill ic-pill-success">Approve ${c.pct}%</span><span>${esc(c.reason)}</span></div>
        <div class="ic-excerpt">${esc(c.excerpt)}</div>
        <div class="ic-sec"><div class="ic-h">What to check</div>${c.check.map(([loc, text]) => `<div class="ic-item"><span class="ic-dot ic-dot-comment"></span><div><code>${esc(loc)}</code><p>${esc(text)}</p></div></div>`).join('')}</div>
      </div>
      <div class="ic-second"><span class="ic-link">Open review</span><span class="ic-link">Ask the reviewer</span><span class="ic-iconbtn">${ic('more')}</span></div>
    </div>`
  const arrow = (name, on) => `<span class="ic-iconbtn${on ? '' : ' dn-off'}">${ic(name)}</span>`
  const top = (middle, undo) =>
    `<div class="ic-top"><span class="ic-iconbtn"${change('changed')} title="Show the queue">${ic('x')}</span><span class="ic-left dn-pager">${middle}</span><span class="ic-undo${undo ? '' : ' is-off'}">${ic('undo')}Undo</span></div>`
  function deck({ at, of }) {
    const c = { ...PRS[512], waited: '1 d', lines: 146, excerpt: 'Removing a coupon at checkout now recalculates the total from the lines, so the discount goes with it.' }
    const bar = `<div class="ic-bar"><div class="ic-btns"><span class="ic-btn ic-btn-later">Later</span><span class="ic-btn ic-btn-main is-post">Post approve</span></div></div>`
    return `<div class="frame ka-frame ic-frame"><div class="ic-screen ic-ph it-ph-h">${top(`${arrow('chevron-left', at > 1)}${at} of ${of}${arrow('chevron-right', at < of)}`, false)}<div class="ic-stage">${card(c)}</div>${bar}</div></div>`
  }
  const caughtUp = () =>
    `<div class="frame ka-frame ic-frame"><div class="ic-screen ic-ph it-ph-h">${top('<span class="ib-muted">0 to decide</span>', false)}<div class="ic-done"><span class="ic-bigicon is-ok">${ic('check-circle')}</span><h2>Nothing to decide</h2><span class="ib-muted">2 in progress</span><span class="ic-btn ic-btn-main is-post it-ph-open"${change('changed')}>Open list</span></div></div></div>`

  // ── B3: a run without a review, full screen ───────────────────────────
  const runScreen = (pr, o) =>
    screen(`<div class="it-ph-bar"><span class="ib-btn ib-btn-icon ib-btn-ghost">${ic('arrow-left')}</span><b>Run</b></div>${R.run(pr, { ...o, phone: true })}`)

  return { list, deck, caughtUp, runScreen }
}
