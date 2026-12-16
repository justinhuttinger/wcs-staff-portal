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

// VIPs added today with who added them, when, and the contact's details.
// '2026-12-18' -> 'Fri, Dec 18' (a plain calendar date, so read it in UTC).
function shortDay(ymd) {
  const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00Z`)
  if (Number.isNaN(d.getTime())) return ymd
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

async function vipRows(loc, bounds) {
  if (!loc.id) return []
  const { data: defs } = await supabaseAdmin
    .from('ghl_custom_field_defs').select('id')
    .eq('field_key', 'contact.vip_team_member').eq('location_id', loc.id).limit(1)
  const fid = defs?.[0]?.id
  if (!fid) return []
  const { data, error } = await supabaseAdmin
    .from('ghl_contacts_v2')
    .select('id, full_name, first_name, last_name, email, phone, custom_fields, created_at_ghl')
    .eq('location_id', loc.id)
    .gte('created_at_ghl', bounds.startISO).lte('created_at_ghl', bounds.endISO)
    .limit(1000)
  if (error) throw error
  return (data || [])
    .filter(r => r.custom_fields && String(r.custom_fields[fid] ?? '').trim())
    .map(r => ({ id: r.id, name: r.full_name || fullName(r.first_name, r.last_name) || null, email: r.email, phone: r.phone,
      by: String(r.custom_fields[fid]).trim(), at: r.created_at_ghl }))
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

const todayCache = new Map() // `${date}|${slugs}` -> { body, expires }
const TODAY_TTL_MS = 60 * 1000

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
    // The four numbers come from ABC and the tracker live, which takes a few
    // seconds. Every caller allowed to see these clubs gets the same answer, so
    // one 60-second copy per club list serves them all.
    const todayKey = bounds.date + '|' + slugs.slice().sort().join(',')
    const cached = todayCache.get(todayKey)
    if (cached && cached.expires > Date.now()) return res.json(cached.body)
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

    const body = {
      date: bounds.date,
      location_slug: slug,
      memberships: m,
      day_ones_booked: d,
      vips: v,
      pt_sold: p,
      errors: Object.keys(errors).length ? errors : undefined,
    }
    // Only a clean answer is kept, so a failed source is retried next time.
    if (!body.errors) {
      todayCache.set(todayKey, { body, expires: Date.now() + TODAY_TTL_MS })
      if (todayCache.size > 100) todayCache.delete(todayCache.keys().next().value)
    }
    res.json(body)
  } catch (err) {
    console.error('[home-today] fatal:', err.message)
    res.status(500).json({ error: 'home today failed' })
  }
})

// GET /home/today/wins[?location_slug=a,b] — today's wins for the feed:
// memberships sold, PT sold, Day Ones booked and VIPs added, each with a time.
// Without location_slug it covers every club.
//
// Anyone may see who made each sale and where. The member's name and the
// links between wins ("also booked a Day One") are only filled in for clubs
// the viewer can already see on Home; elsewhere the feed stays seller-only.
const LOCATIONS_ALL = require('../config/ghlLocations').LOCATIONS
const { centralToISO, personKeys, linkWins } = require('../lib/wins')
const winsCache = new Map()

async function collectWins(locs, bounds) {
  const byCode = new Map(locs.map(l => [String(l.clubCode), l]))
  const bySlug = new Map(locs.map(l => [l.slug, l]))
  const skip = await getSkipList()
  const d0 = new Date(Date.parse(bounds.date + 'T12:00:00Z') - 30 * 86400000).toISOString().slice(0, 10)
  const d1 = new Date(Date.parse(bounds.date + 'T12:00:00Z') + 30 * 86400000).toISOString().slice(0, 10)

  const [mem, pt, booked, d1All, vipParts] = await Promise.all([
    supabaseAdmin.from('abc_members')
      .select('member_id, club_number, first_name, last_name, email, mobile_phone, primary_phone, membership_type, sales_person_name, create_timestamp')
      .eq('sign_date', bounds.date).in('club_number', locs.map(l => l.clubCode)).limit(1000),
    supabaseAdmin.from('day_one_appointments')
      .select('id, location_slug, contact_name, contact_email, contact_phone, trainer_name, pt_sale_type, outcome_recorded_at')
      .eq('outcome', 'Sale').in('location_slug', locs.map(l => l.slug))
      .gte('outcome_recorded_at', bounds.startISO).lte('outcome_recorded_at', bounds.endISO).limit(500),
    supabaseAdmin.from('day_one_appointments')
      .select('id, location_slug, contact_name, contact_email, contact_phone, booked_by_name, trainer_name, scheduled_date, booked_at')
      .in('location_slug', locs.map(l => l.slug))
      .gte('booked_at', bounds.startISO).lte('booked_at', bounds.endISO).limit(500),
    supabaseAdmin.from('day_one_appointments')
      .select('id, contact_name, contact_email, contact_phone, trainer_name, scheduled_date, status, outcome')
      .in('location_slug', locs.map(l => l.slug))
      .gte('scheduled_date', d0).lte('scheduled_date', d1).limit(4000),
    Promise.all(locs.map(loc => vipRows(loc, bounds).then(rows => rows.map(r => ({ ...r, loc }))).catch(() => []))),
  ])
  for (const r of [mem, pt, booked, d1All]) if (r.error) throw r.error

  const wins = []
  for (const r of mem.data || []) {
    if (skip.has((r.membership_type || '').toLowerCase())) continue
    const loc = byCode.get(String(r.club_number))
    if (!loc) continue
    const created = String(r.create_timestamp || '').slice(0, 10) === bounds.date ? centralToISO(r.create_timestamp) : null
    const person = fullName(r.first_name, r.last_name)
    wins.push({ id: 'm' + r.member_id, kind: 'membership', who: (r.sales_person_name || '').trim() || null, club: loc.name, club_slug: loc.slug,
      detail: r.membership_type || null, at: created, person,
      keys: personKeys({ email: r.email, phone: r.mobile_phone || r.primary_phone, name: person }) })
  }
  for (const r of pt.data || []) {
    const loc = bySlug.get(r.location_slug)
    if (!loc) continue
    wins.push({ id: 'p' + r.id, kind: 'pt', who: (r.trainer_name || '').trim() || null, club: loc.name, club_slug: loc.slug,
      detail: r.pt_sale_type || null, at: r.outcome_recorded_at, person: r.contact_name || null,
      keys: personKeys({ email: r.contact_email, phone: r.contact_phone, name: r.contact_name }) })
  }
  for (const r of booked.data || []) {
    const loc = bySlug.get(r.location_slug)
    if (!loc) continue
    wins.push({ id: 'd' + r.id, kind: 'dayone', who: (r.booked_by_name || '').trim() || null, club: loc.name, club_slug: loc.slug,
      detail: [r.scheduled_date && `for ${shortDay(r.scheduled_date)}`, r.trainer_name && `with ${r.trainer_name}`].filter(Boolean).join(' · ') || null,
      at: r.booked_at, person: r.contact_name || null,
      keys: personKeys({ email: r.contact_email, phone: r.contact_phone, name: r.contact_name }) })
  }
  for (const r of vipParts.flat()) {
    wins.push({ id: 'v' + r.id, kind: 'vip', who: r.by || null, club: r.loc.name, club_slug: r.loc.slug,
      detail: null, at: r.at, person: r.name,
      keys: personKeys({ email: r.email, phone: r.phone, name: r.name }) })
  }

  const dayOnes = (d1All.data || []).map(d => ({ id: d.id, date: d.scheduled_date, trainer: d.trainer_name, status: d.status, outcome: d.outcome,
    keys: personKeys({ email: d.contact_email, phone: d.contact_phone, name: d.contact_name }) }))
  const linked = linkWins(wins, dayOnes)
  // Newest first; a membership with no known time sits after the timed ones.
  linked.sort((a, b) => (b.at ? Date.parse(b.at) : 0) - (a.at ? Date.parse(a.at) : 0))
  return linked
}

router.get('/wins', async (req, res) => {
  try {
    const bounds = pacificToday()
    const all = LOCATIONS_ALL.filter(l => l.slug && l.clubCode)
    const asked = [...new Set(String(req.query.location_slug || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean))]
    const locs = asked.length ? all.filter(l => asked.includes(l.slug)) : all
    if (asked.length && locs.length !== asked.length) return res.status(400).json({ error: 'Unknown location' })

    const ck = bounds.date + '|' + locs.map(l => l.slug).sort().join(',')
    let wins
    const hit = winsCache.get(ck)
    if (hit && hit.expires > Date.now()) wins = hit.wins
    else {
      wins = await collectWins(locs, bounds)
      winsCache.set(ck, { wins, expires: Date.now() + 90 * 1000 })
      if (winsCache.size > 50) winsCache.delete(winsCache.keys().next().value)
    }

    // Member names and links only for clubs this person can already see.
    const seeAll = canSeeAllLocations(req.staff.role)
    const mine = seeAll ? null : new Set(await allowedSlugs(req.staff))
    const shaped = wins.map(w => (seeAll || mine.has(w.club_slug)) ? w : { ...w, person: null, related: [] })

    const clubs = locs.map(l => {
      const c = { name: l.name, slug: l.slug, membership: 0, pt: 0, dayone: 0, vip: 0 }
      for (const w of wins) if (w.club_slug === l.slug) c[w.kind]++
      c.total = c.membership + c.pt + c.dayone + c.vip
      return c
    }).filter(c => c.total > 0).sort((a, b) => b.total - a.total)

    const counts = { membership: 0, pt: 0, dayone: 0, vip: 0 }
    for (const w of wins) counts[w.kind]++
    res.json({ date: bounds.date, wins: shaped.slice(0, 80), total: wins.length, counts, clubs })
  } catch (err) {
    console.error('[home-today] wins:', err.message)
    res.status(500).json({ error: 'wins failed' })
  }
})

module.exports = router
