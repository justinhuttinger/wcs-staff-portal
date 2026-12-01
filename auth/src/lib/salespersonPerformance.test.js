const test = require('node:test')
const assert = require('node:assert')

// createClient() is happy with undefined env vars, but be explicit so this file
// never depends on a developer's local .env.
const {
  clubName,
  buildReport, displayName, personKey, isExcludedType, ageOn, ageGroupKey, digits10, isNewSale,
  tourPacificDay, kioskSameDayIds,
} = require('../lib/salespersonPerformance')

const MILWAUKIE = '31601'
const SALEM = '30935'

function member(over = {}) {
  return {
    id: over.id || Math.random().toString(36).slice(2),
    club_number: MILWAUKIE,
    sales_person_name: 'Katie  Castlio',
    sign_date: '2026-07-10',
    // The route selects on since_date, so a fixture is a member who joined in
    // the window; see isNewSale.
    since_date: '2026-07-10',
    membership_type: 'SINGLE',
    agreement_entry_source: 'ABC',
    gender: 'F',
    birth_date: '1990-01-01',
    payment_frequency: 'Monthly',
    agreement_payment_method: 'EFT',
    agreement_term: 'Open',
    is_primary_member: true,
    next_due_amount: 60,
    down_payment: 0,
    email: null,
    primary_phone: null,
    mobile_phone: null,
    first_name: 'Jane',
    last_name: 'Doe',
    ...over,
  }
}

function dayOne(over = {}) {
  return {
    id: over.id || Math.random().toString(36).slice(2),
    location_slug: 'milwaukie',
    ghl_contact_id: null,
    booked_by_name: 'Katie Castlio',
    booked_at: '2026-07-10T18:30:00Z',
    contact_email: null,
    contact_name: null,
    ...over,
  }
}

const NO_FILTERS = {
  exclusion: 'include', joinSource: null, membershipType: null,
  gender: null, paymentTerm: null, paymentMethod: null,
  memberRelationship: null, ageGroup: null,
}

// Mirrors abc_membership_skip_list, the shared list the other membership
// reports exclude by. Lowercased, as getSkipList() returns it.
const SKIP_LIST = new Set([
  'childcare', 'club access', 'corp', 'corporate business', 'event access',
  'nlpt only', 'non-member', 'pt only', 'swim only',
])

test('name helpers normalize ABC and Day One spellings to one key', () => {
  // ABC writes a doubled space; the Day One table writes a single one.
  assert.equal(personKey('Katie  Castlio'), 'katie castlio')
  assert.equal(personKey('Katie Castlio'), 'katie castlio')
  assert.equal(displayName('Katie  Castlio'), 'Katie Castlio')
  assert.equal(displayName('DANIEL  JENSEN'), 'DANIEL JENSEN')
  assert.equal(displayName(''), 'Not Assigned')
})

test('a sale and a booking by the same person land on one row', () => {
  const { rows } = buildReport([member()], [dayOne()], new Map(), NO_FILTERS)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].salesperson, 'Katie Castlio')
  assert.equal(rows[0].newMemberUnits, 1)
  assert.equal(rows[0].dayOneBookCount, 1)
  assert.equal(rows[0].club, 'East Side Athletic Club')
})

test('units count every member, minors included', () => {
  const members = [
    member({ id: 'a', birth_date: '1985-05-05' }),
    member({ id: 'b', birth_date: '2015-05-05' }), // child on the family plan
    member({ id: 'c', birth_date: '1988-05-05' }),
  ]
  const { rows, summary } = buildReport(members, [], new Map(), NO_FILTERS)
  assert.equal(rows[0].newMemberUnits, 3)
  assert.equal(summary.newMemberUnits, 3)
})

test('exclusion uses the shared skip list and is case-insensitive', () => {
  assert.equal(isExcludedType('CHILDCARE', SKIP_LIST), true)
  // ABC's casing is inconsistent, so the compare must be case-insensitive.
  assert.equal(isExcludedType('Club Access', SKIP_LIST), true)
  assert.equal(isExcludedType('club access', SKIP_LIST), true)
  assert.equal(isExcludedType('SINGLE', SKIP_LIST), false)
  assert.equal(isExcludedType(null, SKIP_LIST), false)
})

test('excluding skip-list types is the default; include opts back in', () => {
  const members = [
    member({ id: 'a', membership_type: 'SINGLE' }),
    member({ id: 'b', membership_type: 'PT ONLY' }),
    member({ id: 'c', membership_type: 'CHILDCARE' }),
    member({ id: 'd', membership_type: 'Club Access' }),
  ]
  const excluded = buildReport(members, [], new Map(), { ...NO_FILTERS, exclusion: 'exclude' }, SKIP_LIST)
  assert.equal(excluded.rows[0].newMemberUnits, 1)

  const included = buildReport(members, [], new Map(), { ...NO_FILTERS, exclusion: 'include' }, SKIP_LIST)
  assert.equal(included.rows[0].newMemberUnits, 4)
})

test('% of club total is scoped per club, not company-wide', () => {
  const members = [
    member({ id: 'a', sales_person_name: 'Katie  Castlio' }),
    member({ id: 'b', sales_person_name: 'Katie  Castlio' }),
    member({ id: 'c', sales_person_name: 'Lisa  Ashy' }),
    member({ id: 'd', club_number: SALEM, sales_person_name: 'Matt  Turnquist' }),
  ]
  const { rows } = buildReport(members, [], new Map(), NO_FILTERS)
  const katie = rows.find(r => r.salesperson === 'Katie Castlio')
  const lisa = rows.find(r => r.salesperson === 'Lisa Ashy')
  const matt = rows.find(r => r.salesperson === 'Matt Turnquist')
  assert.equal(katie.pctOfClubTotal, 66.7)
  assert.equal(lisa.pctOfClubTotal, 33.3)
  // Salem's only seller owns all of Salem, even though she sold 1 of 4 overall.
  assert.equal(matt.pctOfClubTotal, 100)
})

test('book on join date requires the booking date to equal the sign date', () => {
  const m = member({ id: 'm1', sign_date: '2026-07-10', email: 'jane@example.com' })
  const contacts = new Map([['c1', { id: 'c1', email: 'jane@example.com', phone: null, first_name: 'Jane', last_name: 'Doe' }]])

  const sameDay = buildReport([m], [dayOne({ ghl_contact_id: 'c1', booked_at: '2026-07-10T18:30:00Z' })], contacts, NO_FILTERS)
  assert.equal(sameDay.rows[0].bookOnJoinDateCount, 1)
  assert.equal(sameDay.rows[0].bookOnJoinDatePct, 100)

  const laterDay = buildReport([m], [dayOne({ ghl_contact_id: 'c1', booked_at: '2026-07-12T18:30:00Z' })], contacts, NO_FILTERS)
  assert.equal(laterDay.rows[0].dayOneBookCount, 1)
  assert.equal(laterDay.rows[0].bookOnJoinDateCount, 0)
})

test('members are matched by phone and by name when email is missing', () => {
  const byPhone = member({ id: 'p1', email: null, mobile_phone: '(503) 555-0147', sign_date: '2026-07-10' })
  const contacts = new Map([['c1', { id: 'c1', email: null, phone: '+15035550147', first_name: 'Nope', last_name: 'Nope' }]])
  const r1 = buildReport([byPhone], [dayOne({ ghl_contact_id: 'c1' })], contacts, NO_FILTERS)
  assert.equal(r1.rows[0].bookOnJoinDateCount, 1)

  const byName = member({ id: 'n1', email: null, mobile_phone: null, first_name: 'Jane', last_name: 'Doe', sign_date: '2026-07-10' })
  const contacts2 = new Map([['c2', { id: 'c2', email: null, phone: null, first_name: 'Jane', last_name: 'Doe' }]])
  const r2 = buildReport([byName], [dayOne({ ghl_contact_id: 'c2' })], contacts2, NO_FILTERS)
  assert.equal(r2.rows[0].bookOnJoinDateCount, 1)
})

test('booking credit follows the booker, so book % can exceed 100', () => {
  // Katie sells one membership but books three Day Ones for the floor.
  const members = [member({ id: 'a', sales_person_name: 'Katie  Castlio' })]
  const dayOnes = [dayOne({ id: 'd1' }), dayOne({ id: 'd2' }), dayOne({ id: 'd3' })]
  const { rows } = buildReport(members, dayOnes, new Map(), NO_FILTERS)
  assert.equal(rows[0].newMemberUnits, 1)
  assert.equal(rows[0].dayOneBookCount, 3)
  assert.equal(rows[0].dayOneBookPct, 300)
})

test('a booker who sold nothing still gets a row, with a null book %', () => {
  const { rows } = buildReport([], [dayOne({ booked_by_name: 'Ryan Harris' })], new Map(), NO_FILTERS)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].salesperson, 'Ryan Harris')
  assert.equal(rows[0].newMemberUnits, 0)
  assert.equal(rows[0].dayOneBookCount, 1)
  // No denominator, so no percentage — not a divide-by-zero Infinity.
  assert.equal(rows[0].dayOneBookPct, null)
})

test('bookings with no booker recorded collapse into one Not Assigned row', () => {
  const dayOnes = [
    dayOne({ id: 'd1', booked_by_name: null }),
    dayOne({ id: 'd2', booked_by_name: '' }),
  ]
  const { rows } = buildReport([], dayOnes, new Map(), NO_FILTERS)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].salesperson, 'Not Assigned')
  assert.equal(rows[0].dayOneBookCount, 2)
})

test('dues totals and averages come from next_due_amount', () => {
  const members = [
    member({ id: 'a', next_due_amount: 60 }),
    member({ id: 'b', next_due_amount: 40 }),
    member({ id: 'c', next_due_amount: null }),
  ]
  const { rows, summary } = buildReport(members, [], new Map(), NO_FILTERS)
  assert.equal(rows[0].totalNewDuesDraft, 100)
  // Averaged across all three units, including the one with no dues on file.
  assert.equal(rows[0].avgNewDuesDraft, 33.33)
  assert.equal(summary.totalNewDuesDraft, 100)
})

test('columns with no data source report null, never zero', () => {
  const { rows, summary } = buildReport([member()], [], new Map(), NO_FILTERS)
  // A zero here would read as "no tours given", which is a claim we cannot
  // make. null lets the UI render an explicit N/A.
  assert.equal(rows[0].toursGiven, null)
  assert.equal(rows[0].tourConversionRate, null)
  assert.equal(summary.toursGiven, null)
})

test('% on ACH counts EFT over units with a known payment method', () => {
  // Mirrors Katie Castlio's real July mix: EFT 64, Credit Card 14, Cash 17,
  // Statement 8. Cash and Statement do not draft but still count against her —
  // the question is what share of new members are on ACH.
  const members = [
    ...Array.from({ length: 64 }, (_, i) => member({ id: 'e' + i, agreement_payment_method: 'EFT' })),
    ...Array.from({ length: 14 }, (_, i) => member({ id: 'c' + i, agreement_payment_method: 'Credit Card' })),
    ...Array.from({ length: 17 }, (_, i) => member({ id: 'h' + i, agreement_payment_method: 'Cash' })),
    ...Array.from({ length: 8 }, (_, i) => member({ id: 's' + i, agreement_payment_method: 'Statement' })),
  ]
  const { rows, summary } = buildReport(members, [], new Map(), NO_FILTERS)
  assert.equal(rows[0].newMemberUnits, 103)
  assert.equal(rows[0].achUnits, 64)
  assert.equal(rows[0].achKnownUnits, 103)
  assert.equal(rows[0].pctOnAch, 62.1)
  assert.equal(summary.pctOnAch, 62.1)
  assert.deepEqual(rows[0].paymentMix, { EFT: 64, 'Credit Card': 14, Cash: 17, Statement: 8 })
})

test('a window with no payment method on file shows N/A, not 0%', () => {
  // This is the state between migration 123 and the backfill finishing. A 0%
  // would read as "nobody is on ACH" — a claim the data does not support.
  const members = [
    member({ id: 'a', agreement_payment_method: null }),
    member({ id: 'b', agreement_payment_method: null }),
  ]
  const { rows, summary } = buildReport(members, [], new Map(), NO_FILTERS)
  assert.equal(rows[0].achKnownUnits, 0)
  assert.equal(rows[0].pctOnAch, null)
  assert.equal(summary.pctOnAch, null)
})

test('a partial backfill scores against known rows, not all rows', () => {
  // 1 EFT + 1 Credit Card known, 8 not yet backfilled. 50%, not 10%.
  const members = [
    member({ id: 'a', agreement_payment_method: 'EFT' }),
    member({ id: 'b', agreement_payment_method: 'Credit Card' }),
    ...Array.from({ length: 8 }, (_, i) => member({ id: 'n' + i, agreement_payment_method: null })),
  ]
  const { rows } = buildReport(members, [], new Map(), NO_FILTERS)
  assert.equal(rows[0].newMemberUnits, 10)
  assert.equal(rows[0].pctOnAch, 50)
})

test('member relationship filters on is_primary_member', () => {
  const members = [
    member({ id: 'a', is_primary_member: true }),
    member({ id: 'b', is_primary_member: true }),
    member({ id: 'c', is_primary_member: false }),
    member({ id: 'd', is_primary_member: null }),
  ]
  assert.equal(buildReport(members, [], new Map(), { ...NO_FILTERS, memberRelationship: 'primary' }).summary.newMemberUnits, 2)
  assert.equal(buildReport(members, [], new Map(), { ...NO_FILTERS, memberRelationship: 'secondary' }).summary.newMemberUnits, 1)
  // An unknown relationship is not evidence of either one, so it is excluded
  // from both rather than lumped in with primary.
  assert.equal(buildReport(members, [], new Map(), NO_FILTERS).summary.newMemberUnits, 4)
})

test('payment term filters on agreement_term, not payment_frequency', () => {
  const members = [
    member({ id: 'a', agreement_term: 'Open', payment_frequency: 'Monthly' }),
    member({ id: 'b', agreement_term: 'Installment', payment_frequency: 'Monthly' }),
    member({ id: 'c', agreement_term: 'Cash', payment_frequency: 'Monthly' }),
  ]
  assert.equal(buildReport(members, [], new Map(), { ...NO_FILTERS, paymentTerm: 'Open' }).summary.newMemberUnits, 1)
  assert.equal(buildReport(members, [], new Map(), { ...NO_FILTERS, paymentTerm: 'Installment' }).summary.newMemberUnits, 1)
})

test('filters narrow the member set', () => {
  const members = [
    member({ id: 'a', gender: 'F', agreement_entry_source: 'ABC' }),
    member({ id: 'b', gender: 'M', agreement_entry_source: 'ABC' }),
    member({ id: 'c', gender: 'F', agreement_entry_source: 'Web' }),
  ]
  assert.equal(buildReport(members, [], new Map(), { ...NO_FILTERS, gender: 'F' }).summary.newMemberUnits, 2)
  assert.equal(buildReport(members, [], new Map(), { ...NO_FILTERS, joinSource: 'Web' }).summary.newMemberUnits, 1)
})

test('age is computed as of the sign date, not today', () => {
  // Birthday falls after the sign date, so they were still 17 when they joined.
  assert.equal(ageOn('2008-09-01', '2026-07-10'), 17)
  assert.equal(ageOn('2008-06-01', '2026-07-10'), 18)
  assert.equal(ageOn(null, '2026-07-10'), null)
  assert.equal(ageGroupKey(17), 'under_18')
  assert.equal(ageGroupKey(30), '25_34')
  assert.equal(ageGroupKey(null), 'unknown')
})

test('phone normalization strips formatting and country codes', () => {
  assert.equal(digits10('(503) 555-0147'), '5035550147')
  assert.equal(digits10('+1 503 555 0147'), '5035550147')
  assert.equal(digits10('555-0147'), '')
})

test('a re-signed member still counts as the new member they were', () => {
  // The population is selected on since_date by the route, so being IN the set
  // already means the membership started in the window. sign_date moves onto
  // the latest agreement, so a member who joined in March and re-signed in June
  // has since_date March and sign_date June — they are still one new member in
  // March, and the old since_date >= sign_date test threw them away entirely.
  assert.equal(isNewSale({ since_date: '2026-03-01', sign_date: '2026-06-10' }), true)
  assert.equal(isNewSale({ since_date: '2026-07-10', sign_date: '2026-07-10' }), true)
  // Only a row with no tenure at all is unusable.
  assert.equal(isNewSale({ since_date: null, sign_date: '2026-07-10' }), false)
})

test('units count re-signed members and drop only rows with no tenure', () => {
  const members = [
    member({ id: 'a' }),
    member({ id: 'b' }),
    member({ id: 'c', since_date: '2026-07-01', sign_date: '2026-07-20' }), // re-signed
    member({ id: 'd', since_date: null }),                                  // no tenure on file
  ]
  const { summary } = buildReport(members, [], new Map(), NO_FILTERS)
  assert.equal(summary.newMemberUnits, 3)
})

test('book-on-join compares against the join date, not the re-sign date', () => {
  // A Day One booked the day they JOINED counts, even though the agreement was
  // later rewritten and sign_date moved to 20 July. Comparing against sign_date
  // would score this member zero for a booking made on exactly the right day.
  const m = member({ id: 'a', since_date: '2026-07-01', sign_date: '2026-07-20', email: 'jane@example.com' })
  const contacts = new Map([['c1', { id: 'c1', email: 'jane@example.com', phone: null, first_name: 'Jane', last_name: 'Doe' }]])
  const r = buildReport([m], [dayOne({ ghl_contact_id: 'c1', booked_at: '2026-07-01T18:30:00Z' })], contacts, NO_FILTERS)
  assert.equal(r.rows[0].bookOnJoinDateCount, 1)
})

test('view by club collapses every salesperson at the club', () => {
  const members = [
    member({ id: 'a', sales_person_name: 'Katie  Castlio' }),
    member({ id: 'b', sales_person_name: 'Lisa  Ashy' }),
    member({ id: 'c', club_number: SALEM, sales_person_name: 'Matt  Turnquist' }),
  ]
  const { rows } = buildReport(members, [], new Map(), { ...NO_FILTERS, viewBy: 'club' })
  assert.equal(rows.length, 2)
  const esac = rows.find(r => r.club === 'East Side Athletic Club')
  assert.equal(esac.newMemberUnits, 2)
  // No single salesperson owns a club row.
  assert.equal(esac.salesperson, null)
  // Every row would be 100% of its own club, so the denominator becomes the
  // whole selection instead.
  assert.equal(esac.pctOfClubTotal, 66.7)
})

test('view by salesperson merges one person across clubs', () => {
  const members = [
    member({ id: 'a', sales_person_name: 'Katie  Castlio' }),
    member({ id: 'b', club_number: SALEM, sales_person_name: 'Katie  Castlio' }),
    member({ id: 'c', club_number: SALEM, sales_person_name: 'Matt  Turnquist' }),
  ]
  const { rows } = buildReport(members, [], new Map(), { ...NO_FILTERS, viewBy: 'salesperson' })
  assert.equal(rows.length, 2)
  const katie = rows.find(r => r.salesperson === 'Katie Castlio')
  assert.equal(katie.newMemberUnits, 2)
  // The row spans clubs, so it is not tied to one.
  assert.equal(katie.club, null)
  assert.equal(katie.pctOfClubTotal, 66.7)
})

test('club + salesperson stays the default and scopes % to the club', () => {
  const members = [
    member({ id: 'a', sales_person_name: 'Katie  Castlio' }),
    member({ id: 'b', sales_person_name: 'Lisa  Ashy' }),
    member({ id: 'c', club_number: SALEM, sales_person_name: 'Matt  Turnquist' }),
  ]
  const dflt = buildReport(members, [], new Map(), NO_FILTERS)
  assert.equal(dflt.viewBy, 'club_salesperson')
  assert.equal(dflt.rows.length, 3)
  // Salem's only seller is 100% of Salem, not 33% of the company.
  assert.equal(dflt.rows.find(r => r.salesperson === 'Matt Turnquist').pctOfClubTotal, 100)
  // An unknown viewBy falls back to the default rather than throwing.
  assert.equal(buildReport(members, [], new Map(), { ...NO_FILTERS, viewBy: 'nonsense' }).viewBy, 'club_salesperson')
})

test('day one bookings follow the same grouping as memberships', () => {
  const members = [member({ id: 'a', sales_person_name: 'Katie  Castlio' })]
  const dayOnes = [dayOne({ id: 'd1', booked_by_name: 'Katie Castlio' })]
  const byClub = buildReport(members, dayOnes, new Map(), { ...NO_FILTERS, viewBy: 'club' })
  assert.equal(byClub.rows.length, 1)
  assert.equal(byClub.rows[0].newMemberUnits, 1)
  assert.equal(byClub.rows[0].dayOneBookCount, 1)
})

test('clubName tolerates the zero-padded club number revenue uses', () => {
  // abc_members stores '7655'; abc_revenue_transactions stores '07655'. The
  // padded form missed the lookup and printed a raw "07655" in the Revenue
  // Trends legend beside six real club names.
  assert.equal(clubName('7655'), clubName('07655'))
  assert.notEqual(clubName('07655'), '07655')
  // Anything genuinely unknown still falls back to what it was given.
  assert.equal(clubName('99999'), '99999')
  assert.equal(clubName(null), '')
})

// ---------------------------------------------------------------------------
// VIPs and tours
//
// The whole point of these is the difference between "none" and "not recorded",
// so most of what is asserted here is which of the two a cell shows.

const VIP_FILTERS = { ...NO_FILTERS, viewBy: 'club_salesperson' }

const vipsFor = (credits, clubs) => ({
  credits,
  configuredClubs: new Set(clubs ?? credits.map(c => c.club_number)),
})
const toursFor = (tours, clubs, joiners = []) => ({
  tours,
  joiners,
  configuredClubs: new Set(clubs ?? tours.map(t => t.club_number)),
})

// A tour of somebody identifiable, on a given day.
const tour = (over = {}) => ({
  club_number: SALEM,
  given_by_name: 'Katie Castlio',
  outcome: 'Only Tour',
  completed_at: '2026-08-10T18:00:00.000Z',
  contact_email: 'walkin@example.com',
  contact_phone: '5035550101',
  contact_name: 'Walk In',
  ...over,
})

const build = (members, extras) =>
  buildReport(members, [], new Map(), VIP_FILTERS, new Set(), extras)

test('VIPs are credited to the name on the credit and divided by units sold', () => {
  const out = build(
    [member({ club_number: SALEM }), member({ club_number: SALEM })],
    { vips: vipsFor([
      { club_number: SALEM, employee_name: 'Katie Castlio' },
      { club_number: SALEM, employee_name: 'Katie  Castlio' },
      { club_number: SALEM, employee_name: 'katie castlio' },
    ]) }
  )
  const row = out.rows.find(r => r.salesperson && r.newMemberUnits === 2)
  // Whitespace and case are normalised, so these are one person, not three.
  assert.equal(row.vipCount, 3)
  // VIP % is VIPs over new member units, and may exceed 100%.
  assert.equal(row.vipPct, 150)
})

test('a club that has never collected a VIP reports null, not zero', () => {
  // Milwaukie has no VIP fields configured in GHL and has never recorded one.
  const out = build(
    [member({ club_number: MILWAUKIE })],
    { vips: vipsFor([{ club_number: SALEM, employee_name: 'Someone Else' }], [SALEM]) }
  )
  const row = out.rows.find(r => r.newMemberUnits === 1)
  // A 0% here would read as a person collecting no VIPs, when the truth is that
  // the club cannot collect them at all.
  assert.equal(row.vipCount, null)
  assert.equal(row.vipPct, null)
})

test('a real zero survives at a club that does collect VIPs', () => {
  const out = build(
    [member({ club_number: SALEM, sales_person_name: 'Nobody Collected' })],
    { vips: vipsFor([{ club_number: SALEM, employee_name: 'Someone Else' }]) }
  )
  const row = out.rows.find(r => r.salesperson === 'Nobody Collected')
  // The club records VIPs and this person got none. That is a finding.
  assert.equal(row.vipCount, 0)
  assert.equal(row.vipPct, 0)
})

test('somebody who only collected VIPs still gets a row', () => {
  const out = build([], {
    vips: vipsFor([{ club_number: SALEM, employee_name: 'Front Desk' }]),
  })
  // The old filter dropped any row with no units and no bookings, which would
  // have hidden a month of VIP collection entirely.
  const row = out.rows.find(r => r.salesperson === 'Front Desk')
  assert.ok(row, 'expected a row for a VIP-only collector')
  assert.equal(row.vipCount, 1)
  assert.equal(row.newMemberUnits, 0)
  // No units to divide by, so the percentage is not a number rather than 0.
  assert.equal(row.vipPct, null)
})

test('conversion is a real signup, not the outcome picked at the desk', () => {
  const sameDay = member({
    club_number: SALEM, id: 'm-same', since_date: '2026-08-10',
    email: 'walkin@example.com', first_name: 'Walk', last_name: 'In',
  })
  const out = build([], {
    // The desk recorded "Only Tour" — they left with nothing. They signed that
    // same day anyway, which is what actually counts.
    tours: toursFor([tour()], [SALEM], [sameDay]),
  })
  const row = out.rows.find(r => r.salesperson === 'Katie Castlio')
  assert.equal(row.toursGiven, 1)
  assert.equal(row.tourConversionRate, 100)
  assert.equal(row.avgDaysToConversion, 0)
})

test('a signup two days later is logged but is not a same-day conversion', () => {
  const later = member({
    club_number: SALEM, id: 'm-late', since_date: '2026-08-12',
    email: 'walkin@example.com', first_name: 'Walk', last_name: 'In',
  })
  const out = build([], { tours: toursFor([tour()], [SALEM], [later]) })
  const row = out.rows.find(r => r.salesperson === 'Katie Castlio')
  // Conversion % is the on-the-spot close, so this does not count toward it...
  assert.equal(row.tourConversionRate, 0)
  // ...but the fact that somebody they toured signed up is not lost.
  assert.equal(row.avgDaysToConversion, 2)
})

test('a signup past the attribution window is not credited to the tour', () => {
  const tooLate = member({
    club_number: SALEM, id: 'm-far', since_date: '2026-10-01',
    email: 'walkin@example.com', first_name: 'Walk', last_name: 'In',
  })
  const out = build([], { tours: toursFor([tour()], [SALEM], [tooLate]) })
  const row = out.rows.find(r => r.salesperson === 'Katie Castlio')
  assert.equal(row.tourConversionRate, 0)
  // Seven weeks later is not a tour conversion, it is a coincidence.
  assert.equal(row.avgDaysToConversion, null)
})

test('somebody who was already a member is not a fresh conversion', () => {
  const existing = member({
    club_number: SALEM, id: 'm-old', since_date: '2025-01-05',
    email: 'walkin@example.com', first_name: 'Walk', last_name: 'In',
  })
  const out = build([], { tours: toursFor([tour()], [SALEM], [existing]) })
  const row = out.rows.find(r => r.salesperson === 'Katie Castlio')
  // Their membership predates the tour, so the tour did not cause it.
  assert.equal(row.tourConversionRate, 0)
  assert.equal(row.avgDaysToConversion, null)
})

test('the tour giver is credited even when someone else made the sale', () => {
  const signed = member({
    club_number: SALEM, id: 'm-x', since_date: '2026-08-10',
    sales_person_name: 'A Different Closer',
    email: 'walkin@example.com', first_name: 'Walk', last_name: 'In',
  })
  const out = build([signed], { tours: toursFor([tour()], [SALEM], [signed]) })
  const giver = out.rows.find(r => r.salesperson === 'Katie Castlio')
  const closer = out.rows.find(r => r.salesperson === 'A Different Closer')
  // The tour belongs to whoever gave it, whatever name went on the agreement.
  assert.equal(giver.tourConversionRate, 100)
  // And the conversion is NOT bundled into the closer's units-based stats.
  assert.equal(closer.newMemberUnits, 1)
  assert.equal(closer.toursGiven, 0)
})

test('a prospect with no ABC id still matches, by phone', () => {
  const byPhone = member({
    club_number: SALEM, id: 'm-ph', since_date: '2026-08-10',
    email: null, mobile_phone: '(503) 555-0101',
    first_name: 'Someone', last_name: 'Else',
  })
  const out = build([], {
    tours: toursFor([tour({ contact_email: null, contact_name: null })], [SALEM], [byPhone]),
  })
  // abc_member_id is only stamped for people the kiosk already knew, so a
  // first-time prospect has to be found on their contact details.
  assert.equal(out.rows.find(r => r.salesperson === 'Katie Castlio').tourConversionRate, 100)
})

test('the club average weights by tours, not by person', () => {
  const j = (id, day) => member({
    club_number: SALEM, id, since_date: day,
    email: `${id}@example.com`, first_name: id, last_name: 'X',
  })
  const out = build([], {
    tours: toursFor([
      tour({ given_by_name: 'Busy', contact_email: 'a@example.com', contact_name: 'a X', contact_phone: null }),
      tour({ given_by_name: 'Busy', contact_email: 'b@example.com', contact_name: 'b X', contact_phone: null }),
      tour({ given_by_name: 'Quiet', contact_email: 'c@example.com', contact_name: 'c X', contact_phone: null }),
    ], [SALEM], [j('a', '2026-08-10'), j('b', '2026-08-10'), j('c', '2026-08-20')]),
  })
  // Busy: two tours at 0 days. Quiet: one at 10. Averaging the two people's
  // averages gives 5; weighting by tours gives the true 3.3.
  assert.equal(out.summary.avgDaysToConversion, 3.3)
})

test('a club with no tour on record reports null rather than zero', () => {
  const out = build([member({ club_number: MILWAUKIE })], { tours: toursFor([], []) })
  const row = out.rows.find(r => r.newMemberUnits === 1)
  // Every window before 2026-08-28 is empty because completed rows were being
  // deleted, not because nobody gave a tour.
  assert.equal(row.toursGiven, null)
  assert.equal(row.tourConversionRate, null)
})

test('the club total ignores clubs that report nothing', () => {
  const out = build(
    [member({ club_number: SALEM }), member({ club_number: MILWAUKIE })],
    { vips: vipsFor([{ club_number: SALEM, employee_name: 'Katie Castlio' }], [SALEM]) }
  )
  // Milwaukie contributes no VIPs and no denominator distortion; the total is
  // 1 VIP against the 2 units sold across the selection.
  assert.equal(out.summary.vipCount, 1)
  assert.equal(out.summary.vipPct, 50)
})

test('with no VIP data at all the whole column stays blank', () => {
  const out = build([member({ club_number: SALEM })], {})
  assert.equal(out.rows[0].vipCount, null)
  assert.equal(out.summary.vipCount, null)
  assert.equal(out.summary.vipPct, null)
})

// ---------------------------------------------------------------------------
// Category and basis (migration 194).
//
// Both ride the SAME member predicate the report's own filters use, so the
// numbers downstream stay coherent: buildMemberIndex is built from the kept
// members, and Day One / VIP / tour attribution follows it. Filtering members
// after the fact would shrink the denominator of Day One Book % while leaving
// its numerator alone, and inflate every rate on the report.
// ---------------------------------------------------------------------------

const CATEGORY_MAP = new Map([
  ['single', 'Dues'],
  ['a2 core - active adult core', 'Insurance'],
  ['temporary single', 'Temp'],
])

const withFilters = (over) => ({ ...NO_FILTERS, categoryMap: CATEGORY_MAP, ...over })

test('category keeps only members of that category', () => {
  const members = [
    member({ id: 'd1', membership_type: 'SINGLE' }),
    member({ id: 'd2', membership_type: 'SINGLE' }),
    member({ id: 'i1', membership_type: 'A2 CORE - Active Adult Core' }),
  ]
  const all = buildReport(members, [], new Map(), withFilters({ category: 'all' }))
  const dues = buildReport(members, [], new Map(), withFilters({ category: 'Dues' }))
  const ins = buildReport(members, [], new Map(), withFilters({ category: 'Insurance' }))
  assert.strictEqual(all.summary.newMemberUnits, 3)
  assert.strictEqual(dues.summary.newMemberUnits, 2)
  assert.strictEqual(ins.summary.newMemberUnits, 1)
})

test('an unmapped membership type falls out of every named category', () => {
  const members = [member({ id: 'u1', membership_type: 'CORP PREMIUM' })]
  assert.strictEqual(buildReport(members, [], new Map(), withFilters({ category: 'all' })).summary.newMemberUnits, 1)
  for (const c of ['Dues', 'Insurance', 'Temp']) {
    assert.strictEqual(buildReport(members, [], new Map(), withFilters({ category: c })).summary.newMemberUnits, 0)
  }
})

// This is the number the report is named after: a FAMILY sign-up is one
// agreement and three New Member Units, and the title never said which.
test('the agreements basis counts primary members only', () => {
  const members = [
    member({ id: 'p1', is_primary_member: true }),
    member({ id: 's1', is_primary_member: false }),
    member({ id: 's2', is_primary_member: false }),
  ]
  assert.strictEqual(buildReport(members, [], new Map(), withFilters({ basis: 'members' })).summary.newMemberUnits, 3)
  assert.strictEqual(buildReport(members, [], new Map(), withFilters({ basis: 'agreements' })).summary.newMemberUnits, 1)
})

// A ghost row (migration 193) has a null flag. It is not evidence of being a
// primary member, and counting it as one would put a member ABC no longer
// returns back into the number the basis exists to make precise.
test('a null primary flag is not an agreement', () => {
  const members = [member({ id: 'g1', is_primary_member: null })]
  assert.strictEqual(buildReport(members, [], new Map(), withFilters({ basis: 'members' })).summary.newMemberUnits, 1)
  assert.strictEqual(buildReport(members, [], new Map(), withFilters({ basis: 'agreements' })).summary.newMemberUnits, 0)
})

test('category and basis compose', () => {
  const members = [
    member({ id: 'a', membership_type: 'SINGLE', is_primary_member: true }),
    member({ id: 'b', membership_type: 'SINGLE', is_primary_member: false }),
    member({ id: 'c', membership_type: 'A2 CORE - Active Adult Core', is_primary_member: true }),
  ]
  const r = buildReport(members, [], new Map(), withFilters({ category: 'Dues', basis: 'agreements' }))
  assert.strictEqual(r.summary.newMemberUnits, 1)
})

test('neither filter set leaves the report exactly as it was', () => {
  const members = [member({ id: 'x' }), member({ id: 'y', is_primary_member: false })]
  const before = buildReport(members, [], new Map(), NO_FILTERS)
  const after = buildReport(members, [], new Map(), withFilters({ category: 'all', basis: 'members' }))
  assert.strictEqual(after.summary.newMemberUnits, before.summary.newMemberUnits)
})

// ---------------------------------------------------------------------------
// Same Day Sales.
//
// The COUNT behind tourConversionRate, which has always been the same-day close
// and was only ever exposed as a percentage. Surfaced as its own stat rather
// than recomputed anywhere, so there is one rule: a completed tour whose person
// joined on the tour date, credited to whoever GAVE the tour.
// ---------------------------------------------------------------------------

// Same Day Sales = the member did the check-in kiosk at their club on the day
// their membership started, credited to whoever SOLD it. Any kiosk row counts,
// closed out as a tour or not.
const visit = (over = {}) => ({
  club_number: SALEM,
  received_at: '2026-08-10T18:00:00.000Z',
  contact_email: 'walkin@example.com',
  contact_phone: null,
  contact_name: 'Walk In',
  ...over,
})
const sold = (over = {}) => member({
  club_number: SALEM, id: 'm-sold', since_date: '2026-08-10', sign_date: '2026-08-10',
  sales_person_name: 'Bob Seller', email: 'walkin@example.com', first_name: 'Walk', last_name: 'In',
  ...over,
})
const withKiosk = (visits, clubs = [SALEM]) => ({ tours: { ...toursFor([], clubs, []), kioskVisits: visits } })

test('a kiosk visit on the join day is a same day sale, credited to the seller', () => {
  const out = build([sold()], withKiosk([visit()]))
  const row = out.rows.find(r => r.salesperson === 'Bob Seller')
  assert.equal(row.sameDaySales, 1)
  assert.equal(out.summary.sameDaySales, 1)
})

test('a check-in nobody closed out as a tour still counts', () => {
  // No outcome, no given_by: an abandoned queue card is still the visit.
  const out = build([sold()], withKiosk([visit({ status: 'abandoned' })]))
  assert.equal(out.summary.sameDaySales, 1)
})

// An evening visit is a UTC "tomorrow": 6pm Pacific on 10 August is 01:00Z on
// the 11th, and must still land on the 10th.
test('an evening kiosk visit counts for that day', () => {
  const out = build([sold()], withKiosk([visit({ received_at: '2026-08-11T01:00:00.000Z' })]))
  assert.equal(out.summary.sameDaySales, 1)
})

test('a kiosk visit the day before joining is not a same day sale', () => {
  const out = build([sold()], withKiosk([visit({ received_at: '2026-08-09T18:00:00.000Z' })]))
  assert.equal(out.summary.sameDaySales, 0)
})

test('a kiosk visit at a different club is not a same day sale', () => {
  const out = build([sold()], withKiosk([visit({ club_number: MILWAUKIE })], [SALEM, MILWAUKIE]))
  assert.equal(out.summary.sameDaySales, 0)
})

test('kioskSameDayIds matches on phone or name when the email differs', () => {
  const byPhone = sold({ id: 'p', email: 'other@example.com', mobile_phone: '(503) 555-0101', first_name: 'X', last_name: 'Y' })
  const byName = sold({ id: 'n', email: null })
  const nobody = sold({ id: 'z', email: 'z@example.com', first_name: 'Zed', last_name: 'Zee' })
  const ids = kioskSameDayIds([byPhone, byName, nobody],
    [visit({ contact_email: null, contact_phone: '5035550101', contact_name: 'Nope' }), visit({ contact_email: null })])
  assert.deepEqual([...ids].sort(), ['n', 'p'])
})

test('summary same day sales is the sum of the row counts', () => {
  const a = sold({ id: 'a', sales_person_name: 'Bob Seller' })
  const b = sold({ id: 'b', sales_person_name: 'Ann Other', email: 'b@example.com', first_name: 'B', last_name: 'B' })
  const out = build([a, b], withKiosk([visit(), visit({ contact_email: 'b@example.com', contact_name: 'B B' })]))
  assert.equal(out.summary.sameDaySales, 2)
  assert.equal(out.rows.reduce((n, r) => n + (r.sameDaySales || 0), 0), 2)
})

test('tourPacificDay reads the club day across DST', () => {
  assert.equal(tourPacificDay('2026-08-11T01:00:00.000Z'), '2026-08-10') // PDT, 6pm
  assert.equal(tourPacificDay('2026-12-11T02:00:00.000Z'), '2026-12-10') // PST, 6pm
  assert.equal(tourPacificDay('2026-08-10T18:00:00.000Z'), '2026-08-10')
  assert.equal(tourPacificDay(null), null)
})

// Tour conversion is still the tour-giver's same-day close, and an evening tour
// that signs that night is one.
test('an evening tour that signs the same night converts', () => {
  const sameNight = member({
    club_number: SALEM, id: 'm-eve', since_date: '2026-08-10',
    email: 'walkin@example.com', first_name: 'Walk', last_name: 'In',
  })
  const evening = tour({ completed_at: '2026-08-11T01:00:00.000Z' })
  const out = build([], { tours: toursFor([evening], [SALEM], [sameNight]) })
  const row = out.rows.find(r => r.salesperson === 'Katie Castlio')
  assert.equal(row.tourConversionRate, 100)
})

// The distinction that keeps the stat honest. A club that has never recorded a
// tour reads "no tours recorded", not zero — every window before the tour
// system went live is empty by construction, not because nobody sold on the
// day. Same convention toursGiven already uses.
test('a club with no tours on record reports null, not zero', () => {
  const out = build([], { tours: toursFor([], [], []) })
  const row = out.rows[0]
  if (row) assert.equal(row.sameDaySales, null)
  assert.equal(out.summary.sameDaySales, null)
})

// --- ACH % excludes the plans that cannot be on ACH --------------------------
// Insurance bills through a provider and temp is paid up front, so neither
// could ever have been on ACH. In the denominator they measure product mix,
// not how the desk sold.

const achMember = (over = {}) => ({
  id: `x${Math.random()}`, club_number: '30935', sales_person_name: 'Sam Seller',
  membership_type: 'SINGLE', since_date: '2026-08-10', sign_date: '2026-08-10',
  agreement_payment_method: 'EFT', is_primary_member: true, ...over,
})

const achOf = (members, filters = {}) =>
  buildReport(members, [], new Map(), { viewBy: 'club', ...filters }, new Set()).summary.pctOnAch

test('a temp plan is out of the ACH denominator too', () => {
  // 0 of 38 temp joins in August were on ACH, and they dragged the rate harder
  // than insurance did.
  const categoryMap = new Map([['single', 'Dues'], ['7 day pass', 'Temp']])
  const pct = achOf([
    achMember({ membership_type: 'SINGLE', agreement_payment_method: 'EFT' }),
    achMember({ membership_type: '7 DAY PASS', agreement_payment_method: 'Cash' }),
  ], { categoryMap })
  assert.equal(pct, 100)
})

test('a temp plan needs the MAP: no name test can spot one', () => {
  // Stated as a test because it is the one gap in the fallback. Every caller
  // that builds an ACH rate passes the map, and this is what breaks if one
  // stops.
  const pct = achOf([
    achMember({ agreement_payment_method: 'EFT' }),
    achMember({ membership_type: '7 DAY PASS', agreement_payment_method: 'Cash' }),
  ])
  assert.equal(pct, 50)
})

test('a dues plan that could have been on ACH and was not still counts', () => {
  // The whole point of the rate. Only plans that CANNOT be on ACH come out.
  const categoryMap = new Map([['single', 'Dues']])
  const pct = achOf([
    achMember({ agreement_payment_method: 'EFT' }),
    achMember({ agreement_payment_method: 'Credit Card' }),
  ], { categoryMap })
  assert.equal(pct, 50)
})

test('an insurance plan is out of the ACH denominator, by the mapping table', () => {
  const categoryMap = new Map([['single', 'Dues'], ['gold plan', 'Insurance']])
  // One dues member on ACH, one insurance member not: 100%, not 50%.
  const pct = achOf([
    achMember({ membership_type: 'SINGLE', agreement_payment_method: 'EFT' }),
    achMember({ membership_type: 'GOLD PLAN', agreement_payment_method: 'Statement' }),
  ], { categoryMap })
  assert.equal(pct, 100)
})

test('with no mapping table the name still catches A2 and Active and Fit', () => {
  // The fallback exists for callers with no map to hand; it must not leave
  // insurance in the denominator just because nobody passed one.
  for (const type of ['A2 CORE', 'A2 EXEC', 'Active and Fit Limited']) {
    const pct = achOf([
      achMember({ agreement_payment_method: 'EFT' }),
      achMember({ membership_type: type, agreement_payment_method: 'Statement' }),
    ])
    assert.equal(pct, 100, `${type} should be excluded`)
  }
})

test('an unmapped type falls through to the name test, not to "not insurance"', () => {
  // A map that answers for some types and not others must not declare the rest
  // ordinary — a new insurance product would quietly rejoin the denominator.
  const categoryMap = new Map([['single', 'Dues']])
  const pct = achOf([
    achMember({ agreement_payment_method: 'EFT' }),
    achMember({ membership_type: 'A2 RECIP USE', agreement_payment_method: 'Cash' }),
  ], { categoryMap })
  assert.equal(pct, 100)
})

test('paymentMix still counts every method, insurance included', () => {
  // It is the raw breakdown of what was written. Narrowing it would put two
  // different populations on one row.
  const out = buildReport([
    achMember({ agreement_payment_method: 'EFT' }),
    achMember({ membership_type: 'A2 CORE', agreement_payment_method: 'Statement' }),
  ], [], new Map(), { viewBy: 'club' }, new Set())
  assert.deepEqual(out.rows[0].paymentMix, { EFT: 1, Statement: 1 })
  assert.equal(out.rows[0].achKnownUnits, 1)
})

test('kioskSameDayIds: ABC profile created on the join day counts, even with no kiosk visit (not online joins)', () => {
  const walkIn = sold({ id: 'w', email: 'w@example.com', first_name: 'Walk', last_name: 'In', create_timestamp: `${sold().since_date} 11:14:48.189000`, agreement_entry_source: 'DataTrak EAE' })
  const online = sold({ id: 'o', email: 'o@example.com', first_name: 'On', last_name: 'Line', create_timestamp: `${sold().since_date} 09:00:00`, agreement_entry_source: 'Web' })
  const oldProfile = sold({ id: 'x', email: 'x@example.com', first_name: 'Old', last_name: 'Prof', create_timestamp: '2025-01-02 10:00:00', agreement_entry_source: 'DataTrak EAE' })
  const ids = kioskSameDayIds([walkIn, online, oldProfile], [])
  assert.deepEqual([...ids], ['w'])
})
