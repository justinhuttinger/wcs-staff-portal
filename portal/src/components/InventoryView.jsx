import { useState, useEffect, useMemo, useCallback, useDeferredValue, Fragment } from 'react'
import {
  getInventoryItems, getInventoryCategories, getInventoryItemMovements,
  adjustInventoryItem, updateInventoryItem, lookupInventoryUpc,
  getInventoryInvoices, getInventoryMovements, createInventoryInvoice, parseInventoryInvoice, addInventoryInvoiceFiles,
  deleteInventoryInvoiceFile, addInventoryInvoiceItem,
  deleteInventoryInvoiceItem, receiveInventoryInvoice, deleteInventoryInvoice,
  startInventorySync, getInventorySyncStatus, getInventoryAudit, importInventoryCosts,
  getReorderLevels, setReorderLevel, getInventoryReceived,
} from '../lib/api'
import { LOCATION_OPTIONS } from '../config/locations'
import { exportCSV } from '../lib/export'
import { ListsBrowser, ListEditor } from './InventoryShoppingLists'
import ToolPage from './shell/ToolPage'
import './inventory.css'

// --- helpers ---
function fmtMoney(v) {
  if (v === null || v === undefined) return '—'
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}
function fmtQty(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}
function fmtDateTime(iso) {
  return iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'
}
// Summarize an invoice's line state for the Restock list: total/matched/received
// counts plus a single status label (Pending → Partial → Received, or read state).
function invoiceLineSummary(inv) {
  const lines = inv.items || []
  const matched = lines.filter(l => l.item_id).length
  const received = lines.filter(l => l.received).length
  let status = 'Pending'
  if (inv.parse_status === 'error') status = 'Read failed'
  else if (lines.length === 0) status = 'No items'
  else if (matched > 0 && received >= matched) status = 'Received'
  else if (received > 0) status = 'Partial'
  return { total: lines.length, matched, received, status }
}
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function daysAgoStr(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return toLocalDateStr(d)
}
// Role tiers, mirroring auth/src/middleware/role.js. 'custom' sits above lead
// but below manager, so custom-role members are blocked from the money views.
const ROLE_LEVELS = {
  front_desk: 0, personal_trainer: 0, team_member: 0,
  lead: 1,
  custom: 1,
  manager: 2,
  director: 3, corporate: 3, marketing: 3,
  admin: 4,
}
function monthStartStr(d = new Date()) {
  return toLocalDateStr(new Date(d.getFullYear(), d.getMonth(), 1))
}

const MOVEMENT_LABELS = {
  sale: 'Sale', return: 'Return', received: 'Received', adjustment: 'Stock Added', count: 'Count',
}
// Movement kinds split for the item-history Restock vs Sales filter.
const RESTOCK_KINDS = ['received', 'adjustment', 'count']
const SALES_KINDS = ['sale', 'return']

// Reorder points by ABC catalog category — an item lands on the To Order list
// when on-hand drops below the point for its category. Categories without a
// point (Merchandise, Tanning) are not reorder-tracked.
const REORDER_THRESHOLDS = { Drinks: 12, Snacks: 12, Supplements: 4 }
// How far back a depleted (0 / oversold) item must have sold to still count as
// worth reordering — dead stock that hasn't moved drops off the list.
const REORDER_SOLD_WINDOW_DAYS = 30
const ROW_PAGE = 100 // rows drawn before "Show more"

// Audit issue metadata — label + severity styling + what it means.
const AUDIT_ISSUES = {
  negative_margin: { label: 'Losing Money', cls: 'bg-red-50 text-red-700 border-red-200', desc: 'Cost is at or above the sale price' },
  selling_below_price: { label: 'Sold Below Price', cls: 'bg-red-50 text-red-700 border-red-200', desc: 'Actual sold price is under 90% of catalog price (heavy discounting)' },
  negative_stock: { label: 'Oversold', cls: 'bg-red-50 text-red-700 border-red-200', desc: 'Sold more than we had on record (on-hand is negative) — recount, and check for missed receiving or shrinkage' },
  low_margin: { label: 'Low Margin', cls: 'bg-amber-50 text-amber-700 border-amber-200', desc: 'Margin is under the threshold' },
  no_cost: { label: 'No Cost Data', cls: 'bg-amber-50 text-amber-700 border-amber-200', desc: 'Sells or holds stock but no invoice cost on file' },
  no_price: { label: 'No Price', cls: 'bg-amber-50 text-amber-700 border-amber-200', desc: 'No catalog price from ABC' },
  missing_upc: { label: 'No UPC', cls: 'bg-bg text-text-muted border-border', desc: 'Cannot be scanned on mobile' },
  no_category: { label: 'No Category', cls: 'bg-amber-50 text-amber-700 border-amber-200', desc: 'No ABC category — add one in ABC and it fixes on the next 3am sync' },
}

// Vendors we buy inventory from. "Other" covers anything one-off.
const VENDOR_OPTIONS = ['SportLife', 'Coke', 'Other']

const inputCls ='px-3 py-2 rounded-[10px] border border-border bg-surface text-sm text-text-primary focus:outline-none focus:border-text-muted w-full'
const btnPrimary = 'tp-btn tp-btn--red'
const btnGhost = 'tp-btn'

// "3:02 AM today" / "Dec 14, 3:02 AM" for the page eyebrow.
function fmtSyncTime(d) {
  if (!d) return ''
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return `${time} today`
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`
}

// Status chip for an Inventory-tab row: worst problem wins. `par` is the
// reorder point in effect (null = category not reorder-tracked).
function itemStatus(r, par, showMoney) {
  const qty = Number(r.qty_on_hand) || 0
  if (r._oversold) return { tone: 'red', label: 'Oversold' }
  if (showMoney && r.margin_pct != null && Number(r.margin_pct) < 0) return { tone: 'red', label: 'Losing money' }
  if (par != null && qty < par) return qty <= 0 ? { tone: 'red', label: 'Out' } : { tone: 'red', label: 'Order now' }
  if (qty <= 0) return { tone: 'grey', label: 'Out of stock' }
  if (r.abc_unit_price == null) return { tone: 'amber', label: 'No price' }
  if (r.unit_cost == null) return { tone: 'amber', label: 'No cost' }
  if (par != null && qty < par * 2) return { tone: 'amber', label: 'Low' }
  if (!r.upc) return { tone: 'grey', label: 'No UPC' }
  return { tone: 'green', label: 'Good' }
}
// Audit issue → shared tp-chip tone.
const AUDIT_TONE = {
  negative_margin: 'red', selling_below_price: 'red', negative_stock: 'red',
  low_margin: 'amber', no_cost: 'amber', no_price: 'amber', no_category: 'amber',
  missing_upc: 'grey',
}
const RESTOCK_STATUS_TONE = { Received: 'green', Partial: 'amber', Pending: 'grey', 'No items': 'grey', 'Read failed': 'red' }

function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className={`bg-surface rounded-2xl border border-border shadow-2xl w-full ${wide ? 'max-w-3xl' : 'max-w-md'} max-h-[85vh] flex flex-col p-5`}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4 shrink-0">
          <h3 className="text-lg font-bold text-text-primary">{title}</h3>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary p-1">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div className="overflow-y-auto min-h-0">{children}</div>
      </div>
    </div>
  )
}

// Adjust stock modal: add stock or set an exact counted quantity. Removals
// happen in ABC POS only, so the delta path accepts positive numbers.
// lockedMode ('delta' | 'count') fixes the action and hides the toggle — used
// by the Restock tab, where the Restock/Count banner already chose the mode
// (mirrors the mobile AdjustSheet lockedMode flow).
function AdjustModal({ item, onClose, onSaved, lockedMode = null }) {
  const [mode, setMode] = useState(lockedMode || 'delta') // delta (add) | count
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    const n = parseFloat(value)
    if (!Number.isFinite(n)) { setError('Enter a number'); return }
    if (mode === 'delta' && n <= 0) { setError('Enter a positive amount — removals are done in ABC'); return }
    if (mode === 'count' && n < 0) { setError('Count cannot be negative'); return }
    setSaving(true); setError('')
    try {
      const body = mode === 'count' ? { set_qty: n, note } : { qty_delta: n, note }
      const res = await adjustInventoryItem(item.id, body)
      onSaved(res.item)
      onClose()
    } catch (err) { setError(err.message) } finally { setSaving(false) }
  }

  const title = lockedMode === 'count' ? `Set count — ${item.item_name}`
    : lockedMode === 'delta' ? `Add stock — ${item.item_name}`
    : `Adjust — ${item.item_name}`

  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-xs text-text-muted mb-3">Current on hand: <span className="font-bold text-text-primary">{fmtQty(item.qty_on_hand)}</span></p>
      {!lockedMode && (
        <div className="flex gap-1 bg-bg rounded-lg p-1 mb-3">
          {[{ key: 'delta', label: 'Add stock' }, { key: 'count', label: 'Set exact count' }].map(m => (
            <button key={m.key} onClick={() => setMode(m.key)}
              className={`flex-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${mode === m.key ? 'bg-white text-text-primary shadow-sm' : 'text-text-muted hover:text-text-primary'}`}>
              {m.label}
            </button>
          ))}
        </div>
      )}
      <input
        type="number" step="any" min="0" autoFocus value={value} onChange={e => setValue(e.target.value)}
        placeholder={mode === 'count' ? 'Counted quantity' : 'Amount to add (e.g. 12)'}
        className={inputCls + ' mb-3'}
      />
      <input value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional)" className={inputCls + ' mb-3'} />
      <p className="text-[11px] text-text-muted mb-3">Removals aren't done here — sales and write-offs go through ABC POS.</p>
      {error && <p className="text-xs text-wcs-red mb-3">{error}</p>}
      <div className="flex justify-end gap-2">
        <button className={btnGhost} onClick={onClose}>Cancel</button>
        <button className={btnPrimary} onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
      </div>
    </Modal>
  )
}

// Admin-only item editor. Price stays read-only (it comes from ABC); cost is
// set here (or via received invoices) since ABC doesn't carry cost. UPC is
// editable to fix unscannable items.
function EditItemModal({ item, allClubs = false, onClose, onSaved }) {
  // Fan the cost/UPC out to every club's copy (matched by UPC). Without a UPC
  // there are no siblings to match, so it only ever touches this one row.
  const [applyAll, setApplyAll] = useState(allClubs && !!item.upc)
  const [cost, setCost] = useState(item.unit_cost != null ? String(item.unit_cost) : '')
  const [upc, setUpc] = useState(item.upc || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    let costVal = null
    if (cost.trim() !== '') {
      costVal = parseFloat(cost)
      if (!Number.isFinite(costVal) || costVal < 0) { setError('Cost must be a non-negative number'); return }
    }
    setSaving(true); setError('')
    try {
      const res = await updateInventoryItem(item.id, { unit_cost: costVal, upc: upc.trim(), apply_all_clubs: applyAll })
      onSaved(res.item, applyAll)
      onClose()
    } catch (err) { setError(err.message) } finally { setSaving(false) }
  }

  return (
    <Modal title={`Edit — ${item.item_name}`} onClose={onClose}>
      <div className="space-y-3">
        {item.upc ? (
          <label className="flex items-start gap-2 text-[11px] text-text-primary bg-wcs-red/5 border border-wcs-red/20 rounded-lg px-3 py-2 cursor-pointer">
            <input type="checkbox" checked={applyAll} onChange={e => setApplyAll(e.target.checked)} className="mt-0.5 accent-wcs-red" />
            <span>Apply to <span className="font-semibold">all clubs</span> — the cost and UPC you save apply to every club that carries this product.</span>
          </label>
        ) : allClubs && (
          <p className="text-[11px] text-text-muted bg-bg border border-border rounded-lg px-3 py-2">
            No UPC on file, so this edit only applies to this club's copy. Add a UPC to link it across clubs.
          </p>
        )}
        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1.5">Sale price (from ABC — read only)</span>
          <input value={fmtMoney(item.abc_unit_price)} disabled className={inputCls + ' opacity-60'} />
        </div>
        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1.5">Cost per item ($)</span>
          <input type="number" step="0.01" min="0" autoFocus value={cost} onChange={e => setCost(e.target.value)}
            placeholder="What you pay the vendor per unit" className={inputCls} />
          <p className="text-[11px] text-text-muted mt-1.5">Used for margin and profit math. Receiving an invoice for this item updates it too. Leave blank to clear.</p>
        </div>
        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1.5">UPC</span>
          <input value={upc} onChange={e => setUpc(e.target.value)} inputMode="numeric"
            placeholder="Barcode number" className={inputCls} />
        </div>
        {error && <p className="text-xs text-wcs-red">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  )
}

function HistoryModal({ item, onClose }) {
  const [movements, setMovements] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all') // all | restock | sales
  useEffect(() => {
    getInventoryItemMovements(item.id)
      .then(res => setMovements(res.movements || []))
      .catch(err => setError(err.message))
  }, [item.id])
  const shown = (movements || []).filter(m =>
    filter === 'all' ? true
    : filter === 'restock' ? RESTOCK_KINDS.includes(m.kind)
    : SALES_KINDS.includes(m.kind))
  const personOf = (m) => m.created_by_name || m.employee_name || (m.source === 'abc_pos' ? 'ABC POS' : '—')
  return (
    <Modal title={`History — ${item.item_name}`} onClose={onClose} wide>
      <div className="flex gap-1 bg-bg rounded-lg p-1 mb-3 w-fit">
        {[{ k: 'all', label: 'All' }, { k: 'restock', label: 'Restock' }, { k: 'sales', label: 'Sales' }].map(f => (
          <button key={f.k} onClick={() => setFilter(f.k)}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${filter === f.k ? 'bg-white text-text-primary shadow-sm' : 'text-text-muted hover:text-text-primary'}`}>
            {f.label}
          </button>
        ))}
      </div>
      {error && <p className="text-xs text-wcs-red">{error}</p>}
      {!movements && !error && <p className="text-sm text-text-muted">Loading...</p>}
      {movements && shown.length === 0 && <p className="text-sm text-text-muted">No {filter === 'all' ? 'sales or stock movements' : filter} yet.</p>}
      {shown.length > 0 && (
        <div className="max-h-[60vh] overflow-y-auto">
          <table className="tp-table">
            <thead className="sticky top-0">
              <tr>
                <th>When</th><th>Type</th><th>Club</th>
                <th className="n">Change</th><th className="n">Price</th>
                <th className="n">Cost</th><th>Person</th><th>Note</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(m => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(m.occurred_at)}</td>
                  <td>{MOVEMENT_LABELS[m.kind] || m.kind}</td>
                  <td className="capitalize inv-m">{m.location_slug || '—'}</td>
                  <td className={`n font-semibold ${Number(m.qty_delta) < 0 ? 'inv-red' : 'inv-green'}`}>
                    {Number(m.qty_delta) > 0 ? '+' : ''}{fmtQty(m.qty_delta)}
                  </td>
                  <td className="n">{fmtMoney(m.unit_price)}</td>
                  <td className="n">{fmtMoney(m.unit_cost)}</td>
                  <td>{personOf(m)}</td>
                  <td className="inv-m text-xs">{m.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}

// Searchable catalog-item picker used on invoice lines.
function ItemPicker({ items, value, onChange }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const selected = items.find(i => i.id === value)
  const matches = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return items.slice(0, 25)
    return items.filter(i =>
      (i.item_name || '').toLowerCase().includes(term) || (i.upc || '').includes(term)
    ).slice(0, 25)
  }, [items, q])
  return (
    <div className="relative">
      <input
        value={open ? q : (selected ? `${selected.item_name} (${selected.location_slug})` : q)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={e => { setQ(e.target.value); if (value) onChange(null) }}
        placeholder="Link catalog item (search name or UPC)"
        className={inputCls}
      />
      {open && (
        <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-surface border border-border rounded-lg shadow-xl max-h-52 overflow-y-auto">
          {matches.length === 0 && <p className="px-3 py-2 text-xs text-text-muted">No matches</p>}
          {matches.map(i => (
            <button key={i.id} type="button"
              onMouseDown={() => { onChange(i.id); setQ(''); setOpen(false) }}
              className="block w-full text-left px-3 py-2 text-sm hover:bg-bg">
              <span className="font-medium text-text-primary">{i.item_name}</span>
              <span className="text-xs text-text-muted ml-2">{i.location_slug}{i.upc ? ` · ${i.upc}` : ''}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// New invoice: only Vendor + Location are asked (location shown only when the
// user can restock into more than one club — invoices are always single-club).
// The invoice # and total auto-fill from the scanned invoice / its line items.
function InvoiceModal({ onClose, onCreated, locations = [], defaultSlug }) {
  const clubs = locations.length ? locations : ['salem']
  const [vendor, setVendor] = useState('SportLife')
  const [slug, setSlug] = useState(clubs.includes(defaultSlug) ? defaultSlug : clubs[0])
  const [files, setFiles] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (!vendor.trim()) { setError('Vendor is required'); return }
    setSaving(true); setError('')
    try {
      // No invoice #, date, total or notes — those come from the OCR read.
      const res = await createInventoryInvoice({ vendor: vendor.trim(), location_slug: slug }, files)
      let invoice = res.invoice
      if (files.length) {
        try { const p = await parseInventoryInvoice(invoice.id); invoice = p.invoice } catch (_) { /* keep manual entry */ }
      }
      // onCreated owns the next step (jump straight to the detail to review/receive)
      // — calling onClose() here would clobber that transition.
      onCreated(invoice)
    } catch (err) { setError(err.message) } finally { setSaving(false) }
  }

  return (
    <Modal title="New Invoice" onClose={onClose}>
      <div className="space-y-3">
        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1.5">Vendor</span>
          <select value={vendor} onChange={e => setVendor(e.target.value)} className={inputCls} autoFocus>
            {VENDOR_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        {clubs.length > 1 && (
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1.5">Location</span>
            <select value={slug} onChange={e => setSlug(e.target.value)} className={inputCls}>
              {clubs.map(s => <option key={s} value={s}>{LOCATION_OPTIONS.find(o => o.slug === s)?.label || s}</option>)}
            </select>
          </div>
        )}
        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1.5">Invoice pages (PDF or photos — attach all pages)</span>
          <input type="file" accept="application/pdf,image/*" multiple capture="environment"
            onChange={e => setFiles(Array.from(e.target.files || []))} className="text-xs text-text-muted" />
          {files.length > 0 && <p className="text-[11px] text-text-muted mt-1">{files.length} page(s) selected</p>}
        </div>
        <p className="text-[11px] text-text-muted">The invoice number and total fill in automatically once the invoice is read.</p>
        {error && <p className="text-xs text-wcs-red">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={saving}>{saving ? (files.length ? 'Reading invoice...' : 'Saving...') : 'Create Invoice'}</button>
        </div>
      </div>
    </Modal>
  )
}

// Per-line match controls for the desktop invoice review. A UPC field that a
// hardware barcode scanner can type into (it sends the digits + Enter), plus the
// name/UPC catalog search — no camera on desktop.
function LineMatcher({ line, items, onPickItem, onScanUpc }) {
  const [upc, setUpc] = useState('')
  return (
    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
      <form
        onSubmit={e => { e.preventDefault(); const c = upc.trim(); if (c) { onScanUpc(c); setUpc('') } }}
        className="flex gap-2"
      >
        <input
          value={upc} onChange={e => setUpc(e.target.value)} inputMode="numeric"
          placeholder="Scan or type UPC" className={inputCls}
        />
        <button type="submit" className={btnGhost}>Link</button>
      </form>
      <ItemPicker items={items} value={line.item_id} onChange={(id) => id && onPickItem(id)} />
    </div>
  )
}

// Invoice detail: line items + receive-into-stock. Loads its own catalog
// scoped to the invoice's club (corporate invoices search every club). Styled to
// mirror the mobile review sheet; the UPC field accepts a hardware scanner.
function InvoiceDetail({ invoice, onClose, onChanged }) {
  const [items, setItems] = useState([])
  const [lines, setLines] = useState(invoice.items || [])
  const [desc, setDesc] = useState('')
  const [qty, setQty] = useState('')
  const [cost, setCost] = useState('')
  const [linkedItem, setLinkedItem] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [files, setFiles] = useState(invoice.files || [])
  const [parsing, setParsing] = useState(false)
  const [receiving, setReceiving] = useState(false)
  const [result, setResult] = useState(null) // { applied, skipped } after receive

  useEffect(() => {
    getInventoryItems({ location_slug: invoice.location_slug || '' })
      .then(res => setItems(res.items || []))
      .catch(() => {})
  }, [invoice.id, invoice.location_slug])

  async function reparse() {
    setParsing(true); setError('')
    try {
      const res = await parseInventoryInvoice(invoice.id)
      setLines(res.invoice.items || [])
      setFiles(res.invoice.files || [])
      onChanged()
    } catch (err) { setError(err.message) } finally { setParsing(false) }
  }

  async function addPages(fileList) {
    const list = Array.from(fileList || [])
    if (!list.length) return
    setParsing(true); setError('')
    try {
      // Show the new page(s) immediately from the upload response so a flaky OCR
      // re-read can't hide them.
      const added = await addInventoryInvoiceFiles(invoice.id, list)
      if (added?.invoice?.files) setFiles(added.invoice.files)
      await reparse()
    } catch (err) { setError(err.message) } finally { setParsing(false) }
  }

  async function removePage(fileId) {
    try { await deleteInventoryInvoiceFile(invoice.id, fileId); setFiles(f => f.filter(x => x.id !== fileId)) }
    catch (err) { setError(err.message) }
  }

  async function relink(line, itemId) {
    setError('')
    try {
      await deleteInventoryInvoiceItem(invoice.id, line.id)
      const res = await addInventoryInvoiceItem(invoice.id, {
        item_id: itemId, description: line.description, quantity: Number(line.quantity), unit_cost: Number(line.unit_cost),
      })
      const picked = items.find(i => i.id === itemId)
      const newItem = { ...res.item, matched_item_name: picked?.item_name || null, matched_item_upc: picked?.upc || null }
      setLines(l => l.map(x => x.id === line.id ? newItem : x)); onChanged()
    } catch (err) { setError(err.message) }
  }

  // Link a line by UPC (hardware scanner or typed). Exact single match links.
  async function relinkByUpc(line, code) {
    setError('')
    try {
      const res = await lookupInventoryUpc(String(code).trim(), { location_slug: invoice.location_slug || '' })
      const matches = res.items || []
      if (matches.length === 0) { setError(`No catalog item for UPC ${code}.`); return }
      await relink(line, matches[0].id)
    } catch (err) { setError(err.message) }
  }

  async function addLine() {
    const q = parseFloat(qty), c = parseFloat(cost)
    if (!Number.isFinite(q) || q <= 0) { setError('Quantity must be positive'); return }
    if (!Number.isFinite(c) || c < 0) { setError('Unit cost is required'); return }
    setBusy(true); setError('')
    try {
      const res = await addInventoryInvoiceItem(invoice.id, {
        item_id: linkedItem, description: desc, quantity: q, unit_cost: c,
      })
      setLines(l => [...l, res.item])
      setDesc(''); setQty(''); setCost(''); setLinkedItem(null)
      onChanged()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function removeLine(lineId) {
    try {
      await deleteInventoryInvoiceItem(invoice.id, lineId)
      setLines(l => l.filter(x => x.id !== lineId))
      onChanged()
    } catch (err) { setError(err.message) }
  }

  async function receive() {
    setReceiving(true); setError('')
    try {
      const res = await receiveInventoryInvoice(invoice.id)
      onChanged()
      setResult(res) // { applied, skipped } → shows the done screen
    } catch (err) { setError(err.message) } finally { setReceiving(false) }
  }

  const itemName = (id) => items.find(i => i.id === id)?.item_name || '—'
  const unreceived = lines.filter(l => !l.received)
  const readyCount = unreceived.filter(l => l.item_id).length
  // Total is auto-calculated from the line items (qty × unit cost), not entered.
  const linesTotal = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_cost) || 0), 0)

  // Prominent full-modal loading while receiving — makes it obvious it's working.
  if (receiving) {
    return (
      <Modal title="Receiving…" onClose={() => {}}>
        <div className="text-center py-12">
          <div className="mx-auto w-10 h-10 border-4 border-border border-t-wcs-red rounded-full animate-spin mb-4" />
          <p className="text-sm font-semibold text-text-primary">Receiving into stock…</p>
          <p className="text-xs text-text-muted mt-1">Updating on-hand counts and item costs.</p>
        </div>
      </Modal>
    )
  }

  // Done screen with a clear close action.
  if (result) {
    return (
      <Modal title="Received" onClose={onClose}>
        <div className="text-center py-8">
          <div className="mx-auto w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mb-4">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-7 h-7 text-emerald-600"><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
          </div>
          <p className="text-lg font-bold text-text-primary">{result.applied} line(s) received into stock</p>
          {result.skipped > 0 && <p className="text-sm text-text-muted mt-1">{result.skipped} skipped (no linked catalog item)</p>}
          <button className={btnPrimary + ' mt-5'} onClick={onClose}>Close</button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title={`${invoice.vendor}${invoice.invoice_number ? ` #${invoice.invoice_number}` : ''}`} onClose={onClose} wide>
      <div className="flex items-center gap-3 text-xs text-text-muted mb-4 flex-wrap">
        {invoice.invoice_date && <span>{invoice.invoice_date}</span>}
        {linesTotal > 0 && <span>Total: <span className="font-semibold text-text-primary">{fmtMoney(linesTotal)}</span></span>}
        {invoice.location_slug && <span className="capitalize">{invoice.location_slug}</span>}
      </div>

      <div className="flex items-center gap-2 flex-wrap mb-4">
        {files.map((f, i) => (
          <span key={f.id} className="inline-flex items-center gap-1 text-xs bg-bg border border-border rounded-full px-2 py-1">
            <a href={f.file_link} target="_blank" rel="noreferrer" className="text-wcs-red font-semibold hover:underline">Page {f.page_no || i + 1}</a>
            <button type="button" onClick={() => removePage(f.id)} className="text-text-muted hover:text-wcs-red" title="Remove page">×</button>
          </span>
        ))}
        <label className="text-xs font-semibold text-wcs-red cursor-pointer hover:underline">
          + Add page
          <input type="file" accept="application/pdf,image/*" multiple className="hidden"
            onChange={e => addPages(e.target.files)} />
        </label>
        <button type="button" onClick={reparse} disabled={parsing || !files.length} className={btnGhost}>
          {parsing ? 'Reading...' : 'Re-read invoice'}
        </button>
      </div>

      {/* Lines as cards (mirrors the mobile review sheet) */}
      {lines.length === 0 && !parsing && (
        <p className="text-sm text-text-muted mb-4">No line items yet. Add a page and Re-read, or add a line below.</p>
      )}
      {lines.map(l => {
        const matchedName = l.matched_item_name || (l.item_id ? itemName(l.item_id) : null)
        return (
          <div key={l.id} className="border border-border rounded-xl p-3 mb-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-text-primary truncate">{matchedName || l.description || '—'}</p>
                {matchedName && (
                  <p className="text-xs text-text-muted truncate">
                    {l.matched_item_upc ? `UPC ${l.matched_item_upc}` : ''}
                    {l.description && l.description !== matchedName ? `${l.matched_item_upc ? ' · ' : ''}from “${l.description}”` : ''}
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className="font-bold text-text-primary">{fmtQty(l.quantity)} × {fmtMoney(l.unit_cost)}</p>
                <p className="text-xs text-text-muted">{fmtMoney(Number(l.quantity) * Number(l.unit_cost))}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
              {l.received ? (
                <span className="text-[10px] font-bold uppercase text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1.5 py-0.5">Received</span>
              ) : (
                <>
                  {!l.item_id && <span className="text-[10px] font-bold uppercase text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-1.5 py-0.5">Not linked</span>}
                  {l.match_source && (
                    <span className={`text-[10px] font-bold uppercase rounded-full px-1.5 py-0.5 border ${
                      l.match_confidence >= 0.85 ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : l.match_confidence >= 0.6 ? 'text-amber-700 bg-amber-50 border-amber-200'
                      : 'text-text-muted bg-bg border-border'}`}>
                      {l.match_source}{l.match_confidence != null ? ` ${Math.round(l.match_confidence * 100)}%` : ''}
                    </span>
                  )}
                  <button onClick={() => removeLine(l.id)} className="ml-auto text-xs font-semibold text-text-muted hover:text-wcs-red">Remove</button>
                </>
              )}
            </div>

            {!l.received && (
              <LineMatcher line={l} items={items} onPickItem={(id) => relink(l, id)} onScanUpc={(code) => relinkByUpc(l, code)} />
            )}
          </div>
        )
      })}

      <div className="bg-bg rounded-xl p-3 my-4">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-2">Add line item manually</p>
        <div className="space-y-2">
          <ItemPicker items={items} value={linkedItem} onChange={setLinkedItem} />
          <div className="grid grid-cols-3 gap-2">
            <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Description" className={inputCls} />
            <input type="number" step="any" value={qty} onChange={e => setQty(e.target.value)} placeholder="Qty" className={inputCls} />
            <input type="number" step="0.01" value={cost} onChange={e => setCost(e.target.value)} placeholder="Unit cost ($)" className={inputCls} />
          </div>
          <div className="flex justify-end">
            <button className={btnGhost} onClick={addLine} disabled={busy}>Add Line</button>
          </div>
        </div>
      </div>

      {error && <p className="text-xs text-wcs-red mb-3">{error}</p>}
      <div className="flex justify-between items-center">
        <p className="text-xs text-text-muted">Receiving adds each linked line to stock and updates the item's cost.</p>
        <button className={btnPrimary} onClick={receive} disabled={readyCount === 0}>
          Receive into Stock ({readyCount})
        </button>
      </div>
    </Modal>
  )
}

// Sortable column header. Click cycles: desc → asc → no sort.
function SortHeader({ label, col, sort, onSort, align = 'right' }) {
  const active = sort?.col === col
  return (
    <th className={align === 'right' ? 'n' : ''}>
      <button
        onClick={() => onSort(col)}
        className={`inv-sort${active ? ' is-on' : ''}`}
      >
        {label}
        <span className="w-2.5 inline-block">
          {active && (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-2.5 h-2.5">
              {sort.dir === 'desc'
                ? <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                : <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />}
            </svg>
          )}
        </span>
      </button>
    </th>
  )
}

export default function InventoryView({ onBack, location, isAdmin, user }) {
  // All-location roles see every club; everyone else is locked to the locations
  // on their staff profile (matches the backend scoping in routes/inventory.js).
  const canSeeAllClubs = isAdmin || ['corporate', 'marketing'].includes(user?.staff?.role)
  // The Inventory tile is lead+, but cost/margin data is manager+ on the server
  // (requireRole('manager') on /received, /summary, /shrinkage). Mirror that here
  // so a lead never sees a tab that would only 403. Unknown role names (an
  // admin-created custom role) fail closed, same as every other tile gate.
  const canSeeFinancials = ROLE_LEVELS[user?.staff?.role] >= ROLE_LEVELS.manager
  // Audit tab + cost/UPC edits + cost import: the 'inventory-audit' permission
  // (manager+ by default, adjustable in Roles & Permissions and per-person
  // overrides). Mirrors requireTile('inventory-audit') on the server.
  const canAudit = (user?.visible_tools || []).includes('inventory-audit')
  // Clubs this user may view/restock into. Invoices are always single-club.
  const accessibleSlugs = useMemo(() => {
    const all = LOCATION_OPTIONS.filter(o => o.slug !== 'all').map(o => o.slug)
    if (canSeeAllClubs) return all
    const mine = (user?.staff?.locations || [])
      .map(l => String(l.name || '').toLowerCase())
      .filter(s => all.includes(s))
    return mine.length ? mine : (all.includes(String(location || '').toLowerCase()) ? [String(location).toLowerCase()] : all)
  }, [canSeeAllClubs, user, location])

  // Club filter dropdown: restricted roles only get their own clubs (plus an
  // "All My Clubs" rollup when assigned more than one — the backend narrows
  // 'all' to their clubs anyway).
  const clubOptions = useMemo(() => {
    if (canSeeAllClubs) return LOCATION_OPTIONS
    const mine = LOCATION_OPTIONS.filter(o => accessibleSlugs.includes(o.slug))
    return mine.length > 1 ? [{ slug: 'all', label: 'All My Clubs' }, ...mine] : mine
  }, [canSeeAllClubs, accessibleSlugs])

  const [tab, setTab] = useState('items') // items | order | restock | received | audit (inventory-audit perm)
  // Within the To Order tab: 'all' = the computed reorder list, 'lists' = saved
  // shopping lists. Opening/creating a list swaps to a full-screen editor.
  const [orderView, setOrderView] = useState('all') // 'all' | 'lists'
  // To Order category filter: empty set = show all; otherwise only the picked ones.
  const [orderCats, setOrderCats] = useState(() => new Set())
  const [listScreen, setListScreen] = useState(null) // null | { id } | { new: true }
  const [listsRefresh, setListsRefresh] = useState(0) // bump to refetch the lists browser
  // Default to the widest view the user can see; single-club users land on their club.
  const [slug, setSlug] = useState(() =>
    canSeeAllClubs || accessibleSlugs.length > 1 ? 'all' : (accessibleSlugs[0] || 'all'))
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [categories, setCategories] = useState([])
  const [items, setItems] = useState([])
  const [itemsLoading, setItemsLoading] = useState(true)
  const [orderItems, setOrderItems] = useState([]) // items carrying sold_in_range over the reorder window, for the To Order tab
  // Per-club, per-category reorder points from the DB (keyed `${slug}|${category}`);
  // REORDER_THRESHOLDS is the fallback when a club/category has no saved row.
  const [reorderLevels, setReorderLevels] = useState({})
  const [reorderEditor, setReorderEditor] = useState(false) // manager editor modal open
  const [reorderDraft, setReorderDraft] = useState({}) // category -> string input
  const [reorderSaving, setReorderSaving] = useState(false)
  const [reorderMsg, setReorderMsg] = useState('')
  const [invoices, setInvoices] = useState([])
  const [movements, setMovements] = useState([])
  const [sort, setSort] = useState(null) // { col, dir: 'desc' | 'asc' } | null
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [modal, setModal] = useState(null) // { adjust } | { history } | { newInvoice } | { invoice }
  const [syncStatus, setSyncStatus] = useState(null)
  const [syncBusy, setSyncBusy] = useState(false)
  const [audit, setAudit] = useState(null) // { items, scanned, min_margin, days }
  const [auditIssueFilter, setAuditIssueFilter] = useState('all_items') // all_items | issues | <issue key>
  const [auditSearch, setAuditSearch] = useState('')
  const [costImporting, setCostImporting] = useState(false)
  const [costImportMsg, setCostImportMsg] = useState('')
  const [oversoldOnly, setOversoldOnly] = useState(false)
  // Restock tab: are we receiving a shipment (add stock + invoices) or counting
  // (set exact on-hand)? Mirrors the mobile front-door chooser. The picker below
  // searches the catalog and adjusts one item at a time in the chosen mode.
  const [restockMode, setRestockMode] = useState('restock') // 'restock' | 'count'
  const [restockSearch, setRestockSearch] = useState('')
  const [restockHistoryOpen, setRestockHistoryOpen] = useState(false) // collapsed history dropdown
  // Received tab: what came IN over a date range, valued at cost and at retail.
  const [received, setReceived] = useState(null) // { by_category, by_item, by_location, totals }
  const [receivedFrom, setReceivedFrom] = useState(monthStartStr())
  const [receivedTo, setReceivedTo] = useState(toLocalDateStr(new Date()))
  const [receivedSource, setReceivedSource] = useState('') // '' | invoice | manual
  const [receivedOpenCat, setReceivedOpenCat] = useState('') // expanded category drilldown

  const loadItems = useCallback(() => {
    setItemsLoading(true)
    getInventoryItems({ location_slug: slug === 'all' ? '' : slug })
      .then(res => setItems(res.items || []))
      .catch(err => setError(err.message))
      .finally(() => setItemsLoading(false))
  }, [slug])

  useEffect(() => { loadItems() }, [loadItems])
  useEffect(() => {
    getInventoryCategories().then(res => setCategories(res.categories || [])).catch(() => {})
    getInventorySyncStatus().then(setSyncStatus).catch(() => {})
  }, [])

  useEffect(() => {
    if (tab === 'audit') {
      setLoading(true)
      getInventoryAudit({ location_slug: slug === 'all' ? '' : slug, include_clean: 1 })
        .then(setAudit)
        .catch(err => setError(err.message))
        .finally(() => setLoading(false))
    } else if (tab === 'order') {
      // Pull per-club items with units sold over the reorder window so depleted
      // items can be filtered to ones that actually still sell, plus the saved
      // per-club reorder levels (fall back to REORDER_THRESHOLDS when absent).
      setLoading(true)
      Promise.all([
        getInventoryItems({
          location_slug: slug === 'all' ? '' : slug,
          from: daysAgoStr(REORDER_SOLD_WINDOW_DAYS),
          to: toLocalDateStr(new Date()),
        }),
        getReorderLevels({ location_slug: slug === 'all' ? '' : slug }).catch(() => ({ levels: [] })),
      ])
        .then(([itemsRes, levelsRes]) => {
          setOrderItems(itemsRes.items || [])
          const map = {}
          for (const l of levelsRes.levels || []) map[`${l.location_slug}|${l.category}`] = l.reorder_point
          setReorderLevels(map)
        })
        .catch(err => setError(err.message))
        .finally(() => setLoading(false))
    } else if (tab === 'restock') {
      setLoading(true)
      Promise.all([getInventoryInvoices(), getInventoryMovements()])
        .then(([inv, mv]) => { setInvoices(inv.invoices || []); setMovements(mv.movements || []) })
        .catch(err => setError(err.message))
        .finally(() => setLoading(false))
    } else if (tab === 'received' && canSeeFinancials) {
      setLoading(true)
      getInventoryReceived({
        location_slug: slug === 'all' ? '' : slug,
        from: receivedFrom, to: receivedTo, source: receivedSource,
      })
        .then(setReceived)
        .catch(err => setError(err.message))
        .finally(() => setLoading(false))
    }
  }, [tab, slug, receivedFrom, receivedTo, receivedSource, canSeeFinancials])

  async function syncNow() {
    setSyncBusy(true); setError('')
    try {
      await startInventorySync('all', slug === 'all' ? undefined : slug)
      setTimeout(() => getInventorySyncStatus().then(setSyncStatus).catch(() => {}), 3000)
    } catch (err) { setError(err.message) } finally { setSyncBusy(false) }
  }

  // Click a sortable header: desc → asc → clear.
  function cycleSort(col) {
    setSort(s => {
      if (!s || s.col !== col) return { col, dir: 'desc' }
      if (s.dir === 'desc') return { col, dir: 'asc' }
      return null
    })
  }
  const SORT_VALUE = {
    sold: i => Number(i.sold_in_range),
    on_hand: i => Number(i.qty_on_hand),
  }

  // Categories offered in the reorder-level editor: the default-tracked ones,
  // plus any category present in the catalog or already carrying a saved level.
  const editorCategories = useMemo(() => {
    const set = new Set(Object.keys(REORDER_THRESHOLDS))
    for (const c of categories) if (c) set.add(c)
    for (const k of Object.keys(reorderLevels)) {
      const cat = k.split('|')[1]
      if (cat) set.add(cat)
    }
    return [...set].sort()
  }, [categories, reorderLevels])

  function openReorderEditor() {
    const draft = {}
    for (const cat of editorCategories) {
      const v = reorderLevelFor(slug, cat)
      draft[cat] = v == null ? '' : String(v)
    }
    setReorderDraft(draft)
    setReorderMsg('')
    setReorderEditor(true)
  }

  async function saveReorderLevels() {
    setReorderSaving(true)
    setReorderMsg('')
    try {
      // Only push categories whose value actually changed from the effective one.
      const changes = []
      for (const cat of editorCategories) {
        const cur = reorderLevelFor(slug, cat)
        const curStr = cur == null ? '' : String(cur)
        const nextStr = String(reorderDraft[cat] ?? '').trim()
        if (nextStr === curStr) continue
        const point = nextStr === '' ? null : Number(nextStr)
        if (point != null && (!Number.isFinite(point) || point < 0)) {
          throw new Error(`${cat}: enter a non-negative number`)
        }
        changes.push({ category: cat, reorder_point: point })
      }
      for (const ch of changes) {
        await setReorderLevel({ location_slug: slug, category: ch.category, reorder_point: ch.reorder_point })
      }
      setReorderLevels(prev => {
        const next = { ...prev }
        for (const ch of changes) {
          const key = `${slug}|${ch.category}`
          if (ch.reorder_point == null) delete next[key]
          else next[key] = ch.reorder_point
        }
        return next
      })
      setReorderEditor(false)
    } catch (err) {
      setReorderMsg(err.message)
    }
    setReorderSaving(false)
  }

  // On the All-clubs view we show one consolidated row per product (same UPC):
  // on-hand and units-sold sum across clubs, price/cost are shared. Each row
  // keeps its underlying per-club items in `_members` for edit/adjust actions.
  // When a club is selected, every item is its own singleton row.
  const itemRows = useMemo(() => {
    const mk = (members) => {
      const rep = members[0]
      const price = Number(rep.abc_unit_price)
      const cost = Number(rep.unit_cost)
      const qty = members.reduce((s, m) => s + (Number(m.qty_on_hand) || 0), 0)
      const sold = members.reduce((s, m) => s + (Number(m.sold_in_range) || 0), 0)
      return {
        id: rep.id,
        item_name: rep.item_name,
        upc: rep.upc,
        category: rep.category,
        location_slug: rep.location_slug,
        abc_unit_price: rep.abc_unit_price,
        unit_cost: rep.unit_cost,
        margin_pct: rep.unit_cost == null || rep.unit_cost === '' ? null
          : Number.isFinite(price) && Number.isFinite(cost) && price > 0
          ? +(((price - cost) / price) * 100).toFixed(1)
          : (members.length === 1 ? rep.margin_pct : null),
        qty_on_hand: qty,
        sold_in_range: sold,
        _members: members,
        _consolidated: members.length > 1 || slug === 'all',
        _clubCount: members.length,
        _oversold: members.some(m => Number(m.qty_on_hand) < 0),
      }
    }
    if (slug !== 'all') return items.map(i => mk([i]))
    const byProduct = new Map()
    for (const i of items) {
      const key = i.upc ? `upc:${i.upc}` : `id:${i.id}`
      if (!byProduct.has(key)) byProduct.set(key, [])
      byProduct.get(key).push(i)
    }
    return [...byProduct.values()].map(mk)
  }, [items, slug])

  // Oversold = sold more than we had on record (qty_on_hand < 0). Someone rang
  // up a sale ABC has, but stock says we didn't have it — a count/theft flag.
  // For a consolidated row, any club going negative flags the whole product so
  // summing across clubs can't mask it.
  // The catalog runs to thousands of rows, so the table filters off a deferred
  // copy of the search box (typing stays instant) and draws a page at a time.
  const deferredSearch = useDeferredValue(search)
  const [shown, setShown] = useState(ROW_PAGE)
  useEffect(() => { setShown(ROW_PAGE) }, [deferredSearch, category, sort, oversoldOnly, slug, tab, auditSearch])
  const oversoldCount = useMemo(() => itemRows.filter(r => r._oversold).length, [itemRows])

  const filteredItems = useMemo(() => {
    const term = deferredSearch.trim().toLowerCase()
    let list = itemRows.filter(r => {
      if (oversoldOnly && !r._oversold) return false
      if (category && r.category !== category) return false
      if (term && !((r.item_name || '').toLowerCase().includes(term) || (r.upc || '').includes(term))) return false
      return true
    })
    if (sort && SORT_VALUE[sort.col]) {
      const get = SORT_VALUE[sort.col]
      const dir = sort.dir === 'desc' ? -1 : 1
      list = [...list].sort((a, b) => {
        const av = get(a), bv = get(b)
        const aBad = !Number.isFinite(av), bBad = !Number.isFinite(bv)
        if (aBad && bBad) return 0
        if (aBad) return 1 // missing values always sink to the bottom
        if (bBad) return -1
        return (av - bv) * dir
      })
    }
    return list
  }, [itemRows, deferredSearch, category, sort, oversoldOnly])

  // The reorder point in effect for an item's club + category: a saved per-club
  // level if one exists, else the category default (REORDER_THRESHOLDS). Null =
  // category is not reorder-tracked.
  const reorderLevelFor = useCallback((itemSlug, cat) => {
    if (!cat) return null
    const saved = reorderLevels[`${itemSlug}|${cat}`]
    if (saved != null) return Number(saved)
    return REORDER_THRESHOLDS[cat] ?? null
  }, [reorderLevels])

  // To Order tab: per-club items (never consolidated) below their category's
  // reorder point. A depleted item (on-hand <= 0) only qualifies if it sold in
  // the reorder window, so discontinued stock doesn't sit on the list forever.
  const toOrderRows = useMemo(() => {
    const term = search.trim().toLowerCase()
    const rows = orderItems.filter(it => {
      const threshold = reorderLevelFor(it.location_slug, it.category)
      if (threshold == null) return false
      const qty = Number(it.qty_on_hand) || 0
      if (qty >= threshold) return false
      if (qty <= 0 && !(Number(it.sold_in_range) > 0)) return false
      if (term && !((it.item_name || '').toLowerCase().includes(term) || (it.upc || '').includes(term))) return false
      return true
    })
    // Most urgent first: lowest on-hand (oversold/out on top), then by name.
    return [...rows].sort((a, b) =>
      (Number(a.qty_on_hand) || 0) - (Number(b.qty_on_hand) || 0) ||
      (a.item_name || '').localeCompare(b.item_name || ''))
  }, [orderItems, search, reorderLevelFor])

  // Categories present in the order list (for the filter pills), stable across
  // the category selection so pills don't disappear when you pick one.
  const orderCategories = useMemo(
    () => [...new Set(toOrderRows.map(r => r.category).filter(Boolean))].sort(),
    [toOrderRows]
  )
  // Rows actually shown: no categories picked = all; otherwise only picked ones.
  const displayedOrderRows = useMemo(
    () => (orderCats.size === 0 ? toOrderRows : toOrderRows.filter(r => orderCats.has(r.category))),
    [toOrderRows, orderCats]
  )

  const lastSync = useMemo(() => {
    const rows = syncStatus?.status || []
    const ts = rows.filter(r => r.kind === 'pos' && r.last_synced_at).map(r => new Date(r.last_synced_at).getTime())
    return ts.length ? new Date(Math.max(...ts)) : null
  }, [syncStatus])

  // Reorder point for a table row: per-club for a single item, summed across
  // clubs for a consolidated row. Null if any member's category isn't tracked.
  const rowPar = useCallback((r) => {
    let total = 0
    for (const m of r._members || [r]) {
      const t = reorderLevelFor(m.location_slug, m.category)
      if (t == null) return null
      total += t
    }
    return total
  }, [reorderLevelFor])

  // Headline numbers — all derived from the catalog already loaded for the
  // Inventory tab (no extra requests).
  const kpis = useMemo(() => {
    let below = 0, out = 0, value = 0, noCost = 0
    for (const i of items) {
      const q = Number(i.qty_on_hand) || 0
      const t = reorderLevelFor(i.location_slug, i.category)
      if (t != null && q < t) below++
      if (q === 0) out++
      if (q > 0) {
        const c = Number(i.unit_cost)
        if (i.unit_cost == null || !Number.isFinite(c)) noCost++
        else value += q * c
      }
    }
    return {
      inStock: itemRows.filter(r => Number(r.qty_on_hand) > 0).length,
      categories: new Set(itemRows.map(r => r.category).filter(Boolean)).size,
      below, out, value, noCost,
    }
  }, [items, itemRows, reorderLevelFor])

  // Restock tab: one date-ordered activity feed combining invoice uploads and
  // manual stock adjustments, filtered to the chosen club. Person is its own
  // column (no grouping). Each entry is normalized to a common shape.
  const restockFeed = useMemo(() => {
    const entries = []
    for (const inv of invoices) {
      if (slug !== 'all' && inv.location_slug !== slug) continue
      entries.push({ kind: 'invoice', id: `inv:${inv.id}`, at: inv.created_at,
        person: inv.created_by_name || 'Unknown', location_slug: inv.location_slug, invoice: inv })
    }
    for (const m of movements) {
      if (slug !== 'all' && m.location_slug !== slug) continue
      entries.push({ kind: 'adjustment', id: `mv:${m.id}`, at: m.occurred_at,
        person: m.created_by_name || 'Unknown', location_slug: m.location_slug, movement: m })
    }
    return entries.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0))
  }, [invoices, movements, slug])

  // Restock-tab item picker: search the catalog (name or UPC) for the one item
  // to add stock to / count. These are raw per-club rows (directly adjustable),
  // so on the all-clubs view a product appears once per club — the club column
  // disambiguates. Needs a search term so we never dump the whole catalog.
  const restockPickerItems = useMemo(() => {
    const term = restockSearch.trim().toLowerCase()
    if (term.length < 2) return []
    return items.filter(i =>
      (i.item_name || '').toLowerCase().includes(term) || (i.upc || '').toLowerCase().includes(term)
    ).slice(0, 25)
  }, [items, restockSearch])

  // Audit rows: on the All-clubs view, consolidate each product (same UPC) into
  // one row — union its issues, sum on-hand/sold — mirroring the Inventory tab.
  // Audit edits default to every club (apply_all_clubs), toggleable in the modal.
  const auditRows = useMemo(() => {
    const list = audit?.items || []
    if (slug !== 'all') return list.map(i => ({ ...i, _members: [i], _consolidated: false }))
    const byKey = new Map()
    for (const i of list) {
      const key = i.upc ? `upc:${i.upc}` : `id:${i.id}`
      if (!byKey.has(key)) byKey.set(key, [])
      byKey.get(key).push(i)
    }
    return [...byKey.values()].map(members => {
      const rep = members[0]
      return {
        ...rep,
        issues: [...new Set(members.flatMap(m => m.issues || []))],
        qty_on_hand: members.reduce((s, m) => s + (Number(m.qty_on_hand) || 0), 0),
        sold_units: members.reduce((s, m) => s + (Number(m.sold_units) || 0), 0),
        _members: members,
        _consolidated: members.length > 1,
        _clubCount: members.length,
      }
    })
  }, [audit, slug])

  // Audit rows after the search box + the active filter tile (All Items / Issues only / a specific
  // issue). Shared by the table and the CSV export.
  const filteredAuditRows = useMemo(() => {
    const term = auditSearch.trim().toLowerCase()
    return auditRows.filter(i =>
      (!term || (i.item_name || '').toLowerCase().includes(term) || (i.upc || '').includes(term))
      && (auditIssueFilter === 'all_items' ? true
        : auditIssueFilter === 'issues' ? (i.issues?.length > 0)
          : i.issues?.includes(auditIssueFilter))
    )
  }, [auditRows, auditIssueFilter, auditSearch])

  // Export the filtered audit rows — one line per product (not per club). Cost is
  // shared across clubs (by UPC), so the import fans a single new_cost out to
  // every club's copy. Products with no UPC can't be consolidated, so on the
  // all-clubs view they already appear as their own per-club rows.
  function exportAudit() {
    const header = ['item_id', 'item_name', 'upc', 'category', 'clubs', 'price', 'current_cost', 'new_cost', 'issues']
    const rows = [header]
    for (const r of filteredAuditRows) {
      rows.push([
        r.id, r.item_name, r.upc || '', r.category || '',
        r._consolidated ? `${r._clubCount} clubs` : (r.location_slug || ''),
        r.abc_unit_price ?? '', r.unit_cost ?? '', '', (r.issues || []).join('|'),
      ])
    }
    const scope = auditIssueFilter === 'all_items' ? 'all' : auditIssueFilter === 'issues' ? 'issues' : auditIssueFilter
    exportCSV(rows, `inventory-audit-${scope}-${slug}-${toLocalDateStr(new Date())}`)
  }

  // Export the Received rollup: one line per category, then one per item, so the
  // category totals Justin reads off the screen are the same ones in the file.
  function exportReceived() {
    const header = ['level', 'category', 'item', 'upc', 'club', 'units', 'cost_value', 'retail_value', 'markup_value', 'margin_pct', 'units_missing_cost', 'units_missing_price']
    const rows = [header]
    for (const c of received?.by_category || []) {
      rows.push(['category', c.category, '', '', '', c.units, c.cost_value, c.retail_value, c.markup_value, c.margin_pct ?? '', c.units_no_cost, c.units_no_price])
    }
    for (const i of received?.by_item || []) {
      rows.push(['item', i.category, i.item_name || '', i.item_upc || '', i.location_slug || '', i.units, i.cost_value, i.retail_value, i.markup_value, i.margin_pct ?? '', i.units_no_cost, i.units_no_price])
    }
    exportCSV(rows, `inventory-received-${slug}-${receivedFrom}-to-${receivedTo}`)
  }

  // Re-upload a filled-in audit CSV to set costs in bulk. Reads item_id + new_cost.
  async function handleCostImport(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-selecting the same file
    if (!file) return
    setCostImporting(true); setCostImportMsg(''); setError('')
    try {
      const r = await importInventoryCosts(file)
      const parts = [`Updated ${r.updated} item${r.updated === 1 ? '' : 's'}`]
      if (r.skipped_blank) parts.push(`${r.skipped_blank} blank skipped`)
      if (r.invalid) parts.push(`${r.invalid} invalid`)
      if (r.not_found) parts.push(`${r.not_found} not found`)
      setCostImportMsg(parts.join(' · '))
      getInventoryAudit({ location_slug: slug === 'all' ? '' : slug, include_clean: 1 }).then(setAudit).catch(() => {})
      loadItems()
    } catch (err) {
      setError(err.message)
    } finally {
      setCostImporting(false)
    }
  }

  const onItemSaved = (updated) => setItems(list => list.map(i => i.id === updated.id ? { ...i, ...updated } : i))
  const refreshInvoices = () => {
    getInventoryInvoices().then(res => setInvoices(res.invoices || [])).catch(() => {})
    getInventoryMovements().then(res => setMovements(res.movements || [])).catch(() => {})
  }

  // Inventory-tab CSV export (the rows currently shown).
  function exportItems() {
    const header = ['item', 'upc', 'category', slug === 'all' ? 'clubs' : 'club', 'on_hand', 'reorder_point', 'price',
      ...(canSeeFinancials ? ['cost', 'margin_pct'] : []), 'status']
    const rows = [header]
    for (const r of filteredItems) {
      const par = rowPar(r)
      rows.push([
        r.item_name, r.upc || '', r.category || '', r._consolidated ? `${r._clubCount} clubs` : (r.location_slug || ''),
        r.qty_on_hand, par ?? '', r.abc_unit_price ?? '',
        ...(canSeeFinancials ? [r.unit_cost ?? '', r.margin_pct ?? ''] : []),
        itemStatus(r, par, canSeeFinancials).label,
      ])
    }
    exportCSV(rows, `inventory-${slug}-${toLocalDateStr(new Date())}`)
  }

  // Full-screen list editor — its own screen (like the form builder), replacing
  // the inventory chrome while creating or editing a shopping list.
  if (listScreen) {
    return (
      <ListEditor
        slug={slug}
        listId={listScreen.id || null}
        onBack={() => { setListScreen(null); setListsRefresh(n => n + 1) }}
      />
    )
  }

  return (
    <ToolPage
      className="inv"
      eyebrow={isAdmin && lastSync
        ? `Synced from ABC · ${fmtSyncTime(lastSync)}`
        : `${clubOptions.find(o => o.slug === slug)?.label || 'All clubs'} · Retail stock`}
      title="Inventory"
      actions={<>
        <select value={slug} onChange={e => setSlug(e.target.value)} className="tp-input inv-club" aria-label="Club">
          {clubOptions.map(o => <option key={o.slug} value={o.slug}>{o.label}</option>)}
        </select>
        <button onClick={exportItems} disabled={itemsLoading || filteredItems.length === 0} className="tp-btn" title="Export the Inventory list as CSV">Export</button>
        {isAdmin && <button onClick={syncNow} disabled={syncBusy} className="tp-btn">{syncBusy ? 'Starting...' : 'Sync now'}</button>}
        <button onClick={() => setModal({ newInvoice: true })} className="tp-btn tp-btn--red">+ Receive stock</button>
      </>}
      tabs={[
        { key: 'items', label: 'Inventory', count: itemsLoading ? null : itemRows.length },
        { key: 'order', label: 'To order', count: orderItems.length ? toOrderRows.length : null },
        { key: 'restock', label: 'Restock' },
        ...(canSeeFinancials ? [{ key: 'received', label: 'Received' }] : []),
        ...(canAudit ? [{ key: 'audit', label: 'Audit', count: audit ? auditRows.filter(i => i.issues?.length > 0).length : null }] : []),
      ]}
      tab={tab}
      onTab={setTab}
      tabsRight={(tab === 'items' || (tab === 'order' && orderView === 'all')) && (
        <>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search items or UPC" className="tp-input inv-search" aria-label="Search items" />
          {tab === 'items' && categories.length > 0 && (
            <select value={category} onChange={e => setCategory(e.target.value)} className="tp-input" aria-label="Category">
              <option value="">All categories</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </>
      )}
    >
      {/* Headline numbers — from the loaded catalog for the selected club. */}
      <div className="tp-kpis">
        <div className="tp-card tp-kpi">
          <div className="tp-kpi__l">Items in stock</div>
          <b className="tp-kpi__v">{itemsLoading ? '—' : kpis.inStock.toLocaleString()}</b>
          <div className="tp-kpi__s">{itemsLoading ? '' : `across ${kpis.categories} ${kpis.categories === 1 ? 'category' : 'categories'}`}</div>
        </div>
        <div className={`tp-card tp-kpi${kpis.below > 0 ? ' inv-kpi--red' : ''}`}>
          <div className="tp-kpi__l">Need ordering</div>
          <b className="tp-kpi__v">{itemsLoading ? '—' : kpis.below.toLocaleString()}</b>
          <div className="tp-kpi__s">below reorder point{slug === 'all' ? ' (per club)' : ''}</div>
        </div>
        {canSeeFinancials ? (
          <div className="tp-card tp-kpi">
            <div className="tp-kpi__l">Stock value</div>
            <b className="tp-kpi__v">{itemsLoading ? '—' : kpis.value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}</b>
            <div className="tp-kpi__s">at cost{kpis.noCost > 0 ? ` · ${kpis.noCost} in stock without cost` : ''}</div>
          </div>
        ) : (
          <div className="tp-card tp-kpi">
            <div className="tp-kpi__l">Out of stock</div>
            <b className="tp-kpi__v">{itemsLoading ? '—' : kpis.out.toLocaleString()}</b>
            <div className="tp-kpi__s">on hand is 0</div>
          </div>
        )}
        <div className={`tp-card tp-kpi${oversoldCount > 0 ? ' inv-kpi--red' : ''}`}>
          <div className="tp-kpi__l">Oversold</div>
          <b className="tp-kpi__v">{itemsLoading ? '—' : oversoldCount.toLocaleString()}</b>
          <div className="tp-kpi__s">sold more than on record</div>
        </div>
      </div>

      {error && <p className="inv-error">{error}</p>}

      {/* === Items tab === */}
      {tab === 'items' && (
        <>
          {/* Oversold filter — only sellable retail items are in the module, so a
              negative on-hand here means a real oversell. */}
          {oversoldCount > 0 && (
            <div className="inv-toolbar">
              <button
                onClick={() => setOversoldOnly(v => !v)}
                className={`tp-chip inv-chipbtn ${oversoldOnly ? 'is-on' : 'tp-chip--red'}`}
              >
                {oversoldOnly ? `Showing ${oversoldCount} oversold · show all` : `${oversoldCount} oversold — show only these`}
              </button>
            </div>
          )}
          <div className="tp-card inv-tablecard">
            {itemsLoading ? (
              <p className="tp-empty">Loading items...</p>
            ) : filteredItems.length === 0 ? (
              <div className="tp-empty">
                <p className="mb-2">No items yet{items.length === 0 ? ' — the ABC catalog hasn’t been synced.' : ' for this filter.'}</p>
                {items.length === 0 && isAdmin && <button onClick={syncNow} disabled={syncBusy} className={btnPrimary}>Run first sync from ABC</button>}
              </div>
            ) : (
              <div className="inv-scroll">
                <table className="tp-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Category</th>
                      <SortHeader label={slug === 'all' ? 'On hand (all) / reorder' : 'On hand / reorder'} col="on_hand" sort={sort} onSort={cycleSort} />
                      <th className="n">Price</th>
                      {canSeeFinancials && <th className="n">Cost</th>}
                      {canSeeFinancials && <th className="n">Margin</th>}
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.slice(0, shown).map(i => {
                      const qty = Number(i.qty_on_hand) || 0
                      const par = rowPar(i)
                      const st = itemStatus(i, par, canSeeFinancials)
                      const barTone = par == null ? null : qty < par ? 'red' : qty < par * 2 ? 'amber' : 'green'
                      const barW = par == null || par <= 0 ? 0 : Math.max(0, Math.min(100, (qty / (par * 2)) * 100))
                      // Row click opens the item's movement history (per-club rows only).
                      const clickable = !i._consolidated
                      return (
                        <tr key={i.id} className={clickable ? 'is-click' : ''}
                          onClick={clickable ? () => setModal({ history: i._members[0] }) : undefined}
                          title={clickable ? 'View history' : undefined}>
                          <td>
                            <b>{i.item_name}</b>
                            <span className="inv-sub">
                              {i.upc ? `UPC ${i.upc}` : 'No UPC'}
                              {i._consolidated && i._clubCount > 1 && ` · ${i._clubCount} clubs`}
                            </span>
                          </td>
                          <td className="inv-m">{i.category || '—'}</td>
                          <td className="n">
                            <span className="inv-stock">
                              {barTone && <span className="inv-stock__bar"><i className={`inv-tone--${barTone}`} style={{ width: `${barW}%` }} /></span>}
                              <b className={qty < 0 ? 'inv-red' : qty === 0 ? 'inv-mute' : ''}>{fmtQty(i.qty_on_hand)}</b>
                              <span className="inv-par">/ {par == null ? '—' : fmtQty(par)}</span>
                            </span>
                          </td>
                          <td className="n">{fmtMoney(i.abc_unit_price)}</td>
                          {canSeeFinancials && <td className={`n${i.unit_cost == null ? ' inv-m' : ''}`}>{fmtMoney(i.unit_cost)}</td>}
                          {canSeeFinancials && (
                            <td className={`n${i.margin_pct == null ? ' inv-m' : Number(i.margin_pct) < 0 ? ' inv-red' : ''}`}>
                              {i.margin_pct != null ? `${i.margin_pct}%` : '—'}
                            </td>
                          )}
                          <td><span className={`tp-chip tp-chip--${st.tone}`}>{st.label}</span></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {filteredItems.length > shown && (
                  <div className="inv-more">
                    <span>Showing {shown.toLocaleString()} of {filteredItems.length.toLocaleString()}</span>
                    <button type="button" className="tp-btn" onClick={() => setShown(n => n + ROW_PAGE * 2)}>Show more</button>
                    <button type="button" className="tp-btn" onClick={() => setShown(filteredItems.length)}>Show all</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* === To Order tab === */}
      {tab === 'order' && (
        <>
          {/* All (computed reorder list) vs Lists (saved shopping lists) toggle,
              with per-category filter pills inline on the All view. */}
          <div className="inv-toolbar inv-toolbar--split">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="tp-seg">
                {[{ key: 'all', label: 'All' }, { key: 'lists', label: 'Lists' }].map(v => (
                  <button key={v.key} onClick={() => setOrderView(v.key)}
                    className={orderView === v.key ? 'is-on' : ''}>
                    {v.label}
                  </button>
                ))}
              </div>
              {orderView === 'all' && orderCategories.map(cat => {
                const on = orderCats.has(cat)
                return (
                  <button
                    key={cat}
                    onClick={() => setOrderCats(prev => {
                      const next = new Set(prev)
                      next.has(cat) ? next.delete(cat) : next.add(cat)
                      return next
                    })}
                    className={`tp-chip inv-chipbtn ${on ? 'is-on' : 'tp-chip--grey'}`}
                  >
                    {cat}
                  </button>
                )
              })}
              {orderView === 'all' && orderCats.size > 0 && (
                <button onClick={() => setOrderCats(new Set())} className="text-[11px] text-text-muted hover:text-text-primary underline">Clear</button>
              )}
            </div>
            {orderView === 'all' && (
              slug === 'all' ? (
                <span className="text-[11px] text-text-muted whitespace-nowrap italic">Pick a club to edit levels</span>
              ) : (
                <button onClick={openReorderEditor} className={btnGhost + ' whitespace-nowrap'}>Edit reorder levels</button>
              )
            )}
          </div>

          {orderView === 'lists' ? (
            <ListsBrowser
              slug={slug}
              refreshKey={listsRefresh}
              onOpen={(id) => setListScreen({ id })}
              onCreate={() => setListScreen({ new: true })}
            />
          ) : (
        <div className="tp-card inv-tablecard">
          <div className="inv-cardhead">
            <p className="text-xs text-text-muted">
              An item lands here when on-hand drops below its category's reorder point. Items at 0 show only if they sold in the last {REORDER_SOLD_WINDOW_DAYS} days.
              {slug === 'all' && ' Reorder points are set per club.'}
            </p>
          </div>
          {loading ? (
            <p className="tp-empty">Building order list...</p>
          ) : displayedOrderRows.length === 0 ? (
            <p className="tp-empty">
              {orderItems.length === 0 ? 'No items yet — sync the ABC catalog first.'
                : toOrderRows.length > 0 ? 'No items to order in the selected categories.'
                : 'Nothing to order — every tracked item is above its reorder point.'}
            </p>
          ) : (
            <div className="inv-scroll">
              <table className="tp-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    {slug === 'all' && <th>Club</th>}
                    <th>Category</th>
                    <th className="n">On Hand</th>
                    <th className="n">Sold {REORDER_SOLD_WINDOW_DAYS}d</th>
                    <th className="n">Reorder Below</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedOrderRows.map(i => {
                    const qty = Number(i.qty_on_hand) || 0
                    return (
                      <tr key={i.id}>
                        <td>
                          <b>{i.item_name}</b>
                          {i.upc && <span className="inv-sub">UPC {i.upc}</span>}
                        </td>
                        {slug === 'all' && <td className="capitalize inv-m">{i.location_slug || '—'}</td>}
                        <td className="inv-m">{i.category || '—'}</td>
                        <td className="n">
                          {qty <= 0 ? (
                            <span className="inline-flex items-center gap-1.5 justify-end">
                              <span className="tp-chip tp-chip--red">{qty < 0 ? 'Oversold' : 'Out'}</span>
                              <span className={`font-bold ${qty < 0 ? 'text-wcs-red' : 'text-text-primary'}`}>{fmtQty(qty)}</span>
                            </span>
                          ) : (
                            <span className="font-bold text-amber-600">{fmtQty(qty)}</span>
                          )}
                        </td>
                        <td className="n inv-m">{fmtQty(i.sold_in_range)}</td>
                        <td className="n inv-m">{fmtQty(reorderLevelFor(i.location_slug, i.category))}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
          )}
        </>
      )}

      {/* === Audit tab (inventory-audit permission) === */}
      {tab === 'audit' && canAudit && (
        <div className="space-y-4">
          {loading && <p className="tp-card tp-empty">Auditing items...</p>}
          {!loading && audit && (
            <>
              {/* Issue summary chips (click to filter) */}
              <div className="tp-card inv-pad">
                <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                  <p className="text-sm text-text-primary">
                    <span className="font-bold">{filteredAuditRows.length}</span> {slug === 'all' ? 'products' : 'items'}
                    {auditIssueFilter === 'all_items' ? ' total' : ' shown'}
                    <span className="text-text-muted text-xs ml-2">(sales window: last {audit.days} days · margin threshold {audit.min_margin}%)</span>
                  </p>
                  <div className="flex items-center gap-2">
                    {costImportMsg && <span className="text-xs text-emerald-700 font-semibold">{costImportMsg}</span>}
                    <label className={`${btnGhost} cursor-pointer ${costImporting ? 'opacity-60 pointer-events-none' : ''}`}>
                      {costImporting ? 'Importing...' : 'Import Costs'}
                      <input type="file" accept=".csv,text/csv" onChange={handleCostImport} className="hidden" />
                    </label>
                    <button onClick={exportAudit} disabled={filteredAuditRows.length === 0} className={btnGhost}>Export CSV</button>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    onClick={() => setAuditIssueFilter('all_items')}
                    className={`tp-chip inv-chipbtn ${auditIssueFilter === 'all_items' ? 'is-on' : 'tp-chip--grey'}`}
                  >All Items · {auditRows.length}</button>
                  <button
                    onClick={() => setAuditIssueFilter('issues')}
                    className={`tp-chip inv-chipbtn ${auditIssueFilter === 'issues' ? 'is-on' : 'tp-chip--grey'}`}
                  >All Issues · {auditRows.filter(i => i.issues?.length > 0).length}</button>
                  {Object.entries(AUDIT_ISSUES).map(([key, meta]) => {
                    const count = auditRows.filter(i => i.issues.includes(key)).length
                    if (count === 0) return null
                    return (
                      <button key={key} title={meta.desc}
                        onClick={() => setAuditIssueFilter(f => f === key ? 'all_items' : key)}
                        className={`tp-chip inv-chipbtn ${auditIssueFilter === key ? 'is-on' : `tp-chip--${AUDIT_TONE[key] || 'grey'}`}`}
                      >{meta.label} · {count}</button>
                    )
                  })}
                </div>
                <div className="mt-3">
                  <input value={auditSearch} onChange={e => setAuditSearch(e.target.value)} placeholder="Search item name or UPC" className="tp-input inv-search" aria-label="Search audit items" />
                </div>
              </div>

              <div className="tp-card inv-tablecard">
                {filteredAuditRows.length === 0 ? (
                  <p className="tp-empty">{auditSearch.trim() ? `No items match “${auditSearch.trim()}”.` : auditIssueFilter === 'all_items' ? 'No items yet — sync the ABC catalog first.' : 'Nothing here for this filter.'}</p>
                ) : (
                  <div className="inv-scroll">
                    <table className="tp-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          {slug === 'all' && <th>Club</th>}
                          <th>Issues</th>
                          <th className="n">Price</th>
                          <th className="n">Cost</th>
                          <th className="n">Margin</th>
                          <th className="n">Avg Sold At</th>
                          <th className="n">Sold {audit.days}d</th>
                          <th className="n">On Hand</th>
                          <th className="n">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAuditRows.slice(0, shown)
                          .map(i => (
                            <tr key={i.id}>
                              <td>
                                <b>{i.item_name}</b>
                                <span className="inv-sub">{i.upc ? `UPC ${i.upc}` : 'No UPC'}{i.category ? ` · ${i.category}` : ''}</span>
                              </td>
                              {slug === 'all' && <td className="capitalize inv-m">{i._consolidated ? `${i._clubCount} clubs` : i.location_slug}</td>}
                              <td>
                                <div className="flex gap-1 flex-wrap">
                                  {i.issues.length === 0 && <span className="tp-chip tp-chip--green">OK</span>}
                                  {i.issues.map(key => (
                                    <span key={key} title={AUDIT_ISSUES[key]?.desc}
                                      className={`tp-chip tp-chip--${AUDIT_TONE[key] || 'grey'}`}>
                                      {AUDIT_ISSUES[key]?.label || key}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="n">{fmtMoney(i.abc_unit_price)}</td>
                              <td className="n">{fmtMoney(i.unit_cost)}</td>
                              <td className="n">
                                {i.margin_pct != null
                                  ? <span className={i.margin_pct < 0 ? 'text-wcs-red font-semibold' : i.margin_pct < (audit.min_margin || 15) ? 'text-amber-600 font-semibold' : 'text-emerald-600 font-semibold'}>{i.margin_pct}%</span>
                                  : '—'}
                              </td>
                              <td className="n">{fmtMoney(i.avg_sold_price)}</td>
                              <td className="n">{fmtQty(i.sold_units)}</td>
                              <td className={`n font-bold${Number(i.qty_on_hand) < 0 ? ' inv-red' : ''}`}>{fmtQty(i.qty_on_hand)}</td>
                              <td className="n whitespace-nowrap">
                                <button onClick={() => setModal({ edit: i._members[0], allClubs: true })} className="inv-link inv-link--red">Edit cost</button>
                                <button onClick={() => setModal({ history: i._members[0] })} className="inv-link">History</button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    {filteredAuditRows.length > shown && (
                      <div className="inv-more">
                        <span>Showing {shown.toLocaleString()} of {filteredAuditRows.length.toLocaleString()}</span>
                        <button type="button" className="tp-btn" onClick={() => setShown(n => n + ROW_PAGE * 2)}>Show more</button>
                        <button type="button" className="tp-btn" onClick={() => setShown(filteredAuditRows.length)}>Show all</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* === Received tab === how much stock came IN over a date range, valued
          at what we paid (cost) and what it will ring up for (retail). */}
      {tab === 'received' && canSeeFinancials && (
        <div className="space-y-4">
          {/* Date range + source filters */}
          <div className="inv-toolbar inv-toolbar--wrap">
            <label className="inv-field"><span className="tp-lab">From</span>
              <input type="date" value={receivedFrom} onChange={e => setReceivedFrom(e.target.value)} className="tp-input" />
            </label>
            <label className="inv-field"><span className="tp-lab">To</span>
              <input type="date" value={receivedTo} onChange={e => setReceivedTo(e.target.value)} className="tp-input" />
            </label>
            <label className="inv-field"><span className="tp-lab">Source</span>
              <select value={receivedSource} onChange={e => setReceivedSource(e.target.value)} className="tp-input">
                <option value="">All stock in</option>
                <option value="invoice">Invoices only</option>
                <option value="manual">Hand-added only</option>
              </select>
            </label>
            <div className="tp-seg inv-seg">
              {[
                { label: 'This month', from: monthStartStr(), to: toLocalDateStr(new Date()) },
                { label: 'Last month', from: monthStartStr(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)), to: toLocalDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 0)) },
                { label: 'Last 90 days', from: daysAgoStr(90), to: toLocalDateStr(new Date()) },
              ].map(p => (
                <button key={p.label} onClick={() => { setReceivedFrom(p.from); setReceivedTo(p.to) }}
                  className={receivedFrom === p.from && receivedTo === p.to ? 'is-on' : ''}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <div className="tp-card tp-empty">Loading received stock...</div>
          ) : !received || (received.by_category || []).length === 0 ? (
            <div className="tp-card tp-empty">No stock was received in this range.</div>
          ) : (
            <>
              {/* Headline numbers */}
              <div className="tp-kpis inv-kpis--flush">
                {[
                  { label: 'Cost value', value: fmtMoney(received.totals.cost_value), hint: 'What we paid' },
                  { label: 'Retail value', value: fmtMoney(received.totals.retail_value), hint: 'At sale price' },
                  { label: 'Built-in markup', value: fmtMoney(received.totals.markup_value), hint: received.totals.margin_pct != null ? `${received.totals.margin_pct}% margin` : '' },
                  { label: 'Units received', value: fmtQty(received.totals.units), hint: `${received.totals.receipts} receipt${received.totals.receipts === 1 ? '' : 's'}` },
                ].map(t => (
                  <div key={t.label} className="tp-card tp-kpi">
                    <div className="tp-kpi__l">{t.label}</div>
                    <b className="tp-kpi__v">{t.value}</b>
                    {t.hint && <div className="tp-kpi__s">{t.hint}</div>}
                  </div>
                ))}
              </div>

              {/* Coverage caveat — never let an unknown cost/price quietly
                  understate a total. */}
              {(received.totals.units_no_cost > 0 || received.totals.units_no_price > 0) && (
                <div className="inv-note inv-note--amber">
                  {received.totals.units_no_cost > 0 && <span>{fmtQty(received.totals.units_no_cost)} units have no cost on file (not in the cost value). </span>}
                  {received.totals.units_no_price > 0 && <span>{fmtQty(received.totals.units_no_price)} units have no ABC sale price (not in the retail value).</span>}
                </div>
              )}

              {/* Per-category rollup — the headline answer. Click a row to see
                  which items made it up. */}
              <div className="tp-card inv-tablecard">
                <div className="inv-cardhead">
                  <h3 className="tp-lab">By category</h3>
                  <button onClick={exportReceived} className={btnGhost}>Export CSV</button>
                </div>
                <div className="inv-scroll">
                  <table className="tp-table">
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th className="n">Units</th>
                        <th className="n">Cost Value</th>
                        <th className="n">Retail Value</th>
                        <th className="n">Markup</th>
                        <th className="n">Margin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {received.by_category.map(c => {
                        const open = receivedOpenCat === c.category
                        const catItems = (received.by_item || []).filter(i => i.category === c.category)
                        return (
                          <Fragment key={c.category}>
                            <tr onClick={() => setReceivedOpenCat(open ? '' : c.category)}
                              className="is-click">
                              <td className="font-semibold">
                                <span className="inline-block w-3 text-text-muted">{open ? '▾' : '▸'}</span> {c.category}
                              </td>
                              <td className="n inv-m">{fmtQty(c.units)}</td>
                              <td className="n font-bold">{fmtMoney(c.cost_value)}</td>
                              <td className="n font-semibold">{fmtMoney(c.retail_value)}</td>
                              <td className="n inv-green font-semibold">{fmtMoney(c.markup_value)}</td>
                              <td className="n inv-m">{c.margin_pct != null ? `${c.margin_pct}%` : '—'}</td>
                            </tr>
                            {open && catItems.map(i => (
                              <tr key={`${c.category}-${i.item_id || i.item_name}`} className="inv-subrow">
                                <td className="text-xs">
                                  {i.item_name || '—'}
                                  {slug === 'all' && i.location_slug && <span className="ml-2 text-[10px] text-text-muted capitalize">· {i.location_slug}</span>}
                                </td>
                                <td className="n text-xs inv-m">{fmtQty(i.units)}</td>
                                <td className="n text-xs font-semibold">{fmtMoney(i.cost_value)}</td>
                                <td className="n text-xs">{fmtMoney(i.retail_value)}</td>
                                <td className="n text-xs inv-green">{fmtMoney(i.markup_value)}</td>
                                <td className="n text-xs inv-m">{i.margin_pct != null ? `${i.margin_pct}%` : '—'}</td>
                              </tr>
                            ))}
                          </Fragment>
                        )
                      })}
                      <tr className="inv-total">
                        <td className="font-bold">Total</td>
                        <td className="n font-bold">{fmtQty(received.totals.units)}</td>
                        <td className="n font-bold">{fmtMoney(received.totals.cost_value)}</td>
                        <td className="n font-bold">{fmtMoney(received.totals.retail_value)}</td>
                        <td className="n font-bold inv-green">{fmtMoney(received.totals.markup_value)}</td>
                        <td className="n font-bold inv-m">{received.totals.margin_pct != null ? `${received.totals.margin_pct}%` : '—'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Per-club split, only useful when looking at more than one club. */}
              {slug === 'all' && (received.by_location || []).length > 1 && (
                <div className="tp-card inv-tablecard">
                  <div className="inv-cardhead"><h3 className="tp-lab">By club</h3></div>
                  <div className="inv-scroll">
                    <table className="tp-table">
                      <thead>
                        <tr>
                          <th>Club</th>
                          <th className="n">Units</th>
                          <th className="n">Cost Value</th>
                          <th className="n">Retail Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {received.by_location.map(l => (
                          <tr key={l.location_slug}>
                            <td className="font-medium capitalize">{l.location_slug}</td>
                            <td className="n inv-m">{fmtQty(l.units)}</td>
                            <td className="n font-semibold">{fmtMoney(l.cost_value)}</td>
                            <td className="n">{fmtMoney(l.retail_value)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* === Restock tab === */}
      {tab === 'restock' && (
        <div className="space-y-4">
          {/* Mode banner — Restock (received a shipment) vs Count (set exact
              on-hand). Mirrors the mobile front-door chooser; gates the invoice
              option and the picker's adjust action. */}
          <div className="tp-card p-2 flex gap-2">
            {[
              { key: 'restock', label: 'Restock', desc: 'Received a shipment' },
              { key: 'count', label: 'Count Inventory', desc: 'Set exact on-hand counts' },
            ].map(m => (
              <button key={m.key} onClick={() => { setRestockMode(m.key); setRestockSearch('') }}
                className={`flex-1 text-left px-4 py-3 rounded-xl border transition-colors ${restockMode === m.key ? 'bg-wcs-red/5 border-wcs-red' : 'bg-bg border-border hover:border-text-muted'}`}>
                <span className={`block text-sm font-bold ${restockMode === m.key ? 'text-wcs-red' : 'text-text-primary'}`}>{m.label}</span>
                <span className="block text-xs text-text-muted mt-0.5">{m.desc}</span>
              </button>
            ))}
          </div>

          {/* Picker — find an item, then add stock / set its count. Invoice
              capture lives here too, but only when restocking. */}
          <div className="tp-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <p className="text-sm font-semibold text-text-primary">{restockMode === 'count' ? 'Count inventory' : 'Add received stock'}</p>
                <p className="text-xs text-text-muted mt-0.5">
                  Search for an item, then {restockMode === 'count' ? 'set its exact counted quantity' : 'add the quantity you received'}.
                  {slug === 'all' && <span className="ml-1">Pick a club above to narrow results.</span>}
                </p>
              </div>
              {restockMode === 'restock' && (
                <button onClick={() => setModal({ newInvoice: true })} className={btnPrimary}>+ New / Snap invoice</button>
              )}
            </div>
            <input
              value={restockSearch} onChange={e => setRestockSearch(e.target.value)}
              placeholder="Search item name or UPC..." className="tp-input w-full"
            />
            {restockSearch.trim().length >= 2 && (
              restockPickerItems.length === 0 ? (
                <p className="text-xs text-text-muted px-1 py-1">No items match “{restockSearch.trim()}”{slug !== 'all' ? ' at this club' : ''}.</p>
              ) : (
                <div className="border border-border rounded-xl divide-y divide-border/60 overflow-hidden">
                  {restockPickerItems.map(i => (
                    <div key={i.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-bg/40">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-text-primary truncate">{i.item_name}</p>
                        <p className="text-[11px] text-text-muted truncate">
                          {[i.upc, slug === 'all' ? (LOCATION_OPTIONS.find(o => o.slug === i.location_slug)?.label || i.location_slug) : null].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className={`text-sm font-bold ${Number(i.qty_on_hand) < 0 ? 'text-wcs-red' : Number(i.qty_on_hand) === 0 ? 'text-text-muted' : 'text-text-primary'}`}>{fmtQty(i.qty_on_hand)}</span>
                        <button
                          onClick={() => setModal({ adjust: i, adjustMode: restockMode === 'count' ? 'count' : 'delta' })}
                          className="tp-btn tp-btn--red">
                          {restockMode === 'count' ? 'Set count' : 'Add stock'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>

          {/* Restock History — collapsed by default; click to expand the feed of
              invoice uploads and manual stock adjustments. */}
          <div className="tp-card overflow-hidden">
            <button
              onClick={() => setRestockHistoryOpen(o => !o)}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-bg/40 transition-colors"
            >
              <span className="text-sm font-semibold text-text-primary">
                Restock History
                <span className="ml-2 text-xs font-normal text-text-muted">{restockFeed.length} {restockFeed.length === 1 ? 'entry' : 'entries'}{slug !== 'all' ? ' · this club' : ''}</span>
              </span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`w-4 h-4 text-text-muted shrink-0 transition-transform ${restockHistoryOpen ? 'rotate-180' : ''}`}>
                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
              </svg>
            </button>

            {restockHistoryOpen && (
              <div className="border-t border-border">
                {loading && <p className="tp-empty">Loading restocks...</p>}
                {!loading && restockFeed.length === 0 && (
                  <p className="tp-empty">
                    No restock activity yet{slug !== 'all' ? ' for this club' : ''}. Use “New / Snap invoice” to add one.
                  </p>
                )}
                {!loading && restockFeed.length > 0 && (
                  <div className="inv-scroll">
                    <table className="tp-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Person</th>
                      <th>Club</th>
                      <th>Type</th>
                      <th>Details</th>
                      <th className="n">Amount</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {restockFeed.map(entry => {
                      const clubName = entry.location_slug
                        ? (LOCATION_OPTIONS.find(o => o.slug === entry.location_slug)?.label || entry.location_slug)
                        : 'Corporate'
                      if (entry.kind === 'invoice') {
                        const inv = entry.invoice
                        const sum = invoiceLineSummary(inv)
                        const total = (inv.items || []).reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_cost) || 0), 0)
                        return (
                          <tr key={entry.id} onClick={() => setModal({ invoice: inv })}
                            className="is-click">
                            <td className="whitespace-nowrap inv-m">{fmtDateTime(entry.at)}</td>
                            <td>{entry.person}</td>
                            <td className="capitalize">{clubName}</td>
                            <td><span className="tp-chip tp-chip--blue">Invoice</span></td>
                            <td className="font-medium">
                              {inv.vendor}{inv.invoice_number ? <span className="text-text-muted font-normal"> #{inv.invoice_number}</span> : ''}
                              <span className="text-xs text-text-muted ml-2">{sum.matched}/{sum.total} items</span>
                            </td>
                            <td className="n whitespace-nowrap">{total > 0 ? fmtMoney(total) : '—'}</td>
                            <td>
                              <span className={`tp-chip tp-chip--${RESTOCK_STATUS_TONE[sum.status] || 'grey'}`}>
                                {sum.status}
                              </span>
                            </td>
                          </tr>
                        )
                      }
                      const m = entry.movement
                      return (
                        <tr key={entry.id}>
                          <td className="whitespace-nowrap inv-m">{fmtDateTime(entry.at)}</td>
                          <td>{entry.person}</td>
                          <td className="capitalize">{clubName}</td>
                          <td><span className="tp-chip tp-chip--grey">{MOVEMENT_LABELS[m.kind] || m.kind}</span></td>
                          <td>
                            {m.item_name || '—'}
                            {m.note && <span className="text-xs text-text-muted ml-2">{m.note}</span>}
                          </td>
                          <td className={`n font-semibold whitespace-nowrap ${Number(m.qty_delta) < 0 ? 'inv-red' : 'inv-green'}`}>
                            {Number(m.qty_delta) > 0 ? '+' : ''}{fmtQty(m.qty_delta)}
                          </td>
                          <td className="text-xs inv-m">{m.source === 'mobile' ? 'Mobile' : 'Desktop'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {modal?.newInvoice && (
        <InvoiceModal
          locations={accessibleSlugs}
          defaultSlug={accessibleSlugs.includes(slug) ? slug : accessibleSlugs[0]}
          onClose={() => setModal(null)}
          onCreated={(inv) => { refreshInvoices(); setModal({ invoice: inv }) }}
        />
      )}
      {modal?.invoice && (
        <InvoiceDetail
          invoice={modal.invoice}
          onClose={() => setModal(null)}
          onChanged={refreshInvoices}
        />
      )}
      {modal?.adjust && <AdjustModal item={modal.adjust} lockedMode={modal.adjustMode || null} onClose={() => setModal(null)} onSaved={(it) => { onItemSaved(it); refreshInvoices() }} />}
      {modal?.edit && (
        <EditItemModal
          item={modal.edit}
          allClubs={!!modal.allClubs}
          onClose={() => setModal(null)}
          onSaved={(updated, appliedAll) => {
            // An all-clubs edit touched sibling rows the response doesn't carry,
            // so reload the catalog; otherwise just patch the one item in place.
            if (appliedAll) loadItems()
            else onItemSaved(updated)
            // Cost edits change audit results — refresh if we're on that tab.
            if (tab === 'audit') getInventoryAudit({ location_slug: slug === 'all' ? '' : slug, include_clean: 1 }).then(setAudit).catch(() => {})
          }}
        />
      )}
      {modal?.history && <HistoryModal item={modal.history} onClose={() => setModal(null)} />}

      {reorderEditor && (
        <Modal title={`Reorder levels — ${clubOptions.find(o => o.slug === slug)?.label || slug}`} onClose={() => setReorderEditor(false)}>
          <p className="text-xs text-text-muted mb-4">
            An item shows on the To Order list when its on-hand drops below the point for its category. Leave a field blank to stop tracking that category.
          </p>
          <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
            {editorCategories.map(cat => (
              <div key={cat} className="flex items-center justify-between gap-3">
                <span className="text-sm text-text-primary">{cat}</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={reorderDraft[cat] ?? ''}
                  onChange={e => setReorderDraft(prev => ({ ...prev, [cat]: e.target.value }))}
                  placeholder="Not tracked"
                  className="w-28 px-2 py-1 rounded-lg border border-border bg-bg text-sm text-text-primary text-right focus:outline-none focus:border-wcs-red"
                />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 mt-5">
            {reorderMsg ? <span className="text-xs font-medium text-red-500">{reorderMsg}</span> : <span />}
            <div className="flex items-center gap-2">
              <button className={btnGhost} onClick={() => setReorderEditor(false)} disabled={reorderSaving}>Cancel</button>
              <button className={btnPrimary} onClick={saveReorderLevels} disabled={reorderSaving}>{reorderSaving ? 'Saving...' : 'Save'}</button>
            </div>
          </div>
        </Modal>
      )}
    </ToolPage>
  )
}
