import { useCallback, useEffect, useMemo, useState } from 'react'
import { marketingHub } from '../../lib/api'
import {
  PageHeader, Stat, ErrorNote, Tabs, RangePicker, rangeFor, PaceBar, Modal, Field, BarList,
  inputCls, btnPrimary, btnGhost, cardCls, fmtMoney, useHubMeta, clubName, ymd,
} from './ui'

const SOURCE_LABEL = { manual: 'Entered', csv: 'Imported', meta: 'Meta (auto)', google: 'Google (auto)' }

export default function BudgetView({ go }) {
  const meta = useHubMeta()
  const [range, setRange] = useState(() => ({ key: 'ytd', ...rangeFor('ytd') }))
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
      <PageHeader title="Budget" sub="Plan vs. spend, by category and club. Meta and Google spend pulls in on its own.">
        <RangePicker value={range} onChange={setRange} />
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

      <AnnualStrip meta={meta} go={go} />

      <div className="mb-3">
        <Tabs value={tab} onChange={setTab} tabs={[
          { key: 'overview', label: 'Budget vs actual' },
          { key: 'payments', label: 'Payments' },
          { key: 'ads', label: 'Ad spend' },
        ]} />
      </div>

      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {data && tab === 'overview' && <Overview data={data} meta={meta} />}
      {data && tab === 'payments' && <Payments data={data} meta={meta} onEdit={setEditing} onChanged={load} />}
      {data && tab === 'ads' && <AdSpend data={data} meta={meta} />}

      {editing && <ExpenseModal expense={editing} meta={meta} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {importing && <ImportModal meta={meta} onClose={() => setImporting(false)} onSaved={() => { setImporting(false); load() }} />}
    </div>
  )
}

// This year's annual budget (set in Marketing Admin) against spend so far.
function AnnualStrip({ meta, go }) {
  const year = new Date().getFullYear()
  const [t, setT] = useState(null)
  const [spent, setSpent] = useState(null)
  useEffect(() => {
    marketingHub.targets(year).then(setT).catch(() => setT(null))
    marketingHub.budget({ start: `${year}-01-01`, end: ymd(new Date()) }).then(d => setSpent(d.summary)).catch(() => setSpent(null))
  }, [year])
  if (!t) return null
  const r = t.reconcile
  const total = r.total || r.cellSum || r.clubSum || r.categorySum
  const elapsed = (Date.now() - new Date(year, 0, 1)) / (new Date(year + 1, 0, 1) - new Date(year, 0, 1))
  const clubs = t.clubs.filter(c => r.club[c.slug] > 0)
  return (
    <div className={`${cardCls} p-4 mb-4`}>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <h3 className="text-sm font-bold text-text-primary">{year} annual budget</h3>
        {go && <button type="button" onClick={() => go('admin/budget')} className="text-xs font-semibold text-wcs-red hover:underline">Set budgets in Admin →</button>}
      </div>
      {!total ? (
        <p className="text-xs text-text-muted">No annual budget yet. Set the total, per-club and per-category budgets in Marketing Admin.</p>
      ) : (
        <>
          <div className="flex items-baseline gap-3 flex-wrap text-sm mb-1">
            <span className="text-2xl font-black text-text-primary tabular-nums">{fmtMoney(spent?.total.actual)}</span>
            <span className="text-text-muted">spent of <b className="text-text-primary">{fmtMoney(total)}</b> · {Math.round(elapsed * 100)}% of the year gone</span>
          </div>
          <PaceBar actual={spent?.total.actual || 0} budget={total} />
          {clubs.length > 0 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 mt-3">
              {clubs.map(c => {
                const a = spent?.byClub[c.slug]?.actual || 0
                return (
                  <div key={c.slug}>
                    <div className="flex items-center justify-between text-xs mb-0.5">
                      <span className="text-text-primary font-medium">{c.name}</span>
                      <span className="text-text-muted tabular-nums">{fmtMoney(a)} / {fmtMoney(r.club[c.slug])}</span>
                    </div>
                    <PaceBar actual={a} budget={r.club[c.slug]} />
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ---------- Budget vs actual ----------

function Overview({ data, meta }) {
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
  async function copyForward() {
    const [y, m] = month.split('-').map(Number)
    const to = []
    for (let i = m + 1; i <= 12; i++) to.push(`${y}-${String(i).padStart(2, '0')}`)
    if (!to.length) return setMsg('Nothing left in the year to copy into')
    if (!confirm(`Copy this month's saved plan into ${to.length} later month(s) of ${y}? Existing plan lines there are replaced.`)) return
    try { const r = await marketingHub.copyBudget(month, to); setMsg(`Copied ${r.copied} lines`); onSaved() } catch (e) { setMsg(e.message) }
  }

  return (
    <div className={`${cardCls} p-4 overflow-x-auto`}>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <input type="month" className={`${inputCls} !w-auto`} value={month} onChange={e => setMonth(e.target.value)} />
        <span className="text-sm text-text-muted">Plan total <b className="text-text-primary">{fmtMoney(grand)}</b></span>
        <span className="ml-auto text-xs text-text-muted">{msg}</span>
        <button type="button" className={btnGhost} onClick={copyForward}>Copy to rest of year</button>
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
    </div>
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
