/**
 * GET /home/staff?location_slug=salem[,keizer…] — Home's "Working today" card.
 *
 *   shifts    today's PUBLISHED Operandio shifts at each club (who, area, hours),
 *             each tagged with its club so several clubs can be grouped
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
const { shapeShifts } = require('../lib/staffToday')

const router = Router()
router.use(authenticate)
router.use(requireRole('team_member'))

const SHIFT_TTL = 5 * 60 * 1000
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
    const errors = {}

    const shiftsP = Promise.all(locs.map(loc => shiftsFor(loc, bounds).then(list => shapeShifts(list, { club: loc.name, now }).map(r => ({ ...r, club_slug: loc.slug })))))
      .then(parts => parts.flat().sort((a, b) => ({ on: 0, later: 1, done: 2 })[a.state] - ({ on: 0, later: 1, done: 2 })[b.state] || Date.parse(a.start) - Date.parse(b.start)))
      .catch(err => { console.error('[home-staff] shifts:', err.message); errors.shifts = err.message; return [] })

    const shifts = await shiftsP
    res.json({
      date: bounds.date,
      location_slug: slugs.join(','),
      shifts,
      errors: Object.keys(errors).length ? errors : undefined,
    })
  } catch (err) {
    console.error('[home-staff] fatal:', err.message)
    res.status(500).json({ error: 'home staff failed' })
  }
})

module.exports = router
