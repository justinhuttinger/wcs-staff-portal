// Receipt Logbook — pure rules. No Supabase, no network: everything here is
// unit-tested in model.test.js and shared by routes/receipts.js.

const CATEGORIES = [
  'Cleaning & Janitorial',
  'Equipment & Repairs',
  'Facility & Maintenance',
  'Office Supplies',
  'Retail / Resale Inventory',
  'Marketing & Promotions',
  'Events & Member Appreciation',
  'Meals & Entertainment',
  'Travel & Lodging',
  'Fuel & Mileage',
  'Software & Subscriptions',
  'Staff Appreciation & Training',
  'Postage & Shipping',
  'Other',
]

const PAYMENT_METHODS = {
  company_card: 'Company card',
  personal: 'Personal (reimburse me)',
  cash: 'Company cash / till',
  check: 'Check',
  ach: 'Bank transfer / ACH',
  other: 'Other',
}

const STATUSES = ['draft', 'submitted', 'reviewed', 'void']

// Fields a submitter (or accounting) may set by PATCH. Everything else
// (status, reviewed/voided/reimbursed stamps, files) moves through its own
// endpoint so it is always logged as a distinct action.
const EDITABLE_FIELDS = [
  'location_slug', 'vendor', 'purchase_date', 'purchase_time',
  'subtotal', 'tax', 'tip', 'total', 'category', 'payment_method',
  'card_last4', 'business_purpose', 'notes',
]

const MONEY_FIELDS = new Set(['subtotal', 'tax', 'tip', 'total'])

function toMoney(v) {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[$,\s]/g, ''))
  if (!Number.isFinite(n)) return undefined // invalid (distinct from "cleared")
  return Math.round(n * 100) / 100
}

function toDate(v) {
  if (v === null || v === undefined || v === '') return null
  const s = String(v).trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined
  const d = new Date(s + 'T00:00:00Z')
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return undefined
  return s
}

// Accepts "14:05", "14:05:33", "2:05 PM", "2:05pm". Returns HH:MM or null.
function toTime(v) {
  if (v === null || v === undefined || v === '') return null
  const s = String(v).trim().toLowerCase()
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm|a|p)?$/)
  if (!m) return undefined
  let h = parseInt(m[1], 10)
  const min = parseInt(m[2], 10)
  const ap = m[3]
  if (ap) {
    if (h < 1 || h > 12) return undefined
    if (ap.startsWith('p') && h !== 12) h += 12
    if (ap.startsWith('a') && h === 12) h = 0
  }
  if (h > 23 || min > 59) return undefined
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

function cleanText(v, max) {
  if (v === null || v === undefined) return null
  const s = String(v).replace(/\s+/g, ' ').trim()
  return s ? s.slice(0, max) : null
}

/**
 * Normalize an incoming patch body to the columns it may touch.
 * Returns { patch, errors } — errors keyed by field. Unknown keys are dropped.
 * `validSlugs` is the list of club slugs; null location means corporate.
 */
function sanitizePatch(body, { validSlugs = [] } = {}) {
  const patch = {}
  const errors = {}
  const src = body && typeof body === 'object' ? body : {}
  for (const key of EDITABLE_FIELDS) {
    if (!(key in src)) continue
    const raw = src[key]
    if (MONEY_FIELDS.has(key)) {
      const v = toMoney(raw)
      if (v === undefined || (v != null && (v < -1e9 || v > 1e9))) errors[key] = 'Enter an amount like 12.34'
      else patch[key] = v
    } else if (key === 'purchase_date') {
      const v = toDate(raw)
      if (v === undefined) errors[key] = 'Enter a valid date'
      else patch[key] = v
    } else if (key === 'purchase_time') {
      const v = toTime(raw)
      if (v === undefined) errors[key] = 'Enter a time like 2:05 PM'
      else patch[key] = v
    } else if (key === 'location_slug') {
      const v = raw === null || raw === '' || raw === 'corporate' ? null : String(raw).toLowerCase()
      if (v !== null && !validSlugs.includes(v)) errors[key] = 'Unknown location'
      else patch[key] = v
    } else if (key === 'category') {
      const v = cleanText(raw, 80)
      if (v !== null && !CATEGORIES.includes(v)) errors[key] = 'Pick a category from the list'
      else patch[key] = v
    } else if (key === 'payment_method') {
      const v = raw === null || raw === '' ? null : String(raw)
      if (v !== null && !PAYMENT_METHODS[v]) errors[key] = 'Pick how it was paid'
      else patch[key] = v
    } else if (key === 'card_last4') {
      const digits = raw === null || raw === undefined ? '' : String(raw).replace(/\D/g, '')
      if (digits && digits.length !== 4) errors[key] = 'Last 4 digits only'
      else patch[key] = digits || null
    } else if (key === 'vendor') {
      patch[key] = cleanText(raw, 200)
    } else if (key === 'business_purpose') {
      patch[key] = cleanText(raw, 500)
    } else if (key === 'notes') {
      patch[key] = raw == null ? null : String(raw).trim().slice(0, 2000) || null
    }
  }
  return { patch, errors }
}

/**
 * What a receipt must have before it counts as submitted. These are the
 * facts an auditor asks for: who you paid, when, how much, how it was paid,
 * what it was for, and which club it belongs to (null = corporate is a valid
 * answer, so location is not checked here).
 */
function missingForSubmit(r, { fileCount = 0 } = {}) {
  const missing = []
  if (fileCount < 1) missing.push('photo')
  if (!r.vendor) missing.push('vendor')
  if (!r.purchase_date) missing.push('purchase_date')
  if (r.total === null || r.total === undefined || r.total === '') missing.push('total')
  if (!r.category) missing.push('category')
  if (!r.payment_method) missing.push('payment_method')
  if (!r.business_purpose) missing.push('business_purpose')
  return missing
}

const FIELD_LABELS = {
  photo: 'Receipt photo',
  vendor: 'Vendor',
  purchase_date: 'Purchase date',
  purchase_time: 'Time',
  total: 'Total',
  subtotal: 'Subtotal',
  tax: 'Tax',
  tip: 'Tip',
  category: 'Category',
  payment_method: 'Paid with',
  card_last4: 'Card last 4',
  business_purpose: 'Business purpose',
  location_slug: 'Location',
  notes: 'Notes',
}

// --- Permissions -------------------------------------------------------------

function isAccounting(tools) {
  return Array.isArray(tools) && tools.includes('receipts-accounting')
}

function canView(staffId, tools, receipt) {
  if (!receipt) return false
  return isAccounting(tools) || receipt.submitted_by === staffId
}

// Submitters can fix their own receipt until accounting has reviewed it.
// Accounting can correct anything that isn't voided.
function canEdit(staffId, tools, receipt) {
  if (!receipt || receipt.status === 'void') return false
  if (isAccounting(tools)) return true
  return receipt.submitted_by === staffId && (receipt.status === 'draft' || receipt.status === 'submitted')
}

// Only a never-submitted draft can be deleted outright. Anything else is a
// record and can only be voided.
function canDelete(staffId, tools, receipt) {
  if (!receipt || receipt.status !== 'draft') return false
  return isAccounting(tools) || receipt.submitted_by === staffId
}

function canVoid(staffId, tools, receipt) {
  if (!receipt || receipt.status === 'void' || receipt.status === 'draft') return false
  if (isAccounting(tools)) return true
  return receipt.submitted_by === staffId && receipt.status === 'submitted'
}

// --- Extraction merge --------------------------------------------------------

/**
 * Fill blanks on the receipt from what the model read. Never overwrites a
 * value the person already typed. Returns only the columns that change.
 */
function mergeExtraction(receipt, extracted) {
  const out = {}
  if (!extracted) return out
  const fill = (col, val) => {
    if (val === null || val === undefined || val === '') return
    const cur = receipt[col]
    if (cur === null || cur === undefined || cur === '') out[col] = val
  }
  fill('vendor', cleanText(extracted.vendor, 200))
  const d = toDate(extracted.purchase_date); if (d) fill('purchase_date', d)
  const t = toTime(extracted.purchase_time); if (t) fill('purchase_time', t)
  for (const k of ['subtotal', 'tax', 'tip', 'total']) {
    const v = toMoney(extracted[k]); if (v !== undefined && v !== null) fill(k, v)
  }
  if (extracted.category && CATEGORIES.includes(extracted.category)) fill('category', extracted.category)
  const last4 = extracted.card_last4 ? String(extracted.card_last4).replace(/\D/g, '') : ''
  if (last4.length === 4) fill('card_last4', last4)
  // Invoices: keep the invoice/order number somewhere searchable + exported.
  const inv = cleanText(extracted.invoice_number, 80)
  if (inv) fill('notes', `Invoice # ${inv}`)
  return out
}

// Field-level diff for the audit log: { field: [before, after] }.
function diff(before, patch) {
  const changes = {}
  for (const [k, v] of Object.entries(patch)) {
    const a = before[k] === undefined ? null : before[k]
    const norm = (x) => (x === null || x === undefined ? null : MONEY_FIELDS.has(k) ? Number(x) : String(x).slice(0, k === 'purchase_time' ? 5 : undefined))
    if (norm(a) !== norm(v)) changes[k] = [a, v]
  }
  return changes
}

// --- Duplicates ---------------------------------------------------------------

// A receipt that looks like the same purchase: same vendor (loosely), same
// day, same total. Cheap check run on submit; surfaced as a warning only.
function looksLikeSameReceipt(a, b) {
  if (!a || !b || a.id === b.id) return false
  if (!a.purchase_date || a.purchase_date !== b.purchase_date) return false
  if (a.total == null || b.total == null || Number(a.total) !== Number(b.total)) return false
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const va = norm(a.vendor); const vb = norm(b.vendor)
  if (!va || !vb) return false
  return va === vb || va.includes(vb) || vb.includes(va)
}

// --- Sorting / CSV ------------------------------------------------------------

const SORTS = {
  purchased_desc: { col: 'purchase_date', asc: false },
  purchased_asc: { col: 'purchase_date', asc: true },
  uploaded_desc: { col: 'created_at', asc: false },
  total_desc: { col: 'total', asc: false },
  total_asc: { col: 'total', asc: true },
  person: { col: 'submitted_by_name', asc: true },
  location: { col: 'location_slug', asc: true },
  vendor: { col: 'vendor', asc: true },
}

// In-memory sort with a stable tiebreak (date then time, newest first) so
// "by person" or "by location" still reads chronologically inside each group.
function sortReceipts(rows, sortKey) {
  const s = SORTS[sortKey] || SORTS.purchased_desc
  const when = (r) => `${r.purchase_date || r.created_at?.slice(0, 10) || ''} ${r.purchase_time || ''}`
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0)
  return [...rows].sort((a, b) => {
    let av = a[s.col]; let bv = b[s.col]
    if (s.col === 'total') { av = av == null ? null : Number(av); bv = bv == null ? null : Number(bv) }
    if (s.col === 'purchase_date') { av = when(a); bv = when(b) }
    if (av == null && bv != null) return 1
    if (bv == null && av != null) return -1
    let c = av == null ? 0 : (typeof av === 'number' ? av - bv : cmp(String(av).toLowerCase(), String(bv).toLowerCase()))
    if (!s.asc) c = -c
    if (c !== 0) return c
    return -cmp(when(a), when(b))
  })
}

function csvCell(v) {
  if (v === null || v === undefined) return ''
  let s = String(v)
  // Neutralize spreadsheet formula injection from vendor names / notes.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

const CSV_COLUMNS = [
  ['Receipt ID', r => r.id],
  ['Purchase Date', r => r.purchase_date],
  ['Time', r => (r.purchase_time ? String(r.purchase_time).slice(0, 5) : '')],
  ['Vendor', r => r.vendor],
  ['Location', r => r.location_name || (r.location_slug ? r.location_slug : 'Corporate')],
  ['Submitted By', r => r.submitted_by_name],
  ['Category', r => r.category],
  ['Business Purpose', r => r.business_purpose],
  ['Paid With', r => PAYMENT_METHODS[r.payment_method] || r.payment_method],
  ['Card Last 4', r => r.card_last4],
  ['Subtotal', r => r.subtotal],
  ['Tax', r => r.tax],
  ['Tip', r => r.tip],
  ['Total', r => r.total],
  ['Status', r => r.status],
  ['Needs Reimbursement', r => (r.payment_method === 'personal' && !r.reimbursed_at && r.status !== 'void' ? 'Yes' : '')],
  ['Reimbursed At', r => r.reimbursed_at],
  ['Reviewed By', r => r.reviewed_by_name],
  ['Reviewed At', r => r.reviewed_at],
  ['Void Reason', r => r.void_reason],
  ['Uploaded At', r => r.created_at],
  ['Pages', r => r.file_count],
  ['Notes', r => r.notes],
]

function toCsv(rows) {
  const lines = [CSV_COLUMNS.map(c => csvCell(c[0])).join(',')]
  for (const r of rows) lines.push(CSV_COLUMNS.map(c => csvCell(c[1](r))).join(','))
  return lines.join('\r\n') + '\r\n'
}

module.exports = {
  CATEGORIES, PAYMENT_METHODS, STATUSES, EDITABLE_FIELDS, FIELD_LABELS, SORTS,
  toMoney, toDate, toTime, sanitizePatch, missingForSubmit,
  isAccounting, canView, canEdit, canDelete, canVoid,
  mergeExtraction, diff, looksLikeSameReceipt, sortReceipts, toCsv, csvCell,
}
