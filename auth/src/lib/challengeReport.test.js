const test = require('node:test')
const assert = require('node:assert/strict')
const { tierFor, isChallengePurchase, pageReachedBeforeStart, toRow, summarize, titleCase } = require('./challengeReport')

const SEASON = { season_start: '2026-11-01', season_end: null, name_match: 'Transformation Challenge' }

function txn(over = {}) {
  return {
    _id: 't1',
    contactId: 'c1',
    contactName: 'jane  doe',
    contactEmail: 'Jane@Example.com ',
    amount: 57,
    amountRefunded: 0,
    status: 'succeeded',
    entitySourceType: 'payment_link',
    entitySourceName: 'Transformation Challenge - Challenger',
    createdAt: '2026-11-18T23:33:51.474Z',
    ...over,
  }
}

test('tier comes from the product name', () => {
  assert.equal(tierFor('Transformation Challenge - Kick Start', 25).key, 'kick_start')
  assert.equal(tierFor('Transformation Challenge - Kickstart', 25).key, 'kick_start')
  assert.equal(tierFor('Transformation Challenge - Challenger', 57).key, 'challenger')
  assert.equal(tierFor('Transformation Challenge - All In', 97).key, 'all_in')
})

test('name beats price, price is the fallback, unknown is other', () => {
  assert.equal(tierFor('Transformation Challenge - All In', 50).key, 'all_in')
  assert.equal(tierFor('Transformation Challenge', 97).key, 'all_in')
  assert.equal(tierFor('Transformation Challenge', 25).key, 'kick_start')
  assert.equal(tierFor('Transformation Challenge Participant', 60).key, 'other')
})

test('only succeeded, matching, in-season, unrefunded purchases count', () => {
  assert.equal(isChallengePurchase(txn(), SEASON), true)
  assert.equal(isChallengePurchase(txn({ status: 'failed' }), SEASON), false)
  assert.equal(isChallengePurchase(txn({ entitySourceName: 'Day Pass' }), SEASON), false)
  assert.equal(isChallengePurchase(txn({ amountRefunded: 57 }), SEASON), false)
  assert.equal(isChallengePurchase(txn({ amountRefunded: 10 }), SEASON), true)
  // Last season's sale.
  assert.equal(isChallengePurchase(txn({ createdAt: '2026-01-10T03:10:31.298Z' }), SEASON), false)
  assert.equal(isChallengePurchase(txn(), { ...SEASON, season_end: '2026-11-17' }), false)
  assert.equal(isChallengePurchase(txn(), { ...SEASON, name_match: '' }), false)
})

test('season edges are Pacific days', () => {
  // 2026-11-01 06:30Z is Oct 31 in Oregon.
  assert.equal(isChallengePurchase(txn({ createdAt: '2026-11-01T06:30:00Z' }), SEASON), false)
  assert.equal(isChallengePurchase(txn({ createdAt: '2026-11-01T08:30:00Z' }), SEASON), true)
})

test('paging stops once a page reaches before the season', () => {
  assert.equal(pageReachedBeforeStart([txn(), txn({ createdAt: '2025-12-16T21:46:40Z' })], '2026-11-01'), true)
  assert.equal(pageReachedBeforeStart([txn()], '2026-11-01'), false)
  assert.equal(pageReachedBeforeStart([], '2026-11-01'), false)
})

test('row uses the contact for phone and name, transaction for email', () => {
  const club = { slug: 'clackamas', name: 'Clackamas' }
  const row = toRow(txn(), club, { first_name: 'jane', last_name: 'doe', phone: '+15035550100' })
  assert.equal(row.name, 'Jane Doe')
  assert.equal(row.email, 'jane@example.com')
  assert.equal(row.phone, '+15035550100')
  assert.equal(row.tier_label, 'Challenger')
  assert.equal(row.club_slug, 'clackamas')
  const noContact = toRow(txn(), club, null)
  assert.equal(noContact.name, 'Jane Doe')
  assert.equal(noContact.phone, '')
})

test('titleCase tidies spacing and case', () => {
  assert.equal(titleCase("  o'neil  SMITH-jones "), "O'Neil Smith-Jones")
})

test('summary counts tiers and clubs', () => {
  const club = { slug: 'keizer', name: 'Keizer' }
  const rows = [
    toRow(txn({ amount: 25, entitySourceName: 'Transformation Challenge - Kick Start' }), club, null),
    toRow(txn(), { slug: 'clackamas', name: 'Clackamas' }, null),
  ]
  const s = summarize(rows)
  assert.equal(s.total, 2)
  assert.equal(s.revenue, 82)
  assert.equal(s.tiers.kick_start.count, 1)
  assert.equal(s.tiers.challenger.count, 1)
  assert.equal(s.tiers.all_in.count, 0)
  assert.equal(s.clubs.length, 2)
})

// ---- ABC POS sales ----
const { posItemFor, posPurchases, posToRow, dedupeRows } = require('./challengeReport')

function line(over = {}, txnOver = {}) {
  return {
    id: 'l1',
    upc: 'CChallenge',
    name: 'Challenger - Transformation Challenge',
    quantity: 1,
    subtotal: 57,
    unit_price: 57,
    club_number: '1000',
    ...over,
    inventory_transactions: {
      transaction_id: 'x1',
      transaction_at: '2026-11-20T19:00:00Z',
      member_id: 'm1',
      is_return: false,
      ...txnOver,
    },
  }
}

test('POS item matches by UPC, then by exact name', () => {
  assert.equal(posItemFor({ upc: 'KSChallenge' }).tier, 'kick_start')
  assert.equal(posItemFor({ upc: 'cchallenge ' }).tier, 'challenger')
  assert.equal(posItemFor({ upc: 'AIChallenge' }).tier, 'all_in')
  assert.equal(posItemFor({ upc: 'other', name: 'All In - Transformation Challenge' }).tier, 'all_in')
  assert.equal(posItemFor({ upc: '123', name: 'Protein Bar' }), null)
  assert.equal(posItemFor({ upc: '', name: 'Challenge Shirt' }), null)
})

test('POS purchases are in-season only and returns cancel a purchase', () => {
  assert.equal(posPurchases([line()], SEASON).length, 1)
  assert.equal(posPurchases([line({ upc: 'X', name: 'Water' })], SEASON).length, 0)
  assert.equal(posPurchases([line({}, { transaction_at: '2026-10-31T19:00:00Z' })], SEASON).length, 0)
  const bought = line()
  const returned = line({ id: 'l2' }, { transaction_id: 'x2', transaction_at: '2026-11-21T19:00:00Z', is_return: true })
  assert.equal(posPurchases([returned, bought], SEASON).length, 0)
  // A return by someone else does not cancel this member's entry.
  const otherReturn = line({ id: 'l3' }, { transaction_at: '2026-11-21T19:00:00Z', is_return: true, member_id: 'm2' })
  assert.equal(posPurchases([bought, otherReturn], SEASON).length, 1)
  // Quantity 2 is two entries with distinct ids.
  const two = posPurchases([line({ quantity: 2, subtotal: 114 })], SEASON)
  assert.equal(two.length, 2)
  const club = { slug: 'salem', name: 'Salem' }
  const ids = two.map(p => posToRow(p, club, null).id)
  assert.notEqual(ids[0], ids[1])
  assert.equal(posToRow(two[0], club, null).amount, 57)
})

test('POS row uses the ABC member, falls back for walk-ins', () => {
  const [p] = posPurchases([line()], SEASON)
  const club = { slug: 'salem', name: 'Salem' }
  const row = posToRow(p, club, { firstName: 'JANE', lastName: 'doe', email: 'Jane@Example.com', phone: '5035550100' })
  assert.equal(row.name, 'Jane Doe')
  assert.equal(row.email, 'jane@example.com')
  assert.equal(row.tier, 'challenger')
  assert.equal(row.source, 'pos')
  assert.equal(row.club_slug, 'salem')
  const [walkIn] = posPurchases([line({}, { member_id: null })], SEASON)
  assert.equal(posToRow(walkIn, club, null).name, 'Walk-in (no member)')
})

test('a POS row duplicating an online entry is dropped', () => {
  const club = { slug: 'clackamas', name: 'Clackamas' }
  const online = [toRow(txn(), club, { phone: '+1 (503) 555-0100' })]
  const [p] = posPurchases([line()], SEASON)
  const dupByEmail = posToRow(p, club, { email: 'jane@example.com' })
  const dupByPhone = posToRow(p, club, { phone: '503-555-0100' })
  const otherClub = posToRow(p, { slug: 'salem', name: 'Salem' }, { email: 'jane@example.com' })
  const someoneElse = posToRow(p, club, { email: 'sam@example.com' })
  const out = dedupeRows(online, [dupByEmail, dupByPhone, otherClub, someoneElse])
  assert.equal(out.length, 3)
  assert.equal(out[0].source, 'online')
})
