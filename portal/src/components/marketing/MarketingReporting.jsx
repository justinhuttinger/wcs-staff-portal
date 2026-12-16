// Reporting for the Marketing instance, laid out like Operations reporting:
// its own sidebar listing every report, and one header with the club and date
// filters the ops reports use. The section lives in the hash (#m/reporting/<key>).
import { useEffect, useMemo, useState } from 'react'
import { marketingHub } from '../../lib/api'
import GoogleMarketingView from '../GoogleMarketingView'
import LocationMultiSelect from '../LocationMultiSelect'
import DateRangePicker from '../reports/DateRangePicker'
import { LeadsReport, WebsiteLeadsReport, WebJoinsReport, VipReport } from './LeadsReports'
import { EmailCampaignsReport } from './EmailMarketing'
import MetaReport from './MetaReport'
import ClarityReport from './ClarityReport'
import SocialReport from './social/SocialReport'
import { Overview as BudgetOverview } from './BudgetView'
import { Stat, ErrorNote, BarList, PaceBar, cardCls, fmtMoney, fmtNum, useHubMeta, clubName, ymd } from './ui'

const SOURCE_LABEL = { meta: 'Meta', google: 'Google', manual: 'Other spend', csv: 'Other spend' }

// filters: which header controls a report uses. Meta and Google bring their own.
export const REPORT_GROUPS = [
  { title: 'Leads', reports: [
    { key: 'leads', label: 'Leads by channel', filters: true },
    { key: 'website', label: 'Website leads', filters: true },
    { key: 'vip', label: 'VIP passes', filters: true },
    { key: 'webjoins', label: 'Web joins', filters: true },
    { key: 'clarity', label: 'Website behavior (Clarity)', filters: 'dates' },
  ] },
  { title: 'Spend', reports: [
    { key: 'spend', label: 'Spend & results', filters: true },
    { key: 'budget', label: 'Budget vs actual', filters: true },
  ] },
  { title: 'Email', reports: [
    { key: 'email', label: 'Email campaigns', filters: true },
  ] },
  { title: 'Channels', reports: [
    { key: 'social', label: 'Facebook & Instagram', filters: true },
    { key: 'meta', label: 'Meta ads', filters: true },
    { key: 'google', label: 'Google Business & Analytics', filters: false },
  ] },
]
const ALL = REPORT_GROUPS.flatMap(g => g.reports)
export const REPORT_KEYS = ALL.map(r => 'reporting/' + r.key)

const QUICK_RANGES = [
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'last_30', label: 'Last 30 Days' },
  { key: 'last_90', label: 'Last 90 Days' },
  { key: 'ytd', label: 'YTD' },
]
function quickRange(key) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), today = ymd(now)
  switch (key) {
    case 'last_month': return { start: ymd(new Date(y, m - 1, 1)), end: ymd(new Date(y, m, 0)) }
    case 'last_30': return { start: ymd(new Date(now.getTime() - 30 * 86400000)), end: today }
    case 'last_90': return { start: ymd(new Date(now.getTime() - 90 * 86400000)), end: today }
    case 'ytd': return { start: `${y}-01-01`, end: today }
    default: return { start: ymd(new Date(y, m, 1)), end: today }
  }
}

// The filters stay put while you move between reports (and across reloads).
function useFilters() {
  const [f, setF] = useState(() => {
    try { const v = JSON.parse(sessionStorage.getItem('wcs-mkt-report-filters') || 'null'); if (v?.start) return v } catch { /* none saved */ }
    return { quick: 'this_month', ...quickRange('this_month'), loc: 'all' }
  })
  useEffect(() => { try { sessionStorage.setItem('wcs-mkt-report-filters', JSON.stringify(f)) } catch { /* private mode */ } }, [f])
  return [f, setF]
}

export default function MarketingReporting({ report, go, mobile = false }) {
  const meta = useHubMeta()
  const active = ALL.find(r => r.key === report) || ALL[0]
  const [f, setF] = useFilters()
  const options = (meta?.clubs || []).map(c => ({ slug: c.slug, label: c.name }))
  // null = all clubs
  const clubs = f.loc === 'all' ? null : f.loc.split(',').filter(Boolean)
  const props = { start: f.start, end: f.end, clubs: clubs || [] }

  const header = mobile ? (
    // Phones: the ops report header. Club picker, range chips, two date
    // boxes. No title; the screen's own header already says it.
    active.filters ? (
      <div className="rpt-head bg-surface rounded-2xl border border-border p-3 space-y-2 mb-3">
        {active.filters !== 'dates' && (
          <LocationMultiSelect value={f.loc} onChange={(loc) => setF(p => ({ ...p, loc }))} options={options} />
        )}
        <div className="overflow-x-auto scrollbar-hide">
          <div className="flex gap-2 min-w-max">
            {QUICK_RANGES.map(r => (
              <button key={r.key} type="button" onClick={() => setF(p => ({ ...p, quick: r.key, ...quickRange(r.key) }))}
                className={`rpt-chip px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${f.quick === r.key ? 'is-active bg-wcs-red text-white' : 'bg-surface border border-border text-text-secondary'}`}>
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <input type="date" aria-label="From" value={f.start} max={f.end}
            onChange={e => e.target.value && setF(p => ({ ...p, quick: null, start: e.target.value }))}
            className="flex-1 min-w-0 bg-bg border border-border rounded-xl px-3 py-2 text-xs text-text-primary" />
          <input type="date" aria-label="To" value={f.end} min={f.start}
            onChange={e => e.target.value && setF(p => ({ ...p, quick: null, end: e.target.value }))}
            className="flex-1 min-w-0 bg-bg border border-border rounded-xl px-3 py-2 text-xs text-text-primary" />
        </div>
      </div>
    ) : null
  ) : (
    <>
      {/* Small screens: the report list as a menu. */}
      <select className="md:hidden mb-3 w-full px-3 py-2 rounded-lg border border-border bg-surface text-sm" value={active.key} onChange={e => go('reporting/' + e.target.value)} aria-label="Report">
        {REPORT_GROUPS.map(g => <optgroup key={g.title} label={g.title}>{g.reports.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}</optgroup>)}
      </select>
      <div className="rpt-head relative z-20 bg-surface/95 backdrop-blur-sm rounded-xl border border-border p-5 mb-6">
        <div className={`flex items-center gap-3 ${active.filters ? 'mb-4' : ''}`}>
          <h2 className="text-xl font-bold text-text-primary">{active.label}</h2>
          {active.filters && active.filters !== 'dates' && (
            <div className="ml-auto flex-shrink-0">
              <LocationMultiSelect value={f.loc} onChange={(loc) => setF(p => ({ ...p, loc }))} options={options} />
            </div>
          )}
        </div>
        {active.filters && (
          <div className="rpt-dates flex items-center gap-3 flex-wrap">
            <DateRangePicker start={f.start} end={f.end} quickRanges={QUICK_RANGES} activeQuick={f.quick}
              onQuick={(k) => setF(p => ({ ...p, quick: k, ...quickRange(k) }))}
              onRange={(a, b) => setF(p => ({ ...p, quick: null, start: a, end: b }))} />
          </div>
        )}
      </div>
    </>
  )

  return (
    <div className={mobile ? '' : 'rpt flex gap-6'}>
      {!mobile && (
      <aside className="rpt-side w-56 flex-shrink-0 hidden md:block">
        <div className="bg-surface rounded-xl border border-border p-2 sticky top-16 max-h-[calc(100vh_-_5rem)] overflow-y-auto">
          {REPORT_GROUPS.map(g => (
            <div key={g.title} className="mt-3 first:mt-0">
              <p className="rpt-group px-3 pt-1 pb-1.5 text-sm font-bold text-text-primary">{g.title}</p>
              <ul className="space-y-0.5">
                {g.reports.map(r => (
                  <li key={r.key}>
                    <button type="button" onClick={() => go('reporting/' + r.key)} aria-current={active.key === r.key ? 'page' : undefined}
                      className={`rpt-link w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${active.key === r.key ? 'is-active bg-wcs-red/10 text-wcs-red' : 'text-text-primary hover:bg-bg'}`}>
                      <span className="truncate text-left">{r.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </aside>
      )}

      <div className="flex-1 min-w-0">
        {header}

        {active.key === 'leads' && <LeadsReport {...props} />}
        {active.key === 'website' && <WebsiteLeadsReport {...props} />}
        {active.key === 'vip' && <VipReport {...props} />}
        {active.key === 'webjoins' && <WebJoinsReport {...props} />}
        {active.key === 'spend' && <SpendReport {...props} />}
        {active.key === 'budget' && <BudgetReport {...props} />}
        {active.key === 'email' && <EmailCampaignsReport start={f.start} end={f.end} clubs={clubs} />}
        {active.key === 'clarity' && <ClarityReport start={f.start} end={f.end} />}
        {active.key === 'social' && <SocialReport start={f.start} end={f.end} clubs={clubs || []} />}
        {active.key === 'meta' && <MetaReport start={f.start} end={f.end} clubs={clubs} />}
        {active.key === 'google' && <div className="marketing-embed"><GoogleMarketingView onBack={() => go('reporting/spend')} /></div>}
      </div>
    </div>
  )
}

// Plan vs spend over any date range, by category or by club.
function BudgetReport({ start, end, clubs }) {
  const meta = useHubMeta()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    setData(null); setError('')
    marketingHub.budget({ start, end }).then(setData).catch(e => setError(e.message))
  }, [start, end])
  // Narrow to the picked clubs (Corporate stays in only for "all clubs").
  const scoped = useMemo(() => {
    if (!data || !clubs.length) return data
    const keep = new Set(clubs)
    const byClub = Object.fromEntries(Object.entries(data.summary.byClub).filter(([k]) => keep.has(k)))
    const total = Object.values(byClub).reduce((t, v) => ({ budget: t.budget + v.budget, actual: t.actual + v.actual }), { budget: 0, actual: 0 })
    return { ...data, summary: { ...data.summary, byClub, total }, scopedTo: clubs }
  }, [data, clubs.join(',')])
  const s = scoped?.summary
  const variance = s ? s.total.budget - s.total.actual : 0
  return (
    <div>
      <ErrorNote error={error} />
      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {s && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <Stat label="Budget" value={fmtMoney(s.total.budget)} />
            <Stat label="Spent" value={fmtMoney(s.total.actual)} sub={s.total.budget ? `${Math.round(s.total.actual / s.total.budget * 100)}% of budget` : 'No budget set for these dates'} />
            <Stat label={variance >= 0 ? 'Under budget' : 'Over budget'} value={fmtMoney(Math.abs(variance))} tone={variance < 0 ? 'bad' : 'good'} />
            <Stat label="Months covered" value={fmtNum(data.months.length)} sub={data.months.length ? `${data.months[0]} to ${data.months[data.months.length - 1]}` : null} />
          </div>
          {s.total.budget > 0 && <div className={`${cardCls} px-4 py-3 mb-4`}><PaceBar actual={s.total.actual} budget={s.total.budget} /></div>}
          {clubs.length > 0 && <p className="text-xs text-text-muted mb-2">Totals above are for {clubs.map(c => clubName(meta, c)).join(', ')}. The table below still lists every club and category.</p>}
          <BudgetOverview data={data} meta={meta} />
        </>
      )}
    </div>
  )
}

function SpendReport({ start, end, clubs }) {
  const meta = useHubMeta()
  const range = { start, end }
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    setData(null); setError('')
    marketingHub.reporting({ start: range.start, end: range.end }).then(setData).catch(e => setError(e.message))
  }, [range.start, range.end])

  const s = data?.summary
  const ads = data ? data.campaigns.filter(c => !clubs.length || clubs.includes(c.location_slug)) : []
  const results = ads.reduce((t, c) => t + c.results, 0)
  const adSpend = ads.reduce((t, c) => t + c.spend, 0)
  const sources = s ? Object.entries(s.bySource).reduce((m, [k, v]) => { const l = SOURCE_LABEL[k] || k; m[l] = (m[l] || 0) + v.actual; return m }, {}) : {}

  return (
    <div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        {clubs.length > 0 && <span className="text-xs text-text-muted">Campaign table limited to {clubs.map(c => clubName(meta, c)).join(', ')}.</span>}
        {data && <span className="text-xs text-text-muted">{data.connections.meta ? 'Meta connected' : 'Meta not connected'} · {data.connections.google ? 'Google connected' : 'Google not connected'}</span>}
      </div>
      <ErrorNote error={error} />
      {data?.warnings?.map((w, i) => <p key={i} className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-2">{w}</p>)}
      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {s && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
            <Stat label="Total spend" value={fmtMoney(s.total.actual)} sub={s.total.budget ? `of ${fmtMoney(s.total.budget)} planned` : 'No plan for this range'} />
            <Stat label="Ad spend" value={fmtMoney(adSpend)} />
            <Stat label="Leads + conversions" value={fmtNum(results)} sub="Meta leads + Google conversions" />
            <Stat label="Cost per result" value={fmtMoney(results ? adSpend / results : null, 2)} />
            <Stat label="Other spend" value={fmtMoney(s.total.actual - adSpend)} sub="Logged payments" />
          </div>
          {s.total.budget > 0 && <div className={`${cardCls} px-4 py-3 mb-4`}><PaceBar actual={s.total.actual} budget={s.total.budget} /></div>}

          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <div className={`${cardCls} p-4`}>
              <h3 className="text-sm font-bold text-text-primary mb-3">By channel</h3>
              <BarList rows={Object.entries(sources).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)} />
            </div>
            <div className={`${cardCls} p-4`}>
              <h3 className="text-sm font-bold text-text-primary mb-3">By club</h3>
              <BarList rows={Object.entries(s.byClub).map(([slug, v]) => ({ label: clubName(meta, slug), value: v.actual })).sort((a, b) => b.value - a.value)} />
            </div>
            <div className={`${cardCls} p-4`}>
              <h3 className="text-sm font-bold text-text-primary mb-3">By category</h3>
              <BarList rows={Object.entries(s.byCategory).map(([label, v]) => ({ label, value: v.actual })).sort((a, b) => b.value - a.value)} />
            </div>
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <div className={`${cardCls} p-4 lg:col-span-2 overflow-x-auto`}>
              <h3 className="text-sm font-bold text-text-primary mb-3">Campaigns</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-[0.6px] text-text-muted text-left">
                    <th className="py-1.5 pr-2">Campaign</th><th className="py-1.5 px-2">Club</th>
                    <th className="py-1.5 px-2 text-right">Spend</th><th className="py-1.5 px-2 text-right">Clicks</th>
                    <th className="py-1.5 px-2 text-right">Results</th><th className="py-1.5 pl-2 text-right">Cost/result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ads.map(c => (
                    <tr key={c.source + c.campaign}>
                      <td className="py-1.5 pr-2"><span className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 ${c.source === 'meta' ? 'bg-blue-500' : 'bg-amber-500'}`} />{c.campaign}</td>
                      <td className="py-1.5 px-2 text-text-muted whitespace-nowrap">{clubName(meta, c.location_slug)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums font-semibold">{fmtMoney(c.spend, 2)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{fmtNum(c.clicks)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{fmtNum(c.results)}</td>
                      <td className="py-1.5 pl-2 text-right tabular-nums">{fmtMoney(c.results ? c.spend / c.results : null, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!ads.length && <p className="text-xs text-text-muted py-3">No ad spend in this range.</p>}
            </div>
            <div className={`${cardCls} p-4`}>
              <h3 className="text-sm font-bold text-text-primary mb-3">Top payees</h3>
              <BarList rows={data.topPayees.map(p => ({ label: p.payee, value: p.amount }))} />
            </div>
          </div>
        </>
      )}
    </div>
  )
}

