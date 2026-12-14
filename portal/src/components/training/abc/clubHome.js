// Club Home numbers, worked out from the practice world so they move when
// the trainee checks someone in or rings up a sale. Pure (tested).
import { clubParts } from '../sim/clubTime.js'
import { saleTotals } from '../sim/store.js'

export const OPEN_HOUR = 5
export const CLOSE_HOUR = 22 // last hour bucket shown starts at 9 PM

const ALERT_ORDER = { past_due: 0, frozen: 1, expired: 2 }

export function clubHomeStats(state, nowIso = new Date().toISOString()) {
  const today = clubParts(nowIso).date
  const members = state.members || []
  const byId = Object.fromEntries(members.map(m => [m.id, m]))
  const isToday = (iso) => !!iso && clubParts(iso).date === today

  const checkins = (state.checkins || []).filter(c => isToday(c.at))
  const hours = []
  for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) hours.push({ hour: h, count: 0 })
  for (const c of checkins) {
    const h = Number(clubParts(c.at).time.slice(0, 2))
    const slot = hours.find(x => x.hour === h)
    if (slot) slot.count++
  }
  const nowHour = Number(clubParts(nowIso).time.slice(0, 2))

  const sales = (state.sales || []).filter(s => isToday(s.at) && (s.lines || []).length)
    .map(s => {
      const m = s.member_id ? byId[s.member_id] : null
      const items = (s.lines || []).map(l => {
        const p = (state.products || []).find(x => x.id === l.product_id)
        return p ? `${p.name}${l.qty > 1 ? ` x${l.qty}` : ''}` : null
      }).filter(Boolean)
      return { id: s.id, at: s.at, member: m, items, tender: s.tender, total: saleTotals(state.products, s.lines).grand }
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const salesTotal = Math.round(sales.reduce((t, s) => t + s.total * 100, 0)) / 100

  const alerts = members.filter(m => Object.hasOwn(ALERT_ORDER, m.status))
    .sort((a, b) => ALERT_ORDER[a.status] - ALERT_ORDER[b.status] || (b.past_due || 0) - (a.past_due || 0) || a.last_name.localeCompare(b.last_name))
  const pastDue = members.filter(m => m.status === 'past_due')

  return {
    today,
    checkins: checkins.length,
    uniqueVisitors: new Set(checkins.map(c => c.member_id)).size,
    hours,
    nowHour,
    peak: hours.reduce((best, h) => (h.count > best.count ? h : best), { hour: null, count: 0 }),
    sales,
    salesTotal,
    newMembers: members.filter(m => m.join_months_ago === 0 && m.status !== 'expired').length,
    activeMembers: members.filter(m => m.status === 'active' || m.status === 'past_due').length,
    pastDueCount: pastDue.length,
    pastDueTotal: Math.round(pastDue.reduce((t, m) => t + Number(m.past_due || 0) * 100, 0)) / 100,
    alerts,
  }
}

export const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`
export const TENDER_LABEL = { cash: 'Cash', card: 'Credit Card', card_on_file: 'Card on File', device: 'Member Device' }
