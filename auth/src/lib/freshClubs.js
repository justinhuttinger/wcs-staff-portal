// The club list is loaded from public.clubs once, at boot. If that load fell
// back to the bundled clubs.json (database slow at boot), or a club was added
// since, the marketing pages would miss clubs (Wilsonville went missing this
// way). This middleware reloads the list in place at most every 10 minutes
// while it is stale; loadClubs never throws and keeps the old list on failure.

const { clubSource } = require('../config/clubs')

const MAX_AGE_MS = 10 * 60 * 1000
let loadedAt = Date.now()
let pending = null

function refresh() {
  if (!pending) {
    const { loadClubs } = require('../config/loadClubs')
    pending = loadClubs().finally(() => { loadedAt = Date.now(); pending = null })
  }
  return pending
}

async function freshClubs(req, res, next) {
  const stale = clubSource() !== 'database' || Date.now() - loadedAt > MAX_AGE_MS
  if (stale) await refresh().catch(() => {})
  next()
}

module.exports = { freshClubs }
