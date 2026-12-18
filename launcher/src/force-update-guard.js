// WCS ABC: limits on the admin's Force Update pin.
//
// A forced update closes WCS ABC, installs and reopens it. If the install fails
// on a PC, the reopened app is still below the pin and would force again on its
// next check (30 seconds after opening): an endless close-reopen loop that staff
// see as crashing. So each PC tries a forced install for a given version at most
// MAX_TRIES times, at least GAP_MS apart. After that it stops forcing and the
// normal quiet-time update (idle or overnight) takes over.
const fs = require('fs')
const path = require('path')

const MAX_TRIES = 2
const GAP_MS = 30 * 60 * 1000

// state: { target, tries, last } from the last call (or null). Returns
// { force, state } where state is what to save.
function decide(state, target, now) {
  const s = state && state.target === target ? state : { target, tries: 0, last: 0 }
  if (s.tries >= MAX_TRIES) return { force: false, reason: 'gave up after ' + s.tries + ' tries', state: s }
  if (s.last && now - s.last < GAP_MS) return { force: false, reason: 'last try ' + Math.round((now - s.last) / 60000) + 'm ago', state: s }
  return { force: true, state: { target, tries: s.tries + 1, last: now } }
}

function file() {
  return path.join(require('./paths').dataDir(), 'abc-force-update.json')
}

function load() {
  try { return JSON.parse(fs.readFileSync(file(), 'utf8')) } catch { return null }
}

function save(state) {
  try { fs.writeFileSync(file(), JSON.stringify(state)) } catch {}
}

// Ask before a forced install of `target`; records the try. Never throws.
function allow(target, log = () => {}) {
  const { force, reason, state } = decide(load(), String(target), Date.now())
  save(state)
  if (!force) log('[force-update] not forcing ' + target + ': ' + reason + ' (quiet-time update still applies)')
  return force
}

module.exports = { decide, allow, MAX_TRIES, GAP_MS }
