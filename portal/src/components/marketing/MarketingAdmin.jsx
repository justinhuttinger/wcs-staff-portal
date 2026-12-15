// Marketing Admin: the settings behind the Marketing instance.
//   Annual budget   total, per club, per category and the category × club grid
//   Monthly plan    the month-by-month lines the Budget page tracks against
//   Categories      the budget categories everyone picks from
//   Brand voice     what the Copy Generator writes in
import { useCallback, useEffect, useMemo, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { MonthlyPlan } from './BudgetView'
import { VoiceEditor } from './CopyGenerator'
import { PageHeader, ErrorNote, Tabs, PaceBar, inputCls, btnPrimary, btnGhost, cardCls, fmtMoney, ymd, refreshHubMeta } from './ui'

const TABS = [
  { key: 'admin/budget', label: 'Annual budget' },
  { key: 'admin/plan', label: 'Monthly plan' },
  { key: 'admin/categories', label: 'Categories' },
  { key: 'admin/voice', label: 'Brand voice' },
]
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export default function MarketingAdmin({ section, go }) {
  const tab = TABS.some(t => t.key === section) ? section : 'admin/budget'
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  return (
    <div>
      <PageHeader title="Marketing Admin" sub="Budgets, categories and the brand voice">
        {(tab === 'admin/budget' || tab === 'admin/plan') && (
          <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={year} onChange={e => setYear(Number(e.target.value))} aria-label="Year">
            {[thisYear - 1, thisYear, thisYear + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        )}
        <Tabs value={tab} onChange={go} tabs={TABS} />
      </PageHeader>
      {tab === 'admin/budget' && <AnnualBudget year={year} go={go} />}
      {tab === 'admin/plan' && (
        <>
          <p className="text-xs text-text-muted mb-3">Fine-tune any month here. To rebuild the whole year from the annual grid, use “Spread into monthly plan” on the Annual budget tab.</p>
          <MonthlyPlan year={year} />
        </>
      )}
      {tab === 'admin/categories' && <Categories />}
      {tab === 'admin/voice' && <Voices />}
    </div>
  )
}

// ---------- Annual budget ----------

const k = (dim, key) => `${dim}:${key}`

function AnnualBudget({ year, go }) {
  const [data, setData] = useState(null)
  const [spent, setSpent] = useState(null)
  const [error, setError] = useState('')
  const [edits, setEdits] = useState({})
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')

  const load = useCallback(() => {
    setError('')
    marketingHub.targets(year).then(d => { setData(d); setEdits({}) }).catch(e => setError(e.message))
    const end = Math.min(Date.now(), new Date(year, 11, 31).getTime())
    marketingHub.budget({ start: `${year}-01-01`, end: ymd(end) }).then(d => setSpent(d.summary)).catch(() => setSpent(null))
  }, [year])
  useEffect(() => { setData(null); setMsg(''); load() }, [load])

  const saved = useMemo(() => {
    const m = {}
    for (const t of data?.targets || []) m[k(t.dimension, t.key)] = Number(t.amount)
    return m
  }, [data])
  const val = (dim, key) => (k(dim, key) in edits ? edits[k(dim, key)] : (saved[k(dim, key)] ?? ''))
  const num = (dim, key) => Number(val(dim, key) || 0)
  const set = (dim, key) => (e) => setEdits(p => ({ ...p, [k(dim, key)]: e.target.value }))
  const dirty = Object.keys(edits).length > 0

  if (error) return <ErrorNote error={error} />
  if (!data) return <p className="text-sm text-text-muted">Loading…</p>

  const { categories, clubs } = data
  const total = num('total', 'all')
  const clubSum = clubs.reduce((t, c) => t + num('club', c.slug), 0)
  const catSum = categories.reduce((t, c) => t + num('category', c), 0)
  const cellRow = (cat) => clubs.reduce((t, c) => t + num('cell', `${cat}|${c.slug}`), 0)
  const cellCol = (slug) => categories.reduce((t, cat) => t + num('cell', `${cat}|${slug}`), 0)
  const cellSum = categories.reduce((t, cat) => t + cellRow(cat), 0)
  const plan = data.plan
  const off = (a, b) => a > 0 && b > 0 && Math.abs(a - b) > 0.5

  // Live checks on what's on screen (the server runs the same ones on save).
  const issues = []
  if (off(total, clubSum)) issues.push(`Club budgets add up to ${fmtMoney(clubSum)}; the total is ${fmtMoney(total)}.`)
  if (off(total, catSum)) issues.push(`Category budgets add up to ${fmtMoney(catSum)}; the total is ${fmtMoney(total)}.`)
  if (off(total, cellSum)) issues.push(`The grid adds up to ${fmtMoney(cellSum)}; the total is ${fmtMoney(total)}.`)
  for (const c of clubs) if (cellSum && off(num('club', c.slug), cellCol(c.slug))) issues.push(`${c.name}: the grid has ${fmtMoney(cellCol(c.slug))}, its budget is ${fmtMoney(num('club', c.slug))}.`)
  for (const cat of categories) if (cellSum && off(num('category', cat), cellRow(cat))) issues.push(`${cat}: the grid has ${fmtMoney(cellRow(cat))}, its budget is ${fmtMoney(num('category', cat))}.`)

  async function save() {
    setSaving(true); setMsg('')
    try {
      const items = Object.entries(edits).map(([kk, v]) => { const i = kk.indexOf(':'); return { dimension: kk.slice(0, i), key: kk.slice(i + 1), amount: Number(v || 0) } })
      const d = await marketingHub.saveTargets(year, items)
      setData(d); setEdits({}); setMsg('Saved')
    } catch (e) { setMsg(e.message) } finally { setSaving(false) }
  }

  // Grid helpers. Each one only fills the screen; nothing is saved until Save.
  function fillProportional() {
    const base = total || clubSum || catSum
    if (!clubSum || !catSum || !base) return setMsg('Set club and category budgets first')
    const next = { ...edits }
    for (const cat of categories) for (const c of clubs) {
      const v = Math.round((num('club', c.slug) / clubSum) * (num('category', cat) / catSum) * base)
      next[k('cell', `${cat}|${c.slug}`)] = v ? String(v) : ''
    }
    setEdits(next); setMsg('Grid filled from the club and category shares. Check it, then Save.')
  }
  function totalsFromGrid() {
    if (!cellSum) return setMsg('The grid is empty')
    const next = { ...edits, [k('total', 'all')]: String(Math.round(cellSum)) }
    for (const c of clubs) next[k('club', c.slug)] = cellCol(c.slug) ? String(Math.round(cellCol(c.slug))) : ''
    for (const cat of categories) next[k('category', cat)] = cellRow(cat) ? String(Math.round(cellRow(cat))) : ''
    setEdits(next); setMsg('Total, club and category budgets now match the grid. Save to keep them.')
  }
  function clearGrid() {
    if (!confirm('Clear every cell in the grid? Nothing is saved until you press Save.')) return
    const next = { ...edits }
    for (const cat of categories) for (const c of clubs) if (num('cell', `${cat}|${c.slug}`)) next[k('cell', `${cat}|${c.slug}`)] = ''
    setEdits(next)
  }

  const cellInput = (dim, key, wide) => (
    <input type="number" min="0" step="1" inputMode="decimal" placeholder="0" value={val(dim, key)} onChange={set(dim, key)}
      aria-label={`${dim} ${key}`}
      className={`${wide ? 'w-32' : 'w-24'} px-2 py-1 rounded border text-right tabular-nums bg-bg text-text-primary focus:outline-none focus:border-wcs-red ${k(dim, key) in edits ? 'border-amber-400' : 'border-border'}`} />
  )
  const spentClub = (slug) => spent?.byClub[slug]?.actual || 0
  const spentCat = (cat) => spent?.byCategory[cat]?.actual || 0

  return (
    <div className="space-y-4">
      <div className={`${cardCls} p-4 flex items-center gap-4 flex-wrap sticky top-14 z-20`}>
        <label className="flex items-center gap-2">
          <span className="text-sm font-bold text-text-primary">{year} total budget</span>
          {cellInput('total', 'all', true)}
        </label>
        <Mini label="Clubs" value={clubSum} target={total} />
        <Mini label="Categories" value={catSum} target={total} />
        <Mini label="Grid" value={cellSum} target={total} />
        <span className="text-xs text-text-muted">Spent so far <b className="text-text-primary tabular-nums">{fmtMoney(spent?.total.actual)}</b></span>
        <span className="text-xs text-text-muted">Monthly plan <b className="text-text-primary tabular-nums">{fmtMoney(plan.total)}</b></span>
        <span className="ml-auto text-xs text-text-muted">{msg}</span>
        {dirty && <button type="button" className={btnGhost} onClick={() => { setEdits({}); setMsg('') }}>Discard</button>}
        <button type="button" className={btnPrimary} disabled={saving || !dirty} onClick={save}>{saving ? 'Saving…' : 'Save budgets'}</button>
      </div>

      {issues.length > 0 && (
        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          <p className="font-semibold mb-1">These don't add up yet</p>
          <ul className="list-disc pl-4 space-y-0.5">{issues.slice(0, 8).map((x, i) => <li key={i}>{x}</li>)}</ul>
          {issues.length > 8 && <p className="mt-1">…and {issues.length - 8} more.</p>}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-4">
        <TargetTable title="Budget per club" rows={clubs.map(c => ({ key: c.slug, label: c.name, spent: spentClub(c.slug), grid: cellCol(c.slug), plan: plan.byClub[c.slug] || 0 }))}
          input={(key) => cellInput('club', key)} num={(key) => num('club', key)} sum={clubSum} total={total} />
        <TargetTable title="Budget per category" rows={categories.map(cat => ({ key: cat, label: cat, spent: spentCat(cat), grid: cellRow(cat), plan: plan.byCategory[cat] || 0 }))}
          input={(key) => cellInput('category', key)} num={(key) => num('category', key)} sum={catSum} total={total} />
      </div>

      <div className={`${cardCls} p-4 overflow-x-auto`}>
        <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
          <h3 className="text-sm font-bold text-text-primary">Category × club for the year</h3>
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" className={btnGhost} onClick={fillProportional} title="Each cell = club share × category share × total">Fill from shares</button>
            <button type="button" className={btnGhost} onClick={totalsFromGrid}>Set totals from grid</button>
            <button type="button" className={btnGhost} onClick={clearGrid}>Clear grid</button>
          </div>
        </div>
        <p className="text-xs text-text-muted mb-3">The most detailed layer: what each category gets at each club for the whole year. Column totals are checked against the club budgets and row totals against the category budgets.</p>
        <table className="text-xs min-w-full">
          <thead>
            <tr className="text-text-muted">
              <th className="text-left py-1.5 pr-3 font-semibold">Category</th>
              {clubs.map(c => <th key={c.slug} className="py-1.5 px-1 font-semibold whitespace-nowrap">{c.name}</th>)}
              <th className="py-1.5 pl-2 font-semibold text-right">Row total</th>
              <th className="py-1.5 pl-2 font-semibold text-right">Category budget</th>
            </tr>
          </thead>
          <tbody>
            {categories.map(cat => (
              <tr key={cat}>
                <td className="py-1 pr-3 whitespace-nowrap text-text-primary">{cat}</td>
                {clubs.map(c => <td key={c.slug} className="py-1 px-1">{cellInput('cell', `${cat}|${c.slug}`)}</td>)}
                <td className={`py-1 pl-2 text-right tabular-nums font-semibold ${off(num('category', cat), cellRow(cat)) ? 'text-amber-700' : ''}`}>{fmtMoney(cellRow(cat))}</td>
                <td className="py-1 pl-2 text-right tabular-nums text-text-muted">{num('category', cat) ? fmtMoney(num('category', cat)) : '—'}</td>
              </tr>
            ))}
            <tr className="border-t border-border font-semibold">
              <td className="py-1.5 pr-3">Column total</td>
              {clubs.map(c => <td key={c.slug} className={`py-1.5 px-1 text-right tabular-nums pr-2 ${off(num('club', c.slug), cellCol(c.slug)) ? 'text-amber-700' : ''}`}>{fmtMoney(cellCol(c.slug))}</td>)}
              <td className="py-1.5 pl-2 text-right tabular-nums">{fmtMoney(cellSum)}</td>
              <td />
            </tr>
            <tr className="text-text-muted">
              <td className="py-1 pr-3">Club budget</td>
              {clubs.map(c => <td key={c.slug} className="py-1 px-1 text-right tabular-nums pr-2">{num('club', c.slug) ? fmtMoney(num('club', c.slug)) : '—'}</td>)}
              <td /><td />
            </tr>
          </tbody>
        </table>
      </div>

      <Seasonality year={year} data={data} dirty={dirty} onDone={(d) => { setData(d); setEdits({}) }} go={go} />
    </div>
  )
}

function Mini({ label, value, target }) {
  const off = target > 0 && value > 0 && Math.abs(target - value) > 0.5
  return (
    <span className="text-xs text-text-muted">
      {label} <b className={`tabular-nums ${off ? 'text-amber-700' : 'text-text-primary'}`}>{fmtMoney(value)}</b>
    </span>
  )
}

function TargetTable({ title, rows, input, num, sum, total }) {
  return (
    <div className={`${cardCls} p-4 overflow-x-auto`}>
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-sm font-bold text-text-primary">{title}</h3>
        <span className="text-xs text-text-muted">Adds up to <b className="text-text-primary tabular-nums">{fmtMoney(sum)}</b>{total ? <> of {fmtMoney(total)}</> : null}</span>
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted">
          <th className="text-left py-1.5">Name</th><th className="text-right">Budget</th><th className="text-right">Share</th><th className="text-right">Spent</th><th className="w-28 pl-3 text-left">Used</th>
        </tr></thead>
        <tbody>
          {rows.map(r => {
            const b = num(r.key)
            return (
              <tr key={r.key} className="border-t border-border/60">
                <td className="py-1.5 pr-2 text-text-primary">{r.label}
                  {(r.grid > 0 || r.plan > 0) && <span className="block text-[11px] text-text-muted tabular-nums">grid {fmtMoney(r.grid)} · monthly plan {fmtMoney(r.plan)}</span>}
                </td>
                <td className="text-right py-1">{input(r.key)}</td>
                <td className="text-right tabular-nums text-text-muted">{sum && b ? `${Math.round((b / sum) * 100)}%` : '—'}</td>
                <td className="text-right tabular-nums">{fmtMoney(r.spent)}</td>
                <td className="pl-3">{b ? <PaceBar actual={r.spent} budget={b} /> : <span className="text-[11px] text-text-muted">no budget</span>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Seasonality({ year, data, dirty, onDone, go }) {
  const [w, setW] = useState(() => (data.seasonality || Array(12).fill(1)).map(String))
  const [replace, setReplace] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const nums = w.map(x => Math.max(0, Number(x) || 0))
  const sum = nums.reduce((a, b) => a + b, 0) || 1
  const gridTotal = data.reconcile.cellSum

  async function saveWeights() {
    setBusy(true); setMsg('')
    try { await marketingHub.saveSeasonality(nums); setMsg('Seasonality saved') } catch (e) { setMsg(e.message) } finally { setBusy(false) }
  }
  async function spread() {
    if (dirty) return setMsg('Save the budgets first')
    const what = replace ? `This replaces every ${year} line in the monthly plan.` : 'Existing lines for the same month, category and club are overwritten.'
    if (!confirm(`Spread the ${fmtMoney(gridTotal)} grid across ${year} using these weights? ${what}`)) return
    setBusy(true); setMsg('')
    try {
      await marketingHub.saveSeasonality(nums)
      const d = await marketingHub.spreadTargets(year, replace)
      setMsg(`Wrote ${d.lines} monthly plan lines`)
      onDone(d)
    } catch (e) { setMsg(e.message) } finally { setBusy(false) }
  }

  return (
    <div className={`${cardCls} p-4`}>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
        <h3 className="text-sm font-bold text-text-primary">Turn the year into a monthly plan</h3>
        <button type="button" onClick={() => go('admin/plan')} className="text-xs font-semibold text-wcs-red hover:underline">Open monthly plan →</button>
      </div>
      <p className="text-xs text-text-muted mb-3">Weights say how heavy each month is (January's New Year push, a quiet summer). Equal weights split the year evenly. Each cell of the grid is spread with these weights, to the cent.</p>
      <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2 mb-3">
        {MONTHS.map((m, i) => (
          <label key={m} className="text-center">
            <span className="block text-[11px] font-semibold text-text-muted">{m}</span>
            <input type="number" min="0" step="0.1" value={w[i]} onChange={e => setW(p => p.map((x, j) => (j === i ? e.target.value : x)))}
              className="w-full px-1.5 py-1 rounded border border-border bg-bg text-sm text-center tabular-nums focus:outline-none focus:border-wcs-red" aria-label={`${m} weight`} />
            <span className="block text-[11px] text-text-muted tabular-nums mt-0.5">{Math.round((nums[i] / sum) * 100)}%{gridTotal ? ` · ${fmtMoney((nums[i] / sum) * gridTotal)}` : ''}</span>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" className={btnGhost} onClick={() => setW(Array(12).fill('1'))}>Even</button>
        <button type="button" className={btnGhost} onClick={() => setW(['1.6', '1.2', '1', '0.9', '0.9', '0.8', '0.8', '1', '1.2', '1', '0.8', '0.8'])}>New-Year heavy</button>
        <button type="button" className={btnGhost} disabled={busy} onClick={saveWeights}>Save weights</button>
        <label className="flex items-center gap-1.5 text-xs text-text-primary ml-2"><input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} /> Replace the year's plan</label>
        <span className="ml-auto text-xs text-text-muted">{msg}</span>
        <button type="button" className={btnPrimary} disabled={busy || !gridTotal} onClick={spread}>{busy ? 'Working…' : 'Spread into monthly plan'}</button>
      </div>
    </div>
  )
}

// ---------- Categories ----------

function Categories() {
  const [list, setList] = useState(null)
  const [defaults, setDefaults] = useState([])
  const [lockedList, setLocked] = useState([])
  const [draft, setDraft] = useState('')
  const [msg, setMsg] = useState('')
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  useEffect(() => { marketingHub.settings().then(s => { setList(s.categories); setDefaults(s.defaultCategories); setLocked(s.locked || []) }).catch(e => setMsg(e.message)) }, [])
  if (!list) return <p className="text-sm text-text-muted">{msg || 'Loading…'}</p>

  const locked = (c) => lockedList.includes(c)
  const change = (next) => { setList(next); setDirty(true); setMsg('') }
  const move = (i, d) => { const n = [...list]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; change(n) }
  function add() {
    const v = draft.trim()
    if (!v) return
    if (list.some(c => c.toLowerCase() === v.toLowerCase())) return setMsg('Already on the list')
    change([...list, v]); setDraft('')
  }
  async function save() {
    setSaving(true)
    try { const r = await marketingHub.saveCategories(list); setList(r.categories); setDirty(false); setMsg('Saved'); refreshHubMeta() } catch (e) { setMsg(e.message) } finally { setSaving(false) }
  }

  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className={`${cardCls} p-4 lg:col-span-2`}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-text-primary">Budget categories</h3>
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-muted">{msg}</span>
            <button type="button" className={btnPrimary} disabled={saving || !dirty} onClick={save}>{saving ? 'Saving…' : 'Save categories'}</button>
          </div>
        </div>
        <ul className="divide-y divide-border">
          {list.map((c, i) => (
            <li key={c} className="py-1.5 flex items-center gap-2">
              <span className="flex-1 text-sm text-text-primary">{c}{locked(c) && <span className="ml-2 text-[11px] text-text-muted">ad spend posts here automatically</span>}</span>
              <button type="button" className="text-text-muted hover:text-text-primary px-1" onClick={() => move(i, -1)} aria-label={`Move ${c} up`}>↑</button>
              <button type="button" className="text-text-muted hover:text-text-primary px-1" onClick={() => move(i, 1)} aria-label={`Move ${c} down`}>↓</button>
              <button type="button" className="text-xs text-wcs-red disabled:opacity-30 px-1" disabled={locked(c)} onClick={() => change(list.filter(x => x !== c))}>Remove</button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2 mt-3">
          <input className={inputCls} placeholder="New category, e.g. Radio" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} />
          <button type="button" className={btnGhost} onClick={add}>Add</button>
        </div>
      </div>
      <div className={`${cardCls} p-4 text-xs text-text-muted space-y-2 self-start`}>
        <p>These are the categories on the Budget page, the payment form, the CSV import and the annual budget.</p>
        <p>Removing one hides it from new entries. Payments and plan lines already in it keep it and still show in reports.</p>
        <p>{lockedList.join(' and ')} stay: the ad platforms post their spend into them.</p>
        <button type="button" className="text-wcs-red font-semibold hover:underline" onClick={() => change([...new Set([...lockedList, ...defaults])])}>Reset to the starting list</button>
      </div>
    </div>
  )
}

// ---------- Brand voice ----------

function Voices() {
  const [voices, setVoices] = useState(null)
  const load = () => marketingHub.voices().then(r => setVoices(r.voices)).catch(() => setVoices([]))
  useEffect(() => { load() }, [])
  if (!voices) return <p className="text-sm text-text-muted">Loading…</p>
  return (
    <>
      <p className="text-xs text-text-muted mb-3">The Copy Generator and the email writer use these. Only Marketing Admin can change them.</p>
      <VoiceEditor voices={voices} onChanged={load} />
    </>
  )
}
