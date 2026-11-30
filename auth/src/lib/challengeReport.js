// Pure logic for the Transformation Challenge report (routes/challengeReport.js).
//
// Input is GHL Payments -> Transactions rows. A challenge entry is a payment
// that succeeded, whose product (entitySourceName, e.g. "Transformation
// Challenge - Challenger") contains the season's name_match, inside the season.
// Failed card retries are their own transactions with status "failed", so the
// status check is what keeps one person from showing up five times.

const TIERS = [
  { key: 'kick_start', label: 'Kick Start', price: 25, match: /kick\s*-?\s*start/i },
  { key: 'challenger', label: 'Challenger', price: 57, match: /challenger/i },
  { key: 'all_in', label: 'All In', price: 97, match: /all\s*-?\s*in\b/i },
]
const OTHER_TIER = { key: 'other', label: 'Other' }

// Tier from the product name first; the price only when the name says nothing
// (a renamed link). Name wins because a discount would change the price.
function tierFor(productName, amount) {
  const name = String(productName || '')
  const byName = TIERS.find(t => t.match.test(name))
  if (byName) return { key: byName.key, label: byName.label }
  const byPrice = TIERS.find(t => Number(amount) === t.price)
  if (byPrice) return { key: byPrice.key, label: byPrice.label }
  return { ...OTHER_TIER }
}

// The Pacific calendar day of an ISO timestamp, as YYYY-MM-DD.
function pacificDay(iso) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(iso))
}

// Is this transaction a challenge entry for the given season?
// season: { season_start: 'YYYY-MM-DD', season_end: 'YYYY-MM-DD' | null, name_match }
function isChallengePurchase(txn, season) {
  if (!txn || txn.status !== 'succeeded') return false
  const match = String(season?.name_match || '').trim().toLowerCase()
  if (!match) return false
  if (!String(txn.entitySourceName || '').toLowerCase().includes(match)) return false
  // Fully refunded entries are not participants.
  const amount = Number(txn.amount) || 0
  if (amount > 0 && Number(txn.amountRefunded || 0) >= amount) return false
  if (!txn.createdAt) return false
  const day = pacificDay(txn.createdAt)
  if (season.season_start && day < season.season_start) return false
  if (season.season_end && day > season.season_end) return false
  return true
}

// GHL returns transactions newest first. Once a page reaches past the season
// start there is nothing older worth fetching.
function pageReachedBeforeStart(page, seasonStart) {
  if (!page.length || !seasonStart) return false
  const oldest = page[page.length - 1]
  return !!oldest.createdAt && pacificDay(oldest.createdAt) < seasonStart
}

function titleCase(s) {
  return String(s || '').trim().replace(/\s+/g, ' ')
    .toLowerCase().replace(/(^|[\s'-])\S/g, c => c.toUpperCase())
}

// One report row. `contact` is the ghl_contacts_v2 row (or a GHL contact),
// used for the phone (transactions carry no phone) and a better name.
function toRow(txn, club, contact) {
  const tier = tierFor(txn.entitySourceName, txn.amount)
  const first = contact?.first_name ?? contact?.firstName
  const last = contact?.last_name ?? contact?.lastName
  const fromContact = [first, last].filter(Boolean).join(' ')
  return {
    id: txn._id,
    contact_id: txn.contactId || null,
    name: titleCase(fromContact || txn.contactName || ''),
    email: (txn.contactEmail || contact?.email || '').trim().toLowerCase(),
    phone: contact?.phone || '',
    tier: tier.key,
    tier_label: tier.label,
    product: txn.entitySourceName || '',
    amount: Number(txn.amount) || 0,
    purchased_at: txn.createdAt,
    club_slug: club.slug,
    club_name: club.name,
    source: 'online',
  }
}

// Counts per tier and per club, for the summary cards.
function summarize(rows) {
  const byTier = {}
  for (const t of [...TIERS, OTHER_TIER]) byTier[t.key] = { label: t.label, count: 0, revenue: 0 }
  const byClub = {}
  for (const r of rows) {
    byTier[r.tier].count++
    byTier[r.tier].revenue += r.amount
    if (!byClub[r.club_slug]) {
      byClub[r.club_slug] = { slug: r.club_slug, name: r.club_name, count: 0, revenue: 0, tiers: {} }
    }
    const c = byClub[r.club_slug]
    c.count++
    c.revenue += r.amount
    c.tiers[r.tier] = (c.tiers[r.tier] || 0) + 1
  }
  return {
    total: rows.length,
    revenue: rows.reduce((s, r) => s + r.amount, 0),
    tiers: byTier,
    clubs: Object.values(byClub),
  }
}

// ---------------------------------------------------------------------------
// ABC POS sales. Staff can also ring a challenge entry up at the front desk;
// those land in inventory_transaction_items via the POS sync. Matched by UPC
// first (the stable key), then by exact item name in case a club's copy of the
// item carries a different UPC.
// ---------------------------------------------------------------------------
const POS_ITEMS = [
  { upc: 'KSChallenge', name: 'Kick Start - Transformation Challenge', tier: 'kick_start' },
  { upc: 'CChallenge', name: 'Challenger - Transformation Challenge', tier: 'challenger' },
  { upc: 'AIChallenge', name: 'All In - Transformation Challenge', tier: 'all_in' },
]
const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')

// The POS_ITEMS entry for a sale line, or null when it is not a challenge item.
function posItemFor(line) {
  const upc = norm(line?.upc)
  const name = norm(line?.name)
  return POS_ITEMS.find(i => norm(i.upc) === upc)
    || POS_ITEMS.find(i => norm(i.name) === name)
    || null
}

// Joined line: { id, upc, name, quantity, subtotal, unit_price, club_number,
//   inventory_transactions: { transaction_id, transaction_at, member_id, is_return } }
// Returns challenge purchases in the season with each return cancelling the
// newest earlier purchase of the same tier by the same member at the same club.
function posPurchases(lines, season) {
  const inSeason = l => {
    const at = l.inventory_transactions?.transaction_at
    if (!at) return false
    const day = pacificDay(at)
    if (season.season_start && day < season.season_start) return false
    if (season.season_end && day > season.season_end) return false
    return true
  }
  const keyOf = (l, item) => `${l.club_number}|${l.inventory_transactions?.member_id || ''}|${item.tier}`
  const matched = (lines || [])
    .map(l => ({ line: l, item: posItemFor(l) }))
    .filter(m => m.item && inSeason(m.line))
    .sort((a, b) => String(a.line.inventory_transactions.transaction_at)
      .localeCompare(String(b.line.inventory_transactions.transaction_at)))
  const open = new Map() // key -> purchases still standing, oldest first
  for (const m of matched) {
    const key = keyOf(m.line, m.item)
    const list = open.get(key) || []
    const qty = Math.abs(Number(m.line.quantity) || 1)
    const isReturn = !!m.line.inventory_transactions.is_return || Number(m.line.quantity) < 0
    for (let n = 0; n < qty; n++) {
      if (isReturn) list.pop()
      else list.push({ ...m, unit: n })
    }
    open.set(key, list)
  }
  return [...open.values()].flat()
}

// One report row for a POS purchase. `member` is { firstName, lastName, email,
// phone } from ABC, or null (walk-in sale with no member on it).
function posToRow({ line, item, unit = 0 }, club, member) {
  const tier = TIERS.find(t => t.key === item.tier)
  const qty = Math.abs(Number(line.quantity) || 1)
  const amount = line.subtotal != null
    ? Math.abs(Number(line.subtotal)) / qty
    : Math.abs(Number(line.unit_price) || 0)
  const txn = line.inventory_transactions
  const name = [member?.firstName, member?.lastName].filter(Boolean).join(' ')
  return {
    id: `pos:${line.id}:${unit}`,
    contact_id: null,
    abc_member_id: txn.member_id || null,
    name: titleCase(name) || (txn.member_id ? `ABC member ${txn.member_id}` : 'Walk-in (no member)'),
    email: String(member?.email || '').trim().toLowerCase(),
    phone: member?.phone || '',
    tier: tier.key,
    tier_label: tier.label,
    product: line.name || item.name,
    amount: Math.round(amount * 100) / 100,
    purchased_at: txn.transaction_at,
    club_slug: club.slug,
    club_name: club.name,
    source: 'pos',
  }
}

// Someone who paid online AND was rung up at the desk for the same tier at the
// same club is one participant. The online row wins (it has the GHL contact).
function dedupeRows(onlineRows, posRows) {
  const digits = p => String(p || '').replace(/\D/g, '').slice(-10)
  const seen = new Set()
  for (const r of onlineRows) {
    if (r.email) seen.add(`${r.club_slug}|${r.tier}|e:${r.email}`)
    if (digits(r.phone).length === 10) seen.add(`${r.club_slug}|${r.tier}|p:${digits(r.phone)}`)
  }
  const kept = posRows.filter(r => {
    if (r.email && seen.has(`${r.club_slug}|${r.tier}|e:${r.email}`)) return false
    if (digits(r.phone).length === 10 && seen.has(`${r.club_slug}|${r.tier}|p:${digits(r.phone)}`)) return false
    return true
  })
  return [...onlineRows, ...kept]
}

module.exports = {
  TIERS, tierFor, pacificDay, isChallengePurchase, pageReachedBeforeStart, titleCase, toRow, summarize,
  POS_ITEMS, posItemFor, posPurchases, posToRow, dedupeRows,
}
