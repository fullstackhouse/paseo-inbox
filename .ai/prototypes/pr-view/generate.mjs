// PR view header — UI atlas generator: configuration only. Text lives in docs/design/pr-view-ui-*.md.
// Run from anywhere: node .ai/prototypes/pr-view/generate.mjs. Never edit index.html by hand.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runAtlas } from './atlas.mjs'
import { prStates, PR_ICONS } from './mockups-r.mjs'

const OUT = path.dirname(fileURLToPath(import.meta.url))

runAtlas({
  outDir: OUT,
  specsDir: path.resolve(OUT, '../../../docs/design'),
  prototypeId: 'pr-view',
  title: 'PR view header — UI atlas',
  mapFile: 'pr-view-ui-map.md',
  areaFiles: [{ file: 'pr-view-ui-header.md', areas: ['R'], title: 'PR view', mockups: true }],
  mockupAreas: ['R'],
  frameLabel: '1080 review pane',
  frameScales: { '--ka-scale': 1084, '--rq-scale': 364, '--rp-scale': 394 },
  // Paseo's light theme, switched on by the toolbar's Theme button (html.light).
  stylesheets: ['tokens.css', 'theme-light.css', 'components.css', 'screens.css', 'atlas.css', 'prototype.css'],
  icons: PR_ICONS,
  states: [prStates],
})
