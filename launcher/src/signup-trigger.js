// When to open the post-signup Next Steps popup (Book Day One + VIPs).
//
// WCS ABC: signing the agreement only ARMS it. It opens when the POS sale ABC
// opens from the signed PDF is paid, once per sale. If nothing was due today,
// ABC skips POS, so it opens on the next page instead.
// Portal app: still opens on the signed PDF, but once per member per day.
//
// Fired keys are kept on disk for 24h so a reprint, going back, or an app
// restart can't open it twice.

const FIRE_TTL_MS = 24 * 3600 * 1000
const ARM_TTL_MS = 2 * 3600 * 1000

function dayOf(ms) {
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
}

// deps: load() -> saved state or undefined, save(state), now() -> ms
function createSignupTrigger({ load, save, now }) {
  const saved = (load && load()) || {}
  const fired = saved.fired && typeof saved.fired === 'object' ? { ...saved.fired } : {}
  let armed = null // { member, at, saleId }

  function prune() {
    const t = now()
    for (const k of Object.keys(fired)) if (t - fired[k] > FIRE_TTL_MS) delete fired[k]
    if (armed && t - armed.at > ARM_TTL_MS) armed = null
  }

  function persist() {
    try { save({ fired }) } catch (e) {}
  }

  function keyFor(member) {
    const m = member || {}
    return [m.firstName, m.lastName, m.email].map(v => String(v || '').trim().toLowerCase()).join('|') + '|' + dayOf(now())
  }

  function firedRecently(key) {
    prune()
    return !!fired[key]
  }

  function markFired(key) {
    fired[key] = now()
    persist()
  }

  function fire(key) {
    const member = armed.member
    armed = null
    if (firedRecently(key)) return null
    markFired(key)
    return member
  }

  return {
    keyFor,
    firedRecently,
    markFired,
    // A signed agreement. A later PDF for a sale already open in POS keeps the
    // primary member (the first one signed).
    arm(member) {
      prune()
      if (armed && armed.saleId) return
      armed = { member, at: now(), saleId: null }
    },
    posPending(saleId) {
      prune()
      if (armed && saleId && !armed.saleId) armed.saleId = String(saleId)
    },
    paid(saleId) {
      prune()
      if (!armed || !saleId || armed.saleId !== String(saleId)) return null
      return fire('sale:' + saleId)
    },
    // $0 due today: fire on the first page after the PDF that isn't an open
    // POS sale. Only when the agreement's due-today total was read as 0.
    nextPage({ isPendingPos }) {
      prune()
      if (!armed || armed.saleId || isPendingPos) return null
      if (armed.member.dueToday !== 0) return null
      return fire(keyFor(armed.member))
    },
  }
}

// Electron wiring: state in userData/signup-trigger.json.
function setup({ app }) {
  const fs = require('fs')
  const path = require('path')
  const file = path.join(app.getPath('userData'), 'signup-trigger.json')
  return createSignupTrigger({
    load: () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return undefined } },
    save: (s) => fs.writeFileSync(file, JSON.stringify(s)),
    now: () => Date.now(),
  })
}

module.exports = { createSignupTrigger, setup, FIRE_TTL_MS, ARM_TTL_MS }
