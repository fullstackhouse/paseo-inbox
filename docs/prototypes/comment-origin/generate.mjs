// Comment origin: whose point each review comment is — UI atlas generator: configuration only.
//
// atlas.mjs (from the design-atlas skill, never edited here) reads the spec: its Baseline,
// Decisions, Open questions and one "### <Id> <Name>" section per view. The mockup modules
// (mockups-<area>.mjs) hold each view's name, state captions and frames,
// `(kit) => ({ A1: { name: 'Orders', states: [{ id: 's1', caption, html, notes? }] } })`, and the
// comparison rows of each open question, `Q1: [{ id: 's1', step, cells: { a, b } }]` drawn with
// kit.unmarked.  No project text or HTML in this file.
//
// Run from anywhere: node docs/prototypes/comment-origin/generate.mjs
// Never edit index.html by hand. View ids (A3), state ids (A3-s2) and question ids (Q1) are
// review anchors: append new ones, never renumber.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runAtlas } from './atlas.mjs'
import { reviewComparisons, reviewStates } from './mockups-r.mjs'

const OUT = path.dirname(fileURLToPath(import.meta.url))

runAtlas({
  outDir: OUT,
  specsDir: path.resolve(OUT, '../../specs'),
  specFile: 'comment-origin.md',
  // = the directory name; comments.js must declare the same id.
  prototypeId: 'comment-origin',
  title: 'Comment origin: whose point each review comment is — UI atlas',
  // Areas whose views are drawn: each of their views needs a mockup module entry, and each entry
  // a view in the spec. The other areas show their bullets with "mockups pending".
  mockupAreas: ['R'],
  frameLabel: '780 desktop pane · 390 phone',
  // CSS variable → frame width it must fit; the atlas sets it to scale frames to the column.
  frameScales: { '--ka-scale': 1236, '--co-cell-scale': 500 },
  icons: {},
  states: [reviewStates, reviewComparisons],
})
