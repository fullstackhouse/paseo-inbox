// tokens.css for the Inbox atlas: Paseo's default dark theme.
//
// The engine (components.css, screens.css, prototype.css, prototype.js) reads a fixed set of CSS
// variables. This file maps Paseo's own tokens onto that contract and exposes them under
// --app-* for the surface styles at the end of screens.css (the `.ib-` block).
//
// Source: packages/app/src/styles/theme.ts. It imports react-native, so Node cannot load it;
// the blocks are parsed out of the source instead (never re-typed). Override the path with
// PASEO_THEME_TS. Then: node tokens.mjs && node <skill>/scripts/sync-tokens.mjs --verify .
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

// ── 1. Paseo's tokens ───────────────────────────────────────────────────
const THEME = process.env.PASEO_THEME_TS || '/Users/jacek/.paseo/worktrees/31hn93v6/shy-platypus/packages/app/src/styles/theme.ts'
const src = fs.readFileSync(THEME, 'utf8')
const block = (opener) => {
  const at = src.indexOf(opener)
  if (at < 0) throw new Error(`theme.ts: "${opener}" not found`)
  return src.slice(at, src.indexOf('}', at))
}
const pairs = (text) => Object.fromEntries([...text.matchAll(/^\s*"?(\w+)"?:\s*(?:"([^"]+)"|(\d+))/gm)].map((m) => [m[1], m[2] ?? Number(m[3])]))
const dark = pairs(block('const paseoDarkColors = buildDarkSemanticColors({'))
const status = pairs(block('const darkStatusColors = {'))
const radius = pairs(block('export const BORDER_RADIUS = {'))
const fontSize = pairs(block('export const FONT_SIZE = {'))
const font = /web: "(system-ui[^"]+)"/.exec(src)?.[1]
const mono = /web: "(SFMono[^"]+)"/.exec(src)?.[1]
const foreground = '#fafafa' // buildDarkSemanticColors' default foreground
const tint = (hex) => `${hex}29` // statusTints(darkStatusColors, "29"): the status colour at 16%

const app = {
  surface0: dark.surface0, surface1: dark.surface1, surface2: dark.surface2, surface3: dark.surface3, surface4: dark.surface4,
  sidebar: dark.surfaceSidebar, foreground,
  foregroundMuted: dark.foregroundMuted, foregroundExtraMuted: dark.foregroundExtraMuted,
  border: dark.border, borderAccent: dark.borderAccent,
  accent: dark.accent, accentBright: dark.accentBright, destructive: dark.destructive,
  statusSuccess: status.statusSuccess, statusDanger: status.statusDanger, statusWarning: status.statusWarning,
  statusRunning: status.statusRunning, statusMerged: status.statusMerged,
  successTint: tint(status.statusSuccess), dangerTint: tint(status.statusDanger), warningTint: tint(status.statusWarning), runningTint: tint(status.statusRunning),
  font, mono,
  radiusBase: `${radius.base}px`, radiusMd: `${radius.md}px`, radiusLg: `${radius.lg}px`, radiusXl: `${radius.xl}px`,
  fontSm: `${fontSize.sm}px`, fontBase: `${fontSize.base}px`, fontLg: `${fontSize.lg}px`, fontXl: `${fontSize.xl}px`, font3xl: `${fontSize['3xl']}px`,
}
const shadow = { xs: '0 1px 2px rgb(0 0 0 / 0.3)', md: '0 4px 6px -1px rgb(0 0 0 / 0.4)', lg: '0 12px 16px -4px rgb(0 0 0 / 0.4)', xl: '0 20px 24px -4px rgb(0 0 0 / 0.4)' }

const unfilled = Object.entries(app).filter(([, v]) => v === undefined || v === '' || Number.isNaN(v))
if (unfilled.length) {
  console.error(`tokens.mjs: not found in theme.ts: ${unfilled.map(([k]) => k).join(', ')}`)
  process.exit(2)
}
const kebab = (k) => k.replace(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`)

// ── 2. The engine contract ──────────────────────────────────────────────
const css = `/* GENERATED — do not edit by hand. Regenerate with: node tokens.mjs (this directory). */

:root {
  color-scheme: dark;

${Object.entries(app).map(([k, v]) => `  --app-${kebab(k)}: ${v};`).join('\n')}

  --font-geist-sans: var(--app-font);
  --font-geist-mono: var(--app-mono);
  --radius: var(--app-radius-lg);
  --radius-sm: var(--app-radius-base);
  --radius-md: var(--app-radius-md);
  --radius-lg: var(--app-radius-lg);
  --radius-xl: var(--app-radius-xl);
  --background: var(--app-surface-0);
  --foreground: var(--app-foreground);
  --card: var(--app-surface-1);
  --card-foreground: var(--app-foreground);
  --popover: var(--app-surface-2);
  --popover-foreground: var(--app-foreground);
  --primary: var(--app-accent);
  --primary-foreground: #ffffff;
  --primary-hover: var(--app-accent-bright);
  --accent-indigo: var(--app-accent);
  --accent-indigo-foreground: #ffffff;
  --secondary: var(--app-surface-2);
  --secondary-foreground: var(--app-foreground);
  --muted: var(--app-surface-2);
  --muted-foreground: var(--app-foreground-muted);
  --accent: var(--app-surface-2);
  --accent-foreground: var(--app-foreground);
  --destructive: var(--app-destructive);
  --border: var(--app-border);
  --input: var(--app-border-accent);
  --ring: var(--app-accent);
  --bg-disabled: var(--app-surface-2);
  --text-disabled: var(--app-foreground-extra-muted);
  --border-disabled: var(--app-border);
  --sidebar: var(--app-sidebar);
  --sidebar-foreground: var(--app-foreground);
  --sidebar-border: var(--app-border);
  --chart-blue: var(--app-status-running);
  --status-error-bg: var(--app-danger-tint);
  --status-error-text: var(--app-status-danger);
  --status-error-border: var(--app-status-danger);
  --status-error-icon: var(--app-status-danger);
  --status-success-bg: var(--app-success-tint);
  --status-success-text: var(--app-status-success);
  --status-success-border: var(--app-status-success);
  --status-success-icon: var(--app-status-success);
  --status-warning-bg: var(--app-warning-tint);
  --status-warning-text: var(--app-status-warning);
  --status-warning-border: var(--app-status-warning);
  --status-warning-icon: var(--app-status-warning);
  --status-info-bg: var(--app-running-tint);
  --status-info-text: var(--app-status-running);
  --status-info-border: var(--app-status-running);
  --status-info-icon: var(--app-status-running);
  --status-neutral-bg: var(--app-surface-2);
  --status-neutral-text: var(--app-foreground-muted);
  --status-neutral-border: var(--app-border-accent);
  --status-neutral-icon: var(--app-foreground-extra-muted);
  --status-pink-bg: var(--app-surface-2);
  --status-pink-text: var(--app-status-merged);
  --status-pink-border: var(--app-status-merged);
  --status-pink-icon: var(--app-status-merged);
  --brand-lime: var(--app-accent-bright);
  --brand-violet: var(--app-status-merged);
  --font-size-overline: 0.6875rem;
  --font-size-overline--line-height: 1rem;
  --z-index-base: 0;
  --z-index-sticky: 10;
  --z-index-dropdown: 20;
  --z-index-overlay: 30;
  --z-index-modal: 40;
  --z-index-popover: 45;
  --z-index-toast: 50;
  --z-index-tooltip: 60;
  --z-index-top: 100;
  --shadow-xs: ${shadow.xs};
  --shadow-sm: ${shadow.xs};
  --shadow-md: ${shadow.md};
  --shadow-lg: ${shadow.lg};
  --shadow-xl: ${shadow.xl};
  --shadow-2xl: ${shadow.xl};
  --shadow-focus: 0 0 0 2px var(--app-surface-0), 0 0 0 4px var(--app-accent);
}

/* Paseo's dark theme is the only theme drawn; the toolbar's dark toggle changes nothing. */
`

fs.writeFileSync(path.join(here, 'tokens.css'), css)
console.log('wrote tokens.css')
