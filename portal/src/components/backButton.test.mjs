import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// One Back, in one place, in every theme.
//
// Source-text assertions because this is CSS behaviour: nothing a unit test can
// render, and both failure modes are silent. Re-scoping the rule to a theme
// brings back the double buttons on Tickets, Reporting and Till without
// breaking anything that would fail; tagging an inner back hides the only way
// up from a sub-view.

const here = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(join(here, '..', 'index.css'), 'utf8')
const hub = readFileSync(join(here, 'groupx', 'GroupXHub.jsx'), 'utf8')

test('the redundant-back rule applies to every theme', () => {
  assert.match(css, /^\.redundant-back \{ display: none !important; \}/m)
  // A theme-scoped version is the regression: Classic would show a view's own
  // back-to-portal button alongside the header's, which is what this fixed.
  assert.doesNotMatch(css, /\[data-theme=[^\]]*\]\s*\.redundant-back/)
})

test('the Group X hub switches sections with visible tabs, not a hidden back', () => {
  // The hub opens straight on the schedule; Schedule / Attendance are tabs
  // that are always on screen, so a sub-view is never stranded.
  assert.match(hub, /tabs=\{/)
  assert.match(hub, /Schedule/)
  assert.match(hub, /Attendance/)
  // Its own back-to-portal button stays hidden (the header's Back does that).
  assert.match(hub, /onClick=\{onBack\}[^>]*redundant-back/s)
})
