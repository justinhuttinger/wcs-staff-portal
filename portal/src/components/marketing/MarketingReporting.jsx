import { useEffect, useState } from 'react'
import { marketingHub } from '../../lib/api'
import MetaAdsView from '../MetaAdsView'
import GoogleMarketingView from '../GoogleMarketingView'
import EmailMarketingReport from '../reports/EmailMarketingReport'
import { LeadsReport, WebsiteLeadsReport, WebJoinsReport } from './LeadsReports'
import { PageHeader, Stat, ErrorNote, Tabs, RangePicker, rangeFor, BarList, PaceBar, cardCls, fmtMoney, fmtNum, useHubMeta, clubName } from './ui'

const SOURCE_LABEL = { meta: 'Meta', google: 'Google', manual: 'Other spend', csv: 'Other spend' }

const TABS = [
  { key: 'spend', label: 'Spend & results' },
  { key: 'leads', label: 'Leads' },
  { key: 'website', label: 'Website leads' },
  { key: 'webjoins', label: 'Web joins' },
  { key: 'email', label: 'Email' },
  { key: 'meta', label: 'Meta ads' },
  { key: 'google', label: 'Google Business & Analytics' },
]

export default function MarketingReporting({ initialTab }) {
  const [tab, setTab] = useState(() => (TABS.some(t => t.key === initialTab) ? initialTab : 'spend'))
  return (
    <div>
      <PageHeader title="Reporting" sub="Where the money went and what it bought">
        <Tabs value={tab} onChange={setTab} tabs={TABS} />
      </PageHeader>
      {tab === 'spend' && <SpendReport />}
      {tab === 'leads' && <LeadsReport />}
      {tab === 'website' && <WebsiteLeadsReport />}
      {tab === 'webjoins' && <WebJoinsReport />}
      {tab === 'email' && <EmailReport />}
      {/* The existing reports render their own headers; Back just returns here. */}
      {tab === 'meta' && <div className="marketing-embed"><MetaAdsView onBack={() => setTab('spend')} /></div>}
      {tab === 'google' && <div className="marketing-embed"><GoogleMarketingView onBack={() => setTab('spend')} /></div>}
    </div>
  )
}

function SpendReport() {
  const meta = useHubMeta()
  const [range, setRange] = useState(() => ({ key: 'mtd', ...rangeFor('mtd') }))
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    setData(null); setError('')
    marketingHub.reporting({ start: range.start, end: range.end }).then(setData).catch(e => setError(e.message))
  }, [range.start, range.end])

  const s = data?.summary
  const ads = data ? data.campaigns : []
  const results = ads.reduce((t, c) => t + c.results, 0)
  const adSpend = ads.reduce((t, c) => t + c.spend, 0)
  const sources = s ? Object.entries(s.bySource).reduce((m, [k, v]) => { const l = SOURCE_LABEL[k] || k; m[l] = (m[l] || 0) + v.actual; return m }, {}) : {}

  return (
    <div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <RangePicker value={range} onChange={setRange} />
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

// GoHighLevel's own campaigns and workflows (synced email stats). Sends made
// from the portal are reported on the Email page.
function EmailReport() {
  const meta = useHubMeta()
  const [range, setRange] = useState(() => ({ key: 'mtd', ...rangeFor('mtd') }))
  const [club, setClub] = useState('all')
  return (
    <div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <RangePicker value={range} onChange={setRange} />
        <select className="px-2 py-1.5 rounded-lg border border-border bg-bg text-xs text-text-primary" value={club} onChange={e => setClub(e.target.value)} aria-label="Club">
          <option value="all">All clubs</option>
          {(meta?.clubs || []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <span className="text-xs text-text-muted">GoHighLevel campaigns and automations. Emails sent from the portal are on the Email page.</span>
      </div>
      <div className="marketing-embed"><EmailMarketingReport startDate={range.start} endDate={range.end} locationSlug={club} /></div>
    </div>
  )
}
