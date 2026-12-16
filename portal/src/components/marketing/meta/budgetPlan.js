// The Budgets tab's arithmetic, kept apart from the screen so it can be tested.
//
// Meta puts a budget either on the campaign (Advantage campaign budget) or on
// each ad set, never both. One editable row per budget: the campaign when it
// holds the budget, otherwise each of its ad sets.

const LIVE = ['ACTIVE', 'IN_PROCESS', 'WITH_ISSUES', 'PENDING_REVIEW']

export const isOn = (r) => r.status === 'ACTIVE' && r.effective_status !== 'ARCHIVED'
export const isLive = (r) => LIVE.includes(r.effective_status)

// groups: [{ campaign, rows: [budgetRow] }], budgetRow = { key, level, row, kind: 'daily'|'lifetime', amount }
export function buildBudgetRows(campaigns = [], adsets = [], { includeOff = false } = {}) {
  const byCampaign = new Map()
  for (const a of adsets) {
    if (!byCampaign.has(a.campaign_id)) byCampaign.set(a.campaign_id, [])
    byCampaign.get(a.campaign_id).push(a)
  }
  const keep = (r) => includeOff || isOn(r)
  const groups = []
  for (const c of campaigns) {
    if (!keep(c)) continue
    const entry = (row) => {
      const kind = row.daily_budget ? 'daily' : row.lifetime_budget ? 'lifetime' : null
      if (!kind) return null
      return { key: row.level + ':' + row.id, level: row.level, row, kind, amount: kind === 'daily' ? row.daily_budget : row.lifetime_budget }
    }
    let rows
    if (c.daily_budget || c.lifetime_budget) rows = [entry(c)]
    else rows = (byCampaign.get(c.id) || []).filter(keep).map(entry).filter(Boolean)
    if (!rows.length) continue
    rows.sort((a, b) => (b.row.metrics?.spend || 0) - (a.row.metrics?.spend || 0) || String(a.row.name).localeCompare(String(b.row.name)))
    groups.push({ campaign: c, cbo: !!(c.daily_budget || c.lifetime_budget), rows })
  }
  groups.sort((a, b) => (b.campaign.metrics?.spend || 0) - (a.campaign.metrics?.spend || 0))
  return groups
}

// A step of +10% on $37 lands on $41: whole dollars, never below Meta's $1.
export function stepAmount(amount, pct) {
  const next = Math.round(amount * (1 + pct))
  if (next === Math.round(amount) && pct !== 0) return Math.max(1, Math.round(amount) + (pct > 0 ? 1 : -1))
  return Math.max(1, next)
}

export const changeShare = (from, to) => (from ? (to - from) / from : null)
// Meta resets learning on large edits; warn (not block) above 20%.
export const isBigChange = (from, to) => from > 0 && Math.abs(to - from) / from > 0.2

export function parseAmount(text) {
  const n = Number(String(text ?? '').replace(/[$,\s]/g, ''))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}

// Only on, daily budgets count toward the daily total; lifetime budgets
// spread over their own dates, so they are totalled apart.
export function totals(groups, pending = {}) {
  let daily = 0, dailyNew = 0, lifetime = 0, lifetimeNew = 0, changes = 0
  for (const g of groups) {
    for (const b of g.rows) {
      const next = pending[b.key] ?? b.amount
      if (pending[b.key] != null && pending[b.key] !== b.amount) changes++
      if (!isOn(b.row)) continue
      if (b.kind === 'daily') { daily += b.amount; dailyNew += next } else { lifetime += b.amount; lifetimeNew += next }
    }
  }
  return { daily, dailyNew, lifetime, lifetimeNew, changes }
}

// Spent so far plus the daily total for each day left, today included.
export function monthProjection({ spentToDate = 0, dailyTotal = 0, today = new Date() }) {
  const y = today.getFullYear(), m = today.getMonth()
  const daysInMonth = new Date(y, m + 1, 0).getDate()
  const daysLeft = daysInMonth - today.getDate() + 1
  return { daysLeft, daysInMonth, projected: spentToDate + dailyTotal * daysLeft }
}
