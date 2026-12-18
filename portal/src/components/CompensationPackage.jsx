import { useState, useEffect } from 'react'
import {
  getCompensationTemplates,
  getCompensationPackages,
  createCompensationPackage,
  emailCompensationPackage,
  fetchCompensationPackagePdf,
  saveBlobAs,
} from '../lib/api'
import SignaturePad from './SignaturePad'

// HR > (pick a person) > Compensation package.
//
// 1. Pick the position type (front desk, standard, PT, manager, Group X).
// 2. The template's standard terms load as line items. Each is locked to the
//    standard until the manager clicks Unlock, and each (except base pay) can
//    be switched off to leave it off this person's package.
// 3. Add bonuses, each with a blurb on how it is earned.
// 4. Review, create: the server saves it and renders the PDF, which can then
//    be downloaded, printed or emailed from here or from the person's file.

const INPUT = 'w-full px-3 py-2 rounded-lg border border-border bg-bg text-text-primary text-sm focus:outline-none focus:border-wcs-red'
const LABEL = 'text-xs font-semibold text-text-muted uppercase tracking-wider'
const BTN = 'px-4 py-2 text-sm font-semibold rounded-lg border border-border bg-surface text-text-primary hover:bg-bg transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_RED = 'px-4 py-2 text-sm font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed'

const TYPE_LABELS = { hourly: 'Hourly', salary: 'Salary', flat: 'Flat rate', percent: 'Percent', text: 'Text only' }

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
  const [to, setTo] = useState(pkg.employee_email || defaultEmail || '')
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(pkg.emailed_to ? { to: pkg.emailed_to, at: pkg.emailed_at } : null)

  async function run(kind, fn) {
    setBusy(kind); setError('')
    try { await fn() } catch (err) { setError(err.message || 'Something went wrong') } finally { setBusy('') }
  }

  const download = () => run('download', async () => saveBlobAs(await fetchCompensationPackagePdf(pkg.id), pdfName(pkg)))
  const print = () => run('print', async () => printBlob(await fetchCompensationPackagePdf(pkg.id)))
  const send = () => run('email', async () => {
    const r = await emailCompensationPackage(pkg.id, { to: to.trim(), message: message.trim() })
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
        <button type="button" className={BTN} onClick={() => setShowEmail(v => !v)} disabled={!!busy} aria-expanded={showEmail}>
          Email
        </button>
      </div>
      {sent && !showEmail && (
        <p className="text-xs text-text-muted">Emailed to {sent.to}{sent.at ? ` on ${formatDate(sent.at)}` : ''}</p>
      )}
      {showEmail && (
        <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-2">
          <label className="block">
            <span className={LABEL}>Send to</span>
            <input type="email" className={INPUT + ' mt-1'} value={to} onChange={e => setTo(e.target.value)} placeholder="name@email.com" />
          </label>
          <label className="block">
            <span className={LABEL}>Message (optional)</span>
            <textarea className={INPUT + ' mt-1 resize-y'} rows={3} value={message} onChange={e => setMessage(e.target.value)}
              placeholder="Attached is your compensation package with West Coast Strength…" />
          </label>
          <p className="text-[11px] text-text-muted">The PDF is attached and you are copied on the email.</p>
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
// Read-only package view (review step + the person's file)
// ---------------------------------------------------------------------------
export function PackageSummary({ pkg, roleLabel }) {
  const items = (pkg.items || []).filter(i => i.included)
  const omitted = (pkg.items || []).filter(i => !i.included)
  return (
    <div className="bg-white rounded-xl border border-border overflow-hidden shadow-sm text-[#1f2937]">
      <div className="bg-[#C41E24] px-6 py-4">
        <h3 className="text-white text-lg font-bold tracking-wide">West Coast Strength</h3>
        <p className="text-white/85 text-sm">Compensation Package</p>
      </div>
      <div className="p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <div><span className="text-gray-500 inline-block w-28">Employee</span><b>{pkg.employee_name}</b></div>
          <div><span className="text-gray-500 inline-block w-28">Position</span>{pkg.position_title}</div>
          <div><span className="text-gray-500 inline-block w-28">Position type</span>{roleLabel}</div>
          <div><span className="text-gray-500 inline-block w-28">Employment</span>{pkg.employment_type}</div>
          <div><span className="text-gray-500 inline-block w-28">Effective</span>{formatDate(pkg.effective_date) || 'Upon hire'}</div>
          {pkg.manager_name && <div><span className="text-gray-500 inline-block w-28">Prepared by</span>{pkg.manager_name}</div>}
        </div>

        <div>
          <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-200 pb-1 mb-2">Pay</p>
          <table className="w-full text-sm">
            <tbody>
              {items.map((i, n) => (
                <tr key={i._id || i.key || n} className="border-b border-gray-100 align-top">
                  <td className="py-2 pr-3 font-bold w-[30%]">
                    {i.label}
                    {i.edited && <span className="ml-1.5 text-[10px] font-semibold text-amber-700 bg-amber-100 rounded px-1 py-0.5 align-middle">edited</span>}
                  </td>
                  <td className="py-2 pr-3 font-semibold w-[30%]">{formatAmount(i)}</td>
                  <td className="py-2 text-gray-600">{i.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {omitted.length > 0 && (
            <p className="text-xs text-gray-400 mt-2">Not included: {omitted.map(i => i.label).join(', ')}</p>
          )}
        </div>

        {(pkg.bonuses || []).length > 0 && (
          <div>
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-200 pb-1 mb-2">Bonuses</p>
            <div className="space-y-2">
              {pkg.bonuses.map((b, n) => (
                <div key={b._id || n} className="border border-gray-200 rounded-lg px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <b>{b.title}</b>
                    {b.amount && <span className="text-xs font-bold text-red-700 bg-red-50 rounded-full px-2 py-0.5">{b.amount}</span>}
                    {b.frequency && <span className="text-xs text-gray-500">{b.frequency}</span>}
                  </div>
                  <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{b.how_earned}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {pkg.notes && (
          <div>
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-200 pb-1 mb-2">Additional notes</p>
            <p className="text-sm whitespace-pre-wrap">{pkg.notes}</p>
          </div>
        )}
        {pkg.terms && <p className="text-xs text-gray-500 whitespace-pre-wrap">{pkg.terms}</p>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// One pay line in the builder
// ---------------------------------------------------------------------------
function LineItem({ item, onChange, onRemove }) {
  const unlocked = !item.locked
  const set = patch => onChange({ ...item, ...patch, edited: item.custom ? item.edited : true })
  const amountLabel = { hourly: '$ per hour', salary: '$ per year', flat: '$ amount', percent: '%' }[item.type]

  return (
    <div className={`rounded-xl border p-4 transition-colors ${item.included ? 'border-border bg-surface' : 'border-dashed border-border bg-bg/40 opacity-70'}`}>
      <div className="flex items-start gap-3">
        <label className="mt-0.5 shrink-0" title={item.required ? 'Base pay is always included' : item.included ? 'Omit from this package' : 'Include in this package'}>
          <input
            type="checkbox"
            className="w-4 h-4 accent-[#C8102E]"
            checked={item.included}
            disabled={item.required}
            onChange={e => onChange({ ...item, included: e.target.checked })}
            aria-label={`Include ${item.label}`}
          />
        </label>

        <div className="flex-1 min-w-0">
          {unlocked ? (
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_9rem] gap-2">
                <input className={INPUT} value={item.label} onChange={e => set({ label: e.target.value })} placeholder="Line item name" aria-label="Line item name" />
                <select className={INPUT} value={item.type} onChange={e => set({ type: e.target.value })} aria-label="Pay type" disabled={!!item.required}>
                  {Object.entries(TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              {item.type !== 'text' && (
                <div className="grid grid-cols-1 sm:grid-cols-[9rem_1fr] gap-2">
                  <input className={INPUT} inputMode="decimal" value={item.amount ?? ''} onChange={e => set({ amount: e.target.value })} placeholder={amountLabel} aria-label={amountLabel} />
                  {(item.type === 'flat' || item.type === 'percent') && (
                    <input className={INPUT} value={item.unit || ''} onChange={e => set({ unit: e.target.value })}
                      placeholder={item.type === 'flat' ? 'per… (e.g. session delivered)' : 'of… (e.g. PT sales)'} aria-label="Unit" />
                  )}
                </div>
              )}
              <textarea className={INPUT + ' resize-y'} rows={2} value={item.details || ''} onChange={e => set({ details: e.target.value })} placeholder="Details shown on the package" aria-label="Details" />
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <b className="text-sm text-text-primary">{item.label}</b>
                <span className="text-sm font-semibold text-text-primary">{formatAmount(item)}</span>
                {item.edited && <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 rounded px-1 py-0.5">edited</span>}
              </div>
              {item.details && <p className="text-xs text-text-muted mt-0.5">{item.details}</p>}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {item.custom ? (
            <button type="button" onClick={onRemove} className="p-1.5 rounded-md text-text-muted hover:text-red-600 hover:bg-bg" title="Remove line" aria-label={`Remove ${item.label}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onChange({ ...item, locked: !item.locked })}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold ${unlocked ? 'text-amber-700 bg-amber-50' : 'text-text-muted hover:bg-bg'}`}
              title={unlocked ? 'Lock this line' : 'Unlock to edit this line for this person'}
              aria-pressed={unlocked}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5" aria-hidden="true">
                {unlocked
                  ? <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5V6.75a4.5 4.5 0 1 1 9 0v3.75M3.75 21.75h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H3.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                  : <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />}
              </svg>
              {unlocked ? 'Lock' : 'Unlock'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function BonusRow({ bonus, onChange, onRemove }) {
  const set = patch => onChange({ ...bonus, ...patch })
  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_9rem_9rem_auto] gap-2 items-start">
        <input className={INPUT} value={bonus.title} onChange={e => set({ title: e.target.value })} placeholder="Bonus name" aria-label="Bonus name" />
        <input className={INPUT} value={bonus.amount} onChange={e => set({ amount: e.target.value })} placeholder="Amount ($250)" aria-label="Bonus amount" />
        <select className={INPUT} value={bonus.frequency} onChange={e => set({ frequency: e.target.value })} aria-label="How often">
          {['', 'One-time', 'Per class', 'Weekly', 'Monthly', 'Quarterly', 'Annually'].map(f => <option key={f} value={f}>{f || 'How often…'}</option>)}
        </select>
        <button type="button" onClick={onRemove} className="p-2 rounded-md text-text-muted hover:text-red-600 hover:bg-bg justify-self-end" aria-label="Remove bonus">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
        </button>
      </div>
      <textarea className={INPUT + ' resize-y'} rows={2} value={bonus.how_earned} onChange={e => set({ how_earned: e.target.value })}
        placeholder="How is this bonus earned? e.g. Earned when 80% of your clients renew in the quarter." aria-label="How the bonus is earned" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// The builder
// ---------------------------------------------------------------------------
export default function CompensationPackageBuilder({ worker, user, locationSlug, onBack, onCreated }) {
  const [config, setConfig] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [step, setStep] = useState('role') // role | edit | review | done
  const [template, setTemplate] = useState(null)
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(null)

  const managerName = user?.staff?.display_name || [user?.staff?.first_name, user?.staff?.last_name].filter(Boolean).join(' ')

  useEffect(() => {
    getCompensationTemplates().then(setConfig).catch(err => setLoadError(err.message || 'Could not load position templates'))
  }, [])

  function pickRole(t) {
    setTemplate(t)
    setForm({
      position_title: t.defaultTitle,
      employment_type: t.defaultEmploymentType,
      effective_date: '',
      employee_email: worker.email || '',
      items: t.items.map(i => ({ ...i, _id: newId(), edited: false, custom: false })),
      bonuses: [],
      notes: '',
      terms: config.defaultTerms,
      manager_signature: '',
    })
    setError('')
    setStep('edit')
  }

  const setField = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const updateItem = (id, next) => setForm(f => ({ ...f, items: f.items.map(i => (i._id === id ? next : i)) }))
  const removeItem = id => setForm(f => ({ ...f, items: f.items.filter(i => i._id !== id) }))
  const addItem = () => setForm(f => ({
    ...f,
    items: [...f.items, { _id: newId(), key: null, label: '', type: 'flat', amount: '', unit: '', details: '', locked: false, included: true, custom: true, edited: false }],
  }))
  const updateBonus = (id, next) => setForm(f => ({ ...f, bonuses: f.bonuses.map(b => (b._id === id ? next : b)) }))
  const removeBonus = id => setForm(f => ({ ...f, bonuses: f.bonuses.filter(b => b._id !== id) }))
  const addBonus = (b = {}) => setForm(f => ({
    ...f,
    bonuses: [...f.bonuses, { _id: newId(), title: '', amount: '', frequency: '', how_earned: '', ...b }],
  }))

  // Same checks the server makes, so problems show before Review.
  function validate() {
    for (const i of form.items) {
      if (!i.label.trim()) return 'Every pay line needs a name'
      if (i.included && i.type !== 'text' && !formatAmount(i)) return `Enter an amount for "${i.label}" or omit it`
    }
    if (!form.items.some(i => i.included)) return 'The package needs at least one pay item'
    for (const b of form.bonuses) {
      if (!b.title.trim() && !b.how_earned.trim()) continue
      if (!b.title.trim()) return 'Every bonus needs a name'
      if (!b.how_earned.trim()) return `Describe how "${b.title}" is earned`
    }
    return ''
  }

  function toReview() {
    const msg = validate()
    setError(msg)
    if (!msg) setStep('review')
  }

  function payload() {
    return {
      role_type: template.key,
      employee_name: worker.displayName,
      worker_id: worker.workerId,
      location_slug: locationSlug || undefined,
      ...form,
      bonuses: form.bonuses.filter(b => b.title.trim() || b.how_earned.trim()),
      manager_signature: form.manager_signature || null,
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
          <p className="text-sm text-text-muted">Choose the position. Its standard pay terms load next, and you can adjust or omit any of them.</p>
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
              <span className="block text-xs text-text-muted mt-0.5">{t.items.filter(i => i.type !== 'text').map(i => i.label).join(' · ')}</span>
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
          Compensation package created for {worker.displayName}. It is saved to their file.
          {saved.pdf_error && <span className="block text-amber-700 mt-1">{saved.pdf_error}</span>}
        </div>
        <PackageActions pkg={saved} defaultEmail={worker.email} />
        <PackageSummary pkg={saved} roleLabel={template.label} />
        {onBack && <button type="button" className={BTN} onClick={onBack}>Back to {worker.displayName.split(' ')[0]}&rsquo;s file</button>}
      </div>
    )
  }

  if (step === 'review') {
    return (
      <div className="space-y-4">
        <PackageSummary pkg={{ ...payload(), manager_name: managerName }} roleLabel={template.label} />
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
  const unsuggested = (template.suggestedBonuses || []).filter(s => !form.bonuses.some(b => b.title === s.title))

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
          <input type="date" className={INPUT + ' mt-1'} value={form.effective_date} onChange={e => setField('effective_date', e.target.value)} />
        </label>
        <label className="block">
          <span className={LABEL}>Employee email</span>
          <input type="email" className={INPUT + ' mt-1'} value={form.employee_email} onChange={e => setField('employee_email', e.target.value)} placeholder="Used when you email the PDF" />
        </label>
      </section>

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className={LABEL}>Pay</p>
            <p className="text-xs text-text-muted">Standard terms are locked. Unlock a line to change it for this person, or untick it to leave it off.</p>
          </div>
          <button type="button" className={BTN} onClick={addItem}>+ Add line</button>
        </div>
        {form.items.map(item => (
          <LineItem key={item._id} item={item} onChange={next => updateItem(item._id, next)} onRemove={() => removeItem(item._id)} />
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className={LABEL}>Bonuses</p>
            <p className="text-xs text-text-muted">Say how each bonus is earned; it prints on the package.</p>
          </div>
          <button type="button" className={BTN} onClick={() => addBonus()}>+ Add bonus</button>
        </div>
        {unsuggested.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {unsuggested.map(s => (
              <button key={s.title} type="button" onClick={() => addBonus(s)}
                className="text-xs font-semibold px-3 py-1.5 rounded-full border border-dashed border-border text-text-muted hover:border-wcs-red hover:text-wcs-red">
                + {s.title}
              </button>
            ))}
          </div>
        )}
        {form.bonuses.length === 0 && <p className="text-sm text-text-muted">No bonuses on this package.</p>}
        {form.bonuses.map(b => (
          <BonusRow key={b._id} bonus={b} onChange={next => updateBonus(b._id, next)} onRemove={() => removeBonus(b._id)} />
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
export function CompensationPackageList({ worker, locationSlug, reloadKey }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState(null)
  const [labels, setLabels] = useState({})

  useEffect(() => {
    let alive = true
    setRows(null); setError('')
    getCompensationPackages({ workerId: worker.workerId, employeeName: worker.displayName, locationSlug })
      .then(r => { if (alive) setRows(Array.isArray(r) ? r : []) })
      .catch(err => { if (alive) setError(err.message || 'Could not load compensation packages') })
    getCompensationTemplates()
      .then(c => { if (alive) setLabels(Object.fromEntries(c.templates.map(t => [t.key, t.label]))) })
      .catch(() => {})
    return () => { alive = false }
  }, [worker.workerId, worker.displayName, locationSlug, reloadKey])

  return (
    <section className="tp-card hr-sec">
      <div className="hr-sec__h">
        <span className="tp-lab">Compensation packages</span>
        {rows?.length > 0 && <span className="tp-chip tp-chip--grey">{rows.length}</span>}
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
                  <button type="button" onClick={() => setOpenId(open ? null : p.id)} aria-expanded={open}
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
                      <PackageSummary pkg={p} roleLabel={labels[p.role_type] || p.role_type} />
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
