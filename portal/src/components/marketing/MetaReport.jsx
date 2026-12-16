// Reporting → Meta ads. The read-only, all-in-one view of Facebook and
// Instagram for a date range and set of clubs: headline numbers against the
// period before, a daily trend, spend and leads by club and by objective,
// every campaign, the best and worst ads, and audience breakdowns.
// Clubs come from campaign names (lib/marketingHub attributeClub); campaigns
// that name no club count as Corporate.
import { useEffect, useMemo, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { exportCSV } from '../../lib/export'
import { ErrorNote, Tabs, inputCls, btnGhost, cardCls, fmtMoney, fmtNum, useHubMeta, clubName } from './ui'
import { Delta, DonutChart } from './charts'
import { PALETTE, OTHER_COLOR } from '../analytics/chartPalette'
import { COLUMNS, KpiRow, TrendCard, Breakdowns, sumRows, chgOf, StatusDot, OBJECTIVE } from './MetaAdsManager'

const pct = (n) => (n == null || !Number.isFinite(n) ? '—' : `${(n * 100).toFixed(2)}%`)
const CHANGE_KEYS = ['spend', 'impressions', 'reach', 'link_clicks', 'leads', 'cost_per_lead', 'cpm', 'link_ctr', 'cost_per_link_click', 'frequency']

function useRows(level, start, end) {
  const [state, setState] = useState({ data: null, error: '' })
  useEffect(() => {
    let live = true
    setState(s => ({ data: s.data, error: '', loading: true }))
    marketingHub.metaRows({ level, start, end, compare: '1' })
      .then(d => { if (live) setState({ data: d, error: '' }) })
      .catch(e => { if (live) setState({ data: null, error: e.message }) })
    return () => { live = false }
  }, [level, start, end])
  return state
}

export default function MetaReport({ start, end, clubs }) {
  const meta = useHubMeta()
  const camp = useRows('campaign', start, end)
  const ads = useRows('ad', start, end)
  const [objective, setObjective] = useState('all')
  const [scope, setScope] = useState('spent')

  const objectives = useMemo(() => [...new Set((camp.data?.rows || []).map(r => r.objective).filter(Boolean))], [camp.data])
  const keep = (r) => (!clubs || clubs.includes(r.club))
    && (objective === 'all' || r.objective === objective || r.campaign_objective === objective)
    && (scope === 'all' || r.metrics.spend > 0 || (r.prev?.spend || 0) > 0)
  const campaigns = useMemo(() => (camp.data?.rows || []).filter(keep), [camp.data, clubs, objective, scope]) // eslint-disable-line react-hooks/exhaustive-deps
  // Ads carry their campaign's objective only through the campaign list.
  const campObjective = useMemo(() => Object.fromEntries((camp.data?.rows || []).map(r => [r.id, r.objective])), [camp.data])
  const adRows = useMemo(() => (ads.data?.rows || [])
    .map(r => ({ ...r, campaign_objective: campObjective[r.campaign_id] }))
    .filter(r => keep(r) && r.metrics.spend > 0), [ads.data, campObjective, clubs, objective]) // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = !!clubs || objective !== 'all'
  const totals = useMemo(() => sumRows(campaigns), [campaigns])
  const prevTotals = useMemo(() => sumRows(campaigns.map(r => ({ metrics: r.prev || {} }))), [campaigns])
  const change = Object.fromEntries(CHANGE_KEYS.map(k => [k, chgOf(totals[k], prevTotals[k])]))

  if (camp.error) return (
    <div>
      <ErrorNote error={camp.error} />
      {/not connected|META_/i.test(camp.error) && <p className="text-xs text-text-muted">Set META_ACCESS_TOKEN and META_AD_ACCOUNT_ID on the API service to use this report.</p>}
    </div>
  )
  if (!camp.data) return <p className="text-sm text-text-muted">Loading Meta…</p>

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={objective} onChange={e => setObjective(e.target.value)} aria-label="Objective">
          <option value="all">Every objective</option>
          {objectives.map(o => <option key={o} value={o} className="capitalize">{OBJECTIVE(o)}</option>)}
        </select>
        <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={scope} onChange={e => setScope(e.target.value)} aria-label="Campaigns">
          <option value="spent">Campaigns that spent</option>
          <option value="all">Every campaign</option>
        </select>
        {camp.loading && <span className="text-xs text-text-muted">Updating…</span>}
        <button type="button" className={`${btnGhost} ml-auto`} onClick={() => exportCampaigns(campaigns, meta, start, end)} disabled={!campaigns.length}>Export CSV</button>
      </div>

      <KpiRow totals={totals} change={change} />
      {filtered && <p className="text-[11px] text-text-muted -mt-2">Totals add the campaigns shown. Reach and frequency add across campaigns, so one person reached by two campaigns counts twice.</p>}

      <TrendCard start={start} end={end} compare reload={0} />
      {filtered && <p className="text-[11px] text-text-muted -mt-3">The daily chart is the whole ad account.</p>}

      <div className="grid lg:grid-cols-2 gap-4">
        <GroupCard title="By club" rows={campaigns} keyOf={r => r.club || 'all'} labelOf={k => (k === 'all' ? 'Corporate / no club' : clubName(meta, k))} order={['all', ...(meta?.clubs || []).map(c => c.slug)]} />
        <GroupCard title="By objective" rows={campaigns} keyOf={r => r.objective || 'unknown'} labelOf={k => (k === 'unknown' ? 'Unknown' : OBJECTIVE(k))} capitalize />
      </div>

      <CampaignTable rows={campaigns} meta={meta} />
      <TopAds rows={adRows} meta={meta} error={ads.error} loading={!ads.data && !ads.error} />

      <div className={`${cardCls} p-4`}>
        <h3 className="text-sm font-bold text-text-primary mb-1">Who saw the ads</h3>
        <p className="text-[11px] text-text-muted mb-3">The whole ad account, split by audience, placement, device, region or hour.</p>
        <Breakdowns start={start} end={end} reload={0} />
      </div>
    </div>
  )
}

// Spend share as a donut, plus the numbers that matter per group.
function GroupCard({ title, rows, keyOf, labelOf, order, capitalize }) {
  const groups = (() => {
    const m = new Map()
    for (const r of rows) { const k = keyOf(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r) }
    const keys = order ? [...order.filter(k => m.has(k)), ...[...m.keys()].filter(k => !order.includes(k))] : [...m.keys()].sort()
    return keys.map(k => ({ key: k, label: labelOf(k), t: sumRows(m.get(k)), n: m.get(k).length }))
  })()
  // Colour by the group's place in the stable order; past eight, grey.
  const parts = groups.map((g, i) => ({ key: g.key, label: g.label, value: g.t.spend, color: i < PALETTE.length ? PALETTE[i] : OTHER_COLOR }))
  return (
    <div className={`${cardCls} p-4`}>
      <h3 className="text-sm font-bold text-text-primary mb-3">{title}</h3>
      {!groups.length ? <p className="text-xs text-text-muted">Nothing in this range.</p> : (
        <>
          <DonutChart parts={parts} format={(n) => fmtMoney(n)} centerLabel="Spend" size={140} />
          <table className="w-full text-xs mt-4">
            <thead><tr className="text-[10px] uppercase tracking-wider text-text-muted">
              <th className="text-left py-1.5">{title.replace('By ', '')}</th><th className="text-right">Spend</th><th className="text-right">Leads</th><th className="text-right">Cost / lead</th><th className="text-right">Link CTR</th><th className="text-right">CPM</th>
            </tr></thead>
            <tbody className="divide-y divide-border/70">
              {groups.map(g => (
                <tr key={g.key}>
                  <td className={`py-1.5 text-text-primary ${capitalize ? 'capitalize' : ''}`}>{g.label} <span className="text-text-muted">· {g.n}</span></td>
                  <td className="text-right tabular-nums font-semibold">{fmtMoney(g.t.spend)}</td>
                  <td className="text-right tabular-nums">{fmtNum(g.t.leads)}</td>
                  <td className="text-right tabular-nums">{COLUMNS.cost_per_lead.fmt(g.t.cost_per_lead)}</td>
                  <td className="text-right tabular-nums">{pct(g.t.link_ctr)}</td>
                  <td className="text-right tabular-nums">{COLUMNS.cpm.fmt(g.t.cpm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

const CAMP_COLS = ['spend', 'leads', 'cost_per_lead', 'link_clicks', 'link_ctr', 'cost_per_link_click', 'cpm', 'frequency', 'reach']

function CampaignTable({ rows, meta }) {
  const [sort, setSort] = useState({ key: 'spend', dir: -1 })
  const sorted = useMemo(() => {
    const v = (r) => (sort.key === 'name' ? r.name.toLowerCase() : r.metrics[sort.key] ?? -Infinity)
    return [...rows].sort((a, b) => (v(a) < v(b) ? -1 : v(a) > v(b) ? 1 : 0) * sort.dir)
  }, [rows, sort])
  const by = (key) => setSort(s => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === 'name' ? 1 : -1 }))
  const th = (key, label, left) => (
    <th className={`py-2 ${left ? 'text-left px-4' : 'text-right px-2'} cursor-pointer select-none hover:text-text-primary whitespace-nowrap`} onClick={() => by(key)}
      aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>{label}{sort.key === key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>
  )
  return (
    <div className={`${cardCls} overflow-hidden`}>
      <div className="px-4 pt-4 pb-2 flex items-baseline gap-2"><h3 className="text-sm font-bold text-text-primary">Campaigns</h3><span className="text-xs text-text-muted">{rows.length}</span></div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted bg-bg/60">
            {th('name', 'Campaign', true)}{CAMP_COLS.map(c => th(c, COLUMNS[c].label))}
          </tr></thead>
          <tbody className="divide-y divide-border/70">
            {sorted.length === 0 && <tr><td colSpan={CAMP_COLS.length + 1} className="py-8 text-center text-xs text-text-muted">No campaigns match.</td></tr>}
            {sorted.map(r => (
              <tr key={r.id}>
                <td className="py-2 px-4 min-w-[240px] max-w-[360px]">
                  <span className="block font-semibold text-text-primary truncate" title={r.name}>{r.name}</span>
                  <span className="text-[11px] text-text-muted flex gap-1.5 flex-wrap"><StatusDot s={r.effective_status} /><span className="capitalize">· {OBJECTIVE(r.objective)}</span><span>· {clubName(meta, r.club)}</span></span>
                </td>
                {CAMP_COLS.map(c => (
                  <td key={c} className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                    <span className={c === 'spend' || c === 'leads' ? 'font-semibold text-text-primary' : 'text-text-primary'}>{COLUMNS[c].fmt(r.metrics[c])}</span>
                    {r.prev && <Delta className="block" value={chgOf(r.metrics[c], r.prev[c])} goodWhenUp={COLUMNS[c].good !== 'down'} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const AD_SORTS = {
  leads: { label: 'Most leads', val: r => r.metrics.leads || 0, dir: -1 },
  cpl: { label: 'Cheapest leads', val: r => (r.metrics.leads ? r.metrics.cost_per_lead : Infinity), dir: 1 },
  ctr: { label: 'Highest link CTR', val: r => r.metrics.link_ctr || 0, dir: -1 },
  hook: { label: 'Best video hook', val: r => r.metrics.hook_rate || 0, dir: -1 },
  spend: { label: 'Most spend', val: r => r.metrics.spend || 0, dir: -1 },
  worst: { label: 'Spent, no leads', val: r => (r.metrics.leads ? -1 : r.metrics.spend), dir: -1 },
}

// The creative view: every ad that spent, as cards, ranked the way you pick.
function TopAds({ rows, meta, error, loading }) {
  const [by, setBy] = useState('leads')
  const [all, setAll] = useState(false)
  const list = useMemo(() => {
    const s = AD_SORTS[by]
    let r = [...rows]
    if (by === 'worst') r = r.filter(x => !x.metrics.leads)
    if (by === 'cpl') r = r.filter(x => x.metrics.leads)
    return r.sort((a, b) => (s.val(a) - s.val(b)) * s.dir)
  }, [rows, by])
  const shown = all ? list : list.slice(0, 12)
  return (
    <div className={`${cardCls} p-4`}>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <h3 className="text-sm font-bold text-text-primary">Ads</h3>
        <span className="text-xs text-text-muted">{rows.length} that spent</span>
        <div className="ml-auto"><Tabs value={by} onChange={setBy} tabs={Object.entries(AD_SORTS).map(([k, v]) => ({ key: k, label: v.label }))} /></div>
      </div>
      <ErrorNote error={error} />
      {loading && <p className="text-xs text-text-muted">Loading ads…</p>}
      {!loading && !error && list.length === 0 && <p className="text-xs text-text-muted">No ads match.</p>}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {shown.map((r, i) => (
          <div key={r.id} className="rounded-lg border border-border overflow-hidden flex flex-col">
            <div className="relative bg-bg aspect-[4/3]">
              {r.creative?.thumbnail_url
                ? <img src={r.creative.thumbnail_url} alt="" className="w-full h-full object-cover" loading="lazy" />
                : <div className="w-full h-full flex items-center justify-center text-xs text-text-muted">No preview</div>}
              <span className="absolute top-1.5 left-1.5 text-[10px] font-bold bg-surface/90 rounded px-1.5 py-0.5 text-text-primary">#{i + 1}</span>
            </div>
            <div className="p-2.5 text-xs flex-1 flex flex-col">
              <p className="font-semibold text-text-primary truncate" title={r.name}>{r.name}</p>
              <p className="text-[11px] text-text-muted truncate" title={r.campaign_name}>{clubName(meta, r.club)} · {r.campaign_name || ''}</p>
              {r.creative?.body && <p className="text-[11px] text-text-muted line-clamp-2 mt-1">{r.creative.body}</p>}
              <dl className="grid grid-cols-3 gap-x-2 gap-y-1 mt-2 pt-2 border-t border-border">
                <Fig k="Spend" v={fmtMoney(r.metrics.spend)} />
                <Fig k="Leads" v={fmtNum(r.metrics.leads)} />
                <Fig k="Cost / lead" v={COLUMNS.cost_per_lead.fmt(r.metrics.cost_per_lead)} />
                <Fig k="Link CTR" v={pct(r.metrics.link_ctr)} />
                <Fig k="CPM" v={COLUMNS.cpm.fmt(r.metrics.cpm)} />
                <Fig k="Hook" v={r.metrics.video_plays ? pct(r.metrics.hook_rate) : '—'} />
              </dl>
            </div>
          </div>
        ))}
      </div>
      {list.length > 12 && <button type="button" className={`${btnGhost} mt-3`} onClick={() => setAll(a => !a)}>{all ? 'Show top 12' : `Show all ${list.length}`}</button>}
    </div>
  )
}
function Fig({ k, v }) {
  return <div><dt className="text-[10px] text-text-muted">{k}</dt><dd className="font-semibold tabular-nums text-text-primary">{v}</dd></div>
}

function exportCampaigns(rows, meta, start, end) {
  exportCSV([
    ['Campaign', 'Status', 'Objective', 'Club', ...CAMP_COLS.map(c => COLUMNS[c].label)],
    ...rows.map(r => [r.name, r.effective_status, OBJECTIVE(r.objective), clubName(meta, r.club), ...CAMP_COLS.map(c => r.metrics[c] ?? '')]),
  ], `meta-campaigns-${start}_to_${end}`)
}
