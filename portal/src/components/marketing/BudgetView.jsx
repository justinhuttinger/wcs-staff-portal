import { useCallback, useEffect, useMemo, useState } from 'react'
import { marketingHub } from '../../lib/api'
import {
  PageHeader, Stat, ErrorNote, Tabs, PaceBar, Modal, Field, BarList,
  inputCls, btnPrimary, btnGhost, cardCls, fmtMoney, useHubMeta, clubName, ymd,
} from './ui'
import { DonutChart, PaceChart } from './charts'
import { PALETTE, OTHER_COLOR } from '../analytics/chartPalette'

const SOURCE_LABEL = { manual: 'Entered', csv: 'Imported', meta: 'Meta (auto)', google: 'Google (auto)' }

// A calendar month as a date range ('2026-12' -> Dec 1 to Dec 31).
function monthRange(m) {
  const [y, mo] = m.split('-').map(Number)
  return { start: `${m}-01`, end: ymd(new Date(y, mo, 0)) }
}
function shiftMonth(m, by) {
  const [y, mo] = m.split('-').map(Number)
  return ymd(new Date(y, mo - 1 + by, 1)).slice(0, 7)
}
const monthLabel = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

// The Budget page works a month at a time. Any other date range is in
// Reporting → Budget vs actual.
export default function BudgetView({ go }) {
  const meta = useHubMeta()
  const [month, setMonth] = useState(() => ymd(new Date()).slice(0, 7))
  const range = useMemo(() => monthRange(month), [month])
  const [tab, setTab] = useState('overview')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null) // expense being added/edited
  const [importing, setImporting] = useState(false)

  const load = useCallback(() => {
    setError('')
    marketingHub.budget({ start: range.start, end: range.end }).then(setData).catch(e => setError(e.message))
  }, [range.start, range.end])
  useEffect(() => { load() }, [load])

  const s = data?.summary
  const variance = s ? s.total.budget - s.total.actual : 0

  return (
    <div>
      <PageHeader title={`Budget · ${monthLabel(month)}`} sub="This month's plan vs. spend, by category and club. Meta and Google spend pulls in on its own.">
        <div className="flex items-center gap-1">
          <button type="button" className={btnGhost} aria-label="Previous month" onClick={() => setMonth(m => shiftMonth(m, -1))}>‹</button>
          <input type="month" className={`${inputCls} !w-auto !py-1.5 text-xs`} value={month} onChange={e => e.target.value && setMonth(e.target.value)} aria-label="Month" />
          <button type="button" className={btnGhost} aria-label="Next month" onClick={() => setMonth(m => shiftMonth(m, 1))}>›</button>
        </div>
        <button type="button" className={btnGhost} onClick={() => setImporting(true)}>Import CSV</button>
        <button type="button" className={btnPrimary} onClick={() => setEditing({})}>+ Log payment</button>
      </PageHeader>
      <ErrorNote error={error} />
      {data?.warnings?.map((w, i) => <p key={i} className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-2">{w}</p>)}

      {s && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
          <Stat label="Planned" value={fmtMoney(s.total.budget)} />
          <Stat label="Spent" value={fmtMoney(s.total.actual)} sub={s.total.budget ? `${Math.round(s.total.actual / s.total.budget * 100)}% of plan` : null} />
          <Stat label={variance >= 0 ? 'Under plan' : 'Over plan'} value={fmtMoney(Math.abs(variance))} tone={variance < 0 ? 'bad' : 'good'} />
          <Stat label="Ad platforms" value={fmtMoney((s.bySource.meta?.actual || 0) + (s.bySource.google?.actual || 0))}
            sub={`${data.connections.meta ? 'Meta' : 'Meta off'} · ${data.connections.google ? 'Google' : 'Google off'}`} />
          <Stat label="Everything else" value={fmtMoney((s.bySource.manual?.actual || 0) + (s.bySource.csv?.actual || 0))} sub={`${data.expenses.length} payments`} />
        </div>
      )}

      {s && !s.total.budget && (
        <p className="text-xs text-text-muted bg-bg border border-border rounded-lg px-3 py-2 mb-4">No budget set for {monthLabel(month)}.{go && <> <button type="button" className="font-semibold text-wcs-red hover:underline" onClick={() => go('admin/plan')}>Set it in Marketing Admin →</button></>}</p>
      )}

      <div className="mb-3">
        <Tabs value={tab} onChange={setTab} tabs={[
          { key: 'overview', label: 'Budget vs actual' },
          { key: 'payments', label: 'Payments' },
          { key: 'ads', label: 'Ad spend' },
        ]} />
      </div>

      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {data && tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid lg:grid-cols-5 gap-4">
            <div className="lg:col-span-3"><PacePanel range={range} month={month} /></div>
            <div className="lg:col-span-2"><SpendMix data={data} meta={meta} /></div>
          </div>
          <Overview data={data} meta={meta} />
        </div>
      )}
      {data && tab === 'payments' && <Payments data={data} meta={meta} onEdit={setEditing} onChanged={load} />}
      {data && tab === 'ads' && <AdSpend data={data} meta={meta} />}

      {editing && <ExpenseModal expense={editing} meta={meta} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {importing && <ImportModal meta={meta} onClose={() => setImporting(false)} onSaved={() => { setImporting(false); load() }} />}
    </div>
  )
}

// ---------- Pace ----------

const PACE_STATUS = {
  over: { label: 'Over pace', cls: 'bg-red-50 text-wcs-red border-red-200' },
  under: { label: 'Under pace', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  on_track: { label: 'On track', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  no_budget: { label: 'No plan set', cls: 'bg-bg text-text-muted border-border' },
}

// Spent by day N, the daily run rate, and where that rate lands the month.
function PacePanel({ range, month }) {
  const [p, setP] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setP(null); setError('')
    marketingHub.budgetPace({ start: range.start, end: range.end })
      .then(r => { if (live) setP(r) }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [range.start, range.end])
  const st = p ? PACE_STATUS[p.status] : null
  const past = p && p.days_left === 0
  const future = p && p.days_elapsed === 0
  return (
    <div className={`${cardCls} p-4 h-full`}>
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <h3 className="text-sm font-bold text-text-primary">Pace</h3>
        {st && <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${st.cls}`}>{st.label}</span>}
      </div>
      <ErrorNote error={error} />
      {!p && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {p && (
        <>
          <p className="text-sm text-text-primary mb-3">
            {future ? <>This month hasn't started. The plan is <b>{fmtMoney(p.budget)}</b>, about <b>{fmtMoney(p.budget / p.days_total)}</b> a day.</>
              : past ? <>Spent <b>{fmtMoney(p.spent)}</b> over {p.days_total} days, <b>{fmtMoney(p.per_day)}</b> a day{p.budget ? <> against a plan of <b>{fmtMoney(p.budget)}</b> ({p.spent > p.budget ? `${fmtMoney(p.spent - p.budget)} over` : `${fmtMoney(p.budget - p.spent)} under`})</> : null}.</>
              : <>Spent <b>{fmtMoney(p.spent)}</b> by day {p.days_elapsed} of {p.days_total}, <b>{fmtMoney(p.per_day)}</b> a day. At that pace {monthShort(month)} ends at <b>{fmtMoney(p.projected)}</b>
                {p.budget ? <>, {p.projected_vs_budget > 0 ? <b className="text-wcs-red">{fmtMoney(p.projected_vs_budget)} over</b> : <b className="text-emerald-700">{fmtMoney(-p.projected_vs_budget)} under</b>} the {fmtMoney(p.budget)} plan.</> : '.'}</>}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
            <MiniStat label="Spent" value={fmtMoney(p.spent)} sub={p.plan_to_date != null && !future ? `plan to date ${fmtMoney(p.plan_to_date)}` : null} />
            <MiniStat label="Per day" value={fmtMoney(p.per_day)} sub={p.budget ? `plan ${fmtMoney(p.budget / p.days_total)}/day` : null} />
            <MiniStat label="Projected" value={fmtMoney(p.projected)} sub={p.budget ? `${Math.round(p.projected / p.budget * 100)}% of plan` : null} />
            <MiniStat label="To stay on plan" value={p.needed_per_day != null ? `${fmtMoney(p.needed_per_day)}/day` : '—'} sub={p.budget && !past ? `${fmtMoney(Math.max(0, p.remaining))} left, ${p.days_left} days` : null} />
          </div>
          <PaceChart series={p.series} projected={p.projected} budget={p.budget} format={(n) => fmtMoney(n)} />
          <p className="text-[11px] text-text-muted mt-2">Meta and Google spend by day, plus payments on the day they were paid. A monthly retainer logged on the 1st makes the start of the month look steep.</p>
          {p.warnings?.map((w, i) => <p key={i} className="text-[11px] text-amber-700 mt-1">{w}</p>)}
        </>
      )}
    </div>
  )
}

function MiniStat({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-border px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-[0.6px] text-text-muted font-semibold">{label}</div>
      <div className="text-sm font-bold tabular-nums text-text-primary">{value}</div>
      {sub && <div className="text-[10px] text-text-muted">{sub}</div>}
    </div>
  )
}
const monthShort = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long' })

// What the month's money went on, by category. Colours follow the category's
// place in the category list (Admin → Budget categories), never its size, so a
// category is the same colour every month. Past eight, the rest fold into Other.
function SpendMix({ data, meta }) {
  const [by, setBy] = useState('category')
  const s = data.summary
  const parts = useMemo(() => {
    if (by === 'club') {
      const clubs = ['all', ...(meta?.clubs || []).map(c => c.slug)]
      const rows = clubs.map(c => ({ key: c, label: c === 'all' ? 'Corporate' : clubName(meta, c), value: s.byClub[c]?.actual || 0 }))
      return fold(rows)
    }
    const order = [...new Set([...(meta?.categories || []), ...Object.keys(s.byCategory)])]
    return fold(order.map(c => ({ key: c, label: c, value: s.byCategory[c]?.actual || 0 })))
  }, [by, s, meta])
  return (
    <div className={`${cardCls} p-4 h-full`}>
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <h3 className="text-sm font-bold text-text-primary">Where it went</h3>
        <Tabs value={by} onChange={setBy} tabs={[{ key: 'category', label: 'Category' }, { key: 'club', label: 'Club' }]} />
      </div>
      <DonutChart parts={parts} format={(n) => fmtMoney(n)} centerLabel="Spent" size={160} />
    </div>
  )
}
// Colour = the entry's place in the full, stable list (first eight slots);
// anything past the eighth folds into Other.
function fold(rows) {
  const out = []
  let other = 0, otherN = 0
  rows.forEach((r, i) => {
    if (!(r.value > 0)) return
    if (i < PALETTE.length) out.push({ ...r, color: PALETTE[i] })
    else { other += r.value; otherN++ }
  })
  if (otherN) out.push({ key: '__other', label: `Other (${otherN})`, value: other, color: OTHER_COLOR })
  return out
}

// ---------- Budget vs actual ----------

export function Overview({ data, meta }) {
  const [by, setBy] = useState('category')
  const s = data.summary
  const clubs = ['all', ...(meta?.clubs || []).map(c => c.slug)]
  const categories = useMemo(() => {
    const set = new Set([...(meta?.categories || []), ...Object.keys(s.byCategory)])
    return [...set].filter(c => s.byCategory[c])
  }, [meta, s])

  const rowsFor = () => {
    if (by === 'category') return categories.map(c => ({ key: c, label: c, ...s.byCategory[c] }))
    if (by === 'club') return clubs.filter(c => s.byClub[c]).map(c => ({ key: c, label: clubName(meta, c), ...s.byClub[c] }))
    return data.months.map(m => ({ key: m, label: new Date(m + '-01T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }), ...(s.byMonth[m] || { budget: 0, actual: 0 }) }))
  }

  return (
    <div className="space-y-4">
      <div className={`${cardCls} p-4`}>
        <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-text-primary">Budget vs actual</h3>
          <Tabs value={by} onChange={setBy} tabs={[{ key: 'category', label: 'By category' }, { key: 'club', label: 'By club' }, { key: 'month', label: 'By month' }]} />
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-[0.6px] text-text-muted text-left">
              <th className="py-2 pr-2 font-semibold">{by === 'category' ? 'Category' : by === 'club' ? 'Club' : 'Month'}</th>
              <th className="py-2 px-2 font-semibold text-right">Planned</th>
              <th className="py-2 px-2 font-semibold text-right">Spent</th>
              <th className="py-2 px-2 font-semibold text-right">Left</th>
              <th className="py-2 pl-2 font-semibold w-1/4">Pace</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rowsFor().map(r => (
              <tr key={r.key}>
                <td className="py-2 pr-2 text-text-primary">{r.label}</td>
                <td className="py-2 px-2 text-right tabular-nums text-text-muted">{fmtMoney(r.budget)}</td>
                <td className="py-2 px-2 text-right tabular-nums font-semibold text-text-primary">{fmtMoney(r.actual)}</td>
                <td className={`py-2 px-2 text-right tabular-nums ${r.budget - r.actual < 0 ? 'text-wcs-red font-semibold' : 'text-text-muted'}`}>{r.budget ? fmtMoney(r.budget - r.actual) : '—'}</td>
                <td className="py-2 pl-2"><PaceBar actual={r.actual} budget={r.budget} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Category x club grid */}
      <div className={`${cardCls} p-4 overflow-x-auto`}>
        <h3 className="text-sm font-bold text-text-primary mb-3">Spent by category and club</h3>
        <table className="text-xs min-w-full">
          <thead>
            <tr className="text-text-muted">
              <th className="text-left py-1.5 pr-3 font-semibold">Category</th>
              {clubs.map(c => <th key={c} className="text-right py-1.5 px-2 font-semibold whitespace-nowrap">{c === 'all' ? 'Corporate' : clubName(meta, c)}</th>)}
              <th className="text-right py-1.5 pl-2 font-semibold">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {categories.map(cat => (
              <tr key={cat}>
                <td className="py-1.5 pr-3 text-text-primary whitespace-nowrap">{cat}</td>
                {clubs.map(c => {
                  const cell = s.grid[`${cat}|${c}`]
                  const over = cell && cell.budget > 0 && cell.actual > cell.budget
                  return <td key={c} className={`py-1.5 px-2 text-right tabular-nums ${over ? 'text-wcs-red font-semibold' : 'text-text-primary'}`} title={cell?.budget ? `Plan ${fmtMoney(cell.budget)}` : ''}>{cell?.actual ? fmtMoney(cell.actual) : <span className="text-text-muted">·</span>}</td>
                })}
                <td className="py-1.5 pl-2 text-right tabular-nums font-semibold">{fmtMoney(s.byCategory[cat]?.actual)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="py-1.5 pr-3">Total</td>
              {clubs.map(c => <td key={c} className="py-1.5 px-2 text-right tabular-nums">{fmtMoney(s.byClub[c]?.actual || 0)}</td>)}
              <td className="py-1.5 pl-2 text-right tabular-nums">{fmtMoney(s.total.actual)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ---------- Payments ----------

function Payments({ data, meta, onEdit, onChanged }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [club, setClub] = useState('')
  const [busy, setBusy] = useState(null)
  const rows = data.expenses.filter(e =>
    (!cat || e.category === cat) && (!club || e.location_slug === club) &&
    (!q || `${e.payee} ${e.description || ''} ${e.invoice_ref || ''}`.toLowerCase().includes(q.toLowerCase())))
  const total = rows.reduce((t, e) => t + Number(e.amount), 0)

  async function openReceipt(id) {
    try { const { url } = await marketingHub.receiptUrl(id); window.open(url, '_blank', 'noopener') } catch (e) { alert(e.message) }
  }
  async function attach(id, file) {
    if (!file) return
    setBusy(id)
    try { await marketingHub.uploadReceipt(id, file); onChanged() } catch (e) { alert(e.message) } finally { setBusy(null) }
  }
  async function remove(e) {
    if (!confirm(`Delete the ${fmtMoney(e.amount, 2)} payment to ${e.payee}?`)) return
    await marketingHub.deleteExpense(e.id).catch(err => alert(err.message))
    onChanged()
  }
  function exportCsv() {
    const head = ['Date', 'Paid to', 'For', 'Amount', 'Category', 'Club', 'Channel', 'Payment method', 'Invoice']
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = [head.join(','), ...rows.map(e => [e.spent_on, e.payee, e.description, e.amount, e.category, clubName(meta, e.location_slug), e.channel, e.payment_method, e.invoice_ref].map(esc).join(','))]
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = `marketing-payments-${data.start}-to-${data.end}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className={`${cardCls} p-4`}>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <input className={`${inputCls} !w-56`} placeholder="Search payee, description, invoice…" value={q} onChange={e => setQ(e.target.value)} />
        <select className={`${inputCls} !w-auto`} value={cat} onChange={e => setCat(e.target.value)}>
          <option value="">All categories</option>
          {(meta?.categories || []).map(c => <option key={c}>{c}</option>)}
        </select>
        <select className={`${inputCls} !w-auto`} value={club} onChange={e => setClub(e.target.value)}>
          <option value="">All clubs</option>
          <option value="all">Corporate / all clubs</option>
          {(meta?.clubs || []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <span className="ml-auto text-sm font-semibold text-text-primary">{rows.length} payments · {fmtMoney(total, 2)}</span>
        <button type="button" className={btnGhost} onClick={exportCsv}>Export</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-[0.6px] text-text-muted text-left">
              <th className="py-2 pr-2">Date</th><th className="py-2 px-2">Paid to</th><th className="py-2 px-2">For</th>
              <th className="py-2 px-2">Category</th><th className="py-2 px-2">Club</th><th className="py-2 px-2 text-right">Amount</th>
              <th className="py-2 px-2">Receipt</th><th className="py-2 pl-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map(e => (
              <tr key={e.id} className="align-top">
                <td className="py-2 pr-2 whitespace-nowrap text-text-muted">{new Date(e.spent_on + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })}</td>
                <td className="py-2 px-2 font-semibold text-text-primary">{e.payee}<span className="block text-[11px] font-normal text-text-muted">{SOURCE_LABEL[e.source]}{e.payment_method ? ` · ${e.payment_method}` : ''}{e.invoice_ref ? ` · #${e.invoice_ref}` : ''}</span></td>
                <td className="py-2 px-2 text-text-primary max-w-[260px]">{e.description || <span className="text-text-muted">—</span>}</td>
                <td className="py-2 px-2 text-text-muted whitespace-nowrap">{e.category}</td>
                <td className="py-2 px-2 text-text-muted whitespace-nowrap">{clubName(meta, e.location_slug)}</td>
                <td className="py-2 px-2 text-right tabular-nums font-semibold">{fmtMoney(e.amount, 2)}</td>
                <td className="py-2 px-2 whitespace-nowrap">
                  {e.receipt_path
                    ? <button type="button" className="text-xs font-semibold text-wcs-red hover:underline" onClick={() => openReceipt(e.id)}>View</button>
                    : <label className="text-xs font-semibold text-text-muted hover:text-text-primary cursor-pointer">{busy === e.id ? 'Uploading…' : 'Attach'}
                        <input type="file" accept="image/*,application/pdf" className="hidden" onChange={ev => attach(e.id, ev.target.files[0])} /></label>}
                </td>
                <td className="py-2 pl-2 whitespace-nowrap text-right">
                  <button type="button" className="text-xs text-text-muted hover:text-text-primary mr-2" onClick={() => onEdit(e)}>Edit</button>
                  <button type="button" className="text-xs text-text-muted hover:text-wcs-red" onClick={() => remove(e)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="text-sm text-text-muted py-6 text-center">No payments in this range. Use “Log payment” to add one.</p>}
      </div>
    </div>
  )
}

function ExpenseModal({ expense, meta, onClose, onSaved }) {
  const isNew = !expense.id
  const [f, setF] = useState(() => ({
    spent_on: expense.spent_on || ymd(new Date()), payee: expense.payee || '', description: expense.description || '',
    amount: expense.amount ?? '', category: expense.category || '', location_slug: expense.location_slug || 'all',
    channel: expense.channel || '', payment_method: expense.payment_method || '', invoice_ref: expense.invoice_ref || '',
  }))
  const [splitOn, setSplitOn] = useState(false)
  const [splitClubs, setSplitClubs] = useState([])
  const [file, setFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }))
  const per = splitClubs.length ? Math.round(Number(f.amount || 0) / splitClubs.length * 100) / 100 : 0

  async function save() {
    setSaving(true); setError('')
    try {
      let saved
      if (isNew) {
        const body = { ...f }
        if (splitOn && splitClubs.length) {
          // Even split; the last club takes the rounding remainder.
          const total = Math.round(Number(f.amount) * 100)
          const each = Math.floor(total / splitClubs.length)
          body.split = splitClubs.map((slug, i) => ({ location_slug: slug, amount: (i === splitClubs.length - 1 ? total - each * (splitClubs.length - 1) : each) / 100 }))
        }
        saved = (await marketingHub.createExpense(body)).expenses
      } else {
        saved = [(await marketingHub.updateExpense(expense.id, f)).expense]
      }
      if (file && saved?.[0]) await marketingHub.uploadReceipt(saved[0].id, file)
      onSaved()
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  return (
    <Modal title={isNew ? 'Log a payment' : 'Edit payment'} onClose={onClose}>
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Paid to"><input className={inputCls} value={f.payee} onChange={set('payee')} placeholder="Jane Smith Photography" autoFocus /></Field>
        <Field label="Amount"><input className={inputCls} type="number" step="0.01" value={f.amount} onChange={set('amount')} placeholder="0.00" /></Field>
        <div className="col-span-2"><Field label="For"><input className={inputCls} value={f.description} onChange={set('description')} placeholder="Spring promo shoot, 40 edited photos" /></Field></div>
        <Field label="Date paid"><input className={inputCls} type="date" value={f.spent_on} onChange={set('spent_on')} /></Field>
        <Field label="Category">
          <input className={inputCls} list="mkt-categories" value={f.category} onChange={set('category')} placeholder="Photo & Video" />
          <datalist id="mkt-categories">{(meta?.categories || []).map(c => <option key={c} value={c} />)}</datalist>
        </Field>
        {!splitOn && (
          <Field label="Club">
            <select className={inputCls} value={f.location_slug} onChange={set('location_slug')}>
              <option value="all">All clubs / Corporate</option>
              {(meta?.clubs || []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Channel">
          <select className={inputCls} value={f.channel} onChange={set('channel')}>
            <option value="">—</option>
            {(meta?.channels || []).map(c => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
          </select>
        </Field>
        <Field label="Payment method"><input className={inputCls} value={f.payment_method} onChange={set('payment_method')} placeholder="Amex, check, Venmo…" /></Field>
        <Field label="Invoice #"><input className={inputCls} value={f.invoice_ref} onChange={set('invoice_ref')} /></Field>
        <div className="col-span-2"><Field label="Receipt or invoice (optional)"><input type="file" accept="image/*,application/pdf" onChange={e => setFile(e.target.files[0] || null)} className="text-sm" /></Field></div>
      </div>
      {isNew && (
        <div className="mt-4 border-t border-border pt-3">
          <label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={splitOn} onChange={e => setSplitOn(e.target.checked)} /> Split evenly across clubs</label>
          {splitOn && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(meta?.clubs || []).map(c => {
                const on = splitClubs.includes(c.slug)
                return <button key={c.slug} type="button" onClick={() => setSplitClubs(p => on ? p.filter(x => x !== c.slug) : [...p, c.slug])}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${on ? 'bg-wcs-red text-white border-wcs-red' : 'bg-bg border-border text-text-muted'}`}>{c.name}</button>
              })}
              <button type="button" className="text-xs text-wcs-red font-semibold ml-1" onClick={() => setSplitClubs((meta?.clubs || []).map(c => c.slug))}>All</button>
              {splitClubs.length > 0 && <p className="w-full text-xs text-text-muted mt-1">{splitClubs.length} clubs · about {fmtMoney(per, 2)} each</p>}
            </div>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} disabled={saving || !f.payee || f.amount === '' || (splitOn && !splitClubs.length)} onClick={save}>{saving ? 'Saving…' : 'Save payment'}</button>
      </div>
    </Modal>
  )
}

function ImportModal({ meta, onClose, onSaved }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function check(f) {
    setFile(f); setPreview(null); setError('')
    if (!f) return
    setBusy(true)
    try { setPreview(await marketingHub.importExpenses(f, true)) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  async function save() {
    setBusy(true)
    try { await marketingHub.importExpenses(file, false); onSaved() } catch (e) { setError(e.message); setBusy(false) }
  }
  return (
    <Modal title="Import payments from CSV" onClose={onClose} wide>
      <p className="text-sm text-text-muted mb-3">Columns it understands: <b>Date</b>, <b>Payee</b> (or Vendor), <b>Amount</b> are required; Description, Category, Club, Channel, Payment method and Invoice are optional. Works with most bank and card exports.</p>
      <input type="file" accept=".csv,text/csv" onChange={e => check(e.target.files[0] || null)} className="text-sm" />
      <ErrorNote error={error} />
      {busy && <p className="text-sm text-text-muted mt-3">Reading…</p>}
      {preview && (
        <div className="mt-3">
          {preview.errors.map((e, i) => <p key={i} className="text-xs text-amber-700">{e}</p>)}
          <p className="text-sm font-semibold text-text-primary my-2">{preview.rows.length} payments · {fmtMoney(preview.rows.reduce((t, r) => t + r.amount, 0), 2)}</p>
          <div className="max-h-72 overflow-y-auto border border-border rounded-lg">
            <table className="w-full text-xs">
              <tbody className="divide-y divide-border">
                {preview.rows.slice(0, 200).map((r, i) => (
                  <tr key={i}><td className="p-1.5">{r.spent_on}</td><td className="p-1.5 font-semibold">{r.payee}</td><td className="p-1.5">{r.category}</td><td className="p-1.5">{clubName(meta, r.location_slug)}</td><td className="p-1.5 text-right">{fmtMoney(r.amount, 2)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} disabled={busy || !preview?.rows?.length} onClick={save}>Import {preview?.rows?.length || ''} payments</button>
      </div>
    </Modal>
  )
}

// ---------- Plan ----------

// The month-by-month plan for one year, for Marketing Admin.
export function MonthlyPlan({ year }) {
  const meta = useHubMeta()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    marketingHub.budget({ start: `${year}-01-01`, end: `${year}-12-31` }).then(setData).catch(e => setError(e.message))
  }, [year])
  useEffect(() => { setData(null); load() }, [load])
  if (error) return <ErrorNote error={error} />
  if (!data) return <p className="text-sm text-text-muted">Loading…</p>
  return <PlanEditor key={year} data={data} meta={meta} onSaved={load} />
}

function PlanEditor({ data, meta, onSaved }) {
  const thisMonth = ymd(new Date()).slice(0, 7)
  const [month, setMonth] = useState(() => (data.months.includes(thisMonth) ? thisMonth : data.months[0]) || thisMonth)
  const clubs = ['all', ...(meta?.clubs || []).map(c => c.slug)]
  const categories = meta?.categories || []
  const existing = useMemo(() => {
    const m = {}
    for (const l of data.budget) if (l.month.slice(0, 7) === month) m[`${l.category}|${l.location_slug}`] = l.amount
    return m
  }, [data.budget, month])
  const [cells, setCells] = useState({})
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => { setCells({}); setMsg('') }, [month])

  const val = (k) => (k in cells ? cells[k] : existing[k] ?? '')
  const rowTotal = (cat) => clubs.reduce((t, c) => t + Number(val(`${cat}|${c}`) || 0), 0)
  const grand = categories.reduce((t, c) => t + rowTotal(c), 0)

  async function save() {
    const lines = Object.entries(cells).map(([k, v]) => { const [category, location_slug] = k.split('|'); return { month, category, location_slug, amount: Number(v || 0) } })
    if (!lines.length) return
    setSaving(true)
    try { await marketingHub.saveBudgetLines(lines); setMsg('Saved'); onSaved() } catch (e) { setMsg(e.message) } finally { setSaving(false) }
  }
  const [copying, setCopying] = useState(false)
  const dirty = Object.keys(cells).length > 0
  return (
    <div className={`${cardCls} p-4 overflow-x-auto`}>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <input type="month" className={`${inputCls} !w-auto`} value={month} onChange={e => setMonth(e.target.value)} />
        <span className="text-sm text-text-muted">Plan total <b className="text-text-primary">{fmtMoney(grand)}</b></span>
        <span className="ml-auto text-xs text-text-muted">{msg}</span>
        <button type="button" className={btnGhost} disabled={dirty} title={dirty ? 'Save this month first' : ''}
          onClick={() => setCopying(true)}>Copy to months…</button>
        <button type="button" className={btnPrimary} disabled={saving || !Object.keys(cells).length} onClick={save}>{saving ? 'Saving…' : 'Save plan'}</button>
      </div>
      <table className="text-xs min-w-full">
        <thead>
          <tr className="text-text-muted">
            <th className="text-left py-1.5 pr-3 font-semibold">Category</th>
            {clubs.map(c => <th key={c} className="py-1.5 px-1 font-semibold whitespace-nowrap">{c === 'all' ? 'Corporate' : clubName(meta, c)}</th>)}
            <th className="py-1.5 pl-2 font-semibold text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {categories.map(cat => (
            <tr key={cat}>
              <td className="py-1 pr-3 whitespace-nowrap text-text-primary">{cat}</td>
              {clubs.map(c => {
                const k = `${cat}|${c}`
                return (
                  <td key={c} className="py-1 px-1">
                    <input type="number" min="0" step="1" value={val(k)} placeholder="0"
                      onChange={e => setCells(p => ({ ...p, [k]: e.target.value }))}
                      className={`w-24 px-2 py-1 rounded border text-right tabular-nums bg-bg text-text-primary focus:outline-none focus:border-wcs-red ${k in cells ? 'border-amber-400' : 'border-border'}`} />
                  </td>
                )
              })}
              <td className="py-1 pl-2 text-right tabular-nums font-semibold">{fmtMoney(rowTotal(cat))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {copying && <CopyMonthsModal from={month} onClose={() => setCopying(false)}
        onDone={(n) => { setCopying(false); setMsg(`Copied ${n} lines`); onSaved() }} />}
    </div>
  )
}

// Pick which months get this month's saved plan. Shows this year and next.
function CopyMonthsModal({ from, onClose, onDone }) {
  const y = Number(from.slice(0, 4))
  const years = [y, y + 1]
  const [picked, setPicked] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = (yr, i) => `${yr}-${String(i + 1).padStart(2, '0')}`
  const toggle = (m) => setPicked(p => { const n = new Set(p); n.has(m) ? n.delete(m) : n.add(m); return n })
  const setMany = (ms, on) => setPicked(p => { const n = new Set(p); ms.forEach(m => (on ? n.add(m) : n.delete(m))); return n })
  const yearMonths = (yr) => Array.from({ length: 12 }, (_, i) => key(yr, i)).filter(m => m !== from)
  async function go() {
    const to = [...picked].sort()
    if (!to.length) return
    setBusy(true); setError('')
    try { const r = await marketingHub.copyBudget(from, to); onDone(r.copied) } catch (e) { setError(e.message); setBusy(false) }
  }
  return (
    <Modal title={`Copy ${monthLabel(from)}'s plan to…`} onClose={onClose}>
      <p className="text-xs text-text-muted mb-3">Pick the months to fill with this month's saved plan. Plan lines already in those months, for the same category and club, are replaced.</p>
      {years.map(yr => (
        <div key={yr} className="mb-3">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-sm font-bold text-text-primary">{yr}</span>
            <button type="button" className="text-[11px] text-wcs-red hover:underline" onClick={() => setMany(yearMonths(yr).filter(m => m > from), true)}>All after {monthShort(from)}</button>
            <button type="button" className="text-[11px] text-text-muted hover:underline" onClick={() => setMany(yearMonths(yr), true)}>Whole year</button>
            <button type="button" className="text-[11px] text-text-muted hover:underline" onClick={() => setMany(yearMonths(yr), false)}>Clear</button>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => {
              const m = key(yr, i)
              const self = m === from
              const on = picked.has(m)
              return (
                <button key={m} type="button" disabled={self} onClick={() => toggle(m)} aria-pressed={on}
                  className={`px-2 py-1.5 rounded-lg border text-xs font-semibold ${self ? 'border-border text-text-muted opacity-50 cursor-not-allowed' : on ? 'border-wcs-red bg-wcs-red text-white' : 'border-border text-text-primary hover:border-wcs-red'}`}>
                  {new Date(yr, i, 15).toLocaleDateString('en-US', { month: 'short' })}
                </button>
              )
            })}
          </div>
        </div>
      ))}
      <ErrorNote error={error} />
      <div className="flex justify-end gap-2 mt-2">
        <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} disabled={busy || !picked.size} onClick={go}>{busy ? 'Copying…' : `Copy to ${picked.size} month${picked.size === 1 ? '' : 's'}`}</button>
      </div>
    </Modal>
  )
}

// ---------- Ad spend ----------

function AdSpend({ data, meta }) {
  const bySource = (src) => data.adSpend.filter(r => r.source === src)
  const club = {}
  for (const r of data.adSpend) club[r.location_slug] = (club[r.location_slug] || 0) + r.spend
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className={`${cardCls} p-4`}>
        <h3 className="text-sm font-bold text-text-primary mb-1">Ad spend by club</h3>
        <p className="text-xs text-text-muted mb-3">Clubs come from the campaign name. Campaigns that name no club count as Corporate.</p>
        <BarList rows={Object.entries(club).map(([slug, v]) => ({ label: clubName(meta, slug), value: v })).sort((a, b) => b.value - a.value)} />
      </div>
      {['meta', 'google'].map(src => (
        <div key={src} className={`${cardCls} p-4`}>
          <h3 className="text-sm font-bold text-text-primary mb-3">{src === 'meta' ? 'Meta campaigns' : 'Google campaigns'}</h3>
          {!data.connections[src] && <p className="text-xs text-text-muted">Not connected.</p>}
          <div className="max-h-96 overflow-y-auto divide-y divide-border">
            {bySource(src).map((r, i) => (
              <div key={i} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0"><span className="block text-text-primary truncate">{r.campaign}</span><span className="text-text-muted">{r.month} · {clubName(meta, r.location_slug)}</span></span>
                <span className="tabular-nums font-semibold">{fmtMoney(r.spend, 2)}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
