// Small shared pieces for the Marketing instance pages.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { marketingHub } from '../../lib/api'

export const inputCls = 'px-3 py-2 rounded-lg border border-border bg-bg text-sm text-text-primary focus:outline-none focus:border-wcs-red w-full'
export const btnPrimary = 'px-3 py-1.5 rounded-lg bg-wcs-red text-white text-xs font-semibold hover:bg-wcs-red/90 transition-colors disabled:opacity-50'
export const btnGhost = 'px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text-muted hover:text-text-primary hover:border-text-muted transition-colors disabled:opacity-50'
export const cardCls = 'bg-surface rounded-xl border border-border'

export const fmtMoney = (n, digits = 0) => (n == null || Number.isNaN(Number(n)))
  ? '—'
  : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits })
export const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 }))
export const fmtPct = (n) => (n == null || !Number.isFinite(n) ? '—' : `${Math.round(n * 100)}%`)
export const ymd = (d) => {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

export function PageHeader({ title, sub, children }) {
  return (
    <div className={`${cardCls} px-5 py-4 mb-4 flex items-center justify-between gap-3 flex-wrap`}>
      <div className="min-w-0">
        <h2 className="text-lg font-bold text-text-primary">{title}</h2>
        {sub && <p className="text-xs text-text-muted mt-0.5">{sub}</p>}
      </div>
      {children && <div className="flex items-center gap-2 flex-wrap">{children}</div>}
    </div>
  )
}

export function Stat({ label, value, sub, tone }) {
  const toneCls = tone === 'bad' ? 'text-wcs-red' : tone === 'good' ? 'text-emerald-600' : 'text-text-primary'
  return (
    <div className={`${cardCls} px-4 py-3`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">{label}</p>
      <p className={`text-2xl font-black mt-1 ${toneCls}`}>{value}</p>
      {sub && <p className="text-xs text-text-muted mt-0.5">{sub}</p>}
    </div>
  )
}

export function ErrorNote({ error }) {
  if (!error) return null
  return <p className="text-sm text-wcs-red bg-surface border border-wcs-red/30 rounded-lg px-3 py-2 mb-3">{error}</p>
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
      {tabs.map(t => (
        <button key={t.key} type="button" onClick={() => onChange(t.key)}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${value === t.key ? 'bg-wcs-red text-white' : 'text-text-muted hover:text-text-primary'}`}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

// Budget bar: actual against plan, red past 100%.
export function PaceBar({ actual, budget }) {
  const pct = budget > 0 ? actual / budget : 0
  return (
    <div className="h-2 rounded-full bg-bg overflow-hidden" title={budget > 0 ? `${Math.round(pct * 100)}% of plan` : 'No plan'}>
      <div className={`h-full rounded-full ${pct > 1 ? 'bg-wcs-red' : pct > 0.9 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, pct * 100)}%` }} />
    </div>
  )
}

const RANGES = [
  { key: 'mtd', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'qtd', label: 'This quarter' },
  { key: 'ytd', label: 'This year' },
  { key: 'last_30', label: '30 days' },
  { key: 'last_90', label: '90 days' },
]
export function rangeFor(key) {
  const now = new Date()
  const y = now.getFullYear(), m = now.getMonth()
  const today = ymd(now)
  switch (key) {
    case 'today': return { start: today, end: today }
    case 'yesterday': { const d = ymd(new Date(now.getTime() - 86400000)); return { start: d, end: d } }
    case 'last_7': return { start: ymd(new Date(now.getTime() - 6 * 86400000)), end: today }
    case 'last_month': return { start: ymd(new Date(y, m - 1, 1)), end: ymd(new Date(y, m, 0)) }
    case 'qtd': return { start: ymd(new Date(y, Math.floor(m / 3) * 3, 1)), end: today }
    case 'ytd': return { start: `${y}-01-01`, end: today }
    case 'last_30': return { start: ymd(new Date(now.getTime() - 29 * 86400000)), end: today }
    case 'last_90': return { start: ymd(new Date(now.getTime() - 89 * 86400000)), end: today }
    default: return { start: ymd(new Date(y, m, 1)), end: today }
  }
}

// Quick ranges for the ops-style DateRangePicker (components/reports).
export const AD_QUICK_RANGES = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last_7', label: 'Last 7 Days' },
  { key: 'last_30', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'last_90', label: 'Last 90 Days' },
  { key: 'ytd', label: 'YTD' },
]

export function RangePicker({ value, onChange }) {
  const [custom, setCustom] = useState(false)
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={custom ? 'custom' : value.key}
        onChange={e => {
          if (e.target.value === 'custom') { setCustom(true); return }
          setCustom(false)
          onChange({ key: e.target.value, ...rangeFor(e.target.value) })
        }}>
        {RANGES.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
        <option value="custom">Custom…</option>
      </select>
      {custom && (
        <>
          <input type="date" className={`${inputCls} !w-auto !py-1.5 text-xs`} value={value.start} onChange={e => onChange({ ...value, key: 'custom', start: e.target.value })} />
          <span className="text-xs text-text-muted">to</span>
          <input type="date" className={`${inputCls} !w-auto !py-1.5 text-xs`} value={value.end} onChange={e => onChange({ ...value, key: 'custom', end: e.target.value })} />
        </>
      )}
    </div>
  )
}

// /marketing-hub/meta, loaded once per page load and shared.
let metaPromise = null
export function useHubMeta() {
  const [meta, setMeta] = useState(null)
  useEffect(() => {
    if (!metaPromise) metaPromise = marketingHub.meta().catch(e => { metaPromise = null; throw e })
    let live = true
    metaPromise.then(m => { if (live) setMeta(m) }).catch(() => {})
    return () => { live = false }
  }, [])
  return meta
}

// Drop the cached meta so the next page that mounts reads fresh categories.
export function refreshHubMeta() { metaPromise = null }

export function clubName(meta, slug) {
  if (!slug || slug === 'all') return 'All clubs / Corporate'
  return meta?.clubs?.find(c => c.slug === slug)?.name || slug
}

export function Modal({ title, onClose, children, wide, xwide }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-[150] bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`${cardCls} w-full ${xwide ? 'max-w-5xl' : wide ? 'max-w-3xl' : 'max-w-xl'} my-8 shadow-2xl`}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h3 className="text-base font-bold text-text-primary">{title}</h3>
          <button type="button" onClick={onClose} className="text-text-muted hover:text-text-primary text-xl leading-none" aria-label="Close">×</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-text-muted mt-1">{hint}</span>}
    </label>
  )
}

// Simple horizontal bars for a ranked list.
export function BarList({ rows, valueKey = 'value', labelKey = 'label', format = fmtMoney, max }) {
  const top = max ?? Math.max(1, ...rows.map(r => Number(r[valueKey]) || 0))
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i}>
          <div className="flex items-center justify-between text-xs mb-0.5">
            <span className="text-text-primary font-medium truncate pr-2">{r[labelKey]}</span>
            <span className="text-text-muted tabular-nums">{format(r[valueKey])}</span>
          </div>
          <div className="h-1.5 rounded-full bg-bg overflow-hidden">
            <div className="h-full rounded-full bg-wcs-red/80" style={{ width: `${Math.max(1, (Number(r[valueKey]) || 0) / top * 100)}%` }} />
          </div>
        </div>
      ))}
      {!rows.length && <p className="text-xs text-text-muted">Nothing yet.</p>}
    </div>
  )
}
