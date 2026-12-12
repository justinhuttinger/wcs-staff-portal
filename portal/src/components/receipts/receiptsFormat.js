// Small display helpers for the Receipt Logbook. Kept separate so they can be
// unit-tested without rendering anything.

export function fmtMoney(n) {
  if (n === null || n === undefined || n === '') return '—'
  const v = Number(n)
  if (!Number.isFinite(v)) return '—'
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

// 'YYYY-MM-DD' is a calendar day, not an instant: build it in local time so
// it never slides to the previous day west of UTC.
export function parseDay(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function fmtDay(s, opts = { month: 'short', day: 'numeric', year: 'numeric' }) {
  const d = parseDay(s)
  return d ? d.toLocaleDateString('en-US', opts) : '—'
}

export function fmtTime(t) {
  if (!t) return ''
  const [h, m] = String(t).split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return ''
  const ap = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m).padStart(2, '0')} ${ap}`
}

export function fmtStamp(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function localDayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Date-range presets for the filter bar. Returns { from, to } as YYYY-MM-DD.
export function rangeFor(preset, now = new Date()) {
  const y = now.getFullYear(); const m = now.getMonth()
  switch (preset) {
    case 'this_month': return { from: localDayStr(new Date(y, m, 1)), to: localDayStr(new Date(y, m + 1, 0)) }
    case 'last_month': return { from: localDayStr(new Date(y, m - 1, 1)), to: localDayStr(new Date(y, m, 0)) }
    case 'this_year': return { from: `${y}-01-01`, to: `${y}-12-31` }
    case 'last_year': return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` }
    default: return { from: '', to: '' }
  }
}

// Section label for a row under the current sort, so a long list reads as
// "December 2026 / November 2026…" or "Salem / Eugene…" instead of a wall.
export function groupLabel(r, sort) {
  if (sort === 'person') return r.submitted_by_name || 'Unknown'
  if (sort === 'location') return r.location_name || 'Corporate'
  if (sort === 'vendor') return (r.vendor || '?').charAt(0).toUpperCase()
  if (sort === 'total_desc' || sort === 'total_asc') return null
  const day = sort === 'uploaded_desc' ? (r.created_at || '').slice(0, 10) : r.purchase_date
  const d = parseDay(day)
  return d ? d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'No date yet'
}

export const STATUS_STYLE = {
  draft: { label: 'Needs details', chip: 'bg-amber-50 text-amber-700 border-amber-200' },
  submitted: { label: 'Submitted', chip: 'bg-blue-50 text-blue-700 border-blue-200' },
  reviewed: { label: 'Reviewed', chip: 'bg-green-50 text-green-700 border-green-200' },
  void: { label: 'Void', chip: 'bg-gray-100 text-gray-500 border-gray-200 line-through' },
}

export const SORT_OPTIONS = [
  { key: 'purchased_desc', label: 'Newest purchase' },
  { key: 'purchased_asc', label: 'Oldest purchase' },
  { key: 'uploaded_desc', label: 'Recently uploaded' },
  { key: 'total_desc', label: 'Amount: high to low' },
  { key: 'total_asc', label: 'Amount: low to high' },
  { key: 'person', label: 'Person' },
  { key: 'location', label: 'Location' },
  { key: 'vendor', label: 'Vendor A–Z' },
]

export const STATUS_FILTERS = [
  { key: 'active', label: 'All active' },
  { key: 'draft', label: 'Needs details' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'reviewed', label: 'Reviewed' },
  { key: 'reimburse', label: 'To reimburse' },
  { key: 'void', label: 'Void' },
]

export const EVENT_LABELS = {
  created: 'Photo uploaded',
  file_added: 'Page added',
  file_removed: 'Page removed',
  extracted: 'Read automatically',
  updated: 'Edited',
  submitted: 'Submitted',
  reviewed: 'Marked reviewed',
  unreviewed: 'Review undone',
  reimbursed: 'Marked reimbursed',
  unreimbursed: 'Reimbursement undone',
  voided: 'Voided',
  restored: 'Restored',
}

export const FIELD_NAMES = {
  vendor: 'Vendor', purchase_date: 'Date', purchase_time: 'Time', total: 'Total', subtotal: 'Subtotal',
  tax: 'Tax', tip: 'Tip', category: 'Category', payment_method: 'Paid with', card_last4: 'Card',
  business_purpose: 'Purpose', notes: 'Notes', location_slug: 'Location',
}
