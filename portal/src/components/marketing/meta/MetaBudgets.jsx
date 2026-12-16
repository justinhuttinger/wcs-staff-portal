// Meta → Budgets: every running budget on one screen, quick to change.
//
// One row per budget (the campaign when it holds the budget, otherwise each
// ad set), with how it has done over the chosen dates beside it. Edits stay
// pending until Save, which sends them to Meta one at a time and reports any
// that failed. Works on a phone as stacked cards.
import { useEffect, useMemo, useState } from 'react'
import { marketingHub, updateAdsManagerCampaign, updateAdsManagerAdset } from '../../../lib/api'
import { btnPrimary, btnGhost, cardCls, fmtMoney, fmtNum, ErrorNote, ymd } from '../ui'
import { buildBudgetRows, stepAmount, isBigChange, parseAmount, totals, monthProjection, changeShare, isOn } from './budgetPlan'

const META_CATEGORY = 'Paid Social (Meta)'
const STEPS = [-0.2, -0.1, 0.1, 0.2]
const money2 = (n) => fmtMoney(n, 2)

function StatusDot({ row }) {
  const on = isOn(row)
  return <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${on ? 'bg-emerald-500' : 'bg-zinc-400'}`} title={on ? 'On' : 'Off'} aria-label={on ? 'On' : 'Off'} />
}

function BudgetEditor({ b, value, onChange }) {
  const [text, setText] = useState(null)
  const changed = value !== b.amount
  const big = changed && isBigChange(b.amount, value)
  const share = changeShare(b.amount, value)
  return (
    <div className="flex flex-col items-stretch md:items-end gap-1">
      <div className="flex items-center gap-1">
        {STEPS.slice(0, 2).map(p => (
          <button key={p} type="button" className="mb-step" onClick={() => onChange(stepAmount(value, p))} aria-label={`Lower ${b.row.name} by ${Math.abs(p * 100)}%`}>{p * 100}%</button>
        ))}
        <label className={`flex items-center rounded-lg border px-2 h-9 bg-surface ${changed ? 'border-amber-400 ring-2 ring-amber-200' : 'border-border'}`}>
          <span className="text-text-muted text-sm">$</span>
          <input inputMode="decimal" className="w-16 bg-transparent text-right text-sm font-semibold tabular-nums focus:outline-none"
            value={text ?? String(value)}
            onFocus={e => { setText(String(value)); e.target.select() }}
            onChange={e => setText(e.target.value)}
            onBlur={() => { const n = parseAmount(text); if (n) onChange(n); setText(null) }}
            onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { setText(null); onChange(b.amount); e.target.blur() } }}
            aria-label={`${b.kind === 'daily' ? 'Daily' : 'Lifetime'} budget for ${b.row.name}`} />
          <span className="text-[11px] text-text-muted ml-1">{b.kind === 'daily' ? '/day' : 'total'}</span>
        </label>
        {STEPS.slice(2).map(p => (
          <button key={p} type="button" className="mb-step" onClick={() => onChange(stepAmount(value, p))} aria-label={`Raise ${b.row.name} by ${p * 100}%`}>+{p * 100}%</button>
        ))}
      </div>
      {changed && (
        <p className="text-[11px] text-right">
          <span className="text-text-muted">was {money2(b.amount)} · {share > 0 ? '+' : ''}{Math.round(share * 100)}%</span>
          {big && <span className="text-amber-700 font-semibold"> · big change: Meta may restart learning</span>}
          <button type="button" className="ml-2 text-text-muted underline" onClick={() => onChange(b.amount)}>undo</button>
        </p>
      )}
    </div>
  )
}

function Perf({ m }) {
  return (
    <div className="grid grid-cols-3 gap-3 text-right text-xs md:w-[17rem] shrink-0">
      <div><p className="text-text-muted">Spend</p><p className="font-semibold text-text-primary tabular-nums">{money2(m.spend || 0)}</p></div>
      <div><p className="text-text-muted">Leads</p><p className="font-semibold text-text-primary tabular-nums">{fmtNum(m.leads || 0)}</p></div>
      <div><p className="text-text-muted">Cost / lead</p><p className="font-semibold text-text-primary tabular-nums">{m.cost_per_lead != null ? money2(m.cost_per_lead) : '—'}</p></div>
    </div>
  )
}

export default function MetaBudgets({ range, q = '', onChanged, rangeLabel }) {
  const [data, setData] = useState(null)   // { campaigns, adsets }
  const [plan, setPlan] = useState(null)   // { budget, spent } for this month
  const [error, setError] = useState('')
  const [includeOff, setIncludeOff] = useState(false)
  const [pending, setPending] = useState({})
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(null) // { ok, failed: [{name, error}] }
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true
    setError('')
    const p = { start: range.start, end: range.end, compare: '0' }
    Promise.all([marketingHub.metaRows({ ...p, level: 'campaign' }), marketingHub.metaRows({ ...p, level: 'adset' })])
      .then(([c, a]) => { if (live) setData({ campaigns: c.rows || [], adsets: a.rows || [] }) })
      .catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [range.start, range.end, reload])

  // This month's Meta line from the Budget page, for the "where will the month land" line.
  useEffect(() => {
    const now = new Date()
    marketingHub.budget({ start: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), end: ymd(now) })
      .then(r => setPlan({ budget: r.summary?.byCategory?.[META_CATEGORY]?.budget || 0, spent: r.summary?.bySource?.meta?.actual ?? r.summary?.byCategory?.[META_CATEGORY]?.actual ?? 0 }))
      .catch(() => setPlan(false))
  }, [reload])

  const groups = useMemo(() => {
    if (!data) return []
    const all = buildBudgetRows(data.campaigns, data.adsets, { includeOff })
    const term = q.trim().toLowerCase()
    if (!term) return all
    return all
      .map(g => ({ ...g, rows: g.campaign.name.toLowerCase().includes(term) ? g.rows : g.rows.filter(b => b.row.name.toLowerCase().includes(term)) }))
      .filter(g => g.rows.length)
  }, [data, includeOff, q])

  const t = totals(groups, pending)
  const proj = plan ? monthProjection({ spentToDate: plan.spent, dailyTotal: t.daily }) : null
  const projNew = plan ? monthProjection({ spentToDate: plan.spent, dailyTotal: t.dailyNew }) : null
  const changedKeys = Object.keys(pending).filter(k => groups.some(g => g.rows.some(b => b.key === k && b.amount !== pending[k])))
  const setOne = (b, v) => setPending(p => { const n = { ...p }; if (v === b.amount) delete n[b.key]; else n[b.key] = v; return n })

  async function save() {
    setSaving(true); setResult(null)
    const rows = groups.flatMap(g => g.rows).filter(b => changedKeys.includes(b.key))
    const failed = []
    let ok = 0
    for (const b of rows) {
      const write = b.level === 'campaign' ? updateAdsManagerCampaign : updateAdsManagerAdset
      try { await write(b.row.id, { [b.kind === 'daily' ? 'daily_budget' : 'lifetime_budget']: pending[b.key] }); ok++ }
      catch (e) { failed.push({ key: b.key, name: b.row.name, error: e.message }) }
    }
    setResult({ ok, failed })
    setPending(p => Object.fromEntries(Object.entries(p).filter(([k]) => failed.some(f => f.key === k))))
    await marketingHub.metaRefresh().catch(() => {})
    setReload(r => r + 1)
    onChanged?.()
    setSaving(false)
  }

  return (
    <div className="pb-20">
      {/* Where the money is going */}
      <div className={`${cardCls} p-4 mb-3 grid gap-3 grid-cols-2 md:grid-cols-4`}>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Daily total</p>
          <p className="text-2xl font-black text-text-primary tabular-nums">{data ? money2(t.daily) : '…'}</p>
          {t.dailyNew !== t.daily && <p className="text-xs font-semibold text-amber-700 tabular-nums">→ {money2(t.dailyNew)} after save</p>}
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Meta spent this month</p>
          <p className="text-2xl font-black text-text-primary tabular-nums">{plan ? money2(plan.spent) : plan === false ? '–' : '…'}</p>
          {plan?.budget > 0 && <p className="text-xs text-text-muted">of {fmtMoney(plan.budget)} planned</p>}
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Month ends near</p>
          <p className={`text-2xl font-black tabular-nums ${plan?.budget && projNew?.projected > plan.budget ? 'text-wcs-red' : 'text-text-primary'}`}>{proj ? fmtMoney(projNew.projected) : '…'}</p>
          {proj && <p className="text-xs text-text-muted">{proj.daysLeft} days left at {money2(t.dailyNew)}/day</p>}
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Vs plan</p>
          {plan?.budget > 0 && projNew ? (
            <>
              <p className={`text-2xl font-black tabular-nums ${projNew.projected > plan.budget ? 'text-wcs-red' : 'text-emerald-600'}`}>
                {fmtMoney(Math.abs(projNew.projected - plan.budget))} {projNew.projected > plan.budget ? 'over' : 'under'}
              </p>
              <p className="text-xs text-text-muted">{fmtMoney(Math.max(0, (plan.budget - plan.spent) / (proj.daysLeft || 1)))}/day for the rest of the month lands on plan</p>
            </>
          ) : <p className="text-sm text-text-muted mt-1">{plan === null ? '…' : 'No Meta budget set for this month.'}</p>}
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap mb-2 text-xs text-text-muted">
        <span>Spend, leads and cost / lead are for {rangeLabel || `${range.start} to ${range.end}`}.</span>
        <label className="flex items-center gap-1.5 text-text-primary ml-auto"><input type="checkbox" checked={includeOff} onChange={e => setIncludeOff(e.target.checked)} /> Show ones that are off</label>
      </div>

      <ErrorNote error={error} />
      {result && (
        <div className={`rounded-lg px-3 py-2 mb-3 text-sm border ${result.failed.length ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
          {result.ok > 0 && <p>{result.ok} budget{result.ok === 1 ? '' : 's'} updated in Meta.</p>}
          {result.failed.map(f => <p key={f.key}><strong>{f.name}</strong> didn't save: {f.error}. It's still marked so you can try again.</p>)}
        </div>
      )}
      {!data && !error && <p className="text-sm text-text-muted">Loading budgets…</p>}
      {data && groups.length === 0 && <p className={`${cardCls} p-4 text-sm text-text-muted`}>{q ? `Nothing matches “${q}”.` : 'No campaigns or ad sets are on with a budget.'}</p>}

      <div className="space-y-3">
        {groups.map(g => (
          <section key={g.campaign.id} className={`${cardCls} overflow-hidden`}>
            <header className="px-4 py-2.5 bg-bg/60 border-b border-border flex items-center gap-2 flex-wrap">
              <StatusDot row={g.campaign} />
              <h3 className="text-sm font-bold text-text-primary min-w-0 truncate">{g.campaign.name}</h3>
              <span className="text-[11px] text-text-muted">{g.cbo ? 'Campaign budget' : `${g.rows.length} ad set${g.rows.length === 1 ? '' : 's'}`}</span>
            </header>
            <ul>
              {g.rows.map(b => (
                <li key={b.key} className={`px-4 py-3 border-b border-border last:border-b-0 flex flex-col md:flex-row md:items-center gap-3 ${pending[b.key] != null ? 'bg-amber-50/50' : ''}`}>
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    {b.level === 'adset' && <StatusDot row={b.row} />}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-primary truncate">{b.level === 'campaign' ? 'Whole campaign' : b.row.name}</p>
                      <p className="text-[11px] text-text-muted">
                        {b.kind === 'lifetime' ? `Lifetime budget${b.row.budget_remaining != null ? ` · ${money2(b.row.budget_remaining)} left` : ''}` : 'Daily budget'}
                        {(b.row.metrics?.frequency || 0) > 3 && <span className="text-amber-700"> · frequency {b.row.metrics.frequency.toFixed(1)}</span>}
                      </p>
                    </div>
                  </div>
                  <Perf m={b.row.metrics || {}} />
                  <BudgetEditor b={b} value={pending[b.key] ?? b.amount} onChange={v => setOne(b, v)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {changedKeys.length > 0 && (
        <div className="mb-savebar">
          <div className="min-w-0">
            <p className="text-sm font-bold">{changedKeys.length} change{changedKeys.length === 1 ? '' : 's'}</p>
            <p className="text-xs opacity-80 tabular-nums">Daily total {money2(t.daily)} → {money2(t.dailyNew)}{t.lifetimeNew !== t.lifetime ? ` · lifetime ${fmtMoney(t.lifetime)} → ${fmtMoney(t.lifetimeNew)}` : ''}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" className={btnGhost} disabled={saving} onClick={() => { setPending({}); setResult(null) }}>Discard</button>
            <button type="button" className={btnPrimary} disabled={saving} onClick={save}>{saving ? 'Saving…' : `Save ${changedKeys.length}`}</button>
          </div>
        </div>
      )}
    </div>
  )
}
