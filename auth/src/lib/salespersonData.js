// The three fetches behind Salesperson Performance, shared with the Membership
// Snapshot that drills into it.
//
// Extracted rather than copied: the snapshot has to load EXACTLY what the table
// loads, or the same person shows different numbers in two places. The
// since_date selection in particular is load-bearing and easy to get wrong.

const { supabaseAdmin } = require('../services/supabase')
const { fetchAll } = require('./supabaseFetchAll')
const { loadOutcomeRulesOrNone, onlyTours } = require('./tourOutcomeRules')
const { tourPacificDay } = require('./salespersonPerformance')
const { shiftDay } = require('./habits')
const { CLUBS } = require('../config/clubs')

// Kept in step with TOUR_ATTRIBUTION_DAYS in salespersonPerformance: this
// decides how far past the window joiners are loaded, that one decides how far
// past a tour a signup still counts. If they disagree the report silently
// stops matching conversions near the boundary.
const TOUR_ATTRIBUTION_DAYS = 30

const MEMBER_FIELDS = [
  'id', 'club_number', 'sales_person_name', 'sign_date', 'membership_type',
  'membership_type_abc_code', 'agreement_number', 'since_date',
  'agreement_entry_source', 'gender', 'birth_date', 'payment_frequency',
  'agreement_payment_method', 'agreement_term', 'is_primary_member',
  'next_due_amount', 'down_payment', 'email', 'primary_phone', 'mobile_phone',
  'first_name', 'last_name', 'create_timestamp',
].join(', ')

async function loadMembers(clubNumbers, start, end) {
  return fetchAll(
    supabaseAdmin
      .from('abc_members')
      .select(MEMBER_FIELDS)
      .in('club_number', clubNumbers)
      // Selected on since_date, the day the MEMBERSHIP started, not sign_date,
      // the day the current agreement was signed. sign_date moves onto the
      // latest agreement, so selecting on it both double-counts re-signs and
      // loses the original sale. See isNewSale in salespersonPerformance.
      .gte('since_date', start)
      .lte('since_date', end)
      .order('id', { ascending: true })
  )
}

async function loadDayOnes(clubSlugs, start, end) {
  return fetchAll(
    supabaseAdmin
      .from('day_one_appointments')
      .select('id, location_slug, ghl_contact_id, booked_by_name, booked_at, contact_email, contact_name')
      .in('location_slug', clubSlugs)
      .gte('booked_at', start + 'T00:00:00Z')
      .lte('booked_at', end + 'T23:59:59.999Z')
      .order('id', { ascending: true })
  )
}

// Pull the GHL contacts behind a set of Day Ones so they can be matched to ABC
// members. Chunked because PostgREST caps how long an `in` list can be.
async function loadGhlContacts(contactIds) {
  const ids = [...new Set((contactIds || []).filter(Boolean))]
  const out = []
  const CHUNK = 200
  for (let i = 0; i < ids.length; i += CHUNK) {
    const batch = ids.slice(i, i + CHUNK)
    const { data, error } = await supabaseAdmin
      .from('ghl_contacts_v2')
      .select('id, email, phone, first_name, last_name')
      .in('id', batch)
    if (error) throw new Error(error.message)
    out.push(...(data || []))
  }
  return out
}

/**
 * VIP credits in a window, plus WHICH CLUBS COLLECT THEM AT ALL.
 *
 * The second half matters more than the first. Milwaukie has never recorded a
 * single VIP credit — not a quiet month, zero since the table began — because
 * its GHL location has no VIP fields configured. Reporting that as "0 VIPs
 * collected" makes a claim about the staff when the truth is a claim about
 * setup, so a club that has never credited one is reported as not configured
 * and its VIP cells stay blank.
 *
 * Judged on the LIFETIME of the table rather than the window, or a club that
 * simply had a slow month would be branded unconfigured.
 */
async function loadVipCredits(clubNumbers, start, end) {
  const [credits, everRows] = await Promise.all([
    fetchAll(
      supabaseAdmin
        .from('vip_credits')
        .select('id, club_number, employee_name, credited_at')
        .in('club_number', clubNumbers)
        .gte('credited_at', start + 'T00:00:00Z')
        .lte('credited_at', end + 'T23:59:59.999Z')
        .order('id', { ascending: true })
    ),
    fetchAll(supabaseAdmin.from('vip_credits').select('club_number')),
  ])
  return { credits, configuredClubs: new Set(everRows.map(r => r.club_number)) }
}

/**
 * Completed tours in a window, and which clubs have ever recorded one.
 *
 * Same reasoning as VIPs: tours only started being kept on 2026-08-28 (before
 * that the check-in deleted the row on completion), so every earlier window is
 * genuinely empty rather than a month nobody gave a tour. A club with no tour
 * on record is reported as pending, not as zero.
 *
 * Only `completed` counts. A row still at `ready` is a check-in nobody closed
 * out, not a tour that happened. Nor does an outcome tour_outcomes marks as not
 * a tour (Day Pass, NLPT, Swim).
 *
 * The outcome the desk picked is deliberately NOT what decides a conversion —
 * see daysToSign in salespersonPerformance. It is loaded only so the row can be
 * shown; conversion is whether the person actually joined.
 */
async function loadTourCompletions(clubNumbers, start, end) {
  // Members who joined between the window opening and 30 days after it closes.
  // The tail matters: a tour on the last day of the month can convert well into
  // the next one, and without it every late tour would be scored a failure by an
  // accident of where the report boundary fell.
  const joinerEnd = new Date(Date.parse(end + 'T00:00:00Z') + TOUR_ATTRIBUTION_DAYS * 86400000)
    .toISOString().slice(0, 10)

  const [tours, everRows, joiners, rules, kioskRows, locations] = await Promise.all([
    fetchAll(
      supabaseAdmin
        .from('tour_intakes')
        .select('id, club_number, given_by_name, outcome, completed_at, contact_email, contact_phone, contact_name')
        .eq('status', 'completed')
        .in('club_number', clubNumbers)
        // Padded a day each side and trimmed to the Pacific day below. Cutting
        // at UTC midnight dropped the last evening of the window and pulled in
        // the evening before it.
        .gte('completed_at', shiftDay(start, -1) + 'T00:00:00Z')
        .lte('completed_at', shiftDay(end, 1) + 'T23:59:59.999Z')
        .order('id', { ascending: true })
    ),
    fetchAll(supabaseAdmin.from('tour_intakes').select('club_number').eq('status', 'completed')),
    // Matched on email, phone or name — NOT on abc_member_id, which is only
    // stamped when the kiosk already recognised the person and so is present
    // for existing members and absent for the prospects that matter.
    fetchAll(
      supabaseAdmin
        .from('abc_members')
        .select('id, club_number, since_date, sign_date, email, primary_phone, mobile_phone, first_name, last_name')
        .in('club_number', clubNumbers)
        .gte('since_date', start)
        .lte('since_date', joinerEnd)
        .order('id', { ascending: true })
    ),
    loadOutcomeRulesOrNone('salesperson/tours'),
    // EVERY kiosk check-in, whatever happened to it on the tour queue after.
    // The Same Day Sales rule (kioskSameDayIds) only needs the visit.
    fetchAll(
      supabaseAdmin
        .from('tour_intakes')
        .select('id, club_number, location_id, received_at, contact_email, contact_phone, contact_name')
        .gte('received_at', shiftDay(start, -1) + 'T00:00:00Z')
        .lte('received_at', shiftDay(end, 1) + 'T23:59:59.999Z')
        .order('id', { ascending: true })
    ),
    supabaseAdmin.from('locations').select('id, name').then(r => r.data || []),
  ])

  // Rows nobody closed out on the queue have no club_number; only the
  // completion stamps it. Their location does say which club they walked into.
  const clubByLocation = new Map()
  for (const l of locations) {
    const n = String(l.name || '').trim().toLowerCase()
    const club = CLUBS.find(c => String(c.name || '').toLowerCase() === n || c.slug === n)
    if (club) clubByLocation.set(l.id, club.clubNumber)
  }
  const wanted = new Set(clubNumbers)
  const kioskVisits = kioskRows
    .map(v => ({ ...v, club_number: v.club_number || clubByLocation.get(v.location_id) || null }))
    .filter(v => {
      if (!v.club_number || !wanted.has(v.club_number)) return false
      const day = tourPacificDay(v.received_at)
      return day && day >= start && day <= end
    })

  return {
    kioskVisits,
    tours: onlyTours(tours, rules).filter(t => {
      const day = tourPacificDay(t.completed_at)
      return day && day >= start && day <= end
    }),
    joiners,
    configuredClubs: new Set(everRows.map(r => r.club_number)),
  }
}

/** Everything buildReport needs for one window, in one call. */
async function loadSalespersonWindow(clubNumbers, clubSlugs, start, end) {
  const [members, dayOnes, vips, tours] = await Promise.all([
    loadMembers(clubNumbers, start, end),
    loadDayOnes(clubSlugs, start, end),
    loadVipCredits(clubNumbers, start, end),
    loadTourCompletions(clubNumbers, start, end),
  ])
  const contacts = await loadGhlContacts(dayOnes.map(d => d.ghl_contact_id))
  return {
    members,
    dayOnes,
    contactsById: new Map(contacts.map(c => [c.id, c])),
    vips,
    tours,
  }
}

module.exports = {
  loadMembers, loadDayOnes, loadGhlContacts, loadVipCredits, loadTourCompletions,
  loadSalespersonWindow, MEMBER_FIELDS,
}
