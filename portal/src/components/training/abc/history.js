// Money history on a member, for the Invoices views and POS receipts:
//   ABC          upcoming dues + the annual fee (abcInvoices)
//   ABC History  each past dues invoice with its payment under it (abcHistory)
//   Club History POS purchases on the member account (clubHistory)
// Older history is invented from the member id (stable per member, like
// memberServices); anything done in this practice world is added on top.
// Receipt numbers look like ABC's: <club number>-36-<sequence>.
import { lineAmounts } from '../sim/store.js'
import { EMPLOYEES, CURRENT_EMPLOYEE, fakeUpc } from './pos.js'

const DAY = 86400000
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100
const byNewest = (a, b) => Date.parse(b.at) - Date.parse(a.at)
const FRONT_DESK = EMPLOYEES.filter(e => e.department === 'Front Desk').map(e => e.name)

// Practice sales get receipt numbers after the invented ones.
const FIRST_PRACTICE_RECEIPT = 41400
export const receiptNumber = (club, seq) => `${(club && club.number) || '00000'}-36-${seq}`
export const saleReceipt = (club, saleIndex) => receiptNumber(club, FIRST_PRACTICE_RECEIPT + saleIndex)

// The card a member has on file (practice: every member bills to a Visa
// ending in the last 4 of their barcode, as the Billing tile shows).
export const cardOnFile = (m) => (m ? { brand: 'Visa', last4: String(m.barcode || '0000').slice(-4).padStart(4, '0') } : null)
export const cardLabel = (m) => { const c = cardOnFile(m); return c ? `${c.brand} **** ${c.last4}` : '' }

export function tenderLabel(tender, member) {
  if (tender === 'cash') return 'Cash'
  if (tender === 'card') return 'Credit Card'
  if (tender === 'card_on_file') return cardLabel(member) || 'Card on File'
  if (tender === 'device') return 'Member\'s Device'
  return tender ? String(tender) : ''
}

// One practice sale as a receipt: items with amounts, total, tender, employee.
export function saleToReceipt(sale, index, state, member) {
  const products = Object.fromEntries((state.products || []).map(p => [p.id, p]))
  const items = (sale.lines || []).map(l => {
    const p = products[l.product_id]
    const a = lineAmounts(l, p ? p.price : 0)
    return { name: p ? p.name : 'Item', upc: fakeUpc(l.product_id), qty: Number(l.qty) || 0, unit: a.unit, total: r2(a.preTax), discount: a.discount }
  })
  const total = r2(items.reduce((s, it) => s + it.total, 0))
  const employee = (sale.lines || []).flatMap(l => l.commissions || []).find(c => c && c.employee)?.employee || CURRENT_EMPLOYEE
  const cash = sale.tender === 'cash' && sale.cash_tendered != null ? r2(sale.cash_tendered) : null
  return {
    id: sale.id || `sale-${index + 1}`, at: sale.at, receipt: saleReceipt(state.club, index), items, total,
    tender: sale.tender, tenderLabel: tenderLabel(sale.tender, member), employee,
    collected: cash != null ? cash : total, change: cash != null ? r2(Math.max(0, cash - total)) : 0, practice: true,
  }
}

// Club History rows, newest first.
export function clubHistory(member, state, now) {
  if (!member) return []
  const mine = (state.sales || []).map((s, i) => [s, i]).filter(([s]) => s.member_id === member.id)
    .map(([s, i]) => saleToReceipt(s, i, state, member))
  const products = (state.products || []).filter(p => Number(p.price) > 0)
  const h = hash(member.id)
  const nowMs = Date.parse(now || new Date().toISOString())
  const months = Math.max(1, Number(member.join_months_ago || 0))
  const count = products.length ? Math.min(2 + (h % 5), months * 2) : 0
  const old = []
  for (let i = 0; i < count; i++) {
    const hi = hash(`${member.id}#${i}`)
    const p = products[hi % products.length]
    const qty = 1 + ((hi >>> 4) % 3 === 0 ? 1 : 0)
    const at = new Date(nowMs - (3 + i * 17 + (hi % 11)) * DAY - (hi % 600) * 60000).toISOString()
    const total = r2(p.price * qty)
    const tender = ['card_on_file', 'card', 'cash'][(hi >>> 6) % 3]
    old.push({
      id: `old-${i}`, at, receipt: receiptNumber(state.club, 39000 + ((h + i * 97) % 2300)), total,
      items: [{ name: p.name, upc: fakeUpc(p.id), qty, unit: r2(p.price), total, discount: 0 }],
      tender, tenderLabel: tenderLabel(tender, member), employee: FRONT_DESK[(hi >>> 8) % FRONT_DESK.length],
      collected: total, change: 0, practice: false,
    })
  }
  return [...mine, ...old].sort(byNewest)
}

const billDay = (m) => 1 + (hash(m.id) % 28)
const ymd = (y, mo, d) => new Date(Date.UTC(y, mo, d, 12)).toISOString()

// ABC (upcoming) invoices: the next 12 dues plus the yearly annual fee, by date.
export const ANNUAL_FEE = 40
export function abcInvoices(member, now) {
  if (!member) return []
  const n = new Date(now || new Date().toISOString())
  const day = billDay(member)
  const first = n.getUTCDate() < day ? 0 : 1
  const out = Array.from({ length: 12 }, (_, i) => ({ id: `dues-${i}`, at: ymd(n.getUTCFullYear(), n.getUTCMonth() + first + i, day), profit: 'DUES', amount: r2(member.next_due) }))
  // Annual fee: on the join anniversary month, a few days before dues.
  const joinMonth = n.getUTCMonth() - Number(member.join_months_ago || 0)
  let fee = ymd(n.getUTCFullYear(), ((joinMonth % 12) + 12) % 12, Math.max(1, day - 2))
  if (Date.parse(fee) <= n.getTime()) fee = ymd(n.getUTCFullYear() + 1, ((joinMonth % 12) + 12) % 12, Math.max(1, day - 2))
  const last = Date.parse(out[11].at)
  if (Date.parse(fee) <= last) out.push({ id: 'annual', at: fee, profit: 'ANNUALFEE', amount: ANNUAL_FEE })
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

// ABC History: each past dues invoice with its PAYMENT under it (newest
// first), unpaid when the member is past due; payments taken in practice too.
export function abcHistory(member, state, now) {
  if (!member) return []
  const n = new Date(now || new Date().toISOString())
  const day = billDay(member)
  const months = Math.min(24, Number(member.join_months_ago || 0))
  const back = n.getUTCDate() >= day ? 0 : 1
  const rows = []
  for (let i = 0; i < months; i++) {
    const at = ymd(n.getUTCFullYear(), n.getUTCMonth() - back - i, day)
    const unpaid = i === 0 && Number(member.past_due) > 0
    if (!unpaid) rows.push({ id: `pay-${i}`, at, description: 'PAYMENT', invoice: null, payment: -r2(member.next_due) })
    rows.push({ id: `dues-${i}`, at, description: 'Dues', invoice: r2(member.next_due), payment: null })
  }
  const paid = (state.payments || []).filter(p => p.member_id === member.id)
    .map((p, i) => ({ id: `practice-${i}`, at: p.at, description: 'PAYMENT', invoice: null, payment: -r2(p.amount) }))
  return [...paid, ...rows].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

// Date range filter for the Transaction Date search (inclusive, yyyy-mm-dd).
export function inRange(list, from, to) {
  const lo = from ? Date.parse(`${from}T00:00:00`) : -Infinity
  const hi = to ? Date.parse(`${to}T23:59:59`) : Infinity
  return list.filter(x => { const t = Date.parse(x.at); return t >= lo && t <= hi })
}
