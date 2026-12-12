const { Router } = require('express')
const { supabaseAdmin } = require('../services/supabase')
const authenticate = require('../middleware/auth')
const { requireReportAccess, requireRole } = require('../middleware/role')
const { recombineTotals } = require('../lib/membershipAuditTotals')
const { fetchAll } = require('../lib/supabaseFetchAll')
const {
  bookedInRange, contactIdsWithDayOne, scheduledInRange, contactsById, toLegacyShape, isTotalSale,
  statusLabel,
} = require('../lib/dayOneReporting')
const { getSkipList } = require('../utils/membershipSkipList')
const { buildAttritionAnalysis } = require('../lib/attritionAnalysis')
const {
  cannotUseAch, loadCategoryMap, parseExcludedCategories, isCategoryExcluded, filterNote,
  countAfterExclusion,
} = require('../lib/analyticsMemberFilters')
const { countVipsByTeamMember: _countVipsByTeamMember } = require('../utils/vipsByTeamMember')
const { parseLocationSlugParam } = require('../utils/locationSlug')
const { resolveScopedSlugs } = require('../services/locationScope')
const { getLocationById } = require('../config/ghlLocations')
const { countTrialConversion, locationIdsForSlugs } = require('../lib/trialConversion')

const router = Router()
router.use(authenticate)
router.use(requireReportAccess('lead', ['membership', 'pt', 'club-health', 'cancels']))

// ---------------------------------------------------------------------------
// Helper: resolve location filter from query params
// Returns { column, values: [...] } or null (no filter = all locations).
// Accepts location_slug as a single slug, comma-separated multi-slug, or 'all'.
// ---------------------------------------------------------------------------
async function resolveLocationFilter(req) {
  // Scope to the caller's assigned clubs (lead/manager are locked to their own;
  // corp/admin/marketing may see all). Restricted roles always come back as an
  // explicit slug list — never "all".
  const scoped = await resolveScopedSlugs(req)
  if (scoped.slugs) {
    return { column: 'location_slug', values: scoped.slugs }
  }

  // All-location role requesting "all": honor the optional single-club
  // location_id lookup, else no filter (= every club).
  const { location_id } = req.query
  if (location_id) {
    const { data } = await supabaseAdmin
      .from('locations')
      .select('ghl_location_id')
      .eq('id', location_id)
      .single()
    if (data?.ghl_location_id) {
      return { column: 'location_id', values: [data.ghl_location_id] }
    }
  }

  return null // no filter = all locations
}

// ---------------------------------------------------------------------------
// Helper: which membership categories this request asked to leave out, plus the
// map needed to apply it.
//
// Loaded together because one is useless without the other, and skipped
// entirely when nothing is unticked -- the default costs no query.
// ---------------------------------------------------------------------------
async function resolveCategoryExclusion(req) {
  const excluded = parseExcludedCategories(req.query.exclude_categories)
  if (excluded.length === 0) return { excluded, categoryMap: null, note: undefined }
  const categoryMap = await loadCategoryMap(supabaseAdmin).catch(() => null)
  return { excluded, categoryMap, note: filterNote({ excludedCategories: excluded }) }
}

// ---------------------------------------------------------------------------
// Helper: the location filter as a list of slugs, for day_one_appointments.
//
// That table keys on location_slug, while resolveLocationFilter may hand back
// either { column: 'location_slug', values } for a scoped role or
// { column: 'location_id', values: [ghlLocationId] } when an all-location role
// picks one club. Passing the wrong shape through silently drops the filter and
// the report answers for every club — which is exactly what happened when this
// read `locationFilter.value` (singular) for an object carrying `values`.
//
// Returns undefined ONLY for a genuinely unfiltered request. A filter that
// resolves to no clubs returns [] so the query matches nothing, never
// everything: failing open here would show one club's manager the whole company.
// ---------------------------------------------------------------------------
function dayOneSlugsFor(locationFilter) {
  if (!locationFilter) return undefined
  if (locationFilter.column === 'location_slug') return locationFilter.values || []
  if (locationFilter.column === 'location_id') {
    return (locationFilter.values || [])
      .map(id => getLocationById(id)?.slug)
      .filter(Boolean)
  }
  return []
}

// ---------------------------------------------------------------------------
// Data freshness: when the sync last refreshed the data these reports read.
// Reports read upsert-maintained tables (ghl_opportunities_v2, abc_members) and
// the ghl_contacts_report view, so a mid-sync read is never empty — it's just
// "as of the last completed sync". This surfaces that timestamp for a header
// stamp. Delta runs ~every 10 min, so this is normally a few minutes old.
// ---------------------------------------------------------------------------
router.get('/data-freshness', async (req, res) => {
  try {
    // Most recent sync-log entry in the last 2 days (bounds the scan). started_at
    // is when that entity's sync began; good enough for an "updated X ago" cue.
    const since = new Date(Date.now() - 2 * 86400000).toISOString()
    const { data, error } = await supabaseAdmin
      .from('ghl_sync_log')
      .select('completed_at, sync_type')
      .gte('completed_at', since)
      .order('completed_at', { ascending: false })
      .limit(1)
    if (error) return res.status(500).json({ error: error.message })
    res.json({ last_sync_at: data?.[0]?.completed_at || null, sync_type: data?.[0]?.sync_type || null })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// Helper: convert YYYY-MM-DD date strings to millisecond timestamp strings.
// Every column filtered with these bounds (day_one_booking_date, day_one_date)
// is a GHL DATE-PICKER field: GHL stores the chosen calendar date as midnight
// UTC and displays that same calendar date. So the correct window for a
// date-only field is plain UTC day boundaries — verified in prod (every stored
// value is exactly midnight UTC; a field showing "July 1" in GHL is stored
// 2026-07-01T00:00:00Z). A Pacific offset was applied here historically, which
// silently shifted every day boundary: "July 1-31" matched GHL dates
// July 2 - Aug 1, and bookings dated the 1st fell out of their month.
// Do NOT reintroduce a timezone offset for date-only fields; offsets belong
// only on real event timestamps (those use ISO bounds on TIMESTAMPTZ columns).
// ---------------------------------------------------------------------------
function dateToMs(dateStr, endOfDay = false) {
  if (!dateStr) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null
  const d = endOfDay ? new Date(dateStr + 'T23:59:59.999Z') : new Date(dateStr + 'T00:00:00.000Z')
  if (isNaN(d.getTime())) return null
  return d.getTime().toString()
}

// ---------------------------------------------------------------------------
// Helper: apply location filter to a Supabase query
// ---------------------------------------------------------------------------
function applyLocationFilter(q, locationFilter) {
  if (!locationFilter || !locationFilter.values || locationFilter.values.length === 0) return q
  // Use .in() so single-slug and multi-slug both work via the same path.
  return q.in(locationFilter.column, locationFilter.values)
}

// ---------------------------------------------------------------------------
// Helper: apply ms timestamp range filter to a Supabase query
// ---------------------------------------------------------------------------
function applyDateRange(q, column, startMs, endMs) {
  if (startMs) q = q.gte(column, startMs)
  if (endMs) q = q.lte(column, endMs)
  return q
}

// ---------------------------------------------------------------------------
// Helper: get most frequent value in an array (returns null for empty)
// ---------------------------------------------------------------------------
function mostFrequent(arr) {
  if (!arr || arr.length === 0) return null
  const freq = {}
  for (const v of arr) {
    if (v) freq[v] = (freq[v] || 0) + 1
  }
  let best = null
  let bestCount = 0
  for (const [v, c] of Object.entries(freq)) {
    if (c > bestCount) { best = v; bestCount = c }
  }
  return best
}

// Bound the shared helper to our supabaseAdmin client for convenience.
const countVipsByTeamMember = (opts) => _countVipsByTeamMember(supabaseAdmin, opts)

// ---------------------------------------------------------------------------
// Club number → location slug mapping
const { SLUG_CLUB_MAP } = require('../utils/locationSlug')
// Lazy, as countToursGiven's requires are: the Same Day Sales rule.
const kioskSameDayIds = (...args) => require('../lib/salespersonPerformance').kioskSameDayIds(...args)
const CLUB_SLUG_MAP = Object.fromEntries(Object.entries(SLUG_CLUB_MAP).map(([k, v]) => [v, k]))

// ---------------------------------------------------------------------------
// GET /reports/salesperson-stats
// Query params: start_date, end_date, location_id, location_slug
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// GET /reports/membership  (combined membership + salesperson stats)
// Uses ABC data for sales counts, GHL for VIP enrichment, tours for Same Day
// ---------------------------------------------------------------------------
router.get('/membership', async (req, res) => {
  const { start_date, end_date } = req.query

  try {
    const locationFilter = await resolveLocationFilter(req)

    const startMs = dateToMs(start_date, false)
    const endMs   = dateToMs(end_date, true)
    const startISO = start_date ? start_date + 'T00:00:00.000Z' : null
    const endISO   = end_date ? end_date + 'T23:59:59.999Z' : null

    // --- 1. ABC members who joined in range (source of truth for sales) ---
    // Selected on since_date, the day the membership started, with no
    // is_active filter: the same population Club Health, Club Snapshot and
    // Salesperson Performance count as new sales. This used to select on
    // sign_date, keep active rows only and drop since_date < sign_date as
    // renewals. sign_date moves onto a member's latest agreement, so that lost
    // anyone who had re-signed or already cancelled, and Membership showed
    // fewer sales than Club Health for the same month.
    let abcQuery = supabaseAdmin
      .from('abc_members')
      .select('id, member_id, first_name, last_name, email, mobile_phone, primary_phone, membership_type, since_date, sign_date, sales_person_name, club_number, is_active, create_timestamp, agreement_entry_source')
      .not('since_date', 'is', null)
    if (start_date) abcQuery = abcQuery.gte('since_date', start_date)
    if (end_date) abcQuery = abcQuery.lte('since_date', end_date)

    // Filter by location via club_number (supports multi-slug)
    let clubNumbers = []
    if (locationFilter && locationFilter.column === 'location_slug') {
      clubNumbers = locationFilter.values.map(s => SLUG_CLUB_MAP[s]).filter(Boolean)
      // A slug scope that maps to zero clubs (e.g. a restricted user narrowed to
      // no-access) must return NOTHING — not silently drop the filter and leak
      // every club. Apply an impossible club_number in that case.
      abcQuery = abcQuery.in('club_number', clubNumbers.length ? clubNumbers : ['__none__'])
    }

    // Paginate past 1000 limit
    const abcMembers = []
    let abcFrom = 0
    while (true) {
      const { data: page, error: abcErr } = await abcQuery.range(abcFrom, abcFrom + 999)
      if (abcErr) return res.status(500).json({ error: 'Failed to fetch ABC members', detail: abcErr.message })
      if (!page || page.length === 0) break
      abcMembers.push(...page)
      if (page.length < 1000) break
      abcFrom += 1000
    }

    // Filter out non-member types (the skip list), as Club Health does.
    const skipTypes = await getSkipList()
    const categoryFilter = await resolveCategoryExclusion(req)
    const filteredMembers = abcMembers.filter(m =>
      !skipTypes.has((m.membership_type || '').toLowerCase())
      // Unticked categories narrow on top of the skip list; with everything
      // ticked this is exactly the set it was before the filter existed.
      && !isCategoryExcluded(m, categoryFilter.categoryMap, categoryFilter.excluded)
    )

    // --- 2. GHL enrichment: contact id by email ---
    // day_one_booked no longer comes from here: whether a member had a Day
    // One is answered by day_one_appointments, keyed on the contact id. Nor
    // does Same Day Sale: that was a GHL field staff set by hand, and is now
    // kioskSameDayIds, the rule every other report uses.
    const emails = [...new Set(filteredMembers.map(m => m.email).filter(Boolean))]
    const ghlByEmail = {}

    // Batch email lookups in chunks
    for (let i = 0; i < emails.length; i += 50) {
      const chunk = emails.slice(i, i + 50)
      const { data: ghlRows } = await supabaseAdmin
        .from('ghl_contacts_report')
        .select('id, email')
        .in('email', chunk)

      for (const g of (ghlRows || [])) {
        if (g.email) ghlByEmail[g.email.toLowerCase()] = g
      }
    }

    // --- 3. Day Ones booked in range (day_one_appointments) ---
    // Was ghl_contacts_report.day_one_booking_team_member, a snapshot of a GHL
    // contact CUSTOM FIELD: a booking only counted if a workflow had written
    // the field, and a contact holds one set of them, so a member with two Day
    // Ones counted once. See lib/dayOneReporting.
    const dayOnes = await bookedInRange({
      startISO, endISO, locationSlugs: dayOneSlugsFor(locationFilter),
    })
    const totalDayOneBooked = dayOnes.length

    // Contacts with a Day One at all, for the per-member flag below. Matched on
    // contact id rather than email, which is set on only 70% of the rows.
    const dayOneContactIds = await contactIdsWithDayOne(
      filteredMembers.map(m => ghlByEmail[(m.email || '').toLowerCase()]?.id))

    const dayOneByPerson = {}
    for (const d of dayOnes) {
      const person = d.booked_by_name || 'Unassigned'
      dayOneByPerson[person] = (dayOneByPerson[person] || 0) + 1
    }

    // --- 4. VIPs in range, counted by `contact.vip_team_member` custom field ---
    const { total: totalVips, byPerson: vipsByPerson } = await countVipsByTeamMember({ startISO, endISO, locationFilter })

    // --- 5. Trial conversion from opportunities ---
    // Counted in lib/trialConversion so Club Snapshot shows the same number
    // rather than a second implementation of the same idea. The slug path now
    // resolves through config/ghlLocations instead of matching location NAMES
    // against '%slug%' — Milwaukie trades as East Side Athletic Club, and any
    // club renamed in GHL used to drop out of the count silently.
    let oppLocationIds = []
    if (locationFilter) {
      oppLocationIds = locationFilter.column === 'location_id'
        ? locationFilter.values
        : locationIdsForSlugs(locationFilter.values)
    }

    let trialStarted = 0
    let trialWon = 0
    try {
      const counted = await countTrialConversion(supabaseAdmin, {
        locationIds: oppLocationIds,
        startISO: start_date ? startISO : null,
        endISO: end_date ? endISO : null,
      })
      trialStarted = counted.started
      trialWon = counted.won
    } catch (e) {
      return res.status(500).json({ error: 'Failed to fetch trial data', detail: e.message })
    }

    // Tours given and Same Day Sales, from lib/salespersonData — the same rows
    // Salesperson Performance and Club Snapshot count, rather than a second
    // query that could disagree.
    const tours = await countToursGiven(locationFilter, start_date, end_date)
    // Same Day Sales: did the kiosk on the day they joined. See kioskSameDayIds.
    const sameDayIds = kioskSameDayIds(filteredMembers, tours.kioskVisits)

    // --- 6. Aggregate by salesperson + by date ---
    const byDate = {}
    const bySalesperson = {}

    for (const m of filteredMembers) {
      // by_date chart, on the join date the member was selected by
      if (m.since_date) {
        const dateKey = m.since_date
        if (!byDate[dateKey]) byDate[dateKey] = { memberships: 0, vips: 0, day_ones: 0 }
        byDate[dateKey].memberships++
      }

      // GHL enrichment for this member
      const ghl = m.email ? ghlByEmail[m.email.toLowerCase()] : null
      const isDayOneBooked = ghl?.id ? dayOneContactIds.has(ghl.id) : false
      // Did the kiosk the day they joined; credited to whoever sold it.
      const isSameDaySale = sameDayIds.has(m.id)

      // by_salesperson
      const sp = m.sales_person_name || 'Unassigned'
      if (!bySalesperson[sp]) {
        bySalesperson[sp] = { total_sales: 0, vips: 0, day_one_booked: 0, same_day_sale: 0, members: [] }
      }
      bySalesperson[sp].total_sales++
      if (isSameDaySale) bySalesperson[sp].same_day_sale++

      // Per-member detail for drill-down
      bySalesperson[sp].members.push({
        name: `${m.first_name || ''} ${m.last_name || ''}`.trim(),
        email: m.email,
        membership_type: m.membership_type,
        since_date: m.since_date,
        day_one_booked: isDayOneBooked,
        same_day_sale: isSameDaySale,
      })
    }

    // ABC stores rep names with irregular internal spacing (e.g. the sales
    // names come back as "Hailey  Reynolds" with a double space), while GHL's
    // day-one/VIP team-member names are single-spaced ("Hailey Reynolds").
    // Match on a normalized key (lowercased, internal whitespace collapsed) so
    // the same rep isn't split into two rows — one carrying sales, the other
    // carrying day-ones/VIPs. resolveSpKey returns the existing sales-row key
    // when a rep already exists, otherwise registers a new row for reps who
    // only booked day-ones/VIPs with no sales this period.
    const normName = s => (s || '').toLowerCase().replace(/\s+/g, ' ').trim()
    const canonicalByNorm = {}
    for (const k of Object.keys(bySalesperson)) canonicalByNorm[normName(k)] = k
    const resolveSpKey = (name) => {
      const norm = normName(name)
      if (canonicalByNorm[norm]) return canonicalByNorm[norm]
      canonicalByNorm[norm] = name
      if (!bySalesperson[name]) {
        bySalesperson[name] = { total_sales: 0, vips: 0, day_one_booked: 0, same_day_sale: 0, members: [] }
      }
      return name
    }

    // Attribute VIPs to each salesperson via the vip_team_member field.
    for (const [name, count] of Object.entries(vipsByPerson)) {
      bySalesperson[resolveSpKey(name)].vips += count
    }

    // Add day one booking dates to the chart
    for (const d of dayOnes) {
      if (d.booked_at) {
        const dateKey = String(d.booked_at).slice(0, 10)
        if (!byDate[dateKey]) byDate[dateKey] = { memberships: 0, vips: 0, day_ones: 0 }
        byDate[dateKey].day_ones++
      }
    }

    // Merge day one counts into salesperson data (normalized key match).
    for (const [person, count] of Object.entries(dayOneByPerson)) {
      bySalesperson[resolveSpKey(person)].day_one_booked = count
    }

    const byDateArr = Object.entries(byDate)
      .map(([date, vals]) => ({ date, ...vals }))
      .sort((a, b) => a.date.localeCompare(b.date))

    const conversionRate = trialStarted > 0 ? Math.round((trialWon / trialStarted) * 100) : 0

    // Build contacts array (backward compatible with existing frontend)
    const contacts = filteredMembers.map(m => {
      const ghl = m.email ? ghlByEmail[m.email.toLowerCase()] : null
      return {
        first_name: m.first_name,
        last_name: m.last_name,
        full_name: `${m.first_name || ''} ${m.last_name || ''}`.trim(),
        email: m.email,
        membership_type: m.membership_type,
        member_sign_date: m.since_date,
        sale_team_member: m.sales_person_name,
        day_one_booked: (ghl?.id && dayOneContactIds.has(ghl.id)) ? 'Yes' : null,
        same_day_sale: sameDayIds.has(m.id) ? 'Sale' : null,
        location_slug: CLUB_SLUG_MAP[m.club_number] || null,
      }
    })


    // Tours onto the salesperson rows. A name that gave tours but sold nothing
    // still gets a row: leaving them out would make the column look like it
    // only applies to closers, when giving tours and not converting them is
    // exactly what it is there to show.
    for (const [who, count] of Object.entries(tours.byPerson || {})) {
      const key = resolveSpKey(who)
      bySalesperson[key].tours = (bySalesperson[key].tours || 0) + count
    }

    res.json({
      total_memberships: filteredMembers.length,
      trial_conversion: { trial_started: trialStarted, won: trialWon, rate: conversionRate },
      total_day_one_booked: totalDayOneBooked,
      total_vips: totalVips || 0,
      // Tours actually given in the window, from the same loader Salesperson
      // Performance and Club Snapshot use, so a tour means one thing
      // everywhere: a tour_intakes row that was CLOSED OUT as completed. A row
      // still at 'ready' is a check-in nobody finished, not a tour that
      // happened.
      total_tours: tours.total,
      // Null, not zero, at a club that has never recorded one. Tours were not
      // stored at all before the check-in module kept them, so a zero would
      // claim nobody gave a tour when the truth is that nobody was writing
      // them down.
      tours_unavailable: tours.unavailable,
      by_date: byDateArr,
      by_salesperson: bySalesperson,
      // Named on the face of the report: a screenshot with Insurance unticked
      // is otherwise indistinguishable from a collapse.
      filter_note: categoryFilter.note,
      contacts,
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Keep /salesperson-stats as alias — redirects to membership endpoint
router.get('/salesperson-stats', (req, res) => {
  const qs = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : ''
  res.redirect(307, '/reports/membership' + qs)
})

// ---------------------------------------------------------------------------
// GET /reports/pt
// Query params: start_date, end_date, location_id, location_slug
// ---------------------------------------------------------------------------
// Completed tours in a window for the clubs this request is scoped to, plus
// whether the clubs asked about record tours AT ALL, plus every kiosk check-in
// (closed out or not) for Same Day Sales.
//
// The second half is the point: tours were not stored before the check-in
// module started keeping them, so an empty window at a club with no history is
// a gap in our records rather than a quiet month on the floor. Reported as
// unavailable so the report can withhold the figure instead of printing a zero
// that reads as nobody working.
async function countToursGiven(locationFilter, startDate, endDate) {
  if (!startDate || !endDate) return { total: null, unavailable: true, byPerson: {}, kioskVisits: [] }
  try {
    const { loadTourCompletions } = require('../lib/salespersonData')
    const { displayName } = require('../lib/salespersonPerformance')
    const slugs = dayOneSlugsFor(locationFilter)
    const clubNumbers = slugs && slugs.length
      ? slugs.map(sl => SLUG_CLUB_MAP[sl]).filter(Boolean)
      : Object.values(SLUG_CLUB_MAP)
    const { tours, kioskVisits, configuredClubs } = await loadTourCompletions(clubNumbers, startDate, endDate)
    const anyConfigured = clubNumbers.some(n => configuredClubs.has(n))

    // Credited to whoever GAVE the tour, normalised through displayName so
    // "Katie  Castlio" and "Katie Castlio" are one person — the same key the
    // salesperson table is built on, or the column would never line up.
    const byPerson = {}
    for (const t of tours) {
      const who = t.given_by_name ? displayName(t.given_by_name) : null
      if (!who) continue
      byPerson[who] = (byPerson[who] || 0) + 1
    }

    return {
      total: anyConfigured ? tours.length : null,
      unavailable: !anyConfigured,
      byPerson: anyConfigured ? byPerson : {},
      // Every kiosk check-in in the window, for Same Day Sales. Each report
      // runs kioskSameDayIds over its OWN members, so the count is always a
      // subset of the memberships it sits beside.
      kioskVisits: kioskVisits || [],
    }
  } catch (err) {
    console.warn('[reports] tours given unavailable:', err.message)
    return { total: null, unavailable: true, byPerson: {}, kioskVisits: [] }
  }
}

// Day Ones past their date with no outcome recorded, for the clubs this request
// is scoped to. A helper because two reports in this file want it and the club
// resolution is the fiddly half.
async function countPendingOutcomes(locationFilter, startDate, endDate) {
  return (await loadPendingOutcomes(locationFilter, startDate, endDate))?.total ?? null
}

/**
 * The pending Day Ones themselves: the count, the per-trainer split, and the
 * chase list with a link target for each row.
 *
 * THE CONTACT ID IS FETCHED SEPARATELY. The outcome form is addressed by GHL
 * contact (/day-one/outcome?c=...) and analytics_day_one_pending does not
 * return one, so the ids are looked up from day_one_appointments by the
 * appointment ids the list already carries. A lookup rather than a migration:
 * the RPC is read by four reports and changing its signature to serve one link
 * would be the larger change.
 */
async function loadPendingOutcomes(locationFilter, startDate, endDate) {
  if (!startDate || !endDate) return null
  try {
    const { loadPendingDayOnes, summarisePending, pendingList } = require('../lib/dayOnePending')
    const slugs = dayOneSlugsFor(locationFilter)
    const clubNumbers = slugs && slugs.length
      ? slugs.map(sl => SLUG_CLUB_MAP[sl]).filter(Boolean)
      : null
    const rows = await loadPendingDayOnes(clubNumbers, startDate, endDate)
    const summary = summarisePending(rows)
    const list = pendingList(rows, 200)

    // Oldest first is already the order; the ids come back in one query.
    const ids = list.map(r => r.id).filter(Boolean)
    const contactById = new Map()
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabaseAdmin
        .from('day_one_appointments')
        .select('id, ghl_contact_id')
        .in('id', ids.slice(i, i + 200))
      for (const r of data || []) contactById.set(r.id, r.ghl_contact_id)
    }

    return {
      total: summary.total,
      oldestDays: summary.oldestDays,
      byTrainer: summary.byTrainer,
      // contactId is what makes the row actionable. Null where the appointment
      // has no GHL contact on it: the row still shows, it just cannot deep-link
      // to a form that is addressed by contact.
      list: list.map(r => ({ ...r, contactId: contactById.get(r.id) || null })),
    }
  } catch (err) {
    // A missing pending figure must not take a whole report down: every other
    // number on it is independent of this one.
    console.warn('[reports] pending Day One outcomes unavailable:', err.message)
    return null
  }
}

router.get('/pt', async (req, res) => {
  const { start_date, end_date } = req.query

  try {
    const locationFilter = await resolveLocationFilter(req)

    // Day Ones come from day_one_appointments (see lib/dayOneReporting), not
    // from ghl_contacts_report's day_one_* columns. Those are a snapshot of GHL
    // contact CUSTOM FIELDS: a Day One only appeared if a workflow had written
    // the field, and a contact carries ONE set of them, so a member with two
    // Day Ones was counted once and the second one vanished. Measured over
    // August, that undercounted the set by 23%.
    //
    // The rows are emitted in the legacy day_one_* shape, because the calendar
    // and tracker views read those field names. Only the source has changed.
    let rows
    try {
      rows = await scheduledInRange({
        locationSlugs: dayOneSlugsFor(locationFilter),
        startDate: start_date,
        endDate: end_date,
      })
    } catch (e) {
      return res.status(500).json({ error: 'Failed to fetch PT data', detail: e.message })
    }

    // pt_value, pt_sign_date and tags live on the contact, not the appointment.
    const contactRows = await contactsById(
      rows.map(r => r.ghl_contact_id),
      'id, first_name, last_name, full_name, email, phone, tags, pt_value, pt_sign_date, location_name')
    const contacts = rows.map(r => toLegacyShape(r, contactRows[r.ghl_contact_id]))

    // Aggregate by status
    const byStatus = {}
    const byTrainer = {}

    let totalCompleted = 0
    let totalSales = 0
    let totalConversionSales = 0

    for (const c of contacts) {
      const status = c.day_one_status || 'Unknown'
      byStatus[status] = (byStatus[status] || 0) + 1
      if (status === 'Completed') totalCompleted++

      const trainer = c.day_one_trainer || 'Unassigned'
      if (!byTrainer[trainer]) {
        byTrainer[trainer] = {
          total: 0,
          scheduled: 0,
          completed: 0,
          no_show: 0,
          sales: 0,
          total_sales: 0,
          no_sales: 0,
          _ptSaleTypes: [],
          _noSaleReasons: [],
          top_pt_sale_type: null,
          top_no_sale_reason: null,
        }
      }
      const t = byTrainer[trainer]
      t.total++

      const sl = status.toLowerCase()
      if (sl === 'scheduled') t.scheduled++
      else if (sl === 'completed') t.completed++
      else if (sl === 'no show' || sl === 'no-show') t.no_show++

      // Sales/no-sales only counted when status = Completed. `sales` is First
      // Visit (marked Sale on the form); `total_sales` adds shows who bought PT
      // in ABC within 30 days.
      if (c.day_one_total_sale) {
        t.total_sales++
        totalConversionSales++
      }
      if (sl === 'completed') {
        if (c.day_one_sale === 'Sale') {
          t.sales++
          totalSales++
          if (c.pt_sale_type) t._ptSaleTypes.push(c.pt_sale_type)
        } else {
          t.no_sales++
          if (c.why_no_sale) t._noSaleReasons.push(c.why_no_sale)
        }
      }
    }

    // Finalize trainer top values, remove internal arrays
    for (const trainer of Object.keys(byTrainer)) {
      const t = byTrainer[trainer]
      t.top_pt_sale_type = mostFrequent(t._ptSaleTypes)
      t.top_no_sale_reason = mostFrequent(t._noSaleReasons)
      delete t._ptSaleTypes
      delete t._noSaleReasons
    }

    const total = contacts.length
    const completionRate = total > 0 ? Math.round((totalCompleted / total) * 100) : 0
    const closeRate = totalCompleted > 0 ? Math.round((totalSales / totalCompleted) * 100) : 0
    const totalCloseRate = totalCompleted > 0 ? Math.round((totalConversionSales / totalCompleted) * 100) : 0

    // From lib/dayOnePending, the same loader Club Snapshot and PT Snapshot
    // use, so "pending" means one thing across every report that shows it.
    const pending = await loadPendingOutcomes(locationFilter, start_date, end_date)

    res.json({
      total_day_ones: total,
      by_status: byStatus,
      completion_rate: completionRate,
      close_rate: closeRate,
      total_sales: totalSales,
      total_conversion_sales: totalConversionSales,
      total_close_rate: totalCloseRate,
      by_trainer: byTrainer,
      contacts,
      // Day Ones whose date has passed with no outcome recorded — what PT
      // Snapshot calls Pending Outcome. Until the form is closed out the
      // appointment counts as neither held nor missed, so the two rates above
      // are measured on an incomplete picture. The report now says how
      // incomplete rather than leaving it to be discovered.
      pending_outcome: pending?.total ?? null,
      // The rows behind that number, so the column can break down per trainer
      // and each one can be opened and filled in.
      pending: pending || null,
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// GET /reports/membership-categories
//
// The categories actually in use, so the tick boxes are the mapping rather than
// a list in the frontend that drifts from it. Manager-gated like the reports
// that use it -- the admin endpoint that also returns this is admin-only and
// carries the unmapped-types list, which is a job to do rather than a filter.
// ---------------------------------------------------------------------------
router.get('/membership-categories', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('abc_membership_categories')
      .select('category')
    if (error) throw new Error(error.message)
    const categories = [...new Set((data || []).map(r => r.category).filter(Boolean))].sort()
    res.json({ categories })
  } catch (err) {
    console.error('[reports] /membership-categories error:', err.message)
    res.status(500).json({ error: 'Failed to load membership categories' })
  }
})

// ---------------------------------------------------------------------------
// GET /reports/club-health
// Query params: start_date, end_date, location_id, location_slug
// ---------------------------------------------------------------------------
router.get('/club-health', async (req, res) => {
  const { start_date, end_date } = req.query

  try {
    const locationFilter = await resolveLocationFilter(req)

    const startMs = dateToMs(start_date, false)
    const endMs   = dateToMs(end_date, true)
    // ISO dates for TIMESTAMPTZ columns
    const startISO = start_date ? start_date + 'T00:00:00.000Z' : null
    const endISO   = end_date ? end_date + 'T23:59:59.999Z' : null

    // --- Memberships from ABC (source of truth, supports multi-slug) ---
    let clubNumbers2 = []
    if (locationFilter && locationFilter.column === 'location_slug') {
      clubNumbers2 = locationFilter.values.map(s => SLUG_CLUB_MAP[s]).filter(Boolean)
      // Scoped-but-maps-to-zero (no-access) → sentinel so every club_number
      // filter below returns nothing instead of leaking all clubs.
      if (clubNumbers2.length === 0) clubNumbers2 = ['__none__']
    }

    // New members are selected on since_date, the day the membership started,
    // with no is_active filter — exactly the population Club Snapshot's Joined
    // and Salesperson Performance count (see isNewSale in
    // lib/salespersonPerformance). This used to select on sign_date, keep
    // active rows only and drop since_date < sign_date as renewals; sign_date
    // moves onto a member's latest agreement, so that lost anyone who had
    // re-signed or already cancelled, and the two reports disagreed.
    let abcQuery = supabaseAdmin
      .from('abc_members')
      .select('id, club_number, first_name, last_name, mobile_phone, primary_phone, sales_person_name, email, membership_type, agreement_number, sign_date, since_date, next_due_amount, agreement_payment_method, create_timestamp, agreement_entry_source')
      .not('since_date', 'is', null)
    if (start_date) abcQuery = abcQuery.gte('since_date', start_date)
    if (end_date) abcQuery = abcQuery.lte('since_date', end_date)
    if (clubNumbers2.length > 0) abcQuery = abcQuery.in('club_number', clubNumbers2)

    const abcMembers = []
    let abcFrom = 0
    while (true) {
      const { data: page } = await abcQuery.range(abcFrom, abcFrom + 999)
      if (!page || page.length === 0) break
      abcMembers.push(...page)
      if (page.length < 1000) break
      abcFrom += 1000
    }
    const skipTypes = await getSkipList()
    const categoryFilter = await resolveCategoryExclusion(req)
    const excludeCat = m => isCategoryExcluded(m, categoryFilter.categoryMap, categoryFilter.excluded)
    const filteredMembers = abcMembers.filter(m =>
      !skipTypes.has((m.membership_type || '').toLowerCase())
      && !excludeCat(m)
    )

    // GHL contact ids by email, for the Day One flag below
    const emails = [...new Set(filteredMembers.map(m => m.email).filter(Boolean))]
    const ghlByEmail = {}
    for (let i = 0; i < emails.length; i += 50) {
      const chunk = emails.slice(i, i + 50)
      const { data: ghlRows } = await supabaseAdmin
        .from('ghl_contacts_report')
        .select('id, email')
        .in('email', chunk)
      for (const g of (ghlRows || [])) {
        if (g.email) ghlByEmail[g.email.toLowerCase()] = g
      }
    }


    // --- VIPs in range, counted by `contact.vip_team_member` custom field ---
    const { total: totalVips, byPerson: vipsByPerson } = await countVipsByTeamMember({ startISO, endISO, locationFilter })

    // --- Day Ones, from day_one_appointments (see lib/dayOneReporting) ---
    // Was ghl_contacts_report's day_one_* custom-field snapshot, which missed
    // every booking no workflow wrote a field for and collapsed a member's
    // second Day One into their first.
    let dayOnes
    try {
      dayOnes = await bookedInRange({
        startISO, endISO,
        locationSlugs: dayOneSlugsFor(locationFilter),
      })
    } catch (e) {
      return res.status(500).json({ error: 'Failed to fetch day one data', detail: e.message })
    }
    const totalDayOnesBooked = dayOnes.length

    // Status and sale live on the appointment, so the breakdown needs the rows
    // scheduled in the window rather than the ones booked in it.
    const dayOnesScheduled = await scheduledInRange({
      locationSlugs: dayOneSlugsFor(locationFilter),
      startDate: start_date, endDate: end_date,
    })
    const dayOneContactIds = await contactIdsWithDayOne(
      filteredMembers.map(m => ghlByEmail[(m.email || '').toLowerCase()]?.id))

    const dayOneBookedCounts = { 'Yes': totalDayOnesBooked }
    // Count "No" from ABC members who don't have day one booked in GHL
    const memberNoBooking = filteredMembers.filter(m => {
      const ghl = m.email ? ghlByEmail[m.email.toLowerCase()] : null
      return !(ghl?.id && dayOneContactIds.has(ghl.id))
    }).length
    if (memberNoBooking > 0) dayOneBookedCounts['No'] = memberNoBooking

    const dayOneStatusCounts = {}
    const dayOneSaleCounts = {}
    // First Visit Sales are dayOneSaleCounts['Sale']. Total adds the shows who
    // said no on the day but bought PT in ABC within 30 days, which the pie
    // shows as their own 'Bought Later' slice carved out of No Sale.
    let dayOneTotalSales = 0
    for (const c of dayOnesScheduled) {
      const statusVal = statusLabel(c.status)
      dayOneStatusCounts[statusVal] = (dayOneStatusCounts[statusVal] || 0) + 1

      if (c.status === 'completed') {
        const saleVal = c.outcome === 'Sale' ? 'Sale' : (c.abc_pt_sale_date ? 'Bought Later' : (c.outcome || 'No Sale'))
        dayOneSaleCounts[saleVal] = (dayOneSaleCounts[saleVal] || 0) + 1
        if (isTotalSale(c)) dayOneTotalSales++
      }
    }

    // Count unique agreements
    const uniqueAgreements = new Set(filteredMembers.map(m => m.agreement_number).filter(Boolean)).size

    // Tours and Same Day Sales, loaded here because the Top 3 score needs the
    // per-person same-day count as well as the card.
    const clubTours = await countToursGiven(locationFilter, start_date, end_date)
    const sameDayIds = kioskSameDayIds(filteredMembers, clubTours.kioskVisits)

    // Top 3 salespeople by leaderboard score (matches POINTS in leaderboard.js)
    const POINTS = { DAY_ONE_BOOKED: 10, MEMBERSHIP: 5, SAME_DAY_SALE: 5, VIP: 2 }
    const normalizeName = (raw) => (raw || '')
      .replace(/\s+/g, ' ').trim().toLowerCase()
      .replace(/\b\w/g, c => c.toUpperCase())

    const personStats = {}
    const ensurePerson = (k) => {
      if (!personStats[k]) personStats[k] = { memberships: 0, day_ones: 0, same_day: 0, vips: 0 }
    }

    for (const m of filteredMembers) {
      const name = normalizeName(m.sales_person_name)
      if (!name || name === 'Unassigned') continue
      ensurePerson(name)
      personStats[name].memberships++
      if (sameDayIds.has(m.id)) personStats[name].same_day++
    }

    for (const c of dayOnes) {
      const name = normalizeName(c.booked_by_name)
      if (!name || name === 'Unassigned') continue
      ensurePerson(name)
      personStats[name].day_ones++
    }

    // Attribute VIPs to each team member via the vip_team_member field.
    for (const [rawName, count] of Object.entries(vipsByPerson)) {
      const name = normalizeName(rawName)
      if (!name || name === 'Unassigned') continue
      ensurePerson(name)
      personStats[name].vips += count
    }

    const topSalespeople = Object.entries(personStats)
      .map(([name, s]) => ({
        name,
        count: s.day_ones * POINTS.DAY_ONE_BOOKED
          + s.memberships * POINTS.MEMBERSHIP
          + s.same_day * POINTS.SAME_DAY_SALE
          + s.vips * POINTS.VIP,
      }))
      .filter(p => p.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)

    // Memberships by sign_date for daily bar chart
    const membershipsByDate = {}
    for (const m of filteredMembers) {
      if (!m.sign_date) continue
      membershipsByDate[m.sign_date] = (membershipsByDate[m.sign_date] || 0) + 1
    }
    const byDate = Object.entries(membershipsByDate)
      .map(([date, memberships]) => ({ date, memberships }))
      .sort((a, b) => a.date.localeCompare(b.date))

    // Sales by membership_type — both member rows and distinct agreements per type
    const salesAgreementsByType = {}
    const salesMembersByType = {}
    for (const m of filteredMembers) {
      const t = m.membership_type || 'Unknown'
      salesMembersByType[t] = (salesMembersByType[t] || 0) + 1
      if (m.agreement_number) {
        if (!salesAgreementsByType[t]) salesAgreementsByType[t] = new Set()
        salesAgreementsByType[t].add(m.agreement_number)
      }
    }
    const byMembershipType = Object.keys(salesMembersByType)
      .map(t => ({
        membership_type: t,
        members: salesMembersByType[t],
        agreements: salesAgreementsByType[t]?.size || 0,
      }))
      .sort((a, b) => b.agreements - a.agreements || b.members - a.members)

    // Top 3 trainers by Day One closes (Sale on completed day ones).
    // Measured over the appointments that HAPPENED in the window, not the ones
    // booked in it — a close belongs to the day the member sat down.
    const closesByTrainer = {}
    for (const c of dayOnesScheduled) {
      if (c.status !== 'completed') continue
      if (c.outcome !== 'Sale') continue
      const t = c.trainer_name
      if (!t) continue
      closesByTrainer[t] = (closesByTrainer[t] || 0) + 1
    }
    const topTrainers = Object.entries(closesByTrainer)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)

    // --- Active members (full club roster, ignores date range) ---
    // Same skip-list filter as sales metrics, but no sign_date / since_date constraints.
    let activeQuery = supabaseAdmin
      .from('abc_members')
      .select('agreement_number, membership_type')
      .eq('is_active', true)
    if (clubNumbers2.length > 0) activeQuery = activeQuery.in('club_number', clubNumbers2)

    const activeMembers = []
    let activeFrom = 0
    while (true) {
      const { data: page, error: actErr } = await activeQuery.range(activeFrom, activeFrom + 999)
      if (actErr) return res.status(500).json({ error: 'Failed to fetch active members', detail: actErr.message })
      if (!page || page.length === 0) break
      activeMembers.push(...page)
      if (page.length < 1000) break
      activeFrom += 1000
    }
    const activeFiltered = activeMembers.filter(m =>
      !skipTypes.has((m.membership_type || '').toLowerCase()) && !excludeCat(m))

    const activeAgreementsByType = {}
    const activeMembersByType = {}
    for (const m of activeFiltered) {
      const t = m.membership_type || 'Unknown'
      activeMembersByType[t] = (activeMembersByType[t] || 0) + 1
      if (m.agreement_number) {
        if (!activeAgreementsByType[t]) activeAgreementsByType[t] = new Set()
        activeAgreementsByType[t].add(m.agreement_number)
      }
    }
    const activeByMembershipType = Object.keys(activeMembersByType)
      .map(t => ({
        membership_type: t,
        members: activeMembersByType[t],
        agreements: activeAgreementsByType[t]?.size || 0,
      }))
      .sort((a, b) => b.members - a.members)

    const activeAgreementsTotal = new Set(activeFiltered.map(m => m.agreement_number).filter(Boolean)).size

    // --- Cancels in period (for Net Change card) ---
    // Counts members whose status changed to Cancelled/Expired/Return For Collection
    // within the date range. Same skip-list filter as sales.
    let cancelsInPeriodMembers = 0
    let cancelsInPeriodAgreements = 0
    if (start_date && end_date) {
      let cancelsQuery = supabaseAdmin
        .from('abc_members')
        .select('membership_type, agreement_number')
        .in('member_status', ['Cancelled', 'Expired', 'Return For Collection'])
        .gte('member_status_date', start_date)
        .lte('member_status_date', end_date)
      if (clubNumbers2.length > 0) cancelsQuery = cancelsQuery.in('club_number', clubNumbers2)

      const cancelRows = []
      let cFrom = 0
      while (true) {
        const { data: page } = await cancelsQuery.range(cFrom, cFrom + 999)
        if (!page || page.length === 0) break
        cancelRows.push(...page)
        if (page.length < 1000) break
        cFrom += 1000
      }
      const cancelFiltered = cancelRows.filter(m =>
        !skipTypes.has((m.membership_type || '').toLowerCase()) && !excludeCat(m))
      cancelsInPeriodMembers = cancelFiltered.length
      cancelsInPeriodAgreements = new Set(cancelFiltered.map(m => m.agreement_number).filter(Boolean)).size
    }

    // New dues written in the window, and the share of it on ACH. Both come
    // off rows this handler already has; the ACH rule is the shared one so the
    // figure matches Salesperson Performance and the Snapshots.
    const categoryMapCH = await loadCategoryMap(supabaseAdmin).catch(() => null)
    let newDues = 0
    let achUnits = 0
    let achKnown = 0
    for (const m of filteredMembers) {
      newDues += Number(m.next_due_amount) || 0
      const method = m.agreement_payment_method || null
      if (!method || cannotUseAch(m, categoryMapCH)) continue
      achKnown += 1
      if (method === 'EFT') achUnits += 1
    }
    newDues = Math.round(newDues * 100) / 100

    const clubPending = await countPendingOutcomes(locationFilter, start_date, end_date)

    // Members as Analytics counts them, at the end of the window. Falls back to
    // the roster scan if the RPC is unavailable rather than showing nothing:
    // a slightly different total is better than an empty headline.
    //
    // The function takes one category, not an exclusion list, so unticked
    // categories are counted separately and subtracted. A member maps to at most
    // one category, so this is exact. Without it the headline ignored the tick
    // boxes entirely while every other card on the page moved.
    //
    // Agreements use the same function on the 'agreements' basis (primary
    // members only). They used to be a distinct-agreement count over the raw
    // roster, which skipped the conditional-membership rule, so a club with
    // many idle insurance members (Salem) showed more agreements than members.
    let toplineMembers = null
    let toplineAgreements = null
    try {
      const countAsOf = (category, basis) => supabaseAdmin.rpc('analytics_topline_members_as_of', {
        p_at: end_date || new Date().toISOString().slice(0, 10),
        p_clubs: clubNumbers2.length > 0 ? clubNumbers2 : null,
        p_exclude: true,
        p_category: category,
        p_basis: basis,
      })
      const excludedCats = categoryFilter.excluded
      const countFor = async (basis) => {
        const [allRes, ...catRes] = await Promise.all([
          countAsOf('all', basis), ...excludedCats.map(c => countAsOf(c, basis)),
        ])
        if ([allRes, ...catRes].some(r => r.error || r.data == null)) return null
        const byCat = Object.fromEntries(excludedCats.map((c, i) => [c, catRes[i].data]))
        return countAfterExclusion(allRes.data, byCat, excludedCats)
      }
      ;[toplineMembers, toplineAgreements] = await Promise.all([
        countFor('members'), countFor('agreements'),
      ])
      // Both or neither: one from Analytics beside one from the roster scan
      // is the mismatch this replaced.
      if (toplineMembers == null || toplineAgreements == null) {
        toplineMembers = null
        toplineAgreements = null
      }
    } catch (err) {
      console.warn('[club-health] analytics member count unavailable:', err.message)
    }

    // Joined / Left / New Dues, from the function Club Snapshot reads, so the
    // two reports agree by construction. Left in particular cannot be
    // re-derived here: it applies the conditional-membership rule inside SQL
    // (a member who was never counted cannot be lost), and the JS copy of that
    // exclusion set is capped at 1,000 rows by PostgREST. Same one-category
    // arithmetic as the members count above. Falls back to the row counts
    // above if the function is unavailable.
    let windowCounts = null
    if (start_date && end_date) {
      try {
        const excludedCats = categoryFilter.excluded
        const windowFor = (category, basis) => supabaseAdmin.rpc('analytics_topline_window', {
          p_start: start_date,
          p_end: end_date,
          p_clubs: clubNumbers2.length > 0 ? clubNumbers2 : null,
          p_exclude: true,
          p_category: category,
          p_basis: basis,
        })
        const bases = ['members', 'agreements']
        const results = await Promise.all(bases.flatMap(b =>
          ['all', ...excludedCats].map(c => windowFor(c, b))))
        if (!results.some(r => r.error || !r.data)) {
          const rowOf = r => (Array.isArray(r.data) ? r.data[0] : r.data) || {}
          const per = excludedCats.length + 1
          const counts = {}
          bases.forEach((b, bi) => {
            const slice = results.slice(bi * per, bi * per + per).map(rowOf)
            const field = (f) => countAfterExclusion(
              Number(slice[0][f]) || 0,
              Object.fromEntries(excludedCats.map((c, i) => [c, Number(slice[i + 1][f]) || 0])),
              excludedCats,
            )
            counts[b] = { joined: field('new_members'), left: field('lost_members'), dues: field('new_dues') }
          })
          windowCounts = counts
        }
      } catch (err) {
        console.warn('[club-health] analytics window counts unavailable:', err.message)
      }
    }
    const joinedMembers = windowCounts?.members.joined ?? filteredMembers.length
    const joinedAgreements = windowCounts?.agreements.joined ?? uniqueAgreements
    const leftMembers = windowCounts?.members.left ?? cancelsInPeriodMembers
    const leftAgreements = windowCounts?.agreements.left ?? cancelsInPeriodAgreements
    if (windowCounts) newDues = Math.round(windowCounts.members.dues * 100) / 100

    res.json({
      total_memberships: joinedMembers,
      total_agreements: joinedAgreements,
      filter_note: categoryFilter.note,
      total_vips: totalVips || 0,
      // Kiosk tours closed the same day — see countToursGiven. Null where no
      // club in view records tours, like total_tours.
      total_same_day_sales: clubTours.unavailable ? null : sameDayIds.size,
      total_day_ones_booked: totalDayOnesBooked,
      day_one_booked: dayOneBookedCounts,
      day_one_status: dayOneStatusCounts,
      day_one_sale: dayOneSaleCounts,
      day_one_total_sales: dayOneTotalSales,
      top_salespeople: topSalespeople,
      top_trainers: topTrainers,
      by_date: byDate,
      by_membership_type: byMembershipType,
      // The count Club Snapshot shows. The roster scan below it counts every
      // is_active row less the skip list; the Analytics figure also applies the
      // conditional-membership rule — A2 CORE and Active and Fit Limited count
      // only where the member checked in within 60 days — and drops the stale
      // Active rows that never got archived. Two defensible counts, but two
      // different ones, and a reader moving between the reports saw them
      // disagree with no way to tell which was which.
      //
      // The roster total is kept beside it as active_members_roster, because
      // the membership-type table below still sums to that and a headline that
      // did not match the table under it would be its own problem.
      active_members_total: toplineMembers ?? activeFiltered.length,
      active_members_roster: activeFiltered.length,
      active_members_source: toplineMembers != null ? 'analytics' : 'roster',
      active_agreements_total: toplineAgreements ?? activeAgreementsTotal,
      active_agreements_roster: activeAgreementsTotal,
      active_by_membership_type: activeByMembershipType,
      cancels_members: leftMembers,
      cancels_agreements: leftAgreements,
      net_change_members: joinedMembers - leftMembers,
      net_change_agreements: joinedAgreements - leftAgreements,
      // --- from the Analytics definitions, so Club Health and Club Snapshot
      // cannot disagree about the same month ---
      new_dues: newDues,
      // Insurance and temp plans are OUT of this, using the shared cannotUseAch
      // rule: neither can be on ACH at all, and counting them scores the desk
      // on product mix rather than on how they sold.
      pct_on_ach: achKnown > 0 ? Math.round((achUnits / achKnown) * 1000) / 10 : null,
      total_tours: clubTours.total,
      tours_unavailable: clubTours.unavailable,
      pending_outcome: clubPending,
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// GET /reports/cancels
// Counts cancellations (member_status_date in range) by status, type, club.
// Includes a "scheduled" Pending Cancel queue.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Helper: a filter for Click2Save rows by the member's membership category.
//
// Click2Save events name the member (club_code + member_id), not the plan, so
// the type comes from abc_members. Returns an identity filter when nothing is
// unticked. A member we cannot find stays in: an unknown type is never excluded,
// the same rule isCategoryExcluded applies to an unmapped type.
// ---------------------------------------------------------------------------
async function c2sCategoryKeeper(filtering, categoryFilter) {
  if (!filtering) return async rows => rows
  return async (rows) => {
    const ids = [...new Set((rows || []).map(r => r.member_id).filter(Boolean).map(String))]
    const typeByKey = new Map()
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabaseAdmin
        .from('abc_members')
        .select('club_number, member_id, membership_type')
        .in('member_id', ids.slice(i, i + 200))
      if (error) throw new Error(error.message)
      for (const m of data || []) typeByKey.set(`${m.club_number}|${m.member_id}`, m.membership_type)
    }
    return (rows || []).filter(r => {
      const type = typeByKey.get(`${r.club_code}|${r.member_id}`)
      if (type == null) return true
      return !isCategoryExcluded({ membership_type: type }, categoryFilter.categoryMap, categoryFilter.excluded)
    })
  }
}

router.get('/cancels', async (req, res) => {
  const { start_date, end_date } = req.query

  try {
    const locationFilter = await resolveLocationFilter(req)
    let clubNumbersC = []
    if (locationFilter && locationFilter.column === 'location_slug') {
      clubNumbersC = locationFilter.values.map(s => SLUG_CLUB_MAP[s]).filter(Boolean)
      // Scoped-but-maps-to-zero (no-access) → sentinel so every club_number
      // filter below returns nothing instead of leaking all clubs.
      if (clubNumbersC.length === 0) clubNumbersC = ['__none__']
    }

    const skipTypes = await getSkipList()

    // 1. Cancels with member_status_date in range (supports multi-slug)
    let cancelsQuery = supabaseAdmin
      .from('abc_members')
      .select('first_name, last_name, email, member_id, membership_type, agreement_number, member_status, member_status_date, sales_person_name, sign_date, since_date')
      .in('member_status', ['Cancelled', 'Expired', 'Return For Collection'])
    if (start_date) cancelsQuery = cancelsQuery.gte('member_status_date', start_date)
    if (end_date) cancelsQuery = cancelsQuery.lte('member_status_date', end_date)
    if (clubNumbersC.length > 0) cancelsQuery = cancelsQuery.in('club_number', clubNumbersC)

    const cancelRows = []
    let cFrom = 0
    while (true) {
      const { data: page, error } = await cancelsQuery.range(cFrom, cFrom + 999)
      if (error) return res.status(500).json({ error: 'Failed to fetch cancels', detail: error.message })
      if (!page || page.length === 0) break
      cancelRows.push(...page)
      if (page.length < 1000) break
      cFrom += 1000
    }
    const cancelCategoryFilter = await resolveCategoryExclusion(req)
    const cancelFiltered = cancelRows.filter(m =>
      !skipTypes.has((m.membership_type || '').toLowerCase())
      // Narrows on top of the skip list. With everything ticked this is the
      // same set it was before the filter existed.
      && !isCategoryExcluded(m, cancelCategoryFilter.categoryMap, cancelCategoryFilter.excluded))

    // Insurance plans are non-dues-paying members — broken out so the UI can
    // filter All / Membership / Insurance. Insurance = membership type
    // starting with "A2" (A2 CORE / A2 EXEC / A2 RECIP USE) or any
    // "Active and Fit" variant.
    const isInsuranceType = (type) => {
      const t = (type || '').toLowerCase()
      return t.startsWith('a2') || t.includes('active and fit')
    }
    const membershipCancels = cancelFiltered.filter(m => !isInsuranceType(m.membership_type))
    const insuranceCancels = cancelFiltered.filter(m => isInsuranceType(m.membership_type))

    // Shared aggregation: totals + by-status + by-membership-type for a row set
    const aggregateCancels = (rows) => {
      const byStatusCounts = {}
      const membersByType = {}
      const agreementsByType = {}
      for (const m of rows) {
        const s = m.member_status || 'Unknown'
        byStatusCounts[s] = (byStatusCounts[s] || 0) + 1
        const t = m.membership_type || 'Unknown'
        membersByType[t] = (membersByType[t] || 0) + 1
        if (m.agreement_number) {
          if (!agreementsByType[t]) agreementsByType[t] = new Set()
          agreementsByType[t].add(m.agreement_number)
        }
      }
      const byMembershipType = Object.keys(membersByType)
        .map(t => ({
          membership_type: t,
          members: membersByType[t],
          agreements: agreementsByType[t]?.size || 0,
        }))
        .sort((a, b) => b.agreements - a.agreements || b.members - a.members)
      return {
        members: rows.length,
        agreements: new Set(rows.map(m => m.agreement_number).filter(Boolean)).size,
        by_status: byStatusCounts,
        by_membership_type: byMembershipType,
      }
    }

    // The Analytics view of the same cancellations, built from the SAME lib
    // Attrition Analysis uses. Reporting keeps its simple layout and shows a
    // few of these figures; both surfaces therefore answer "how long did they
    // stay" and "who sold them" with one definition rather than two.
    //
    // Built here rather than fetched from /analytics/attrition-analysis on
    // purpose: that route is corporate-only and this report is open to leads
    // and managers. Calling it would have 403'd for exactly the people this
    // report exists for. One lib, two routes, two gates.
    const attrition = buildAttritionAnalysis(cancelFiltered, [], {})

    const allAgg = aggregateCancels(cancelFiltered)
    const membershipAgg = aggregateCancels(membershipCancels)
    const insuranceAgg = aggregateCancels(insuranceCancels)

    // Daily cancels for the bar chart
    const cancelsByDate = {}
    for (const m of cancelFiltered) {
      if (!m.member_status_date) continue
      cancelsByDate[m.member_status_date] = (cancelsByDate[m.member_status_date] || 0) + 1
    }
    const byDate = Object.entries(cancelsByDate)
      .map(([date, memberships]) => ({ date, memberships }))
      .sort((a, b) => a.date.localeCompare(b.date))

    // 2. Pending Cancel queue (still active, scheduled for future cancel)
    let pendingQuery = supabaseAdmin
      .from('abc_members')
      .select('first_name, last_name, email, membership_type, agreement_number, member_status_date, sales_person_name')
      .eq('member_status', 'Pending Cancel')
      .eq('is_active', true)
    if (clubNumbersC.length > 0) pendingQuery = pendingQuery.in('club_number', clubNumbersC)

    const pendingRows = []
    let pFrom = 0
    while (true) {
      const { data: page } = await pendingQuery.range(pFrom, pFrom + 999)
      if (!page || page.length === 0) break
      pendingRows.push(...page)
      if (page.length < 1000) break
      pFrom += 1000
    }
    const pendingFiltered = pendingRows
      .filter(m => !skipTypes.has((m.membership_type || '').toLowerCase())
        // The queue follows the tick boxes too; it used to ignore them, so the
        // Pending Cancel card never moved when a category was unticked.
        && !isCategoryExcluded(m, cancelCategoryFilter.categoryMap, cancelCategoryFilter.excluded))
      .sort((a, b) => (a.member_status_date || '').localeCompare(b.member_status_date || ''))

    // 3. Click2Save aggregations: cancel reasons, save count, save options.
    // Sourced from retention_events + retention_offers (migration 269): Click2Save
    // events plus Cancel Tool save_requests in the Click2Save shape, so the
    // numbers carry across the 2026-12-01 switch.
    // Filtered by occurred_at within [start_date, end_date+1day) so the full
    // end-day is inclusive against the timestamptz column.
    const c2sStart = start_date ? `${start_date}T00:00:00Z` : null
    const c2sEnd = end_date ? `${end_date}T23:59:59.999Z` : null

    let c2sCancelReasons = []
    let c2sSaveCount = 0
    let c2sSaveOptions = []
    let c2sUtilization = null
    let c2sError = null

    try {
      // Click2Save rows carry the member, not the membership type, so the tick
      // boxes are applied by looking the type up. Skipped entirely when nothing
      // is unticked, which keeps the default path to the queries it always ran.
      const c2sFiltering = cancelCategoryFilter.excluded.length > 0
      const c2sKeep = await c2sCategoryKeeper(c2sFiltering, cancelCategoryFilter)

      // Cancel reasons (CANCEL events)
      let reasonsQuery = supabaseAdmin
        .from('retention_events')
        .select('cancel_reason, cancel_code, member_id, club_code')
        .eq('request_type', 'CANCEL')
      if (c2sStart) reasonsQuery = reasonsQuery.gte('occurred_at', c2sStart)
      if (c2sEnd) reasonsQuery = reasonsQuery.lte('occurred_at', c2sEnd)
      if (clubNumbersC.length > 0) reasonsQuery = reasonsQuery.in('club_code', clubNumbersC)
      const reasonRows = await c2sKeep(await fetchAll(reasonsQuery.order('request_id')))
      const reasonCounts = {}
      for (const r of reasonRows || []) {
        const key = r.cancel_reason || r.cancel_code || 'Unspecified'
        reasonCounts[key] = (reasonCounts[key] || 0) + 1
      }
      c2sCancelReasons = Object.entries(reasonCounts)
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count)

      // Save count (OFFER events). A head count when nothing is unticked; the
      // rows themselves when the type has to be looked up per member.
      let savesQuery = supabaseAdmin
        .from('retention_events')
        .select(c2sFiltering ? 'request_id, member_id, club_code' : 'request_id', c2sFiltering ? undefined : { count: 'exact', head: true })
        .eq('request_type', 'OFFER')
      if (c2sStart) savesQuery = savesQuery.gte('occurred_at', c2sStart)
      if (c2sEnd) savesQuery = savesQuery.lte('occurred_at', c2sEnd)
      if (clubNumbersC.length > 0) savesQuery = savesQuery.in('club_code', clubNumbersC)
      if (c2sFiltering) {
        c2sSaveCount = (await c2sKeep(await fetchAll(savesQuery.order('request_id')))).length
      } else {
        const { count: saveCount, error: savesErr } = await savesQuery
        if (savesErr) throw savesErr
        c2sSaveCount = saveCount || 0
      }

      // Save options (offer subtypes within OFFER events).
      // retention_offers exposes received_at; same-day-or-next-day from occurred_at.
      let offersQuery = supabaseAdmin
        .from('retention_offers')
        .select('offer_subtype, member_id, club_code')
      if (c2sStart) offersQuery = offersQuery.gte('received_at', c2sStart)
      if (c2sEnd) offersQuery = offersQuery.lte('received_at', c2sEnd)
      if (clubNumbersC.length > 0) offersQuery = offersQuery.in('club_code', clubNumbersC)
      const offerRows = await c2sKeep(await fetchAll(offersQuery.order('request_id').order('offer_subtype')))
      const offerCounts = {}
      for (const o of offerRows || []) {
        const key = o.offer_subtype || 'Unknown'
        offerCounts[key] = (offerCounts[key] || 0) + 1
      }
      c2sSaveOptions = Object.entries(offerCounts)
        .map(([subtype, count]) => ({ subtype, count }))
        .sort((a, b) => b.count - a.count)

      // Click2Save utilization: of the membership (non-insurance) members whose
      // status flipped to Cancelled in range, how many came through Click2Save.
      // C2S cancels are REQUESTED weeks before they take effect (member sits in
      // Pending Cancel until the effective date), so the member-level match
      // looks at CANCEL events from up to 90 days before the range start —
      // comparing raw event counts to effective cancels overshoots 100%.
      const cancelledMembers = membershipCancels.filter(m => m.member_status === 'Cancelled')
      let lookbackIso = null
      if (start_date) {
        const lb = new Date(`${start_date}T00:00:00Z`)
        lb.setUTCDate(lb.getUTCDate() - 90)
        lookbackIso = lb.toISOString()
      }
      let evQuery = supabaseAdmin
        .from('retention_events')
        .select('member_id, agreement_id')
        .eq('request_type', 'CANCEL')
      if (lookbackIso) evQuery = evQuery.gte('occurred_at', lookbackIso)
      if (c2sEnd) evQuery = evQuery.lte('occurred_at', c2sEnd)
      if (clubNumbersC.length > 0) evQuery = evQuery.in('club_code', clubNumbersC)

      const evRows = []
      let eFrom = 0
      while (true) {
        const { data: page, error: evErr } = await evQuery.range(eFrom, eFrom + 999)
        if (evErr) throw evErr
        if (!page || page.length === 0) break
        evRows.push(...page)
        if (page.length < 1000) break
        eFrom += 1000
      }
      const c2sMemberIds = new Set()
      const c2sAgreementIds = new Set()
      for (const e of evRows) {
        if (e.member_id) c2sMemberIds.add(String(e.member_id))
        if (e.agreement_id) c2sAgreementIds.add(String(e.agreement_id))
      }
      const viaC2s = cancelledMembers.filter(m =>
        (m.member_id && c2sMemberIds.has(String(m.member_id))) ||
        (m.agreement_number && c2sAgreementIds.has(String(m.agreement_number)))
      ).length
      c2sUtilization = { cancelled_members: cancelledMembers.length, via_c2s: viaC2s }
    } catch (err) {
      // Don't fail the whole report if Click2Save data is unavailable —
      // surface the error in the response so the UI can show a soft warning.
      console.error('[reports/cancels] click2save aggregation failed:', err.message)
      c2sError = err.message
    }

    res.json({
      filter_note: cancelCategoryFilter.note,
      total_members: allAgg.members,
      total_agreements: allAgg.agreements,
      by_status: allAgg.by_status,
      by_membership_type: allAgg.by_membership_type,
      by_date: byDate,
      // Plan-type breakdowns for the All / Membership / Insurance pill filter.
      // Insurance (A2 / Active and Fit) members are non-dues-paying.
      plan_types: {
        all: {
          total_members: allAgg.members,
          total_agreements: allAgg.agreements,
          by_status: allAgg.by_status,
          by_membership_type: allAgg.by_membership_type,
        },
        membership: {
          total_members: membershipAgg.members,
          total_agreements: membershipAgg.agreements,
          by_status: membershipAgg.by_status,
          by_membership_type: membershipAgg.by_membership_type,
        },
        insurance: {
          total_members: insuranceAgg.members,
          total_agreements: insuranceAgg.agreements,
          by_status: insuranceAgg.by_status,
          by_membership_type: insuranceAgg.by_membership_type,
        },
      },
      pending_cancel_count: pendingFiltered.length,
      // From lib/attritionAnalysis, so these read the same as the Analytics
      // report rather than being a second calculation that drifts.
      avg_tenure_months: attrition.stats.find(x => x.key === 'avgTenure')?.value ?? null,
      by_tenure: attrition.breakdowns.byTenure,
      by_salesperson: attrition.breakdowns.bySalesperson,
      pending_cancel_agreements: new Set(pendingFiltered.map(m => m.agreement_number).filter(Boolean)).size,
      pending_cancels: pendingFiltered.slice(0, 200).map(m => ({
        name: [m.first_name, m.last_name].filter(Boolean).join(' '),
        email: m.email,
        membership_type: m.membership_type,
        agreement_number: m.agreement_number,
        scheduled_date: m.member_status_date,
        sales_person_name: m.sales_person_name,
      })),
      // Click2Save additions (null/empty when no data or feature unavailable)
      c2s_cancel_reasons: c2sCancelReasons,
      c2s_save_count: c2sSaveCount,
      c2s_save_options: c2sSaveOptions,
      // Member-matched utilization for the KPI report: { cancelled_members, via_c2s }
      c2s_utilization: c2sUtilization,
      c2s_error: c2sError,
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// GET /reports/speed-to-lead
// Query params: start_date, end_date, location_slug
// Reports median + mean minutes from opportunity creation to first human contact,
// both raw (wall-clock) and business-hours (clamped to the staffed contactable
// window via the speed_to_lead_business RPC). business_median_minutes is the
// headline KPI number; median_minutes stays the raw wall-clock figure.
// ---------------------------------------------------------------------------
router.get('/speed-to-lead', async (req, res) => {
  const { start_date, end_date } = req.query

  try {
    const locationFilter = await resolveLocationFilter(req)

    // ISO bounds for the TIMESTAMPTZ column opportunity_created_at
    const startISO = start_date ? start_date + 'T00:00:00.000Z' : null
    const endISO   = end_date ? end_date + 'T23:59:59.999Z' : null

    // Resolve location filter to GHL location IDs (ghl_first_contact only has location_id).
    // Mirrors the same slug→id resolution used in /membership for ghl_opportunities_v2.
    let locationIds = []
    if (locationFilter) {
      if (locationFilter.column === 'location_id') {
        locationIds = locationFilter.values
      } else if (locationFilter.column === 'location_slug') {
        const orClauses = locationFilter.values.map(s => `name.ilike.%${s}%`).join(',')
        const { data: locs } = await supabaseAdmin
          .from('ghl_locations').select('id').or(orClauses)
        locationIds = (locs || []).map(l => l.id)
      }
    }

    // Postgres owns the clock: the RPC returns raw + business seconds per
    // opportunity (business_seconds clamps to the staffed window with correct
    // DST handling), already date/location filtered. The 50k cap is far above
    // any real range's lead volume — it exists so a runaway query can't hang.
    const { data, error } = await supabaseAdmin.rpc('speed_to_lead_business', {
      p_location_ids: locationIds.length > 0 ? locationIds : null,
      p_start: startISO,
      p_end: endISO,
      p_limit: 50000,
    })
    if (error) {
      return res.status(500).json({ error: 'Failed to fetch speed-to-lead data', detail: error.message })
    }
    const rows = data || []

    // Resolve the set of "New Lead" stage ids (the entry stage, position 0).
    const { data: stageRows } = await supabaseAdmin
      .from('ghl_pipeline_stages').select('id').ilike('name', 'New Lead')
    const newLeadStageIds = new Set((stageRows || []).map(s => s.id))

    // Fetch the opportunities' current stage + timestamps so we can keep only
    // genuine New-Lead entrants (currently at New Lead, OR moved since creation —
    // since New Lead is the first stage, anything that progressed started there).
    // Opps created directly at a later stage (never moved) are excluded.
    const oppIds = rows.map(r => r.opportunity_id)
    const oppById = new Map()
    for (let i = 0; i < oppIds.length; i += 500) {
      const chunk = oppIds.slice(i, i + 500)
      const { data: opps } = await supabaseAdmin
        .from('ghl_opportunities_v2')
        .select('id, stage_id, created_at_ghl, last_stage_change_at, updated_at_ghl')
        .in('id', chunk)
      for (const o of (opps || [])) oppById.set(o.id, o)
    }

    // DND contacts are excluded entirely (can't be contacted — neither for nor
    // against the metric). Fetch dnd flag per contact.
    const contactIds = [...new Set(rows.map(r => r.contact_id).filter(Boolean))]
    const dndById = new Map()
    for (let i = 0; i < contactIds.length; i += 500) {
      const { data: cs } = await supabaseAdmin
        .from('ghl_contacts_v2').select('id, dnd').in('id', contactIds.slice(i, i + 500))
      for (const c of (cs || [])) dndById.set(c.id, c.dnd)
    }

    const MOVED_EPSILON_MS = 2000 // tolerance so created==lastChange isn't "moved"
    function isNewLead(opp) {
      if (!opp) return false
      if (newLeadStageIds.has(opp.stage_id)) return true
      // Prefer last_stage_change_at; fall back to updated_at_ghl until a full opp
      // sync populates the precise column.
      const movedRef = opp.last_stage_change_at || opp.updated_at_ghl
      if (movedRef && opp.created_at_ghl) {
        return (new Date(movedRef).getTime() - new Date(opp.created_at_ghl).getTime()) > MOVED_EPSILON_MS
      }
      return false
    }

    let contactedCount = 0
    let uncontactedCount = 0
    let excludedNotNewLead = 0
    let excludedDnd = 0
    const rawMins = []
    const bizMins = []

    for (const row of rows) {
      if (dndById.get(row.contact_id) === true) { excludedDnd++; continue }
      const opp = oppById.get(row.opportunity_id)
      if (!isNewLead(opp)) { excludedNotNewLead++; continue }
      if (row.first_human_contact_at == null) { uncontactedCount++; continue }
      const mins = row.raw_seconds / 60
      if (mins < 0) { excludedNotNewLead++; continue } // contact before creation — not a fresh lead
      contactedCount++
      rawMins.push(mins)
      bizMins.push((row.business_seconds ?? 0) / 60)
    }

    function median(xs) {
      if (xs.length === 0) return null
      const sorted = [...xs].sort((a, b) => a - b)
      const mid = Math.floor(sorted.length / 2)
      return sorted.length % 2 === 1
        ? Math.round(sorted[mid])
        : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    }
    const mean = xs => (xs.length ? Math.round(xs.reduce((a, v) => a + v, 0) / xs.length) : null)

    res.json({
      // Only genuine New-Lead entrants are counted; opps created directly at a
      // later stage are excluded (excluded_not_new_lead). Counts reflect opps the
      // compute step has processed (rows in ghl_first_contact).
      // business_median_minutes (staffed-hours clock) is the headline KPI;
      // median_minutes/mean_minutes remain the raw wall-clock numbers.
      median_minutes: median(rawMins),
      mean_minutes: mean(rawMins),
      business_median_minutes: median(bizMins),
      business_mean_minutes: mean(bizMins),
      contacted_count: contactedCount,
      uncontacted_count: uncontactedCount,
      excluded_not_new_lead: excludedNotNewLead,
      excluded_dnd: excludedDnd,
      total_opportunities: rows.length,
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// GET /reports/speed-to-lead/audit
// Per-lead breakdown behind the Speed to Lead median — INCLUDING skipped rows
// (with a reason) so the data can be vetted. Query: start_date, end_date,
// location_slug, limit (default 1000).
// ---------------------------------------------------------------------------
router.get('/speed-to-lead/audit', async (req, res) => {
  const { start_date, end_date } = req.query
  const limit = Math.min(parseInt(req.query.limit || '1000', 10) || 1000, 5000)
  try {
    const locationFilter = await resolveLocationFilter(req)
    const startISO = start_date ? start_date + 'T00:00:00.000Z' : null
    const endISO = end_date ? end_date + 'T23:59:59.999Z' : null

    let locationIds = []
    if (locationFilter) {
      if (locationFilter.column === 'location_id') {
        locationIds = locationFilter.values
      } else if (locationFilter.column === 'location_slug') {
        const orClauses = locationFilter.values.map(s => `name.ilike.%${s}%`).join(',')
        const { data: locs } = await supabaseAdmin.from('ghl_locations').select('id').or(orClauses)
        locationIds = (locs || []).map(l => l.id)
      }
    }

    let q = supabaseAdmin
      .from('ghl_first_contact')
      .select('opportunity_id, contact_id, location_id, opportunity_created_at, first_human_contact_at, first_contact_kind')
      .order('opportunity_created_at', { ascending: false })
      .limit(limit)
    if (locationIds.length > 0) q = q.in('location_id', locationIds)
    if (startISO) q = q.gte('opportunity_created_at', startISO)
    if (endISO) q = q.lte('opportunity_created_at', endISO)

    const { data, error } = await q
    if (error) return res.status(500).json({ error: 'Failed to fetch audit', detail: error.message })
    const rows = data || []

    // New Lead stage ids
    const { data: stageRows } = await supabaseAdmin
      .from('ghl_pipeline_stages').select('id').ilike('name', 'New Lead')
    const newLeadStageIds = new Set((stageRows || []).map(s => s.id))

    // Batch-fetch opps, contacts, locations for the rows.
    const oppIds = [...new Set(rows.map(r => r.opportunity_id))]
    const contactIds = [...new Set(rows.map(r => r.contact_id).filter(Boolean))]
    const locIds = [...new Set(rows.map(r => r.location_id).filter(Boolean))]
    const oppById = new Map(), contactById = new Map(), clubById = new Map()
    for (let i = 0; i < oppIds.length; i += 500) {
      const { data: opps } = await supabaseAdmin
        .from('ghl_opportunities_v2')
        .select('id, stage_id, created_at_ghl, last_stage_change_at, updated_at_ghl')
        .in('id', oppIds.slice(i, i + 500))
      for (const o of (opps || [])) oppById.set(o.id, o)
    }
    for (let i = 0; i < contactIds.length; i += 500) {
      const { data: cs } = await supabaseAdmin
        .from('ghl_contacts_v2')
        .select('id, full_name, first_name, last_name, dnd')
        .in('id', contactIds.slice(i, i + 500))
      for (const c of (cs || [])) contactById.set(c.id, c)
    }
    if (locIds.length) {
      const { data: locs } = await supabaseAdmin.from('ghl_locations').select('id, name').in('id', locIds)
      for (const l of (locs || [])) clubById.set(l.id, l.name)
    }

    const MOVED_EPSILON_MS = 2000
    function isNewLead(opp) {
      if (!opp) return false
      if (newLeadStageIds.has(opp.stage_id)) return true
      const movedRef = opp.last_stage_change_at || opp.updated_at_ghl
      if (movedRef && opp.created_at_ghl) {
        return (new Date(movedRef).getTime() - new Date(opp.created_at_ghl).getTime()) > MOVED_EPSILON_MS
      }
      return false
    }

    const out = rows.map(r => {
      const opp = oppById.get(r.opportunity_id)
      const c = contactById.get(r.contact_id)
      const name = (c && (c.full_name || `${c.first_name || ''} ${c.last_name || ''}`.trim())) || '(unknown)'
      let included = false, reason, speed_minutes = null
      if (c && c.dnd === true) {
        reason = 'dnd'
      } else if (!isNewLead(opp)) {
        reason = 'not_new_lead'
      } else if (r.first_human_contact_at == null) {
        reason = 'no_human_contact'
      } else {
        const mins = (new Date(r.first_human_contact_at) - new Date(r.opportunity_created_at)) / 60000
        if (mins < 0) { reason = 'contact_before_create' }
        else { included = true; reason = 'counted'; speed_minutes = Math.round(mins) }
      }
      return {
        contact_name: name,
        club: clubById.get(r.location_id) || r.location_id,
        opportunity_created_at: r.opportunity_created_at,
        first_human_contact_at: r.first_human_contact_at,
        first_contact_kind: r.first_contact_kind,
        speed_minutes,
        included,
        reason,
      }
    })

    res.json({ rows: out, returned: out.length, truncated: rows.length >= limit })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// GET /reports/speed-to-lead/business-audit
// Experimental business-hours variant of the speed-to-lead audit. Returns BOTH
// raw and business-hours speed per lead, plus both medians. Business-hours speed
// clamps the span to the staffed contactable window (Postgres business_seconds);
// the same New-Lead / DND / contact-before-create filtering as the raw audit is
// applied here in JS so the two metrics count the exact same leads.
// Query: start_date, end_date, location_slug, limit (default 1000, max 5000).
// ---------------------------------------------------------------------------
router.get('/speed-to-lead/business-audit', async (req, res) => {
  const { start_date, end_date } = req.query
  const limit = Math.min(parseInt(req.query.limit || '1000', 10) || 1000, 5000)
  try {
    const locationFilter = await resolveLocationFilter(req)
    const startISO = start_date ? start_date + 'T00:00:00.000Z' : null
    const endISO = end_date ? end_date + 'T23:59:59.999Z' : null

    let locationIds = []
    if (locationFilter) {
      if (locationFilter.column === 'location_id') {
        locationIds = locationFilter.values
      } else if (locationFilter.column === 'location_slug') {
        const orClauses = locationFilter.values.map(s => `name.ilike.%${s}%`).join(',')
        const { data: locs } = await supabaseAdmin.from('ghl_locations').select('id').or(orClauses)
        locationIds = (locs || []).map(l => l.id)
      }
    }

    // Postgres owns the clock: raw + business seconds per opportunity, already
    // date/location filtered, newest first, capped.
    const { data, error } = await supabaseAdmin.rpc('speed_to_lead_business', {
      p_location_ids: locationIds.length > 0 ? locationIds : null,
      p_start: startISO,
      p_end: endISO,
      p_limit: limit,
    })
    if (error) return res.status(500).json({ error: 'Failed to fetch business-hours speed-to-lead', detail: error.message })
    const rows = data || []

    // New Lead stage ids (entry stage, position 0)
    const { data: stageRows } = await supabaseAdmin
      .from('ghl_pipeline_stages').select('id').ilike('name', 'New Lead')
    const newLeadStageIds = new Set((stageRows || []).map(s => s.id))

    // Batch-fetch opps, contacts, locations for the rows (same as the raw audit).
    const oppIds = [...new Set(rows.map(r => r.opportunity_id))]
    const contactIds = [...new Set(rows.map(r => r.contact_id).filter(Boolean))]
    const locIds = [...new Set(rows.map(r => r.location_id).filter(Boolean))]
    const oppById = new Map(), contactById = new Map(), clubById = new Map()
    for (let i = 0; i < oppIds.length; i += 500) {
      const { data: opps } = await supabaseAdmin
        .from('ghl_opportunities_v2')
        .select('id, stage_id, created_at_ghl, last_stage_change_at, updated_at_ghl')
        .in('id', oppIds.slice(i, i + 500))
      for (const o of (opps || [])) oppById.set(o.id, o)
    }
    for (let i = 0; i < contactIds.length; i += 500) {
      const { data: cs } = await supabaseAdmin
        .from('ghl_contacts_v2')
        .select('id, full_name, first_name, last_name, dnd')
        .in('id', contactIds.slice(i, i + 500))
      for (const c of (cs || [])) contactById.set(c.id, c)
    }
    if (locIds.length) {
      const { data: locs } = await supabaseAdmin.from('ghl_locations').select('id, name').in('id', locIds)
      for (const l of (locs || [])) clubById.set(l.id, l.name)
    }

    const MOVED_EPSILON_MS = 2000
    function isNewLead(opp) {
      if (!opp) return false
      if (newLeadStageIds.has(opp.stage_id)) return true
      const movedRef = opp.last_stage_change_at || opp.updated_at_ghl
      if (movedRef && opp.created_at_ghl) {
        return (new Date(movedRef).getTime() - new Date(opp.created_at_ghl).getTime()) > MOVED_EPSILON_MS
      }
      return false
    }

    const rawMinutes = []
    const bizMinutes = []
    let countedCount = 0, uncontactedCount = 0
    let excludedNotNewLead = 0, excludedDnd = 0, excludedContactBefore = 0

    const out = rows.map(r => {
      const opp = oppById.get(r.opportunity_id)
      const c = contactById.get(r.contact_id)
      const name = (c && (c.full_name || `${c.first_name || ''} ${c.last_name || ''}`.trim())) || '(unknown)'
      let included = false, reason, raw_minutes = null, business_minutes = null
      if (c && c.dnd === true) {
        reason = 'dnd'; excludedDnd++
      } else if (!isNewLead(opp)) {
        reason = 'not_new_lead'; excludedNotNewLead++
      } else if (r.raw_seconds == null) {
        reason = 'no_human_contact'; uncontactedCount++
      } else if (r.raw_seconds < 0) {
        reason = 'contact_before_create'; excludedContactBefore++
      } else {
        included = true
        reason = 'counted'
        countedCount++
        raw_minutes = Math.round(r.raw_seconds / 60)
        business_minutes = Math.round((r.business_seconds ?? 0) / 60)
        rawMinutes.push(raw_minutes)
        bizMinutes.push(business_minutes)
      }
      return {
        contact_name: name,
        club: clubById.get(r.location_id) || r.location_id,
        opportunity_created_at: r.opportunity_created_at,
        first_human_contact_at: r.first_human_contact_at,
        first_contact_kind: r.first_contact_kind,
        raw_minutes,
        business_minutes,
        included,
        reason,
      }
    })

    function median(xs) {
      if (xs.length === 0) return null
      const sorted = [...xs].sort((a, b) => a - b)
      const mid = Math.floor(sorted.length / 2)
      return sorted.length % 2 === 1
        ? Math.round(sorted[mid])
        : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    }

    res.json({
      rows: out,
      returned: out.length,
      truncated: rows.length >= limit,
      summary: {
        raw_median_minutes: median(rawMinutes),
        business_median_minutes: median(bizMinutes),
        counted_count: countedCount,
        uncontacted_count: uncontactedCount,
        excluded_not_new_lead: excludedNotNewLead,
        excluded_dnd: excludedDnd,
        excluded_contact_before_create: excludedContactBefore,
      },
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// GET /reports/membership-audit
// Current-state snapshot of active members from abc_members: per-type dues +
// tenure aggregates, recombined totals, and the dues-leak list. No date range.
// Query params: location_slug (single | comma list | 'all'), include_anomalies.
// ---------------------------------------------------------------------------
router.get('/membership-audit', async (req, res) => {
  try {
    const locationFilter = await resolveLocationFilter(req)
    let clubNumbers = []
    if (locationFilter) {
      clubNumbers = locationFilter.values.map(s => SLUG_CLUB_MAP[s]).filter(Boolean)
      // Slug scope mapping to zero clubs (no-access) must return nothing, not all.
      if (locationFilter.column === 'location_slug' && clubNumbers.length === 0) {
        clubNumbers = ['__none__']
      }
    }
    const pClubs = clubNumbers.length > 0 ? clubNumbers : null
    const includeAnomalies = req.query.include_anomalies !== 'false'

    const { data: byType, error: e1 } = await supabaseAdmin
      .rpc('membership_audit_summary', { p_club_numbers: pClubs })
    if (e1) return res.status(500).json({ error: 'Failed to fetch membership audit summary', detail: e1.message })

    let anomalies = []
    let truncated = false
    if (includeAnomalies) {
      const { data: an, error: e2 } = await supabaseAdmin
        .rpc('membership_audit_anomalies', { p_club_numbers: pClubs })
      if (e2) return res.status(500).json({ error: 'Failed to fetch membership audit anomalies', detail: e2.message })
      anomalies = (an || []).map(r => ({
        member_id:        r.member_id,
        agreement_number: r.agreement_number,
        name:             `${r.first_name || ''} ${r.last_name || ''}`.trim(),
        club:             CLUB_SLUG_MAP[r.club_number] || r.club_number,
        membership_type:  r.membership_type,
        next_due_amount:  r.next_due_amount,
        monthly_dues:     r.monthly_dues,
        type_median_dues: r.type_median_dues,
        pct_of_typical:   r.pct_of_typical,
        begin_date:       r.begin_date,
        tenure_months:    r.tenure_months,
      }))
      truncated = anomalies.length >= 1000
    }

    return res.json({
      by_type: byType || [],
      totals: recombineTotals(byType || []),
      anomalies,
      anomalies_truncated: includeAnomalies ? truncated : null,
    })
  } catch (err) {
    return res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// Membership price breakdown — shared club resolution.
// Same scope rules as /membership-audit: the caller's assigned clubs win, a
// slug scope that maps to zero clubs returns nothing (never "all"), and an
// unrestricted caller with no filter gets NULL (= every club).
// ---------------------------------------------------------------------------
async function resolveAuditClubs(req) {
  const locationFilter = await resolveLocationFilter(req)
  let clubNumbers = []
  if (locationFilter) {
    clubNumbers = locationFilter.values.map(s => SLUG_CLUB_MAP[s]).filter(Boolean)
    if (locationFilter.column === 'location_slug' && clubNumbers.length === 0) {
      clubNumbers = ['__none__']
    }
  }
  return {
    pClubs: clubNumbers.length > 0 ? clubNumbers : null,
    slugs: clubNumbers.length > 0 ? clubNumbers.map(n => CLUB_SLUG_MAP[n]).filter(Boolean) : null,
  }
}

// ---------------------------------------------------------------------------
// GET /reports/membership-price-breakdown
// How many active members pay each price, per club. Returns the raw grouped
// rows (club × membership type × frequency × price) — ~700 across all 7 clubs
// — so the client can pivot into a price × club matrix, filter by type, and
// switch price basis without refetching. No date range (current state).
// Query params: location_slug (single | comma list | 'all').
// ---------------------------------------------------------------------------
router.get('/membership-price-breakdown', async (req, res) => {
  try {
    const { pClubs } = await resolveAuditClubs(req)
    const { data, error } = await supabaseAdmin
      .rpc('membership_price_breakdown', { p_club_numbers: pClubs })
    if (error) {
      return res.status(500).json({ error: 'Failed to fetch price breakdown', detail: error.message })
    }
    // `memberships` = distinct agreements (what actually pays); `people` = bodies
    // covered. A family of four on one $150 agreement is 1 membership, 4 people.
    const rows = (data || []).map(r => ({
      club:              CLUB_SLUG_MAP[r.club_number] || r.club_number,
      membership_type:   r.membership_type,
      payment_frequency: r.payment_frequency || '',
      charged_amount:    Number(r.charged_amount) || 0,
      monthly_price:     Number(r.monthly_price) || 0,
      memberships:       Number(r.memberships) || 0,
      people:            Number(r.people) || 0,
    }))
    return res.json({ rows })
  } catch (err) {
    return res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// GET /reports/membership-price-detail.xlsx
// Excel export of the price breakdown: a price × club summary sheet plus the
// member-level detail list behind it. Same scope + population as the report,
// so it lives here rather than under /admin/exports (which is admin-only and
// would lock out the corporate/director roles that can see this report).
// Query params: location_slug, basis (monthly | charged).
// ---------------------------------------------------------------------------
router.get('/membership-price-detail.xlsx', async (req, res) => {
  try {
    const { pClubs, slugs } = await resolveAuditClubs(req)
    const basis = req.query.basis === 'charged' ? 'charged' : 'monthly'

    const [breakdownRes, detailRes] = await Promise.all([
      supabaseAdmin.rpc('membership_price_breakdown', { p_club_numbers: pClubs }),
      supabaseAdmin.rpc('membership_price_detail', { p_club_numbers: pClubs }),
    ])
    if (breakdownRes.error) {
      return res.status(500).json({ error: 'Failed to fetch price breakdown', detail: breakdownRes.error.message })
    }
    if (detailRes.error) {
      return res.status(500).json({ error: 'Failed to fetch price detail', detail: detailRes.error.message })
    }

    const { buildPriceWorkbook } = require('../services/membershipPriceExcel')
    const buffer = await buildPriceWorkbook({
      breakdown: breakdownRes.data || [],
      detail: detailRes.data || [],
      clubSlugs: slugs,
      basis,
    })

    console.log('[reports] membership-price-detail.xlsx:', JSON.stringify({
      clubs: slugs || 'all',
      basis,
      detail_rows: (detailRes.data || []).length,
      bytes: buffer.length,
    }))

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', 'attachment; filename="WCS-Membership-Price-Breakdown.xlsx"')
    res.setHeader('Content-Length', buffer.length)
    return res.send(buffer)
  } catch (err) {
    console.error('[reports] membership-price-detail.xlsx failed:', err.message)
    return res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// POST /reports/membership-price-detail/export-sheet
// Same two tables as the .xlsx export, written into a new Google Sheet in the
// requesting user's own Drive (per-user OAuth — see googleSheetsAuth.js).
// Returns { url } for the client to open. 412 means "connect Google first".
// Query params: location_slug, basis (monthly | charged).
// ---------------------------------------------------------------------------
router.post('/membership-price-detail/export-sheet', async (req, res) => {
  try {
    const { exportTabsToGoogleSheet } = require('../services/googleSheets')
    const { getStaffGoogleAccessToken } = require('../services/googleUserToken')
    const { buildPriceTables } = require('../services/membershipPriceExcel')

    let accessToken
    try {
      ({ accessToken } = await getStaffGoogleAccessToken(req.staff.id))
    } catch (err) {
      if (err.notConnected) {
        return res.status(412).json({
          error: 'google_not_connected',
          message: 'Connect your Google account first.',
        })
      }
      throw err
    }

    const { pClubs, slugs } = await resolveAuditClubs(req)
    const basis = req.query.basis === 'charged' ? 'charged' : 'monthly'

    const [breakdownRes, detailRes] = await Promise.all([
      supabaseAdmin.rpc('membership_price_breakdown', { p_club_numbers: pClubs }),
      supabaseAdmin.rpc('membership_price_detail', { p_club_numbers: pClubs }),
    ])
    if (breakdownRes.error) {
      return res.status(500).json({ error: 'Failed to fetch price breakdown', detail: breakdownRes.error.message })
    }
    if (detailRes.error) {
      return res.status(500).json({ error: 'Failed to fetch price detail', detail: detailRes.error.message })
    }

    const tables = buildPriceTables({
      breakdown: breakdownRes.data || [],
      detail: detailRes.data || [],
      clubSlugs: slugs,
      basis,
    })

    const locLabel = slugs && slugs.length ? slugs.join(', ') : 'All Clubs'
    const stamp = new Date().toISOString().slice(0, 10)
    const { url } = await exportTabsToGoogleSheet({
      accessToken,
      title: `WCS Membership Price Breakdown — ${locLabel} — ${stamp}`,
      tabs: [tables.summary, tables.detail],
    })

    console.log('[reports] membership-price export-sheet:', JSON.stringify({
      clubs: slugs || 'all',
      basis,
      detail_rows: tables.detail.rows.length - 1,
    }))

    return res.json({ url })
  } catch (err) {
    console.error('[reports] membership-price export-sheet failed:', err.message)
    return res.status(500).json({ error: err.message })
  }
})


// ---------------------------------------------------------------------------
// GET /reports/kpi-history — frozen end-of-day KPI snapshots for a date range.
// Query: start_date, end_date (YYYY-MM-DD), optional kpi_key, location_slug.
// Rows carry the MTD-as-of-day `value`, the `goal` in effect that day, and the
// raw numerator/denominator/sample_size. Scoped to the caller's clubs.
// ---------------------------------------------------------------------------
router.get('/kpi-history', requireReportAccess('manager', ['kpis']), async (req, res) => {
  try {
    const { start_date, end_date, kpi_key } = req.query
    let q = supabaseAdmin
      .from('kpi_daily_snapshots')
      .select('snapshot_date, location_slug, kpi_key, value, goal, numerator, denominator, sample_size')
      .order('snapshot_date', { ascending: true })
    if (start_date) q = q.gte('snapshot_date', start_date)
    if (end_date) q = q.lte('snapshot_date', end_date)
    if (kpi_key) q = q.eq('kpi_key', kpi_key)
    // Lock lead/manager to their assigned clubs (corp/admin see all).
    const scoped = await resolveScopedSlugs(req)
    if (scoped.slugs) {
      q = scoped.slugs.length === 1 ? q.eq('location_slug', scoped.slugs[0]) : q.in('location_slug', scoped.slugs)
    }
    const rows = await fetchAll(q)
    res.json({ rows })
  } catch (err) {
    console.error('[reports] /kpi-history error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ---------------------------------------------------------------------------
// POST /reports/kpi-snapshot/run — manually compute + store a day's snapshot.
// Admin only. Optional `date` (YYYY-MM-DD, Pacific; defaults to today). The
// nightly cron does this automatically; this is for testing / one-off captures.
// ---------------------------------------------------------------------------
router.post('/kpi-snapshot/run', requireRole('admin'), async (req, res) => {
  try {
    const date = (req.body && req.body.date) || req.query.date
    const { runSnapshot } = require('../services/kpiSnapshot')
    const result = await runSnapshot(date || undefined)
    res.json({ ok: true, ...result })
  } catch (err) {
    console.error('[reports] /kpi-snapshot/run error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
