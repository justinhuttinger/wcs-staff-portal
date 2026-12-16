// Month pace for the Budget page: what was spent by today, the daily run rate,
// where that rate lands the month, and what per day keeps it on plan.

const DAY_MS = 86400000
const dayNum = (d) => Math.floor(Date.parse(d + 'T12:00:00Z') / DAY_MS)
const fromNum = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10)
const r2 = (n) => Math.round(n * 100) / 100

// days: [{ day: 'YYYY-MM-DD', meta, google, payments }] (any may be missing).
function budgetPace({ start, end, today, budget = 0, days = [] }) {
  const first = dayNum(start)
  const last = dayNum(end)
  const total = last - first + 1
  const t = Math.min(Math.max(dayNum(today), first - 1), last)
  const elapsed = Math.max(0, t - first + 1)

  const byDay = new Map()
  for (const d of days) {
    if (!d || !d.day) continue
    const cur = byDay.get(d.day) || { meta: 0, google: 0, payments: 0 }
    cur.meta += Number(d.meta || 0)
    cur.google += Number(d.google || 0)
    cur.payments += Number(d.payments || 0)
    byDay.set(d.day, cur)
  }

  const series = []
  let run = 0
  let spentToDate = 0
  for (let n = first; n <= last; n++) {
    const day = fromNum(n)
    const v = byDay.get(day) || { meta: 0, google: 0, payments: 0 }
    const amount = v.meta + v.google + v.payments
    run += amount
    if (n <= t) spentToDate = run
    series.push({
      day, ...v, amount: r2(amount),
      cumulative: n <= t || amount ? r2(run) : null,
      plan: budget ? r2(budget * (n - first + 1) / total) : null,
    })
  }
  // Spend dated after today (a payment logged ahead) still counts as spent.
  const spent = r2(run)
  const perDay = elapsed ? spentToDate / elapsed : 0
  const left = total - elapsed
  const projected = r2(spent + perDay * left)
  const remaining = r2(budget - spent)
  return {
    days_total: total,
    days_elapsed: elapsed,
    days_left: left,
    spent,
    per_day: r2(perDay),
    projected,
    budget: r2(budget),
    remaining,
    needed_per_day: budget && left > 0 ? r2(Math.max(0, remaining) / left) : null,
    plan_to_date: budget ? r2(budget * elapsed / total) : null,
    projected_vs_budget: budget ? r2(projected - budget) : null,
    status: !budget ? 'no_budget' : projected > budget * 1.05 ? 'over' : projected < budget * 0.9 ? 'under' : 'on_track',
    series,
  }
}

module.exports = { budgetPace }
