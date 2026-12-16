// Pure helpers for Home's "Working today" card. No I/O, so they can be tested.

const fullName = (u) => {
  const n = `${u?.firstName || ''} ${u?.lastName || ''}`.trim().replace(/\s+/g, ' ')
  return n || null
}

/**
 * Operandio shifts -> one row per shift, sorted on-now first, then by start.
 * Shifts with nobody assigned are dropped: an open slot isn't someone working.
 */
function shapeShifts(shifts, { club = null, now = Date.now() } = {}) {
  return (shifts || [])
    .filter(sh => sh && sh.user && fullName(sh.user) && sh.startsAt && sh.endsAt)
    .map(sh => {
      const start = Date.parse(sh.startsAt)
      const end = Date.parse(sh.endsAt)
      return {
        id: sh.id,
        name: fullName(sh.user),
        area: sh.group?.name || null,
        start: sh.startsAt,
        end: sh.endsAt,
        club,
        state: now >= end ? 'done' : now >= start ? 'on' : 'later',
      }
    })
    .sort((a, b) => {
      const rank = { on: 0, later: 1, done: 2 }
      return rank[a.state] - rank[b.state] || Date.parse(a.start) - Date.parse(b.start) || a.name.localeCompare(b.name)
    })
}

/**
 * Calendar events -> the sessions shown under a trainer. Timed, not cancelled,
 * not declined. A private event shows as "Busy" so a trainer's own
 * appointments aren't read out to the club.
 */
function shapeSessions(items, now = Date.now()) {
  return (items || [])
    .filter(e => e && e.status !== 'cancelled' && e.start?.dateTime && e.end?.dateTime)
    .filter(e => ((e.attendees || []).find(a => a.self)?.responseStatus) !== 'declined')
    .filter(e => e.transparency !== 'transparent')
    .map(e => {
      const start = Date.parse(e.start.dateTime)
      const end = Date.parse(e.end.dateTime)
      const hidden = e.visibility === 'private' || e.visibility === 'confidential'
      return {
        id: e.id,
        title: hidden ? 'Busy' : (e.summary || 'Session'),
        start: e.start.dateTime,
        end: e.end.dateTime,
        state: now >= end ? 'done' : now >= start ? 'on' : 'later',
      }
    })
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
}

/** Only addresses on the Workspace domain can be read through delegation. */
function isWorkspaceEmail(email, domain = 'wcstrength.com') {
  return typeof email === 'string' && email.trim().toLowerCase().endsWith('@' + domain)
}

module.exports = { shapeShifts, shapeSessions, isWorkspaceEmail, fullName }
