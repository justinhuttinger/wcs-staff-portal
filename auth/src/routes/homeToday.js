/**
 * GET /home/today?location_slug=salem[,keizer…] — the four "today" numbers on the phone
 * Home that the calendar reads don't already give it, each with the list
 * behind the number so a tap can show who.
 *
 *   memberships   abc_members signed today (same skip list as every report)
 *   day_ones_booked  day_one_appointments BOOKED today (booked_at)
 *   vips          GHL contacts created today with contact.vip_team_member set
 *   pt_sold       Day Ones whose outcome is 'Sale', scheduled or logged today
 *
 * Tours today and Day Ones today come from the calendar reads Home already
 * makes (useTodayBoard), so they are not repeated here.
 *
 * Any role may read its own club(s); corporate/admin may read any. Each panel
 * fails on its own: an outage zeroes one number, not the screen.
 */

const { Router } = require('express')
const authenticate = require('../middleware/auth')
const { requireRole, canSeeAllLocations } = require('../middleware/role')
const { supabaseAdmin } = require('../services/supabase')
const { getLocationBySlug } = require('../config/ghlLocations')
const { getSkipList } = require('../utils/membershipSkipList')
const { pacificToday } = require('../lib/pacificDay')

const router = Router()
router.use(authenticate)
router.use(requireRole('team_member'))

async function allowedSlugs(staff) {
  const ids = staff?.location_ids || []
  if (ids.length === 0) return []
  const { data } = await supabaseAdmin.from('locations').select('name').in('id', ids)
  return (data || []).map(r => r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''))
}

function fullName(first, last) {
  return [first, last].filter(Boolean).join(' ').trim() || null
}

async function memberships(loc, date) {
  const { data, error } = await supabaseAdmin
    .from('abc_members')
    .select('member_id, first_name, last_name, membership_type, sales_person_name')
    .eq('sign_date', date)
    .eq('club_number', loc.clubCode)
    .limit(500)
  if (error) throw error
  const skip = await getSkipList()
  return (data || [])
    .filter(r => !skip.has((r.membership_type || '').toLowerCase()))
    .map(r => ({
      id: r.member_id,
      name: fullName(r.first_name, r.last_name) || 'Member',
      detail: [r.membership_type, r.sales_person_name && `sold by ${r.sales_person_name}`].filter(Boolean).join(' · '),
    }))
}

async function dayOnesBooked(loc, bounds) {
  const { data, error } = await supabaseAdmin
    .from('day_one_appointments')
    .select('id, contact_name, booked_by_name, scheduled_start, scheduled_date')
    .eq('location_slug', loc.slug)
    .gte('booked_at', bounds.startISO)
    .lte('booked_at', bounds.endISO)
    .order('booked_at', { ascending: true })
    .limit(500)
  if (error) throw error
  return (data || []).map(r => ({
    id: r.id,
    name: r.contact_name || 'Contact',
    detail: [r.booked_by_name && `booked by ${r.booked_by_name}`, r.scheduled_date && `for ${r.scheduled_date}`].filter(Boolean).join(' · '),
    when: r.scheduled_start || null,
  }))
}

async function vips(loc, bounds) {
  if (!loc.id) return []
  const { data: defs } = await supabaseAdmin
    .from('ghl_custom_field_defs')
    .select('id')
    .eq('field_key', 'contact.vip_team_member')
    .eq('location_id', loc.id)
    .limit(1)
  const fid = defs?.[0]?.id
  if (!fid) return []
  const { data, error } = await supabaseAdmin
    .from('ghl_contacts_v2')
    .select('id, full_name, first_name, last_name, custom_fields')
    .eq('location_id', loc.id)
    .gte('created_at_ghl', bounds.startISO)
    .lte('created_at_ghl', bounds.endISO)
    .limit(1000)
  if (error) throw error
  return (data || [])
    .filter(r => r.custom_fields && String(r.custom_fields[fid] ?? '').trim())
    .map(r => ({
      id: r.id,
      name: r.full_name || fullName(r.first_name, r.last_name) || 'Contact',
      detail: `VIP by ${String(r.custom_fields[fid]).trim()}`,
    }))
}

async function ptSold(loc, date, bounds) {
  const { data, error } = await supabaseAdmin
    .from('day_one_appointments')
    .select('id, contact_name, trainer_name, pt_sale_type, scheduled_date, outcome_recorded_at')
    .eq('location_slug', loc.slug)
    .eq('outcome', 'Sale')
    .or(`scheduled_date.eq.${date},and(outcome_recorded_at.gte.${bounds.startISO},outcome_recorded_at.lte.${bounds.endISO})`)
    .limit(500)
  if (error) throw error
  return (data || []).map(r => ({
    id: r.id,
    name: r.contact_name || 'Client',
    detail: [r.pt_sale_type, r.trainer_name && `with ${r.trainer_name}`].filter(Boolean).join(' · '),
  }))
}

router.get('/', async (req, res) => {
  try {
    // One club, or several as a comma list (location_slug=salem,keizer): the
    // numbers then add up across them and each list item names its club.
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
    const errors = {}
    const safe = (key, p) => p.catch(err => {
      console.error(`[home-today] ${key}:`, err.message)
      errors[key] = err.message
      return []
    })
    const multi = locs.length > 1
    const tag = (loc) => (list) => (multi ? list.map(r => ({ ...r, club: loc.name, detail: [loc.name, r.detail].filter(Boolean).join(' · ') })) : list)
    const across = (key, fn) => safe(key, Promise.all(locs.map(loc => fn(loc).then(tag(loc)))).then(parts => parts.flat()))

    const [m, d, v, p] = await Promise.all([
      across('memberships', loc => memberships(loc, bounds.date)),
      across('day_ones_booked', loc => dayOnesBooked(loc, bounds)),
      across('vips', loc => vips(loc, bounds)),
      across('pt_sold', loc => ptSold(loc, bounds.date, bounds)),
    ])
    const slug = slugs.join(',')

    res.json({
      date: bounds.date,
      location_slug: slug,
      memberships: m,
      day_ones_booked: d,
      vips: v,
      pt_sold: p,
      errors: Object.keys(errors).length ? errors : undefined,
    })
  } catch (err) {
    console.error('[home-today] fatal:', err.message)
    res.status(500).json({ error: 'home today failed' })
  }
})

module.exports = router
