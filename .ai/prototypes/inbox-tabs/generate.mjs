// Inbox tabs — UI atlas generator: configuration only.
//
// atlas.mjs (from the design-atlas skill, never edited here) reads the spec: its Baseline,
// Decisions, Open questions and one "### <Id> <Name>" section per view. The mockup modules
// (mockups-<area>.mjs) hold each view's name, state captions and frames,
// `(kit) => ({ A1: { name: 'Orders', states: [{ id: 's1', caption, html, notes? }] } })`, and the
// comparison rows of each open question, `Q1: [{ id: 's1', step, cells: { a, b } }]` drawn with
// kit.unmarked. mockups-example.mjs shows the contract. No project text or HTML in this file.
//
// Run from anywhere: node .ai/prototypes/inbox-tabs/generate.mjs
// Never edit index.html by hand. View ids (A3), state ids (A3-s2) and question ids (Q1) are
// review anchors: append new ones, never renumber.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runAtlas } from './atlas.mjs'
import { INBOX_TABS_ICONS, inboxTabsMockups } from './mockups-a.mjs'
import { INBOX_PHONE_ICONS, inboxPhoneMockups } from './mockups-b.mjs'

const OUT = path.dirname(fileURLToPath(import.meta.url))

runAtlas({
  outDir: OUT,
  specsDir: path.resolve(OUT, '../../specs'),
  specFile: 'inbox-tabs.md',
  // = the directory name; comments.js must declare the same id.
  prototypeId: 'inbox-tabs',
  title: 'Inbox tabs — UI atlas',
  // Areas whose views are drawn: each of their views needs a mockup module entry, and each entry
  // a view in the spec. The other areas show their bullets with "mockups pending".
  mockupAreas: ['A', 'B'],
  frameLabel: { A: '1440 desktop', B: '390 phone' },
  // CSS variable → frame width it must fit; the atlas sets it to scale frames to the column.
  frameScales: { '--ka-scale': 1444, '--ic-ph-scale': 420 },
  icons: { ...INBOX_TABS_ICONS, ...INBOX_PHONE_ICONS },
  states: [inboxTabsMockups, inboxPhoneMockups],
})
