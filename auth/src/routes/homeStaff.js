/**
 * GET /home/staff?location_slug=salem[,keizer…] — Home's "Working today" card.
 *
 *   shifts    today's PUBLISHED Operandio shifts at each club (who, area, hours)
 *   trainers  managers and up only: today's sessions on each club trainer's own
 *             Google Calendar, read through the Workspace service account
 *
 * Trainers are worked out, not configured: anyone who ran a Day One at the club
 * in the last 60 days and has a @wcstrength.com address (from Operandio or the
 * portal). Anyone without one is counted in trainers_without_calendar, because
 * Google only lets the service account read accounts on the Workspace domain.
 *
 * Any role may read its own club(s); corporate/admin may read any. Each half
 * fails on its own.
 */

const { Router } = require('express')
const authenticate = require('../middleware/auth')
const { requireRole, canSeeAllLocations } = require('../middleware/role')
const { supabaseAdmin } = require('../services/supabase')
const { getLocationBySlug } = require('../config/ghlLocations')
const { pacificToday } = require('../lib/pacificDay')
const { fetchLocations, fetchShiftsOverlapping } = require('../lib/operandioApi')
const delegated = require('../services/googleDelegated')
const { shapeShifts, shapeSessions, isWorkspaceEmail } = require('../lib/staffToday')

const router = Router()
router.use(authenticate)
router.use(requireRole('team_member'))

const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly'
const MANAGER_UP = new Set(['manager', 'director', 'corporate', 'admin'])
const SHIFT_TTL = 5 * 60 * 1000
const CAL_TTL = 5 * 60 * 1000
const LOC_TTL = 60 * 60 * 1000

async function allowedSlugs(staff) {
  const ids = staff?.location_ids || []
  if (ids.length === 0) return []
  const { data } = await supabaseAdmin.from('locations').select('name').in('id', ids)
  return (data || []).map(r => r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''))
}

// Operandio location names are the club names, so lower-cased they are slugs.
let locCache = null
async function operandioLocationId(slug) {
  if (!locCache || locCache.expires < Date.now()) {
    const list = await fetchLocations()
    const map = new Map()
    for (const l of list) if (!l.inactive) map.set(String(l.name || '').trim().toLowerCase(), l.id)
    locCache = { map, expires: Date.now() + LOC_TTL }
  }
  return locCache.map.get(slug) || null
}

const shiftCache = new Map()
async function shiftsFor(loc, bounds) {
  const key = `${loc.slug}|${bounds.date}`
  const hit = shiftCache.get(key)
  if (hit && hit.expires > Date.now()) return hit.list
  const id = await operandioLocationId(loc.slug)
  if (!id) return []
  const list = await fetchShiftsOverlapping(id, new Date(bounds.startISO), new Date(bounds.endISO))
  shiftCache.set(key, { list, expires: Date.now() + SHIFT_TTL })
  return list
}

// Trainers at a club: names from recent Day Ones, emails from Operandio's
// roster or the portal's staff list.
async function trainersAt(slug) {
  const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10)
  const { data: rows, error } = await supabaseAdmin
    .from('day_one_appointments')
    .select('trainer_name')
    .eq('location_slug', slug)
    .gte('scheduled_date', since)
    .not('trainer_name', 'is', null)
    .limit(2000)
  if (error) throw error
  const names = [...new Set((rows || []).map(r => String(r.trainer_name || '').trim()).filter(Boolean))]
  if (names.length === 0) return []

  const [{ data: op }, { data: st }] = await Promise.all([
    supabaseAdmin.from('operandio_training_staff').select('full_name, email, user_status'),
    supabaseAdmin.from('staff').select('display_name, first_name, last_name, email, is_active'),
  ])
  const emailByName = new Map()
  for (const o of op || []) {
    if (o.user_status === 'inactive' || !isWorkspaceEmail(o.email)) continue
    emailByName.set(String(o.full_name || '').trim().toLowerCase(), o.email.trim().toLowerCase())
  }
  for (const s of st || []) {
    if (s.is_active === false || !isWorkspaceEmail(s.email)) continue
    const n1 = String(s.display_name || '').trim().toLowerCase()
    const n2 = `${s.first_name || ''} ${s.last_name || ''}`.trim().toLowerCase()
    for (const n of [n1, n2]) if (n && !emailByName.has(n)) emailByName.set(n, s.email.trim().toLowerCase())
  }
  return names.map(name => ({ name, email: emailByName.get(name.toLowerCase()) || null }))
}

const calCache = new Map()
async function sessionsFor(email, bounds) {
  const key = `${email}|${bounds.date}`
  const hit = calCache.get(key)
  if (hit && hit.expires > Date.now()) return hit.items
  const token = await delegated.getDelegatedAccessToken(email, CAL_SCOPE)
  const url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events?' + new URLSearchParams({
    timeMin: bounds.startISO, timeMax: bounds.endISO, singleEvents: 'true',
    orderBy: 'startTime', maxResults: '30', timeZone: 'America/Los_Angeles',
  })
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data?.error?.message || `Calendar ${r.status}`)
  const items = data.items || []
  calCache.set(key, { items, expires: Date.now() + CAL_TTL })
  return items
}

// A handful of calendars at a time, so 20 trainers don't fire 20 requests at once.
async function mapLimit(list, n, fn) {
  const out = new Array(list.length)
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) { const k = i++; out[k] = await fn(list[k]) }
  }))
  return out
}

router.get('/', async (req, res) => {
  try {
    const slugs = [...new Set(String(req.query.location_slug || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean))]
    if (slugs.length === 0) return res.status(400).json({ error: 'location_slug is required' })
    if (slugs.length > 12) return res.status(400).json({ error: 'Too many locations' })
    const locs = slugs.map(getLocationBySlug)
    if (locs.some(l => !l)) return res.status(400).json({ error: 'Unknown location' })
    if (!canSeeAllLocations(req.staff.role)) {
      const mine = await allowedSlugs(req.staff)
      if (slugs.some(s => !mine.includes(s))) return res.status(403).json({ error: 'Not authorized to view this location' })
    }

    const bounds = pacificToday()
    const now = Date.now()
    const multi = locs.length > 1
    const errors = {}

    const shiftsP = Promise.all(locs.map(loc => shiftsFor(loc, bounds).then(list => shapeShifts(list, { club: multi ? loc.name : null, now }))))
      .then(parts => parts.flat().sort((a, b) => ({ on: 0, later: 1, done: 2 })[a.state] - ({ on: 0, later: 1, done: 2 })[b.state] || Date.parse(a.start) - Date.parse(b.start)))
      .catch(err => { console.error('[home-staff] shifts:', err.message); errors.shifts = err.message; return [] })

    const showTrainers = MANAGER_UP.has(req.staff.role) && !req.impersonating && delegated.isConfigured()
    const trainersP = !showTrainers ? Promise.resolve(null) : (async () => {
      const perClub = await Promise.all(locs.map(loc => trainersAt(loc.slug).then(list => list.map(t => ({ ...t, club: multi ? loc.name : null })))))
      const all = perClub.flat()
      const seen = new Set()
      const withCal = all.filter(t => t.email && !seen.has(t.email) && seen.add(t.email)).slice(0, 30)
      const without = all.filter(t => !t.email).length
      const rows = await mapLimit(withCal, 5, async t => {
        try {
          return { name: t.name, club: t.club, sessions: shapeSessions(await sessionsFor(t.email, bounds), now) }
        } catch (err) {
          if (!err.notInDomain) console.error('[home-staff] calendar:', err.code || err.message)
          return null
        }
      })
      return {
        list: rows.filter(r => r && r.sessions.length > 0).sort((a, b) => Date.parse(a.sessions[0].start) - Date.parse(b.sessions[0].start)),
        checked: rows.filter(Boolean).length,
        without_calendar: without,
      }
    })().catch(err => { console.error('[home-staff] trainers:', err.message); errors.trainers = err.message; return null })

    const [shifts, trainers] = await Promise.all([shiftsP, trainersP])
    res.json({
      date: bounds.date,
      location_slug: slugs.join(','),
      shifts,
      trainers: trainers ? trainers.list : null,
      trainers_checked: trainers ? trainers.checked : 0,
      trainers_without_calendar: trainers ? trainers.without_calendar : 0,
      errors: Object.keys(errors).length ? errors : undefined,
    })
  } catch (err) {
    console.error('[home-staff] fatal:', err.message)
    res.status(500).json({ error: 'home staff failed' })
  }
})

module.exports = router
