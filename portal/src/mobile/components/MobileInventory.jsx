import { useState, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import MobileHeader from './MobileHeader'
import {
  lookupInventoryUpc, adjustInventoryItem, updateInventoryItem, getInventoryItems, getInventoryItemMovements,
  createInventoryInvoice, parseInventoryInvoice, addInventoryInvoiceFiles, deleteInventoryInvoiceFile,
  receiveInventoryInvoice, addInventoryInvoiceItem, deleteInventoryInvoiceItem,
} from '../../lib/api'
import { LOCATION_OPTIONS } from '../../config/locations'
import WcsLoadingMark from '../../components/WcsLoadingMark'
import './mobileInventory.css'

function fmtMoney(v) {
  if (v === null || v === undefined) return '—'
  const n = Number(v)
  return Number.isFinite(n) ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : '—'
}
function fmtQty(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}
function fmtDateTime(iso) {
  return iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'
}

const MOVEMENT_LABELS = { sale: 'Sale', return: 'Return', received: 'Received', adjustment: 'Adjustment', count: 'Count' }

// Vendors we buy inventory from. "Other" covers anything one-off.
const VENDOR_OPTIONS = ['SportLife', 'Coke', 'Other']

// A valid UPC-A (12) / EAN-13 (13) / EAN-8 (8) barcode carries a self-check
// (mod-10) digit, so a misread almost never produces a valid one. Validating it
// lets us trust the FIRST decode instead of waiting for repeated consensus reads
// (the old 2-consecutive-frames rule stalled real scans for 10-30s). Codes
// without a standard check digit (Code 39/128) return false and fall back to the
// consensus path in the caller.
function hasValidCheckDigit(raw) {
  const s = String(raw || '').replace(/\D/g, '')
  if (![8, 12, 13].includes(s.length)) return false
  const digits = s.split('').map(Number)
  const check = digits.pop()
  // EAN-13 weights the LAST data digit by 3; UPC-A/EAN-8 weight the FIRST by 3.
  // Walking right-to-left over the data digits (×3, ×1, ×3, …) covers all three.
  let sum = 0
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i] * w
  return (10 - (sum % 10)) % 10 === check
}

// Camera barcode scanner using @ericblade/quagga2 — same proven setup as the
// old portal's restock scanner (rear camera, 1D retail barcode readers).
function Scanner({ onDetected, onClose }) {
  const videoRef = useRef(null)
  const scannerRef = useRef(null)
  const [failed, setFailed] = useState(false)
  // Keep the callback in a ref so parent re-renders never tear down and
  // restart the camera stream mid-scan.
  const onDetectedRef = useRef(onDetected)
  onDetectedRef.current = onDetected

  useEffect(() => {
    let stopped = false
    // Anti-misread: a barcode with a valid check digit (UPC-A/EAN) is accepted on
    // the FIRST decode — the check digit IS the consensus. Symbologies without one
    // (Code 39/128) fall back to requiring the same code on 2 consecutive frames.
    let voteCode = null, voteCount = 0
    const REQUIRED_VOTES = 2
    // Keep the scanner in portrait so rotating the phone can't reflow or break
    // the camera feed. Works in the installed PWA / Android Chrome; iOS Safari
    // doesn't support programmatic lock, so it fails silently (CSS still fills).
    try { window.screen?.orientation?.lock?.('portrait')?.catch?.(() => {}) } catch { /* unsupported */ }
    async function init() {
      try {
        const Quagga = (await import('@ericblade/quagga2')).default
        Quagga.init({
          inputStream: {
            name: 'Live', type: 'LiveStream', target: videoRef.current,
            constraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
            // Only decode a centered band (matches the on-screen red guide line).
            // Quagga then processes far fewer pixels per frame, so decodes land in
            // a second or two instead of grinding, and stray off-target reads drop.
            area: { top: '30%', right: '8%', bottom: '30%', left: '8%' },
          },
          decoder: {
            readers: ['upc_reader', 'upc_e_reader', 'ean_reader', 'ean_8_reader', 'code_128_reader', 'code_39_reader'],
            multiple: false,
          },
          locate: true,
          locator: { patchSize: 'medium', halfSample: true },
        }, (err) => {
          if (err || stopped) { if (!stopped) setFailed(true); return }
          Quagga.start()
          scannerRef.current = Quagga
        })
        Quagga.onDetected((result) => {
          if (stopped) return
          const code = result?.codeResult?.code
          if (!code) return
          // Reject obviously garbage decodes (very high average per-bar error).
          // Good 1D reads sit well under this; the gate is loose so it never
          // blocks a real barcode that the check digit will validate anyway.
          const errs = (result?.codeResult?.decodedCodes || []).map(d => d.error).filter(e => typeof e === 'number')
          const avgErr = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : 0
          if (avgErr > 0.35) return
          // Trust a valid UPC/EAN check digit immediately; otherwise (Code 39/128,
          // no standard check digit) require the same code on consecutive frames.
          const accept = () => {
            stopped = true
            Quagga.stop()
            scannerRef.current = null
            onDetectedRef.current(code)
          }
          if (hasValidCheckDigit(code)) { accept(); return }
          if (code === voteCode) voteCount++
          else { voteCode = code; voteCount = 1 }
          if (voteCount < REQUIRED_VOTES) return
          accept()
        })
      } catch {
        if (!stopped) setFailed(true)
      }
    }
    init()
    return () => {
      stopped = true
      try { window.screen?.orientation?.unlock?.() } catch { /* unsupported */ }
      if (scannerRef.current) {
        try { scannerRef.current.stop() } catch { /* already stopped */ }
        try { scannerRef.current.offDetected() } catch { /* no listener */ }
        scannerRef.current = null
      }
    }
  }, [])

  // Portal to <body>: the app's content wrapper is `relative z-10`, which
  // traps any z-index inside it below the z-50 tab bar.
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black flex flex-col">
      {/* Header sits below the notch / status bar, with a big tap target. */}
      <div className="flex items-center justify-between px-4 pb-3" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
        <p className="text-white text-sm font-semibold">{failed ? 'Camera unavailable' : 'Point at a barcode'}</p>
        <button onClick={onClose} aria-label="Close scanner" className="text-white text-sm font-semibold min-h-[44px] px-4 rounded-full bg-white/15 border border-white/30">Close</button>
      </div>
      <div className="relative flex-1 overflow-hidden [&_video]:w-full [&_video]:h-full [&_video]:object-cover [&_canvas]:hidden">
        <div ref={videoRef} className="absolute inset-0" />
        {!failed && (
          <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 pointer-events-none">
            <div className="h-0.5 bg-wcs-red shadow-[0_0_12px_rgba(220,38,38,0.9)] animate-pulse" />
          </div>
        )}
        {failed && (
          <p className="absolute inset-x-6 top-1/3 text-center text-white/80 text-sm">
            Could not start the camera. Close and use manual UPC entry instead.
          </p>
        )}
      </div>
      <div className="px-4 pt-3" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }}>
        <button onClick={onClose} className="w-full min-h-[48px] rounded-xl bg-white text-black text-sm font-bold">Cancel scan</button>
      </div>
    </div>,
    document.body
  )
}

// Bottom sheets render through a portal to <body> at z-[60] (above the z-50
// tab bar — inside the app's `relative z-10` content wrapper they'd be
// trapped underneath it) and pad for the home indicator.
const SHEET_PAD = { paddingBottom: 'calc(2rem + env(safe-area-inset-bottom, 0px))' }

// A dedicated, obvious full-screen loader (its own "page") for long async steps
// like reading an invoice or receiving into stock.
function FullScreenLoader({ title, subtitle }) {
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-surface flex flex-col items-center justify-center px-8 text-center">
      <WcsLoadingMark size={56} className="text-wcs-red mb-4" />
      <p className="text-sm font-semibold text-text-primary">{title}</p>
      {subtitle && <p className="text-xs text-text-muted mt-1">{subtitle}</p>}
    </div>,
    document.body
  )
}

function AdjustSheet({ item, onClose, onSaved, lockedMode = null, onHistory = null, onEditCost = null, showFinancials = false }) {
  // Two-step flow: first pick the action (restock vs set count), then the amount.
  // When opened from a mode-specific flow (Restock / Count), lockedMode fixes the
  // action up front so we skip the chooser and the "Change action" link.
  const [mode, setMode] = useState(lockedMode) // null (choose) | 'delta' (restock) | 'count'
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null) // the updated item, shown on the success screen

  async function save() {
    const n = parseFloat(value)
    if (!Number.isFinite(n)) { setError('Enter a number'); return }
    if (mode === 'delta' && n <= 0) { setError('Enter a positive amount — removals are done in ABC'); return }
    if (mode === 'count' && n < 0) { setError('Count cannot be negative'); return }
    setSaving(true); setError('')
    try {
      const body = mode === 'count' ? { set_qty: n, note, source: 'mobile' } : { qty_delta: n, note, source: 'mobile' }
      const res = await adjustInventoryItem(item.id, body)
      onSaved(res.item)
      setSaving(false)
      setDone(res.item)
    } catch (err) { setError(err.message); setSaving(false) }
  }

  // Live difference line under the big number.
  const onRecord = Number(item.qty_on_hand)
  const entered = parseFloat(value)
  let diff = null
  if (value !== '' && Number.isFinite(entered) && Number.isFinite(onRecord)) {
    if (mode === 'count') {
      const d = +(entered - onRecord).toFixed(2)
      diff = d === 0
        ? { text: 'Matches the record', cls: 'text-emerald-600' }
        : d < 0
          ? { text: `${fmtQty(-d)} fewer than on record`, cls: 'text-wcs-red' }
          : { text: `${fmtQty(d)} more than on record`, cls: 'text-emerald-600' }
    } else if (mode === 'delta' && entered > 0) {
      diff = { text: `+${fmtQty(entered)} · new total ${fmtQty(onRecord + entered)}`, cls: 'text-emerald-600' }
    }
  }
  const subline = [item.upc ? `UPC ${item.upc}` : null, item.category].filter(Boolean).join(' · ')

  // Obvious full-screen loader while the restock saves (mirrors the invoice flow).
  if (saving) return <FullScreenLoader title="Updating stock…" subtitle={mode === 'count' ? 'Setting the exact count.' : 'Adding to on-hand stock.'} />

  // Done screen — makes a successful restock unmistakable.
  if (done) {
    return createPortal(
      <div className="minv-backdrop fixed inset-0 z-[60] bg-black/50 flex items-end" onClick={onClose}>
        <div className="minv-sheet bg-surface w-full px-6 pt-3 text-center" style={SHEET_PAD} onClick={e => e.stopPropagation()}>
          <div className="minv-grab" />
          <div className="mx-auto w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mb-4 mt-2">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-8 h-8 text-emerald-600"><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
          </div>
          <h3 className="text-lg font-bold text-text-primary">{mode === 'count' ? 'Count saved' : 'Stock updated'}</h3>
          <p className="text-sm text-text-muted mt-1">{done.item_name}</p>
          <p className="text-sm text-text-muted mt-3">On record now</p>
          <p className="minv-display text-5xl text-text-primary mt-1">{fmtQty(done.qty_on_hand)}</p>
          <button onClick={onClose} className="w-full h-12 rounded-xl bg-wcs-red text-white text-sm font-semibold mt-6">Done</button>
        </div>
      </div>,
      document.body
    )
  }

  return createPortal(
    <div className="minv-backdrop fixed inset-0 z-[60] bg-black/50 flex items-end" onClick={onClose}>
      <div className="minv-sheet bg-surface w-full px-5 pt-3 max-h-[90dvh] overflow-y-auto" style={SHEET_PAD} onClick={e => e.stopPropagation()}>
        <div className="minv-grab" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[17px] font-bold text-text-primary leading-snug">{item.item_name}</p>
            {subline && <p className="text-xs text-text-muted mt-0.5 break-all">{subline}</p>}
          </div>
          {onHistory && (
            <button onClick={onHistory} className="shrink-0 text-xs font-semibold text-wcs-red px-2 py-1 -mr-2">History</button>
          )}
        </div>

        <div className="flex items-center justify-between mt-4 py-2.5 border-y border-border text-sm">
          <span className="text-text-muted">On record</span>
          <span className="flex items-center gap-2">
            {onRecord < 0 && <span className="minv-chip minv-chip--red">Oversold</span>}
            <b className={`text-base ${onRecord < 0 ? 'text-wcs-red' : 'text-text-primary'}`}>{fmtQty(item.qty_on_hand)}</b>
          </span>
        </div>
        {(item.abc_unit_price != null || item.unit_cost != null) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-text-muted">
            <span>Price {fmtMoney(item.abc_unit_price)}</span>
            {item.unit_cost != null && <span>Cost {fmtMoney(item.unit_cost)}</span>}
            {showFinancials && item.margin_pct != null && <span className={item.margin_pct < 0 ? 'text-wcs-red font-semibold' : 'text-emerald-600 font-semibold'}>{item.margin_pct}% margin</span>}
            {onEditCost && <button onClick={onEditCost} className="font-semibold text-wcs-red">Edit cost</button>}
          </div>
        )}

        {mode === null ? (
          /* Step 1 — choose the action */
          <div className="mt-4">
            <p className="text-xs text-text-muted mb-2">What do you want to do?</p>
            <button onClick={() => { setMode('delta'); setValue(''); setError('') }}
              className="w-full h-12 rounded-xl bg-wcs-red text-white text-sm font-semibold mb-2">
              Restock (add stock)
            </button>
            <button onClick={() => { setMode('count'); setValue(''); setError('') }}
              className="w-full h-12 rounded-xl border border-border text-text-primary text-sm font-semibold mb-2">
              Set exact count
            </button>
            <button onClick={onClose} className="w-full py-2.5 text-text-muted text-sm font-semibold">Cancel</button>
          </div>
        ) : (
          /* Step 2 — enter the amount for the chosen action */
          <form className="mt-4" onSubmit={e => { e.preventDefault(); save() }}>
            {!lockedMode && (
              <button type="button" onClick={() => { setMode(null); setError('') }} className="text-xs font-semibold text-wcs-red mb-3">
                ← Change action
              </button>
            )}
            <label htmlFor="minv-qty" className="block minv-label mb-2">
              {mode === 'count' ? 'How many are on the shelf?' : 'How many arrived?'}
            </label>
            <input
              id="minv-qty"
              type="number" step="any" min="0" inputMode="decimal" autoFocus value={value} onChange={e => setValue(e.target.value)}
              placeholder="0"
              className="minv-qty"
            />
            <p className={`text-[13px] font-semibold mt-2 min-h-[1.25rem] ${diff ? diff.cls : 'text-text-muted'}`}>
              {diff ? diff.text : (mode === 'count' ? 'Enter the exact number you counted' : 'Enter how many came in')}
            </p>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional)"
              className="w-full px-3 h-11 rounded-xl border border-border bg-bg text-sm text-text-primary mt-3" />
            <p className="text-[11px] text-text-muted mt-2">Removals aren't done here. Sales and write-offs go through ABC POS.</p>
            {error && <p className="text-xs text-wcs-red mt-2">{error}</p>}
            <div className="flex gap-2 mt-4">
              <button type="button" onClick={onClose} className="flex-1 h-12 rounded-xl border border-border text-sm font-semibold text-text-muted">Cancel</button>
              <button type="submit" className="flex-[2] h-12 rounded-xl bg-wcs-red text-white text-sm font-semibold">
                {mode === 'count' ? 'Save count' : 'Add to stock'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  )
}

// EditCostSheet: admin-only. Set the item's unit COST (price comes from ABC and
// is read-only). Margin is derived and shown live — never entered directly.
function EditCostSheet({ item, onClose, onSaved }) {
  const [cost, setCost] = useState(item.unit_cost != null ? String(item.unit_cost) : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const price = Number(item.abc_unit_price)
  const costNum = parseFloat(cost)
  const margin = Number.isFinite(price) && price > 0 && Number.isFinite(costNum)
    ? +(((price - costNum) / price) * 100).toFixed(1)
    : null

  async function save() {
    if (cost !== '' && (!Number.isFinite(costNum) || costNum < 0)) { setError('Enter a valid cost'); return }
    setSaving(true); setError('')
    try {
      const res = await updateInventoryItem(item.id, { unit_cost: cost === '' ? null : costNum })
      onSaved(res.item)
      onClose()
    } catch (err) { setError(err.message || 'Save failed') } finally { setSaving(false) }
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end" onClick={onClose}>
      <div className="bg-surface rounded-t-2xl w-full p-5" style={SHEET_PAD} onClick={e => e.stopPropagation()}>
        <h3 className="text-base font-bold text-text-primary mb-3">{item.item_name}</h3>

        <label className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1">Price (from ABC)</label>
        <div className="w-full px-3 py-3 rounded-xl border border-border bg-bg/60 text-sm text-text-muted mb-3">{fmtMoney(item.abc_unit_price)}</div>

        <label className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1">Cost (per unit)</label>
        <input
          type="number" step="0.01" min="0" inputMode="decimal" autoFocus value={cost}
          onChange={e => setCost(e.target.value)} placeholder="0.00"
          className="w-full px-3 py-3 rounded-xl border border-border bg-bg text-base text-text-primary mb-3"
        />

        <p className="text-xs text-text-muted mb-3">
          Margin: {margin != null
            ? <span className={`font-semibold ${margin < 0 ? 'text-wcs-red' : 'text-emerald-600'}`}>{margin}%</span>
            : <span>—</span>}
        </p>

        {error && <p className="text-xs text-wcs-red mb-3">{error}</p>}
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl border border-border text-sm font-semibold text-text-muted">Cancel</button>
          <button onClick={save} disabled={saving} className="flex-1 py-3 rounded-xl bg-wcs-red text-white text-sm font-semibold disabled:opacity-50">
            {saving ? 'Saving...' : 'Save cost'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

// InvoiceCaptureSheet: snap one or more pages, enter vendor, create + parse.
function InvoiceCaptureSheet({ slug, onClose, onParsed }) {
  const [vendor, setVendor] = useState('SportLife')
  const [orderNumber, setOrderNumber] = useState('')
  const [pages, setPages] = useState([]) // File[]
  const [previews, setPreviews] = useState([]) // { url, name, isImage }[]
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)
  const previewsRef = useRef(previews)
  const locationLabel = LOCATION_OPTIONS.find(o => o.slug === slug)?.label || slug

  // Keep previewsRef in sync with previews state
  useEffect(() => {
    previewsRef.current = previews
  }, [previews])

  // Revoke object URLs on unmount only to avoid revoking URLs still in use
  useEffect(() => {
    return () => {
      previewsRef.current.forEach(p => { if (p.url) URL.revokeObjectURL(p.url) })
    }
  }, [])

  function addFiles(fileList) {
    const incoming = Array.from(fileList || [])
    if (!incoming.length) return
    const newPreviews = incoming.map(f => {
      const isImage = f.type.startsWith('image/')
      return { url: isImage ? URL.createObjectURL(f) : null, name: f.name, isImage }
    })
    setPages(prev => [...prev, ...incoming])
    setPreviews(prev => [...prev, ...newPreviews])
    // Reset file input so the same file can be re-added if needed
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function removePage(idx) {
    setPreviews(prev => {
      if (prev[idx]?.url) URL.revokeObjectURL(prev[idx].url)
      return prev.filter((_, i) => i !== idx)
    })
    setPages(prev => prev.filter((_, i) => i !== idx))
  }

  async function readInvoice() {
    if (!vendor.trim() || !pages.length) return
    setBusy(true); setError('')
    try {
      const res = await createInventoryInvoice(
        { vendor: vendor.trim(), invoice_number: orderNumber || undefined, location_slug: slug },
        pages
      )
      let inv = res.invoice
      try {
        const parsed = await parseInventoryInvoice(inv.id)
        inv = parsed.invoice
      } catch {
        // Keep unparsed invoice so manager can review manually
      }
      onParsed(inv)
    } catch (err) {
      setError(err.message || 'Failed to create invoice')
    } finally {
      setBusy(false)
    }
  }

  if (busy) return <FullScreenLoader title="Reading invoice…" subtitle="Pulling vendor, items, and costs from the photo." />

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end" onClick={onClose}>
      <div className="bg-surface rounded-t-2xl w-full p-5 max-h-[85dvh] overflow-y-auto" style={SHEET_PAD} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-base font-bold text-text-primary">Snap Invoice</h3>
          <button onClick={onClose} className="text-text-muted text-sm px-2 py-1">Cancel</button>
        </div>
        <p className="text-xs text-text-muted mb-4">Adding to <span className="font-semibold text-text-primary">{locationLabel}</span></p>

        <select
          value={vendor} onChange={e => setVendor(e.target.value)}
          className="w-full px-3 py-3 rounded-xl border border-border bg-bg text-sm text-text-primary mb-3"
        >
          {VENDOR_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
        <input
          value={orderNumber} onChange={e => setOrderNumber(e.target.value)}
          placeholder="Order / invoice # (optional)"
          className="w-full px-3 py-3 rounded-xl border border-border bg-bg text-sm text-text-primary mb-4"
        />

        {/* Camera capture button */}
        <label className="block w-full py-4 rounded-2xl border-2 border-dashed border-border bg-bg text-center cursor-pointer mb-3">
          <span className="flex flex-col items-center gap-1.5 text-text-muted">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-7 h-7">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM18.75 10.5h.008v.008h-.008V10.5Z" />
            </svg>
            <span className="text-sm font-semibold">
              {pages.length === 0 ? 'Take photo / add page' : `Add another page (${pages.length} so far)`}
            </span>
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            capture="environment"
            multiple
            className="hidden"
            onChange={e => addFiles(e.target.files)}
          />
        </label>

        {/* Page thumbnails */}
        {previews.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {previews.map((p, idx) => (
              <div key={(p.url || p.name) + '-' + idx} className="relative">
                {p.isImage ? (
                  <img src={p.url} alt={`Page ${idx + 1}`} className="w-16 h-16 object-cover rounded-lg border border-border" />
                ) : (
                  <div className="w-16 h-16 flex items-center justify-center rounded-lg border border-border bg-bg">
                    <span className="text-[9px] text-text-muted text-center px-1 break-all leading-tight">{p.name}</span>
                  </div>
                )}
                <button
                  onClick={() => removePage(idx)}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-wcs-red text-white text-xs flex items-center justify-center leading-none"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        {error && <p className="text-xs text-wcs-red mb-3">{error}</p>}

        <button
          onClick={readInvoice}
          disabled={busy || !vendor.trim() || pages.length === 0}
          className="w-full py-3 rounded-xl bg-wcs-red text-white text-sm font-semibold disabled:opacity-50"
        >
          {busy ? 'Reading invoice...' : 'Read invoice'}
        </button>
      </div>
    </div>,
    document.body
  )
}

// InvoiceReviewSheet: review parsed lines, match items, receive into stock.
function InvoiceReviewSheet({ slug, invoice, onClose }) {
  const [lines, setLines] = useState(invoice.items || [])
  const [files, setFiles] = useState(invoice.files || [])
  const [parsing, setParsing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null) // { applied, skipped }
  const [pickerLineId, setPickerLineId] = useState(null) // which line's picker is open
  const [pickerQ, setPickerQ] = useState('')
  const [pickerResults, setPickerResults] = useState([])
  const [pickerLoading, setPickerLoading] = useState(false)
  const [scanForLine, setScanForLine] = useState(null) // line whose barcode scanner is open
  const [scanMsg, setScanMsg] = useState('')
  const [matchChooseLine, setMatchChooseLine] = useState(null) // line showing the scan-vs-search popup
  const [editLineId, setEditLineId] = useState(null) // line whose qty/cost is being edited
  const [editQty, setEditQty] = useState('')
  const [editCost, setEditCost] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const fileInputRef = useRef(null)

  // Debounced picker search — mirrors the browse-search pattern in the main component
  useEffect(() => {
    if (pickerLineId === null) { setPickerResults([]); setPickerQ(''); return }
    const term = pickerQ.trim()
    if (term.length < 2) { setPickerResults([]); return }
    let cancelled = false
    setPickerLoading(true)
    const t = setTimeout(() => {
      getInventoryItems({ location_slug: slug, q: term })
        .then(res => { if (!cancelled) setPickerResults((res.items || []).slice(0, 15)) })
        .catch(() => {})
        .finally(() => { if (!cancelled) setPickerLoading(false) })
    }, 300)
    return () => { cancelled = true; clearTimeout(t) }
  }, [pickerQ, pickerLineId, slug])

  async function reparse() {
    setParsing(true); setError('')
    try {
      const res = await parseInventoryInvoice(invoice.id)
      setLines(res.invoice.items || [])
      setFiles(res.invoice.files || [])
    } catch (err) { setError(err.message || 'Re-read failed') } finally { setParsing(false) }
  }

  async function addPages(fileList) {
    const list = Array.from(fileList || [])
    if (!list.length) return
    setParsing(true); setError('')
    try {
      // Show the new page(s) immediately from the upload response — don't depend
      // on the OCR re-read succeeding, or a hiccup would hide the added page.
      const added = await addInventoryInvoiceFiles(invoice.id, list)
      if (added?.invoice?.files) setFiles(added.invoice.files)
      await reparse()
    } catch (err) { setError(err.message || 'Upload failed') } finally { setParsing(false) }
    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function relink(line, itemId, itemName) {
    setError('')
    try {
      await deleteInventoryInvoiceItem(invoice.id, line.id)
      const res = await addInventoryInvoiceItem(invoice.id, {
        item_id: itemId,
        description: line.description,
        quantity: Number(line.quantity),
        unit_cost: Number(line.unit_cost),
      })
      // Attach the matched name to the new item for display before next re-parse
      const newItem = { ...res.item, _matched_name: itemName }
      setLines(ls => ls.map(x => x.id === line.id ? newItem : x))
      setPickerLineId(null)
      setPickerQ('')
      setPickerResults([])
    } catch (err) { setError(err.message || 'Link failed') }
  }

  // No match: the line is a new item not in the catalog yet. Clear its match so
  // it is omitted from the receive (lines with no linked item are skipped), but
  // keep it visible so the user can see it was set aside on purpose.
  async function unmatch(line) {
    setError(''); setMatchChooseLine(null); setPickerLineId(null)
    try {
      await deleteInventoryInvoiceItem(invoice.id, line.id)
      const res = await addInventoryInvoiceItem(invoice.id, {
        description: line.description,
        quantity: Number(line.quantity),
        unit_cost: Number(line.unit_cost),
      })
      setLines(ls => ls.map(x => x.id === line.id ? { ...res.item, _matched_name: null, _omitted: true } : x))
    } catch (err) { setError(err.message || 'Could not omit line') }
  }

  // Scan a barcode to resolve a line's catalog item by UPC. Exact single match
  // links immediately; otherwise we open the picker seeded with the scanned code.
  async function scanToLink(line, code) {
    setScanForLine(null)
    setScanMsg('')
    const upc = String(code || '').trim()
    if (!upc) return
    try {
      const res = await lookupInventoryUpc(upc, { location_slug: slug })
      const items = res.items || []
      if (items.length === 1) { await relink(line, items[0].id, items[0].item_name); return }
      setPickerLineId(line.id)
      setPickerResults([])
      if (items.length === 0) {
        setPickerQ('')
        setScanMsg(`No catalog item for UPC ${upc}. Search by name instead.`)
      } else {
        setPickerQ(upc) // search-by-UPC surfaces the candidates to choose from
      }
    } catch (err) { setPickerLineId(line.id); setScanMsg(err.message || 'UPC lookup failed') }
  }

  async function receive() {
    setBusy(true); setError(''); setResult(null)
    try {
      const r = await receiveInventoryInvoice(invoice.id)
      setResult(r)
      setLines(ls => ls.map(x => x.item_id ? { ...x, received: true } : x))
    } catch (err) { setError(err.message || 'Receive failed') } finally { setBusy(false) }
  }

  function startEdit(line) {
    setEditLineId(line.id)
    setEditQty(line.quantity != null ? String(line.quantity) : '')
    setEditCost(line.unit_cost != null ? String(line.unit_cost) : '')
    setError('')
  }

  // Edit a parsed line's quantity and/or unit cost. There's no PATCH endpoint
  // for invoice lines, so (like relink) we delete + re-add, carrying over the
  // existing item match, description, and UPC so the line stays linked.
  async function saveLineEdit(line) {
    const q = parseFloat(editQty)
    const c = parseFloat(editCost)
    if (!Number.isFinite(q) || q <= 0) { setError('Quantity must be positive'); return }
    if (!Number.isFinite(c) || c < 0) { setError('Enter a valid unit cost'); return }
    setEditSaving(true); setError('')
    try {
      await deleteInventoryInvoiceItem(invoice.id, line.id)
      const res = await addInventoryInvoiceItem(invoice.id, {
        item_id: line.item_id || undefined,
        description: line.description,
        upc: line.upc || undefined,
        quantity: q,
        unit_cost: c,
      })
      const updated = {
        ...res.item,
        matched_item_name: line.matched_item_name,
        matched_item_upc: line.matched_item_upc,
        _matched_name: line._matched_name,
      }
      setLines(ls => ls.map(x => x.id === line.id ? updated : x))
      setEditLineId(null)
    } catch (err) { setError(err.message || 'Could not save changes') } finally { setEditSaving(false) }
  }

  function confidencePill(line) {
    if (!line.match_source) return null
    const cls = line.match_confidence >= 0.85
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : line.match_confidence >= 0.6
        ? 'text-amber-700 bg-amber-50 border-amber-200'
        : 'text-text-muted bg-bg border-border'
    return (
      <span className={`text-[10px] font-bold uppercase rounded-full px-1.5 py-0.5 border ${cls}`}>
        {line.match_source}{line.match_confidence != null ? ` ${Math.round(line.match_confidence * 100)}%` : ''}
      </span>
    )
  }

  const allReceived = lines.length > 0 && lines.every(l => l.received)

  // Dedicated full-page loaders so reading and receiving are obviously working.
  if (parsing) return <FullScreenLoader title="Reading invoice…" subtitle="Pulling items and costs from the photo." />
  if (busy) return <FullScreenLoader title="Receiving into stock…" subtitle="Updating on-hand counts and item costs." />

  // Done screen with a clear Close action.
  if (result) {
    return createPortal(
      <div className="fixed inset-0 z-[60] bg-black/50 flex items-end" onClick={onClose}>
        <div className="bg-surface rounded-t-2xl w-full p-6 text-center" style={SHEET_PAD} onClick={e => e.stopPropagation()}>
          <div className="mx-auto w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mb-4">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-8 h-8 text-emerald-600"><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
          </div>
          <h3 className="text-lg font-bold text-text-primary">Received</h3>
          <p className="text-sm text-text-muted mt-1">
            {result.applied} line(s) received into stock{result.skipped > 0 ? `, ${result.skipped} skipped (no linked item)` : ''}.
          </p>
          <button onClick={onClose} className="w-full py-3 rounded-xl bg-wcs-red text-white text-sm font-semibold mt-5">Close</button>
        </div>
      </div>,
      document.body
    )
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end" onClick={onClose}>
      <div className="bg-surface rounded-t-2xl w-full p-5 max-h-[85dvh] overflow-y-auto" style={SHEET_PAD} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className="flex items-start justify-between mb-1">
          <div>
            <h3 className="text-base font-bold text-text-primary">{invoice.vendor}</h3>
            {invoice.invoice_number && <p className="text-xs text-text-muted">#{invoice.invoice_number}</p>}
          </div>
          <button onClick={onClose} className="text-text-muted text-sm px-2 py-1 shrink-0">Close</button>
        </div>
        {invoice.total != null && (
          <p className="text-xs text-text-muted mb-3">Total: <span className="font-semibold text-text-primary">{fmtMoney(invoice.total)}</span></p>
        )}

        {/* Page strip */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {files.map((f, i) => (
            <a
              key={f.id}
              href={f.file_link}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-wcs-red border border-wcs-red/30 bg-wcs-red/5 rounded-full px-2.5 py-1"
            >
              Page {f.page_no || i + 1}
            </a>
          ))}
          <label className="text-xs font-semibold text-text-muted border border-border rounded-full px-2.5 py-1 cursor-pointer">
            + Add page
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              capture="environment"
              multiple
              className="hidden"
              onChange={e => addPages(e.target.files)}
            />
          </label>
          <button
            onClick={reparse}
            disabled={parsing || files.length === 0}
            className="text-xs font-semibold text-text-muted border border-border rounded-full px-2.5 py-1 disabled:opacity-40"
          >
            {parsing ? 'Reading...' : 'Re-read'}
          </button>
        </div>

        {/* Lines */}
        {lines.length === 0 && !parsing && (
          <p className="text-sm text-text-muted mb-4">No line items parsed yet. Add pages and tap Re-read.</p>
        )}
        {parsing && <p className="text-sm text-text-muted mb-4">Reading invoice...</p>}

        {lines.map(line => {
          const matchedName = line._matched_name || line.matched_item_name
          const matchedUpc = line.matched_item_upc
          return (
          <div key={line.id} className="border border-border rounded-xl p-3 mb-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-text-primary truncate">
                  {matchedName || line.description || '—'}
                </p>
                {matchedName ? (
                  <p className="text-xs text-text-muted truncate">
                    {matchedUpc ? `UPC ${matchedUpc}` : 'Matched'}
                    {line.description && line.description !== matchedName ? ` · invoice: "${line.description}"` : ''}
                  </p>
                ) : null}
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-bold text-text-primary">{fmtQty(line.quantity)} × {fmtMoney(line.unit_cost)}</p>
                {!line.received && (
                  <button
                    onClick={() => editLineId === line.id ? setEditLineId(null) : startEdit(line)}
                    className="text-xs font-semibold text-wcs-red mt-0.5"
                  >
                    {editLineId === line.id ? 'Close' : 'Edit'}
                  </button>
                )}
              </div>
            </div>

            {/* Inline quantity / unit-cost editor */}
            {editLineId === line.id && !line.received && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1">Quantity</span>
                  <input
                    type="number" step="any" min="0" inputMode="decimal" autoFocus value={editQty}
                    onChange={e => setEditQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-bg text-sm text-text-primary"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1">Unit cost</span>
                  <input
                    type="number" step="0.01" min="0" inputMode="decimal" value={editCost}
                    onChange={e => setEditCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-bg text-sm text-text-primary"
                  />
                </label>
                <div className="col-span-2 flex gap-2">
                  <button onClick={() => setEditLineId(null)} className="flex-1 py-2 rounded-xl border border-border text-xs font-semibold text-text-muted">Cancel</button>
                  <button onClick={() => saveLineEdit(line)} disabled={editSaving} className="flex-1 py-2 rounded-xl bg-wcs-red text-white text-xs font-semibold disabled:opacity-50">
                    {editSaving ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>
            )}

            {/* Status / confidence */}
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              {line.received ? (
                <span className="text-[10px] font-bold uppercase text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1.5 py-0.5">
                  Received
                </span>
              ) : (
                <>
                  {!line.item_id && (
                    <span className="text-[10px] font-bold uppercase text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-1.5 py-0.5">
                      {line._omitted ? 'Omitted (new item)' : 'Not linked'}
                    </span>
                  )}
                  {confidencePill(line)}
                </>
              )}
            </div>

            {/* Match picker (unreceived lines only) */}
            {!line.received && (
              <div className="mt-2">
                <button
                  onClick={() => { setScanMsg(''); setMatchChooseLine(line.id) }}
                  className="text-xs font-semibold text-wcs-red"
                >
                  {line.item_id ? 'Change match' : 'Match item'}
                </button>

                {scanMsg && pickerLineId === line.id && (
                  <p className="text-xs text-amber-700 mt-1.5">{scanMsg}</p>
                )}

                {pickerLineId === line.id && (
                  <div className="mt-2">
                    <input
                      autoFocus
                      value={pickerQ}
                      onChange={e => setPickerQ(e.target.value)}
                      placeholder="Search by name or UPC..."
                      className="w-full px-3 py-2 rounded-xl border border-border bg-bg text-sm text-text-primary"
                    />
                    {pickerLoading && <p className="text-xs text-text-muted mt-1">Searching...</p>}
                    {!pickerLoading && pickerQ.trim().length >= 2 && pickerResults.length === 0 && (
                      <p className="text-xs text-text-muted mt-1">No items found.</p>
                    )}
                    {pickerResults.map(item => (
                      <button
                        key={item.id}
                        onClick={() => relink(line, item.id, item.item_name)}
                        className="w-full text-left px-3 py-2 rounded-xl border border-border bg-bg text-sm text-text-primary mt-1"
                      >
                        <span className="font-medium">{item.item_name}</span>
                        {item.upc && <span className="text-xs text-text-muted ml-2">{item.upc}</span>}
                      </button>
                    ))}
                  </div>
                )}

                {scanForLine === line.id && (
                  <Scanner
                    onDetected={code => scanToLink(line, code)}
                    onClose={() => setScanForLine(null)}
                  />
                )}
              </div>
            )}
          </div>
          )
        })}

        {error && <p className="text-xs text-wcs-red mb-3">{error}</p>}

        {/* Receive button */}
        <button
          onClick={receive}
          disabled={parsing || allReceived || lines.length === 0}
          className="w-full py-3 rounded-xl bg-wcs-red text-white text-sm font-semibold disabled:opacity-50 mt-2"
        >
          {allReceived ? 'All received' : 'Receive into stock'}
        </button>
      </div>

      {/* Match method popup: scan with the camera, or search by name/UPC */}
      {matchChooseLine && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-end" onClick={e => { e.stopPropagation(); setMatchChooseLine(null) }}>
          <div className="bg-surface rounded-t-2xl w-full p-5" style={SHEET_PAD} onClick={e => e.stopPropagation()}>
            <h3 className="text-base font-bold text-text-primary mb-1">Match this item</h3>
            <p className="text-xs text-text-muted mb-4">Find it in the catalog, or mark it as a new item to skip for now.</p>
            <button
              onClick={() => { const id = matchChooseLine; setMatchChooseLine(null); setScanMsg(''); setScanForLine(id) }}
              className="w-full py-3 rounded-xl bg-wcs-red text-white text-sm font-semibold mb-2 flex items-center justify-center gap-2"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.5v15M7.5 4.5v15M11.25 4.5v15M15 4.5v15M18 4.5v15M20.25 4.5v15" />
              </svg>
              Scan barcode
            </button>
            <button
              onClick={() => { const id = matchChooseLine; setMatchChooseLine(null); setScanMsg(''); setPickerLineId(id); setPickerQ(''); setPickerResults([]) }}
              className="w-full py-3 rounded-xl border border-border text-text-primary text-sm font-semibold mb-2 flex items-center justify-center gap-2"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.2-5.2m0 0A7.5 7.5 0 1 0 5.2 5.2a7.5 7.5 0 0 0 10.6 10.6Z" />
              </svg>
              Search by name or UPC
            </button>
            <button
              onClick={() => { const ln = lines.find(l => l.id === matchChooseLine); if (ln) unmatch(ln) }}
              className="w-full py-3 rounded-xl border border-border text-text-muted text-sm font-semibold mb-2 flex items-center justify-center gap-2"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 9.75l4.5 4.5m0-4.5l-4.5 4.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
              </svg>
              No match (new item)
            </button>
            <button onClick={() => setMatchChooseLine(null)} className="w-full py-2.5 text-text-muted text-sm font-semibold">Cancel</button>
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}

// One tappable list row. Deliberately no +/- here: stock only changes from the
// item sheet, so nobody adjusts a count by accident while scrolling.
function ItemRow({ item, counted, onOpen }) {
  const qty = Number(item.qty_on_hand)
  return (
    <button type="button" onClick={() => onOpen(item)} className="minv-row">
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-bold text-text-primary truncate">{item.item_name}</span>
        <span className="block text-xs text-text-muted mt-0.5">
          On record: <span className={qty < 0 ? 'text-wcs-red font-semibold' : ''}>{fmtQty(item.qty_on_hand)}</span>
          {item.category ? ` · ${item.category}` : ''}
        </span>
      </span>
      {counted
        ? <span className="minv-chip minv-chip--green">Counted ✓</span>
        : qty < 0
          ? <span className="minv-chip minv-chip--red">Oversold</span>
          : null}
      <span className="minv-chev" aria-hidden="true">›</span>
    </button>
  )
}

const ROLE_LVL = { team_member: 0, front_desk: 0, personal_trainer: 0, lead: 1, custom: 1, manager: 2, director: 3, corporate: 3, marketing: 3, admin: 4 }

const DISPLAY = { fontFamily: 'var(--wcs-display-face)' }

export default function MobileInventory({ user }) {
  const isAdmin = user?.staff?.role === 'admin'
  // Leads don't see margin (financial view stays manager+).
  const canSeeFinancials = (ROLE_LVL[user?.staff?.role] ?? 0) >= ROLE_LVL.manager
  // All-location roles pick any club; everyone else only their assigned clubs
  // (matches the backend scoping in routes/inventory.js).
  const canSeeAllClubs = ['corporate', 'marketing', 'admin'].includes(user?.staff?.role)
  const clubOptions = useMemo(() => {
    const all = LOCATION_OPTIONS.filter(o => o.slug !== 'all')
    if (canSeeAllClubs) return all
    const mineNames = (user?.staff?.locations || []).map(l => String(l.name || '').toLowerCase())
    const mine = all.filter(o => mineNames.includes(o.slug))
    return mine.length ? mine : all
  }, [canSeeAllClubs, user])
  const primarySlug = (user?.staff?.locations?.find(l => l.is_primary)?.name || user?.staff?.locations?.[0]?.name || 'Salem').toLowerCase()
  const [slug, setSlug] = useState(() => {
    if (clubOptions.some(o => o.slug === primarySlug)) return primarySlug
    return clubOptions[0]?.slug || 'salem'
  })
  const [scanning, setScanning] = useState(false)
  const [manualCode, setManualCode] = useState('')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const [results, setResults] = useState([])
  const [adjusting, setAdjusting] = useState(null)
  const [editing, setEditing] = useState(null) // item whose cost is being edited (admin)
  const [history, setHistory] = useState(null) // { item, movements }
  const [browse, setBrowse] = useState([])
  const [browseQ, setBrowseQ] = useState('')
  const [browseLoading, setBrowseLoading] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [reviewInvoice, setReviewInvoice] = useState(null)
  const [view, setView] = useState('choose') // 'choose' | 'restock' (received shipment) | 'count' (counting all items)
  // The club's full item list (same /inventory/items call as search, without a
  // term). Powers "Needs attention", the Count list and its progress line.
  const [allItems, setAllItems] = useState(null) // null = not loaded / unavailable
  // Items whose count was saved in this session (local only, per club).
  const [counted, setCounted] = useState(() => new Set())
  const searchRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    setAllItems(null)
    getInventoryItems({ location_slug: slug })
      .then(res => { if (!cancelled) setAllItems(res.items || []) })
      .catch(() => { if (!cancelled) setAllItems(null) })
    return () => { cancelled = true }
  }, [slug])

  async function lookup(code) {
    if (!code) return
    setLookupLoading(true); setLookupError(''); setResults([])
    try {
      const res = await lookupInventoryUpc(code.trim(), { location_slug: slug })
      if ((res.items || []).length === 0) {
        setLookupError(`No item found for UPC ${code} at ${slug}.`)
      } else {
        setResults(res.items)
      }
    } catch (err) {
      setLookupError(err.message || 'Lookup failed')
    } finally { setLookupLoading(false) }
  }

  function onScanDetected(code) {
    setScanning(false)
    setManualCode(code)
    lookup(code)
  }

  // Browse/search the club's items (no barcode handy).
  useEffect(() => {
    const term = browseQ.trim()
    if (term.length < 2) { setBrowse([]); return }
    let cancelled = false
    setBrowseLoading(true)
    const t = setTimeout(() => {
      getInventoryItems({ location_slug: slug, q: term })
        .then(res => { if (!cancelled) setBrowse((res.items || []).slice(0, 20)) })
        .catch(() => {})
        .finally(() => { if (!cancelled) setBrowseLoading(false) })
    }, 300)
    return () => { cancelled = true; clearTimeout(t) }
  }, [browseQ, slug])

  async function openHistory(item) {
    try {
      const res = await getInventoryItemMovements(item.id)
      setHistory({ item, movements: res.movements || [] })
    } catch { /* ignore */ }
  }

  const onSaved = (updated) => {
    setResults(list => list.map(i => i.id === updated.id ? updated : i))
    setBrowse(list => list.map(i => i.id === updated.id ? updated : i))
    setAllItems(list => list ? list.map(i => i.id === updated.id ? { ...i, ...updated } : i) : list)
  }
  const onAdjustSaved = (updated) => {
    onSaved(updated)
    if (view === 'count') setCounted(prev => new Set(prev).add(updated.id))
  }

  function goTo(next) {
    setView(next); setResults([]); setLookupError(''); setManualCode('')
  }

  // Search box: a typed barcode (digits only) goes through the UPC lookup, which
  // also tries leading-zero variants; names filter live via the browse search.
  function submitSearch(e) {
    e.preventDefault()
    const term = browseQ.trim()
    if (/^\d{6,}$/.test(term)) { setManualCode(term); lookup(term) }
    searchRef.current?.blur()
  }

  const needsAttention = useMemo(() => {
    if (!allItems) return []
    return allItems
      .filter(i => Number(i.qty_on_hand) <= 0)
      .sort((a, b) => Number(a.qty_on_hand) - Number(b.qty_on_hand))
  }, [allItems])

  const totalItems = allItems ? allItems.length : null
  const doneCount = allItems ? allItems.filter(i => counted.has(i.id)).length : counted.size
  const clubLabel = clubOptions.find(o => o.slug === slug)?.label || slug
  const searching = browseQ.trim().length >= 2
  const listItems = searching ? browse : (view === 'count' && allItems ? allItems : [])

  const title = view === 'restock' ? 'Restock' : view === 'count' ? 'Count' : 'Inventory'
  const subtitle = view === 'count' && totalItems != null
    ? `${clubLabel} · ${doneCount} of ${totalItems} done`
    : clubLabel

  return (
    <div className="pt-4 px-4 pb-24">
      <MobileHeader title={title} subtitle={subtitle} onBack={view !== 'choose' ? () => goTo('choose') : undefined} />

      {/* Club selector */}
      <select
        value={slug} onChange={e => { setSlug(e.target.value); setResults([]); setLookupError(''); setCounted(new Set()) }}
        className="w-full mt-3 mb-4 px-3 py-3 rounded-xl border border-border bg-surface text-sm text-text-primary"
      >
        {clubOptions.map(o => <option key={o.slug} value={o.slug}>{o.label}</option>)}
      </select>

      {/* Start — pick what you're here to do */}
      {view === 'choose' && (
        <>
          <div className="flex flex-col gap-3">
            <button onClick={() => goTo('restock')} className="minv-mode">
              <span className="minv-mode__icon bg-wcs-red">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
              </span>
              <span className="flex-1 min-w-0">
                <span className="block minv-display minv-mode__title" style={DISPLAY}>Restock</span>
                <span className="block text-[13px] text-text-muted mt-1">A shipment came in · snap the invoice</span>
              </span>
              <span className="minv-chev" aria-hidden="true">›</span>
            </button>
            <button onClick={() => goTo('count')} className="minv-mode">
              <span className="minv-mode__icon bg-black">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 8.25h15m-16.5 7.5h15m-1.8-13.5-3.9 19.5m-2.1-19.5-3.9 19.5" />
                </svg>
              </span>
              <span className="flex-1 min-w-0">
                <span className="block minv-display minv-mode__title" style={DISPLAY}>Count</span>
                <span className="block text-[13px] text-text-muted mt-1">Count everything on the shelf</span>
              </span>
              <span className="minv-chev" aria-hidden="true">›</span>
            </button>
          </div>

          {needsAttention.length > 0 && (
            <div className="mt-6">
              <p className="minv-label mb-2 px-1">Needs attention</p>
              <div className="flex flex-col gap-2">
                {needsAttention.slice(0, 6).map(item => {
                  const qty = Number(item.qty_on_hand)
                  return (
                    <button key={item.id} type="button" onClick={() => { goTo('count'); setAdjusting(item) }} className="minv-row">
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-text-primary truncate">{item.item_name}</span>
                        <span className="block text-xs text-text-muted mt-0.5">
                          {fmtQty(item.qty_on_hand)} on hand{qty < 0 ? ' · recount' : ''}
                        </span>
                      </span>
                      {qty < 0
                        ? <span className="minv-chip minv-chip--red">Oversold</span>
                        : <span className="minv-chip minv-chip--amber">Out</span>}
                    </button>
                  )
                })}
              </div>
              {needsAttention.length > 6 && (
                <p className="text-xs text-text-muted mt-2 px-1">+{needsAttention.length - 6} more at zero or below</p>
              )}
            </div>
          )}
        </>
      )}

      {view !== 'choose' && (
      <>
      {/* Snap Invoice (Restock only) */}
      {view === 'restock' && (
        <button
          onClick={() => setCapturing(true)}
          className="minv-mode mb-3"
          style={{ padding: '0.875rem 1rem' }}
        >
          <span className="minv-mode__icon bg-wcs-red" style={{ width: '2.75rem', height: '2.75rem', borderRadius: '0.75rem' }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-5 h-5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
            </svg>
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold">Snap invoice</span>
            <span className="block text-xs text-text-muted mt-0.5">Read the items and costs from a photo</span>
          </span>
          <span className="minv-chev" aria-hidden="true">›</span>
        </button>
      )}

      {/* Count progress */}
      {view === 'count' && totalItems != null && totalItems > 0 && (
        <div className="mb-3">
          <div className="flex items-baseline justify-between mb-1.5 px-0.5">
            <span className="text-xs font-semibold text-text-primary">{doneCount} of {totalItems} done</span>
            <span className="text-xs text-text-muted">{Math.round((doneCount / totalItems) * 100)}%</span>
          </div>
          <div className="minv-progress"><i className="bg-wcs-red" style={{ width: `${Math.min(100, (doneCount / totalItems) * 100)}%` }} /></div>
        </div>
      )}

      {/* Search + scan */}
      <form onSubmit={submitSearch} className="minv-search mb-3">
        <input
          ref={searchRef}
          value={browseQ} onChange={e => setBrowseQ(e.target.value)}
          placeholder="Search items or type a UPC"
          enterKeyHint="search"
          aria-label="Search items"
        />
        <button type="button" onClick={() => setScanning(true)} className="minv-scan bg-wcs-red" aria-label="Scan barcode">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 7.5V5.25A1.5 1.5 0 0 1 5.25 3.75H7.5m9 0h2.25a1.5 1.5 0 0 1 1.5 1.5V7.5m0 9v2.25a1.5 1.5 0 0 1-1.5 1.5H16.5m-9 0H5.25a1.5 1.5 0 0 1-1.5-1.5V16.5M7.5 8.25v7.5M10.5 8.25v7.5M13.5 8.25v7.5M16.5 8.25v7.5" />
          </svg>
        </button>
      </form>

      {lookupLoading && <p className="text-xs text-text-muted mb-3 px-1">Looking up UPC {manualCode}…</p>}
      {lookupError && (
        <p className="text-sm text-wcs-red bg-surface border border-border rounded-xl px-3 py-3 mb-3">{lookupError}</p>
      )}

      {/* Scanned / UPC results */}
      {results.length > 0 && (
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2 px-1">
            <p className="minv-label">Scanned{manualCode ? ` · ${manualCode}` : ''}</p>
            <button type="button" onClick={() => { setResults([]); setManualCode('') }} className="text-xs font-semibold text-text-muted">Clear</button>
          </div>
          <div className="flex flex-col gap-2">
            {results.map(item => <ItemRow key={item.id} item={item} counted={view === 'count' && counted.has(item.id)} onOpen={setAdjusting} />)}
          </div>
        </div>
      )}

      {/* Search results, or the whole club list while counting */}
      {browseLoading && <p className="text-xs text-text-muted mb-2 px-1">Searching…</p>}
      {searching && !browseLoading && browse.length === 0 && (
        <p className="text-sm text-text-muted bg-surface border border-border rounded-xl px-3 py-3">No items match “{browseQ.trim()}”.</p>
      )}
      {!searching && results.length === 0 && view === 'restock' && (
        <p className="text-sm text-text-muted text-center px-6 py-6">Scan a barcode or search by name, then tap the item to add what arrived.</p>
      )}
      {!searching && view === 'count' && allItems === null && (
        <div className="flex justify-center py-8"><WcsLoadingMark size={36} className="text-wcs-red" /></div>
      )}
      {listItems.length > 0 && (
        <div className="flex flex-col gap-2">
          {!searching && view === 'count' && <p className="minv-label mb-0.5 px-1">All items</p>}
          {listItems.map(item => <ItemRow key={item.id} item={item} counted={view === 'count' && counted.has(item.id)} onOpen={setAdjusting} />)}
        </div>
      )}
      </>
      )}

      {scanning && <Scanner onDetected={onScanDetected} onClose={() => setScanning(false)} />}
      {adjusting && (
        <AdjustSheet
          key={adjusting.id}
          item={adjusting}
          lockedMode={view === 'count' ? 'count' : 'delta'}
          showFinancials={canSeeFinancials}
          onHistory={() => { const it = adjusting; setAdjusting(null); openHistory(it) }}
          onEditCost={isAdmin && view === 'restock' ? () => { const it = adjusting; setAdjusting(null); setEditing(it) } : null}
          onClose={() => setAdjusting(null)}
          onSaved={onAdjustSaved}
        />
      )}
      {editing && <EditCostSheet item={editing} onClose={() => setEditing(null)} onSaved={onSaved} />}
      {capturing && (
        <InvoiceCaptureSheet
          slug={slug}
          onClose={() => setCapturing(false)}
          onParsed={inv => { setCapturing(false); setReviewInvoice(inv) }}
        />
      )}
      {reviewInvoice && (
        <InvoiceReviewSheet
          slug={slug}
          invoice={reviewInvoice}
          onClose={() => setReviewInvoice(null)}
        />
      )}

      {history && createPortal(
        <div className="minv-backdrop fixed inset-0 z-[60] bg-black/50 flex items-end" onClick={() => setHistory(null)}>
          <div className="minv-sheet bg-surface w-full px-5 pt-3 max-h-[75dvh] overflow-y-auto" style={SHEET_PAD} onClick={e => e.stopPropagation()}>
            <div className="minv-grab" />
            <p className="text-[17px] font-bold text-text-primary">{history.item.item_name}</p>
            <p className="minv-label mt-1 mb-3">History</p>
            {history.movements.length === 0 && <p className="text-sm text-text-muted">No stock movements yet.</p>}
            {history.movements.map(m => (
              <div key={m.id} className="flex items-center justify-between py-2.5 border-b border-border/50 text-sm">
                <div>
                  <p className="text-text-primary font-medium">{MOVEMENT_LABELS[m.kind] || m.kind}</p>
                  <p className="text-xs text-text-muted">{fmtDateTime(m.occurred_at)}{(m.created_by_name || m.employee_name) ? ` · ${m.created_by_name || m.employee_name}` : m.source === 'abc_pos' ? ' · ABC POS' : ''}</p>
                </div>
                <span className={`font-bold ${Number(m.qty_delta) < 0 ? 'text-wcs-red' : 'text-emerald-600'}`}>
                  {Number(m.qty_delta) > 0 ? '+' : ''}{fmtQty(m.qty_delta)}
                </span>
              </div>
            ))}
            <button onClick={() => setHistory(null)} className="w-full h-11 rounded-xl border border-border text-sm font-semibold text-text-muted mt-4">Close</button>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
