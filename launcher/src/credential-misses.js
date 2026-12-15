// Remembers which services have no saved login, so the auto-fill handler
// stops asking the vault every time a sign-in page (webmail, GHL) reloads.
//
// A service counts as missing when the full fetch at sign-in did not include
// it, or a per-service fetch came back empty. Misses expire after `ttlMs`, so
// a login an admin adds later is still picked up, and everything resets on
// sign-in, sign-out, or when a login is saved from the kiosk.

function createMissCache({ ttlMs = 30 * 60 * 1000, now = () => Date.now() } = {}) {
  let fullFetchAt = null
  const misses = new Map()

  return {
    // The full credential list was just fetched: anything not in it is missing.
    noteFullFetch() {
      fullFetchAt = now()
      misses.clear()
    },
    noteMiss(service) {
      if (service) misses.set(service, now())
    },
    // A login now exists for this service (saved from the kiosk).
    noteFound(service) {
      misses.delete(service)
    },
    isKnownMissing(service) {
      const t = now()
      const at = misses.get(service)
      if (at !== undefined && t - at < ttlMs) return true
      if (fullFetchAt !== null && t - fullFetchAt < ttlMs) return true
      return false
    },
    reset() {
      fullFetchAt = null
      misses.clear()
    },
  }
}

module.exports = { createMissCache }
