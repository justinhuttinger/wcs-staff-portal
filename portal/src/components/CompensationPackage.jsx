import { useState, useEffect, useRef } from 'react'
import {
  getCompensationTemplates,
  getCompensationPackages,
  createCompensationPackage,
  emailCompensationPackage,
  getCompensationPackageRecipient,
  fetchCompensationPackagePdf, saveCompensationPackageToPaychex,
  previewCompensationPackage,
  getCompensationPackageHtml,
  saveBlobAs,
} from '../lib/api'
import SignaturePad from './SignaturePad'

// HR > (pick a person) > Compensation package.
//
// 1. Pick the position type (front desk, standard, PT, manager, Group X).
// 2. The template's standard terms load as line items. Each is locked to the
//    standard until the manager clicks Edit, and each (except base pay) can
//    be switched off to leave it off this person's package.
//    Hourly wages start at the Oregon minimum wage for the club and effective
//    date, and warn (but allow) going below it.
// 3. Bonuses start switched off: turn one on and say what it is, how it is
//    earned and how often it pays.
// 4. Review, create: the server saves it and renders the PDF, which can then
//    be downloaded, printed or emailed from here or from the person's file.

const INPUT = 'w-full px-3 py-2 rounded-lg border border-border bg-bg text-text-primary text-sm focus:outline-none focus:border-wcs-red'
const LABEL = 'text-xs font-semibold text-text-muted uppercase tracking-wider'
const BTN = 'px-4 py-2 text-sm font-semibold rounded-lg border border-border bg-surface text-text-primary hover:bg-bg transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_RED = 'px-4 py-2 text-sm font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed'

const TYPE_LABELS = { hourly: 'Hourly', salary: 'Salary', flat: 'Flat rate', percent: 'Percent', tiered: 'Sliding scale', text: 'Text only' }

const ROLE_ICONS = {
  front_desk: 'M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008h-.008v-.008Zm0 3h.008v.008h-.008v-.008Zm0 3h.008v.008h-.008v-.008Z',
  standard: 'M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z',
  personal_trainer: 'M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z',
  manager: 'M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 0 0 .75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 0 0-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0 1 12 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 0 1-.673-.38m0 0A2.18 2.18 0 0 1 3 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 0 1 3.413-.387m7.5 0V5.25A2.25 2.25 0 0 0 13.5 3h-3a2.25 2.25 0 0 0-2.25 2.25v.894m7.5 0a48.667 48.667 0 0 0-7.5 0',
  group_x: 'M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z',
}

const usd = (n, digits) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

// Mirrors formatAmount in auth/src/services/compensationPackage.js.
export function formatAmount(item) {
  if (item.type === 'tiered') return 'Sliding scale'
  const n = Number(String(item.amount ?? '').replace(/[$,%\s]/g, ''))
  if (item.type === 'text' || item.amount === '' || item.amount == null || !Number.isFinite(n)) return ''
  switch (item.type) {
    case 'hourly': return `${usd(n, 2)} / hour`
    case 'salary': return `${usd(n, 0)} / year`
    case 'flat': return item.unit ? `${usd(n, 2)} per ${item.unit}` : usd(n, 2)
    case 'percent': return item.unit ? `${n}% of ${item.unit}` : `${n}%`
    default: return ''
  }
}

const toNum = v => {
  const n = Number(String(v ?? '').replace(/[$,%\s]/g, ''))
  return v === '' || v == null || !Number.isFinite(n) ? null : n
}

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Mirrors minimumWageFor in auth/src/config/compensationTemplates.js, from the
// schedule the templates endpoint sends.
const REGION_LABELS = { portland: 'Portland metro', standard: 'standard', nonurban: 'nonurban' }
export function minimumWageFor(minimumWage, slug, date) {
  const schedule = minimumWage?.schedule || []
  if (!schedule.length) return null
  const region = minimumWage.clubRegions?.[String(slug || '').toLowerCase()] || 'standard'
  const on = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : todayIso()
  const row = [...schedule].reverse().find(r => r.effective <= on) || schedule[0]
  return { rate: row[region], region, regionLabel: REGION_LABELS[region] }
}

function formatDate(d) {
  if (!d) return ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T12:00:00') : new Date(d)
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function pdfName(pkg) {
  const who = (pkg.employee_name || 'employee').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')
  return `Compensation_Package_${who}_${String(pkg.created_at || new Date().toISOString()).slice(0, 10)}.pdf`
}

// Prints a PDF blob through a hidden iframe; if the browser will not print
// it there, the PDF opens in a new tab where the print button is one click.
function printBlob(blob) {
  const url = URL.createObjectURL(blob)
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  frame.src = url
  const cleanup = () => setTimeout(() => { frame.remove(); URL.revokeObjectURL(url) }, 60_000)
  frame.onload = () => {
    try {
      frame.contentWindow.focus()
      frame.contentWindow.print()
    } catch {
      window.open(url, '_blank')
    }
    cleanup()
  }
  document.body.appendChild(frame)
}

let uid = 0
const newId = () => `i${Date.now().toString(36)}${(uid++).toString(36)}`

// ---------------------------------------------------------------------------
// Download / Print / Email for a saved package
// ---------------------------------------------------------------------------
export function PackageActions({ pkg, defaultEmail, onEmailed }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [showEmail, setShowEmail] = useState(false)
  const [to, setTo] = useState('')
  const [cc, setCc] = useState('')
  const [toSource, setToSource] = useState(null)
  const [loadingRecipient, setLoadingRecipient] = useState(false)
  const [recipientLoaded, setRecipientLoaded] = useState(false)
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(pkg.emailed_to ? { to: pkg.emailed_to, at: pkg.emailed_at } : null)
  const [inPaychex, setInPaychex] = useState(pkg.paychex_document_id ? { at: pkg.paychex_uploaded_at } : null)

  async function run(kind, fn) {
    setBusy(kind); setError('')
    try { await fn() } catch (err) { setError(err.message || 'Something went wrong') } finally { setBusy('') }
  }

  const download = () => run('download', async () => saveBlobAs(await fetchCompensationPackagePdf(pkg.id), pdfName(pkg)))
  const print = () => run('print', async () => printBlob(await fetchCompensationPackagePdf(pkg.id)))
  const toPaychex = () => run('paychex', async () => {
    const r = await saveCompensationPackageToPaychex(pkg.id)
    setInPaychex({ at: r.paychex_uploaded_at })
  })
  // The first time Email opens, fill To from Paychex and CC with you.
  async function openEmail() {
    const opening = !showEmail
    setShowEmail(opening)
    if (!opening || recipientLoaded) return
    setLoadingRecipient(true)
    try {
      const r = await getCompensationPackageRecipient(pkg.id)
      setTo(t => t || r.to || defaultEmail || '')
      setToSource(r.to ? r.source : null)
      setCc(c => c || r.cc || '')
    } catch {
      setTo(t => t || defaultEmail || '')
    } finally {
      setLoadingRecipient(false)
      setRecipientLoaded(true)
    }
  }

  const send = () => run('email', async () => {
    const r = await emailCompensationPackage(pkg.id, { to: to.trim(), cc: cc.trim(), message: message.trim() })
    setSent({ to: r.emailed_to, at: r.emailed_at })
    setShowEmail(false)
    onEmailed?.(r)
  })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN_RED} onClick={download} disabled={!!busy}>
          {busy === 'download' ? 'Preparing…' : 'Download PDF'}
        </button>
        <button type="button" className={BTN} onClick={print} disabled={!!busy}>
          {busy === 'print' ? 'Opening…' : 'Print'}
        </button>
        <button type="button" className={BTN} onClick={openEmail} disabled={!!busy} aria-expanded={showEmail}>
          Email
        </button>
        {pkg.worker_id && !inPaychex && (
          <button type="button" className={BTN} onClick={toPaychex} disabled={!!busy} title="Save this PDF to their Paychex file, where they can see it">
            {busy === 'paychex' ? 'Saving…' : 'Save to Paychex'}
          </button>
        )}
      </div>
      {inPaychex && (
        <p className="text-xs text-green-700">Saved to their Paychex file{inPaychex.at ? ` on ${formatDate(inPaychex.at)}` : ''}</p>
      )}
      {sent && !showEmail && (
        <p className="text-xs text-text-muted">Emailed to {sent.to}{sent.at ? ` on ${formatDate(sent.at)}` : ''}</p>
      )}
      {showEmail && (
        <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-2">
          <label className="block">
            <span className={LABEL}>Send to</span>
            <input type="email" className={INPUT + ' mt-1'} value={to} onChange={e => { setTo(e.target.value); setToSource(null) }}
              placeholder={loadingRecipient ? 'Looking up their email in Paychex…' : 'name@email.com'} />
            {toSource === 'paychex' && <span className="block text-[11px] text-text-muted mt-1">From Paychex. Change it if you need to.</span>}
            {recipientLoaded && !to && !loadingRecipient && <span className="block text-[11px] text-text-muted mt-1">No email on file in Paychex; type one in.</span>}
          </label>
          <label className="block">
            <span className={LABEL}>CC (optional)</span>
            <input className={INPUT + ' mt-1'} value={cc} onChange={e => setCc(e.target.value)} placeholder="manager@westcoaststrength.com, …" />
            <span className="block text-[11px] text-text-muted mt-1">Separate more than one with commas. Leave empty to copy no one.</span>
          </label>
          <label className="block">
            <span className={LABEL}>Message (optional)</span>
            <textarea className={INPUT + ' mt-1 resize-y'} rows={3} value={message} onChange={e => setMessage(e.target.value)}
              placeholder="Attached is your compensation package with West Coast Strength…" />
          </label>
          <p className="text-[11px] text-text-muted">The PDF is attached. Replies come to you.</p>
          <div className="flex gap-2">
            <button type="button" className={BTN_RED} onClick={send} disabled={!!busy || !to.trim()}>
              {busy === 'email' ? 'Sending…' : 'Send email'}
            </button>
            <button type="button" className={BTN} onClick={() => setShowEmail(false)}>Cancel</button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// The package exactly as it prints: the server's PDF HTML in an iframe,
// scaled down to fit the column.
// ---------------------------------------------------------------------------
const PAGE_PX = 816 + 60 // 8.5in page plus the screen padding around it

export function PackageDocument({ html }) {
  const wrap = useRef(null)
  const frame = useRef(null)
  const [scale, setScale] = useState(1)
  const [height, setHeight] = useState(1100)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / PAGE_PX)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  function measure() {
    const doc = frame.current?.contentDocument
    if (!doc) return
    const fit = () => setHeight(doc.documentElement.scrollHeight)
    fit()
    doc.fonts?.ready.then(fit)
  }

  return (
    <div ref={wrap} className="rounded-xl overflow-hidden border border-border bg-[#DEDEE2]" style={{ height: height * scale }}>
      {html ? (
        <iframe
          ref={frame}
          title="Compensation package"
          srcDoc={html}
          onLoad={measure}
          sandbox="allow-same-origin"
          style={{ width: PAGE_PX, height, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0', display: 'block' }}
        />
      ) : (
        <p className="text-sm text-text-muted p-6">Loading…</p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sliding scale editor: "from N sessions, $X each". The rate of the highest
// tier reached applies to every session in the period.
// ---------------------------------------------------------------------------
function pluralUnit(unit) {
  const [first, ...rest] = String(unit).split(' ')
  const plural = /(s|x|ch|sh)$/i.test(first) ? `${first}es` : `${first}s`
  return [plural, ...rest].join(' ')
}

function TierEditor({ item, onChange }) {
  const tiers = item.tiers || []
  const setTier = (i, patch) => onChange({ tiers: tiers.map((t, n) => (n === i ? { ...t, ...patch } : t)) })
  const addTier = () => {
    const last = tiers[tiers.length - 1]
    onChange({ tiers: [...tiers, { from: last ? Number(last.from || 0) + 10 : 1, rate: '' }] })
  }
  const unit = item.unit || 'session'
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="block"><span className="text-[11px] font-semibold text-text-muted">Counted per</span>
          <input className={INPUT + ' mt-1'} value={item.unit || ''} onChange={e => onChange({ unit: e.target.value })} placeholder="session serviced" /></label>
        <label className="block"><span className="text-[11px] font-semibold text-text-muted">Over each</span>
          <select className={INPUT + ' mt-1'} value={item.period || 'pay period'} onChange={e => onChange({ period: e.target.value })}>
            {['pay period', 'week', 'month', 'quarter'].map(p => <option key={p} value={p}>{p}</option>)}
          </select></label>
      </div>
      <div className="rounded-lg border border-border overflow-hidden">
        <div className="grid grid-cols-[1fr_1fr_2.25rem] gap-2 px-3 py-1.5 bg-bg text-[11px] font-semibold text-text-muted uppercase tracking-wider">
          <span>From ({pluralUnit(unit)} in the {item.period || 'pay period'})</span><span>Pays (each)</span><span />
        </div>
        {tiers.map((t, i) => {
          const next = tiers[i + 1]
          const range = next && Number(next.from) > Number(t.from) ? `${t.from}–${Number(next.from) - 1}` : `${t.from || '?'}+`
          return (
            <div key={i} className="grid grid-cols-[1fr_1fr_2.25rem] gap-2 px-3 py-1.5 border-t border-border items-center">
              <div className="flex items-center gap-2">
                <input className={INPUT} inputMode="numeric" value={t.from ?? ''} onChange={e => setTier(i, { from: e.target.value.replace(/\D/g, '') })} aria-label={`Tier ${i + 1} starts at`} />
                <span className="text-xs text-text-muted whitespace-nowrap">{range}</span>
              </div>
              <input className={INPUT} inputMode="decimal" value={t.rate ?? ''} onChange={e => setTier(i, { rate: e.target.value })} placeholder="$ per session serviced" aria-label={`Tier ${i + 1} rate`} />
              <button type="button" onClick={() => onChange({ tiers: tiers.filter((_, n) => n !== i) })} disabled={tiers.length <= 1}
                className="p-1.5 rounded-md text-text-muted hover:text-red-600 hover:bg-bg disabled:opacity-30" aria-label={`Remove tier ${i + 1}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
              </button>
            </div>
          )
        })}
      </div>
      <button type="button" onClick={addTier} className="text-xs font-semibold text-wcs-red hover:underline">+ Add tier</button>
    </div>
  )
}

function TierSummary({ item }) {
  const tiers = (item.tiers || []).filter(t => toNum(t.rate) != null)
  if (!tiers.length) return <p className="text-xs text-text-muted">No tier rates set yet. Click Edit to fill them in.</p>
  return (
    <p className="text-xs text-text-primary">
      {tiers.map((t, i) => {
        const next = tiers[i + 1]
        const range = next ? `${t.from}–${Number(next.from) - 1}` : `${t.from}+`
        return <span key={i} className="inline-block mr-3"><b>{range}</b>: {usd(toNum(t.rate), 2)} each</span>
      })}
      <span className="text-text-muted">per {item.unit || 'session'}, counted each {item.period || 'pay period'}</span>
    </p>
  )
}

// ---------------------------------------------------------------------------
// One pay line in the builder
// ---------------------------------------------------------------------------
function LineItem({ item, minWage, onChange, onRemove }) {
  const unlocked = !item.locked
  // A line that isn't applied stays one compact row until it's ticked on.
  const editing = unlocked && (item.included || item.custom)
  // Only a line that started locked to the standard counts as edited.
  const set = patch => onChange({ ...item, ...patch, edited: item.edited || !!item.standardLocked })
  const amountLabel = { hourly: '$ per hour', salary: '$ per year', flat: '$ amount', percent: '%' }[item.type]
  const amount = toNum(item.amount)
  const belowMin = item.type === 'hourly' && minWage && amount != null && amount < minWage.rate

  function changeType(type) {
    const patch = { type }
    if (type === 'tiered' && !item.tiers?.length) patch.tiers = [{ from: 1, rate: '' }, { from: 10, rate: '' }]
    set(patch)
  }

  return (
    <div className={`rounded-xl border p-4 transition-colors ${item.included ? 'border-border bg-surface' : 'border-dashed border-border bg-bg/40'}`}>
      <div className="flex items-start gap-3">
        <label className="mt-0.5 shrink-0" title={item.required ? 'Always included' : item.included ? 'Leave off this package' : 'Apply to this package'}>
          <input
            type="checkbox"
            className="w-4 h-4 accent-[#C8102E]"
            checked={item.included}
            disabled={item.required}
            onChange={e => onChange({ ...item, included: e.target.checked })}
            aria-label={`Apply ${item.label}`}
          />
        </label>

        <div className={`flex-1 min-w-0 ${item.included ? '' : 'opacity-60'}`}>
          {editing ? (
            <div className="space-y-2">
              <div className={`grid grid-cols-1 gap-2 ${item.custom ? 'sm:grid-cols-[1fr_9rem]' : ''}`}>
                <input className={INPUT} value={item.label} onChange={e => set({ label: e.target.value })} placeholder="Line item name" aria-label="Line item name" />
                {item.custom && (
                  <select className={INPUT} value={item.type} onChange={e => changeType(e.target.value)} aria-label="Pay type">
                    {Object.entries(TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                )}
              </div>
              {item.type === 'tiered' ? (
                <TierEditor item={item} onChange={set} />
              ) : item.type !== 'text' && (
                <div className="grid grid-cols-1 sm:grid-cols-[9rem_1fr] gap-2">
                  <input className={INPUT + (belowMin ? ' !border-amber-500' : '')} inputMode="decimal" value={item.amount ?? ''} onChange={e => set({ amount: e.target.value })} placeholder={amountLabel} aria-label={amountLabel} />
                  {(item.type === 'flat' || item.type === 'percent') && (
                    <input className={INPUT} value={item.unit || ''} onChange={e => set({ unit: e.target.value })}
                      placeholder={item.type === 'flat' ? 'per… (e.g. session serviced)' : 'of… (e.g. package value)'} aria-label="Unit" />
                  )}
                </div>
              )}
              <textarea className={INPUT + ' resize-y'} rows={2} value={item.details || ''} onChange={e => set({ details: e.target.value })} placeholder="Details shown on the package" aria-label="Details" />
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <b className="text-sm text-text-primary">{item.label}</b>
                {item.type !== 'tiered' && <span className="text-sm font-semibold text-text-primary">{formatAmount(item)}</span>}
                {item.edited && <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 rounded px-1 py-0.5">edited</span>}
                {!item.included && <span className="text-[10px] font-semibold text-text-muted bg-bg rounded px-1 py-0.5">not applied</span>}
              </div>
              {item.type === 'tiered' && <div className="mt-1"><TierSummary item={item} /></div>}
              {item.details && <p className="text-xs text-text-muted mt-0.5">{item.details}</p>}
            </div>
          )}
          {item.type === 'hourly' && minWage && (
            belowMin ? (
              <p className="mt-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1">
                Warning: this is below the Oregon minimum wage of {usd(minWage.rate, 2)}/hour ({minWage.regionLabel}) for this club. You can still save it.
              </p>
            ) : item.minWage && (
              <p className="mt-1 text-[11px] text-text-muted">Oregon minimum wage here: {usd(minWage.rate, 2)}/hour ({minWage.regionLabel})</p>
            )
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!item.included && !item.custom ? null : item.custom ? (
            <button type="button" onClick={onRemove} className="p-1.5 rounded-md text-text-muted hover:text-red-600 hover:bg-bg" title="Remove line" aria-label={`Remove ${item.label}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onChange({ ...item, locked: !item.locked })}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold ${unlocked ? 'text-amber-700 bg-amber-50' : 'text-text-muted hover:bg-bg'}`}
              title={unlocked ? 'Save this line' : 'Edit this line for this person'}
              aria-pressed={unlocked}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5" aria-hidden="true">
                {unlocked
                  ? <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                  : <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Z" />}
              </svg>
              {unlocked ? 'Save' : 'Edit'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// A bonus starts switched off. Turned on, it needs what it is, how it is
// earned and how often it pays.
function BonusRow({ bonus, frequencies, onChange, onRemove, removable }) {
  const set = patch => onChange({ ...bonus, ...patch })
  return (
    <div className={`rounded-xl border p-4 space-y-2 ${bonus.included ? 'border-border bg-surface' : 'border-dashed border-border bg-bg/40'}`}>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-text-primary cursor-pointer">
          <input type="checkbox" className="w-4 h-4 accent-[#C8102E]" checked={bonus.included} onChange={e => set({ included: e.target.checked })} />
          {bonus.included ? (bonus.title || 'Bonus') : 'Add a bonus opportunity'}
        </label>
        {removable && (
          <button type="button" onClick={onRemove} className="ml-auto p-1.5 rounded-md text-text-muted hover:text-red-600 hover:bg-bg" aria-label="Remove bonus">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
          </button>
        )}
      </div>
      {bonus.included && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_9rem_9rem] gap-2">
            <input className={INPUT} value={bonus.title} onChange={e => set({ title: e.target.value })} placeholder="What is the bonus? (e.g. Retention bonus)" aria-label="Bonus name" />
            <input className={INPUT} value={bonus.amount} onChange={e => set({ amount: e.target.value })} placeholder="Amount ($250)" aria-label="Bonus amount" />
            <select className={INPUT} value={bonus.frequency} onChange={e => set({ frequency: e.target.value })} aria-label="How often it is paid out">
              <option value="">Paid out…</option>
              {frequencies.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          <textarea className={INPUT + ' resize-y'} rows={2} value={bonus.how_earned} onChange={e => set({ how_earned: e.target.value })}
            placeholder="How is it earned? e.g. Earned when 80% of your clients renew in the quarter." aria-label="How the bonus is earned" />
        </>
      )}
    </div>
  )
}

const blankBonus = () => ({ _id: newId(), included: false, title: '', amount: '', frequency: '', how_earned: '' })

// ---------------------------------------------------------------------------
// The builder
// ---------------------------------------------------------------------------
export default function CompensationPackageBuilder({ worker, user, locationSlug, onBack, onCreated, backLabel }) {
  const [config, setConfig] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [step, setStep] = useState('role') // role | edit | review | done
  const [template, setTemplate] = useState(null)
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(null)
  const [previewHtml, setPreviewHtml] = useState('')

  useEffect(() => {
    getCompensationTemplates().then(setConfig).catch(err => setLoadError(err.message || 'Could not load position templates'))
  }, [])

  const minWage = form && config ? minimumWageFor(config.minimumWage, locationSlug, form.effective_date) : null

  function pickRole(t) {
    const wage = minimumWageFor(config.minimumWage, locationSlug, '')
    setTemplate(t)
    setForm({
      position_title: t.defaultTitle,
      employment_type: t.defaultEmploymentType,
      effective_date: '',
      items: t.items.map(i => ({
        ...i,
        _id: newId(),
        amount: i.minWage && wage ? wage.rate : (i.amount ?? ''),
        tiers: i.tiers?.map(x => ({ from: x.from, rate: x.rate ?? '' })),
        edited: false,
        custom: false,
        standardLocked: !!i.locked,
      })),
      bonuses: [blankBonus()],
      notes: '',
      terms: config.defaultTerms,
      manager_signature: '',
    })
    setError('')
    setStep('edit')
  }

  const setField = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // A new effective date can cross a July 1 minimum wage change: carry
  // minimum-wage lines still at the old minimum over to the new one.
  function setEffectiveDate(date) {
    setForm(f => {
      const before = minimumWageFor(config.minimumWage, locationSlug, f.effective_date)
      const after = minimumWageFor(config.minimumWage, locationSlug, date)
      const items = before && after && before.rate !== after.rate
        ? f.items.map(i => (i.minWage && toNum(i.amount) === before.rate ? { ...i, amount: after.rate } : i))
        : f.items
      return { ...f, effective_date: date, items }
    })
  }

  const updateItem = (id, next) => setForm(f => ({ ...f, items: f.items.map(i => (i._id === id ? next : i)) }))
  const removeItem = id => setForm(f => ({ ...f, items: f.items.filter(i => i._id !== id) }))
  const addItem = () => setForm(f => ({
    ...f,
    items: [...f.items, { _id: newId(), key: null, label: '', type: 'flat', amount: '', unit: '', details: '', locked: false, included: true, custom: true, edited: false }],
  }))
  const updateBonus = (id, next) => setForm(f => ({ ...f, bonuses: f.bonuses.map(b => (b._id === id ? next : b)) }))
  const removeBonus = id => setForm(f => ({ ...f, bonuses: f.bonuses.filter(b => b._id !== id) }))
  const addBonus = () => setForm(f => ({ ...f, bonuses: [...f.bonuses, { ...blankBonus(), included: true }] }))

  // Same checks the server makes, so problems show before Review.
  function validate() {
    for (const i of form.items) {
      if (!i.label.trim()) return 'Every pay line needs a name'
      if (!i.included) continue
      if (i.type === 'tiered') {
        const tiers = i.tiers || []
        if (!tiers.length) return `Add at least one tier to "${i.label}"`
        for (const [n, t] of tiers.entries()) {
          if (!(Number(t.from) >= 1)) return `Every tier in "${i.label}" needs a starting session count`
          if (toNum(t.rate) == null) return `Enter a rate for every tier in "${i.label}"`
          if (n > 0 && Number(t.from) <= Number(tiers[n - 1].from)) return `Tiers in "${i.label}" must go up: each starts above the one before`
        }
      } else if (i.type !== 'text' && !formatAmount(i)) {
        return `Enter an amount for "${i.label}" or leave it off`
      }
    }
    if (template.items.some(t => t.base) && !form.items.some(i => i.included && i.base)) {
      return 'Switch on base pay (an hourly wage or a salary)'
    }
    if (!form.items.some(i => i.included)) return 'The package needs at least one pay item'
    for (const b of form.bonuses) {
      if (!b.included) continue
      if (!b.title.trim()) return 'Every bonus needs a name'
      if (!b.how_earned.trim()) return `Describe how "${b.title}" is earned`
      if (!b.frequency) return `Choose how often "${b.title}" is paid out`
    }
    return ''
  }

  function payload() {
    return {
      role_type: template.key,
      employee_name: worker.displayName,
      worker_id: worker.workerId,
      location_slug: locationSlug || undefined,
      ...form,
      bonuses: form.bonuses.filter(b => b.included),
      manager_signature: form.manager_signature || null,
    }
  }

  async function toReview() {
    const msg = validate()
    setError(msg)
    if (msg) return
    setPreviewHtml('')
    setStep('review')
    try {
      const r = await previewCompensationPackage(payload())
      setPreviewHtml(r.html)
    } catch (err) {
      setError(err.message || 'Could not build the preview')
    }
  }

  async function create() {
    setSaving(true); setError('')
    try {
      const pkg = await createCompensationPackage(payload())
      setSaved(pkg)
      setStep('done')
      onCreated?.(pkg)
    } catch (err) {
      setError(err.message || 'Could not create the package')
    } finally {
      setSaving(false)
    }
  }

  if (loadError) return <p className="text-sm text-red-600">{loadError}</p>
  if (!config) return <p className="loading-card mx-auto block my-6">Loading positions…</p>

  if (step === 'role') {
    return (
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-bold text-text-primary">Compensation package for {worker.displayName}</h3>
          <p className="text-sm text-text-muted">Choose the position. Its standard pay terms load next, and you can change, apply or leave off any of them.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {config.templates.map(t => (
            <button key={t.key} type="button" onClick={() => pickRole(t)}
              className="text-left rounded-xl border border-border bg-surface p-4 hover:border-wcs-red hover:shadow-sm transition">
              <span className="w-9 h-9 rounded-lg bg-wcs-red/10 text-wcs-red flex items-center justify-center mb-2">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-5 h-5" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d={ROLE_ICONS[t.key] || ROLE_ICONS.standard} />
                </svg>
              </span>
              <b className="block text-sm text-text-primary">{t.label}</b>
              <span className="block text-xs text-text-muted mt-0.5">{t.items.map(i => i.label).join(' · ')}</span>
            </button>
          ))}
        </div>
        {onBack && <button type="button" className={BTN} onClick={onBack}>Cancel</button>}
      </div>
    )
  }

  if (step === 'done' && saved) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
          Compensation package created for {worker.displayName} and saved to their file. Nothing has been sent:
          download, print or email it below.
          {saved.pdf_error && <span className="block text-amber-700 mt-1">{saved.pdf_error}</span>}
        </div>
        <PackageActions pkg={saved} defaultEmail={worker.email} />
        <PackageDocument html={previewHtml} />
        {onBack && <button type="button" className={BTN} onClick={onBack}>{backLabel || `Back to ${worker.displayName.split(' ')[0]}’s file`}</button>}
      </div>
    )
  }

  if (step === 'review') {
    const under = form.items.filter(i => i.included && i.type === 'hourly' && minWage && toNum(i.amount) != null && toNum(i.amount) < minWage.rate)
    return (
      <div className="space-y-4">
        {under.length > 0 && (
          <p className="text-sm font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Warning: {under.map(i => i.label).join(', ')} {under.length > 1 ? 'are' : 'is'} below the Oregon minimum wage of {usd(minWage.rate, 2)}/hour.
          </p>
        )}
        <p className="text-sm text-text-muted">This is exactly how the PDF will look.</p>
        <PackageDocument html={previewHtml} />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="button" className={BTN} onClick={() => setStep('edit')}>Edit</button>
          <button type="button" className={BTN_RED} onClick={create} disabled={saving}>
            {saving ? 'Creating PDF…' : 'Create package'}
          </button>
        </div>
      </div>
    )
  }

  // step === 'edit'
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className={LABEL}>{template.label}</p>
          <h3 className="text-base font-bold text-text-primary">Compensation package for {worker.displayName}</h3>
        </div>
        <button type="button" className={BTN} onClick={() => setStep('role')}>Change position</button>
      </div>

      <section className="bg-surface border border-border rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block">
          <span className={LABEL}>Position title</span>
          <input className={INPUT + ' mt-1'} value={form.position_title} onChange={e => setField('position_title', e.target.value)} />
        </label>
        <label className="block">
          <span className={LABEL}>Employment</span>
          <select className={INPUT + ' mt-1'} value={form.employment_type} onChange={e => setField('employment_type', e.target.value)}>
            {config.employmentTypes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={LABEL}>Effective date</span>
          <input type="date" className={INPUT + ' mt-1'} value={form.effective_date} onChange={e => setEffectiveDate(e.target.value)} />
        </label>
      </section>

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className={LABEL}>Pay &amp; commission</p>
            <p className="text-xs text-text-muted">Tick a line to apply it, untick to leave it off. Lines show the standard terms; click Edit to change one for this person, then Save.</p>
          </div>
          <button type="button" className={BTN} onClick={addItem}>+ Add line</button>
        </div>
        {form.items.map(item => (
          <LineItem key={item._id} item={item} minWage={minWage} onChange={next => updateItem(item._id, next)} onRemove={() => removeItem(item._id)} />
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className={LABEL}>Bonuses</p>
            <p className="text-xs text-text-muted">Off unless you turn one on. Say what it is, how it&rsquo;s earned and how often it pays out.</p>
          </div>
          {form.bonuses.some(b => b.included) && <button type="button" className={BTN} onClick={addBonus}>+ Add another bonus</button>}
        </div>
        {form.bonuses.map((b, n) => (
          <BonusRow key={b._id} bonus={b} frequencies={config.bonusFrequencies || []}
            onChange={next => updateBonus(b._id, next)} onRemove={() => removeBonus(b._id)} removable={n > 0} />
        ))}
      </section>

      <section className="bg-surface border border-border rounded-xl p-5 space-y-4">
        <label className="block">
          <span className={LABEL}>Additional notes (optional)</span>
          <textarea className={INPUT + ' mt-1 resize-y'} rows={3} value={form.notes} onChange={e => setField('notes', e.target.value)}
            placeholder="Schedule expectations, review dates, anything else agreed" />
        </label>
        <label className="block">
          <span className={LABEL}>Fine print</span>
          <textarea className={INPUT + ' mt-1 resize-y text-xs'} rows={3} value={form.terms} onChange={e => setField('terms', e.target.value)} />
        </label>
        <SignaturePad label="Manager signature (optional)" value={form.manager_signature} onChange={v => setField('manager_signature', v)} />
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap gap-3">
        {onBack && <button type="button" className={BTN} onClick={onBack}>Cancel</button>}
        <button type="button" className={BTN_RED} onClick={toReview}>Review package</button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// The person's packages, for their HR file
// ---------------------------------------------------------------------------
export function CompensationPackageList({ worker, locationSlug, reloadKey, onNew, onLoaded }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState(null)
  const [labels, setLabels] = useState({})
  const [htmlById, setHtmlById] = useState({})

  function toggle(id) {
    const next = openId === id ? null : id
    setOpenId(next)
    if (next && !htmlById[next]) {
      getCompensationPackageHtml(next)
        .then(r => setHtmlById(m => ({ ...m, [next]: r.html })))
        .catch(() => setHtmlById(m => ({ ...m, [next]: '<p style="font-family:sans-serif;padding:24px">Could not load this package.</p>' })))
    }
  }

  useEffect(() => {
    let alive = true
    setRows(null); setError('')
    getCompensationPackages({ workerId: worker.workerId, employeeName: worker.displayName, locationSlug })
      .then(r => {
        if (!alive) return
        const list = Array.isArray(r) ? r : []
        setRows(list)
        onLoaded?.(list)
      })
      .catch(err => { if (alive) setError(err.message || 'Could not load compensation packages') })
    getCompensationTemplates()
      .then(c => { if (alive) setLabels(Object.fromEntries(c.templates.map(t => [t.key, t.label]))) })
      .catch(() => {})
    return () => { alive = false }
  }, [worker.workerId, worker.displayName, locationSlug, reloadKey])

  return (
    <section className="tp-card hr-sec p-4">
      <div className="hr-sec__h flex flex-wrap items-center gap-2 mb-3">
        <span className="tp-lab">Compensation packages</span>
        {rows?.length > 0 && <span className="tp-chip tp-chip--grey">{rows.length}</span>}
        {onNew && (
          <button type="button" className="tp-btn tp-btn--red ml-auto" onClick={onNew}>+ New compensation package</button>
        )}
      </div>
      {error ? <p className="hr-error">{error}</p>
        : !rows ? <p className="hr-none">Loading…</p>
        : rows.length === 0 ? <p className="hr-none">No compensation packages yet</p>
        : (
          <ul className="space-y-2">
            {rows.map(p => {
              const open = openId === p.id
              return (
                <li key={p.id} className="rounded-lg border border-border">
                  <button type="button" onClick={() => toggle(p.id)} aria-expanded={open}
                    className="w-full flex flex-wrap items-center gap-2 px-3 py-2 text-left">
                    <span className="tp-chip tp-chip--green">{labels[p.role_type] || p.role_type}</span>
                    <b className="text-sm text-text-primary">{p.position_title}</b>
                    <span className="text-xs text-text-muted ml-auto">
                      {formatDate(p.created_at)}{p.manager_name ? ` · by ${p.manager_name}` : ''}{p.emailed_at ? ' · emailed' : ''}
                    </span>
                  </button>
                  {open && (
                    <div className="px-3 pb-3 space-y-3">
                      <PackageActions pkg={p} defaultEmail={worker.email} />
                      <PackageDocument html={htmlById[p.id]} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
    </section>
  )
}

// ---------------------------------------------------------------------------
// What "Compensation package" opens: the person's packages with a New button,
// or straight into the builder when they have none yet.
// ---------------------------------------------------------------------------
export function CompensationPackagesView({ worker, user, locationSlug, onBack }) {
  // null while we find out whether they have any packages
  const [mode, setMode] = useState(null)
  const [hasAny, setHasAny] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  function backFromBuilder() {
    if (hasAny) {
      setMode('list')
      setReloadKey(k => k + 1)
    } else {
      onBack?.()
    }
  }

  if (mode === 'new') {
    return (
      <CompensationPackageBuilder
        worker={worker}
        user={user}
        locationSlug={locationSlug}
        onBack={backFromBuilder}
        onCreated={() => setHasAny(true)}
        backLabel="Back to compensation packages"
      />
    )
  }

  return (
    <div className={mode === null ? 'opacity-60' : ''}>
      <CompensationPackageList
        worker={worker}
        locationSlug={locationSlug}
        reloadKey={reloadKey}
        onNew={() => setMode('new')}
        onLoaded={rows => {
          setHasAny(rows.length > 0)
          setMode(m => m ?? (rows.length > 0 ? 'list' : 'new'))
        }}
      />
    </div>
  )
}
