// Meta Ads Manager for the Marketing instance: the performance side.
// Campaign → ad set → ad drill-down with column presets, comparisons, inline
// on/off and budget edits, a daily trend, audience breakdowns and a detail
// panel with the creative. Creating, editing, duplicating and deleting open
// the builder's own dialogs through MetaEditors.jsx.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { marketingHub, updateAdsManagerCampaign, updateAdsManagerAdset, updateAdsManagerAd } from '../../lib/api'
import { ErrorNote, rangeFor, AD_QUICK_RANGES, Tabs, Modal, inputCls, btnPrimary, btnGhost, cardCls, fmtMoney, fmtNum, useHubMeta, clubName } from './ui'
import { Delta, Legend, TrendChart, SERIES_COLORS } from './charts'
import { OTHER_COLOR } from '../analytics/chartPalette'
import DateRangePicker from '../reports/DateRangePicker'
import MetaEditorHost from './MetaEditors'
import MetaBuilder from './meta/MetaBuilder'
import InstantFormsLibrary from './meta/InstantForms'
import MetaBudgets from './meta/MetaBudgets'

// ---------- Columns ----------

const money2 = (n) => fmtMoney(n, 2)
const pct2 = (n) => (n == null || !Number.isFinite(n) ? '—' : `${(n * 100).toFixed(2)}%`)
const pct0 = (n) => (n == null || !Number.isFinite(n) ? '—' : `${Math.round(n * 100)}%`)
const dec2 = (n) => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(2))
const roas = (n) => (n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(2)}×`)

// good: 'up' when more is better, 'down' when less is better, null when neither.
export const COLUMNS = {
  spend: { label: 'Spend', fmt: money2, good: null },
  impressions: { label: 'Impressions', fmt: fmtNum, good: 'up' },
  reach: { label: 'Reach', fmt: fmtNum, good: 'up', note: 'People reached. Does not add across rows.' },
  frequency: { label: 'Frequency', fmt: dec2, good: null },
  cpm: { label: 'CPM', fmt: money2, good: 'down' },
  clicks: { label: 'Clicks (all)', fmt: fmtNum, good: 'up' },
  ctr: { label: 'CTR (all)', fmt: pct2, good: 'up' },
  cpc: { label: 'CPC (all)', fmt: money2, good: 'down' },
  link_clicks: { label: 'Link clicks', fmt: fmtNum, good: 'up' },
  link_ctr: { label: 'Link CTR', fmt: pct2, good: 'up' },
  cost_per_link_click: { label: 'Cost / link click', fmt: money2, good: 'down' },
  landing_page_views: { label: 'Landing page views', fmt: fmtNum, good: 'up' },
  cost_per_lpv: { label: 'Cost / LPV', fmt: money2, good: 'down' },
  leads: { label: 'Leads', fmt: fmtNum, good: 'up' },
  cost_per_lead: { label: 'Cost / lead', fmt: money2, good: 'down' },
  lead_rate: { label: 'Lead rate', fmt: pct2, good: 'up', note: 'Leads per link click' },
  purchases: { label: 'Purchases', fmt: fmtNum, good: 'up' },
  cost_per_purchase: { label: 'Cost / purchase', fmt: money2, good: 'down' },
  registrations: { label: 'Registrations', fmt: fmtNum, good: 'up' },
  checkouts: { label: 'Checkouts started', fmt: fmtNum, good: 'up' },
  roas: { label: 'ROAS', fmt: roas, good: 'up' },
  video_plays: { label: '3-sec plays', fmt: fmtNum, good: 'up' },
  hook_rate: { label: 'Hook rate', fmt: pct2, good: 'up', note: '3-second plays per impression' },
  thruplays: { label: 'ThruPlays', fmt: fmtNum, good: 'up' },
  hold_rate: { label: 'Hold rate', fmt: pct2, good: 'up', note: 'ThruPlays per 3-second play' },
  cost_per_thruplay: { label: 'Cost / ThruPlay', fmt: money2, good: 'down' },
  engagement: { label: 'Post engagement', fmt: fmtNum, good: 'up' },
}
const PRESETS = {
  performance: { label: 'Performance', cols: ['spend', 'leads', 'cost_per_lead', 'impressions', 'reach', 'frequency', 'link_clicks', 'link_ctr', 'cost_per_link_click', 'cpm'] },
  leads: { label: 'Leads', cols: ['spend', 'leads', 'cost_per_lead', 'lead_rate', 'link_clicks', 'cost_per_link_click', 'landing_page_views', 'cost_per_lpv'] },
  delivery: { label: 'Delivery', cols: ['spend', 'impressions', 'reach', 'frequency', 'cpm'] },
  video: { label: 'Video', cols: ['spend', 'impressions', 'video_plays', 'hook_rate', 'thruplays', 'hold_rate', 'cost_per_thruplay'] },
  engagement: { label: 'Engagement', cols: ['spend', 'engagement', 'clicks', 'ctr', 'cpc', 'link_clicks', 'link_ctr'] },
  conversions: { label: 'Conversions', cols: ['spend', 'purchases', 'cost_per_purchase', 'registrations', 'checkouts', 'roas', 'leads'] },
}
const TREND_METRICS = ['spend', 'leads', 'cost_per_lead', 'link_clicks', 'cost_per_link_click', 'link_ctr', 'impressions', 'reach', 'cpm', 'frequency', 'video_plays', 'thruplays']

const STATUS = {
  ACTIVE: ['Active', 'bg-emerald-500'],
  PAUSED: ['Off', 'bg-zinc-400'],
  CAMPAIGN_PAUSED: ['Campaign off', 'bg-zinc-400'],
  ADSET_PAUSED: ['Ad set off', 'bg-zinc-400'],
  IN_PROCESS: ['Processing', 'bg-sky-500'],
  PENDING_REVIEW: ['In review', 'bg-sky-500'],
  WITH_ISSUES: ['Has issues', 'bg-amber-500'],
  DISAPPROVED: ['Rejected', 'bg-wcs-red'],
  ARCHIVED: ['Archived / deleted', 'bg-zinc-300'],
}
const LEVELS = [
  { key: 'campaign', label: 'Campaigns' },
  { key: 'adset', label: 'Ad sets' },
  { key: 'ad', label: 'Ads' },
]
export const OBJECTIVE = (o) => String(o || '').replace(/^OUTCOME_/, '').replace(/_/g, ' ').toLowerCase()
const store = {
  get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d } catch { return d } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } },
}

// ---------- Page ----------

export default function MetaAdsManager() {
  const meta = useHubMeta()
  const [range, setRange] = useState(() => store.get('mam-range', null) || { key: 'last_30', ...rangeFor('last_30') })
  useEffect(() => { store.set('mam-range', range) }, [range])
  // A saved quick range is re-read so "Last 30 days" still means the last 30.
  useEffect(() => { if (range.key) setRange(r => ({ ...r, ...rangeFor(r.key) })) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState('')
  const [editor, setEditorRaw] = useState(null)
  const [builder, setBuilder] = useState(null)
  // New campaigns, ad sets and ads open the full builder; edits, copies,
  // deletes and the multi-club tools keep their own forms.
  const setEditor = useCallback((req) => {
    if (req && ['newCampaign', 'newAdset', 'newAds'].includes(req.type)) setBuilder({ campaignId: req.campaignId, adsetId: req.adsetId })
    else setEditorRaw(req)
  }, [])
  const [notice, setNotice] = useState('')
  const [compare, setCompare] = useState(true)
  const [view, setView] = useState('table')
  // Drill path: campaign then ad set. level is what the table lists.
  const [level, setLevel] = useState('campaign')
  const [campaign, setCampaign] = useState(null)
  const [adset, setAdset] = useState(null)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [detail, setDetail] = useState(null)

  const params = useMemo(() => ({
    level, start: range.start, end: range.end, compare: compare ? '1' : '0',
    campaign_id: campaign?.id, adset_id: adset?.id,
  }), [level, range.start, range.end, compare, campaign?.id, adset?.id])

  useEffect(() => {
    let live = true
    setError('')
    setData(d => (d && d.level === level ? { ...d, loading: true } : null))
    marketingHub.metaRows(params).then(d => { if (live) setData(d) }).catch(e => { if (live) { setError(e.message); setData(null) } })
    return () => { live = false }
  }, [params, reload])

  const scopeId = adset?.id || campaign?.id || null
  const refresh = useCallback(async () => { await marketingHub.metaRefresh().catch(() => {}); setReload(r => r + 1) }, [])

  function drill(row) {
    if (row.level === 'campaign') { setCampaign({ id: row.id, name: row.name }); setAdset(null); setLevel('adset') }
    else if (row.level === 'adset') { setAdset({ id: row.id, name: row.name }); if (!campaign) setCampaign({ id: row.campaign_id, name: row.campaign_name || 'Campaign' }); setLevel('ad') }
    else setDetail(row)
  }
  function crumb(to) {
    if (to === 'all') { setCampaign(null); setAdset(null); setLevel('campaign') }
    if (to === 'campaign') { setAdset(null); setLevel('adset') }
  }
  function pickLevel(l) {
    setLevel(l)
    if (l === 'campaign') { setCampaign(null); setAdset(null) }
    if (l === 'adset') setAdset(null)
  }

  return (
    <div>
      <div className={`${cardCls} p-3 mb-3 flex items-center gap-2 flex-wrap`}>
        <div className="relative">
          <input className={`${inputCls} !w-64 !py-2 pl-8 text-sm`} placeholder="Search campaign, ad set or ad names" value={q} onChange={e => setQ(e.target.value)} aria-label="Search names" />
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" aria-hidden="true"><path d="m21 21-5.2-5.2M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z" /></svg>
        </div>
        <DateRangePicker start={range.start} end={range.end} quickRanges={AD_QUICK_RANGES} activeQuick={range.key}
          onQuick={(k) => setRange({ key: k, ...rangeFor(k) })}
          onRange={(a, b) => setRange({ key: null, start: a, end: b })} />
        <label className="flex items-center gap-1.5 text-xs text-text-primary"><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} /> Compare with the period before</label>
        <button type="button" className={btnGhost} onClick={refresh} title="Meta numbers are cached for 5 minutes">Refresh</button>
        {data?.loading && <span className="text-xs text-text-muted">Updating…</span>}
        <div className="ml-auto flex items-center gap-2">
          <CreateMenu campaign={campaign} adset={adset} onPick={setEditor} />
        </div>
      </div>
      <div className="flex items-center mb-3">
        <Tabs value={view} onChange={setView} tabs={[{ key: 'table', label: 'Campaigns & ads' }, { key: 'budgets', label: 'Budgets' }, { key: 'breakdown', label: 'Audience breakdowns' }, { key: 'forms', label: 'Instant forms' }]} />
        {notice && <span className="ml-3 text-xs text-emerald-700">{notice} <button type="button" className="text-text-muted hover:underline" onClick={() => setNotice('')}>dismiss</button></span>}
      </div>
      <ErrorNote error={error} />
      {error && /not configured|META_/i.test(error) && <p className="text-xs text-text-muted mb-3">Set META_ACCESS_TOKEN and META_AD_ACCOUNT_ID on the API service to use this page.</p>}

      {!['forms', 'budgets'].includes(view) && <Scope campaign={campaign} adset={adset} onCrumb={crumb} />}
      {!['forms', 'budgets'].includes(view) && data && <KpiRow totals={data.totals} change={compare ? data.change : null} />}

      {view === 'table' && (
        <RowsTable data={data} meta={meta} level={level} onLevel={pickLevel} compare={compare} q={q}
          onDrill={drill} onDetail={setDetail} onChanged={refresh} onEdit={setEditor} />
      )}
      {view === 'budgets' && <MetaBudgets range={range} q={q} onChanged={refresh} rangeLabel={AD_QUICK_RANGES.find(r => r.key === range.key)?.label.toLowerCase()} />}
      {view === 'breakdown' && <Breakdowns start={range.start} end={range.end} id={scopeId} reload={reload} />}
      {view === 'forms' && <InstantFormsLibrary onUseForm={(f) => setBuilder(f)} />}

      {detail && <DetailPanel row={detail} meta={meta} range={range} compare={compare} onClose={() => setDetail(null)} onDrill={(r) => { setDetail(null); drill(r) }} onEdit={(req) => { setDetail(null); setEditor(req) }} />}
      {editor && <MetaEditorHost request={editor} onClose={() => setEditorRaw(null)} onChanged={refresh} onNotice={setNotice} />}
      {builder && <MetaBuilder start={builder} onClose={() => setBuilder(null)}
        onPublished={() => { setNotice('Published to Meta.'); refresh() }} />}
    </div>
  )
}

function Scope({ campaign, adset, onCrumb }) {
  if (!campaign && !adset) return null
  return (
    <nav className="flex items-center gap-1.5 text-xs mb-3 flex-wrap" aria-label="Drill-down">
      <button type="button" className="text-wcs-red font-semibold hover:underline" onClick={() => onCrumb('all')}>All campaigns</button>
      {campaign && <><span className="text-text-muted">›</span>
        {adset ? <button type="button" className="text-wcs-red font-semibold hover:underline" onClick={() => onCrumb('campaign')}>{campaign.name}</button> : <span className="text-text-primary font-semibold">{campaign.name}</span>}</>}
      {adset && <><span className="text-text-muted">›</span><span className="text-text-primary font-semibold">{adset.name}</span></>}
    </nav>
  )
}

// ---------- KPIs ----------

const KPIS = [
  ['spend', 'Spend'], ['leads', 'Leads'], ['cost_per_lead', 'Cost / lead'], ['link_clicks', 'Link clicks'], ['link_ctr', 'Link CTR'],
  ['cost_per_link_click', 'Cost / link click'], ['impressions', 'Impressions'], ['reach', 'Reach'], ['frequency', 'Frequency'], ['cpm', 'CPM'],
]
export function KpiRow({ totals, change }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-4">
      {KPIS.map(([key, label]) => (
        <div key={key} className={`${cardCls} px-4 py-3`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">{label}</p>
          <div className="flex items-baseline gap-2 mt-1">
            <p className="text-xl font-black text-text-primary tabular-nums">{COLUMNS[key].fmt(totals?.[key])}</p>
            {change && key in change && <Delta value={change[key]} goodWhenUp={COLUMNS[key].good !== 'down'} />}
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------- Trend ----------

export function TrendCard({ start, end, id, compare, reload, width = 800 }) {
  const [metric, setMetric] = useState(() => store.get('mam-trend', 'spend'))
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setError('')
    marketingHub.metaDaily({ start, end, id: id || undefined, compare: compare ? '1' : '0' })
      .then(r => { if (live) setD(r) }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [start, end, id, compare, reload])
  useEffect(() => { store.set('mam-trend', metric) }, [metric])

  const c = COLUMNS[metric]
  // Meta skips days with no delivery, so lay the range out day by day.
  const rows = useMemo(() => {
    if (!d) return []
    const by = Object.fromEntries((d.days || []).map(x => [x.day, x]))
    const prev = d.prev || []
    const out = []
    const s = new Date(start + 'T12:00:00'), e = new Date(end + 'T12:00:00')
    const prevStart = prev[0]?.day ? new Date(prev[0].day + 'T12:00:00') : null
    const prevBy = Object.fromEntries(prev.map(x => [x.day, x]))
    for (let i = 0, t = new Date(s); t <= e && i < 400; i++, t.setDate(t.getDate() + 1)) {
      const day = t.toISOString().slice(0, 10)
      let pv = null
      if (prevStart) { const p = new Date(prevStart); p.setDate(p.getDate() + i); pv = prevBy[p.toISOString().slice(0, 10)]?.[metric] ?? 0 }
      out.push({ day, value: by[day]?.[metric] ?? 0, ...(compare && prevStart ? { prev: pv } : {}) })
    }
    return out
  }, [d, metric, start, end, compare])
  const series = [{ key: 'value', label: c.label, color: SERIES_COLORS[0] }, ...(compare && d?.prev?.length ? [{ key: 'prev', label: 'Period before', color: OTHER_COLOR }] : [])]
  const fmt = (n) => (c.fmt === money2 ? fmtMoney(n, n < 10 ? 2 : 0) : c.fmt(n))

  return (
    <div className={`${cardCls} p-4 mb-4`}>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <h3 className="text-sm font-bold text-text-primary">By day</h3>
        <select className={`${inputCls} !w-auto !py-1 text-xs`} value={metric} onChange={e => setMetric(e.target.value)} aria-label="Metric">
          {TREND_METRICS.map(k => <option key={k} value={k}>{COLUMNS[k].label}</option>)}
        </select>
      </div>
      <ErrorNote error={error} />
      {!d && !error ? <p className="text-xs text-text-muted py-6 text-center">Loading…</p> : <TrendChart data={rows} series={series} height={170} width={width} format={fmt} ariaLabel={`${c.label} by day`} />}
      {series.length > 1 && <div className="mt-2"><Legend series={series} /></div>}
    </div>
  )
}

// ---------- Table ----------

function RowsTable({ data, meta, level, onLevel, compare, q, onDrill, onDetail, onChanged, onEdit }) {
  const [preset, setPreset] = useState(() => store.get('mam-preset', 'performance'))
  const [custom, setCustom] = useState(() => store.get('mam-cols', null))
  const [chooser, setChooser] = useState(false)
  const [statusFilter, setStatusFilter] = useState('delivering')
  const [club, setClub] = useState('')
  const [sort, setSort] = useState({ key: 'spend', dir: -1 })
  const [selected, setSelected] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const cols = preset === 'custom' && custom?.length ? custom : PRESETS[preset]?.cols || PRESETS.performance.cols
  useEffect(() => { store.set('mam-preset', preset) }, [preset])
  useEffect(() => { setSelected(new Set()) }, [level, data])

  const rows = useMemo(() => {
    let list = data?.rows || []
    if (statusFilter === 'delivering') list = list.filter(r => r.effective_status === 'ACTIVE' || r.metrics.spend > 0)
    else if (statusFilter === 'active') list = list.filter(r => r.status === 'ACTIVE')
    else if (statusFilter === 'off') list = list.filter(r => r.status !== 'ACTIVE')
    if (club) list = list.filter(r => r.club === club)
    if (q?.trim()) { const n = q.trim().toLowerCase(); list = list.filter(r => r.name.toLowerCase().includes(n) || (r.campaign_name || '').toLowerCase().includes(n) || (r.adset_name || '').toLowerCase().includes(n)) }
    const val = (r) => (sort.key === 'name' ? r.name.toLowerCase() : sort.key === 'budget' ? (r.daily_budget || r.lifetime_budget || 0) : (r.metrics[sort.key] ?? -Infinity))
    return [...list].sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * sort.dir)
  }, [data, statusFilter, club, q, sort])

  const totals = useMemo(() => sumRows(rows), [rows])
  const toggleSort = (key) => setSort(s => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === 'name' ? 1 : -1 }))
  const allSel = rows.length > 0 && rows.every(r => selected.has(r.id))
  const write = level === 'campaign' ? updateAdsManagerCampaign : level === 'adset' ? updateAdsManagerAdset : updateAdsManagerAd

  async function setStatus(list, status) {
    setBusy(true); setNote('')
    let ok = 0
    const errors = []
    for (const r of list) {
      // cascade:false keeps Meta's own behaviour: a paused campaign stops its
      // ad sets and ads without changing them, so turning it back on resumes them.
      try { await write(r.id, { status, cascade: false }); ok++ } catch (e) { errors.push(`${r.name}: ${e.message}`) }
    }
    setBusy(false)
    setNote(`${ok} turned ${status === 'ACTIVE' ? 'on' : 'off'}${errors.length ? ` · ${errors.length} failed: ${errors[0]}` : ''}`)
    setSelected(new Set())
    onChanged()
  }
  async function setBudget(r, amount) {
    const field = r.daily_budget ? 'daily_budget' : 'lifetime_budget'
    try { await write(r.id, { [field]: amount }); setNote(`${r.name}: budget set to ${fmtMoney(amount, 2)}`); onChanged() } catch (e) { setNote(e.message) }
  }

  return (
    <div className={`${cardCls} overflow-hidden`}>
      <div className="p-3 flex items-center gap-2 flex-wrap border-b border-border">
        <Tabs value={level} onChange={onLevel} tabs={LEVELS} />
        <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Status">
          <option value="delivering">On or spent in range</option>
          <option value="active">On</option>
          <option value="off">Off</option>
          <option value="all">Everything</option>
        </select>
        <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={club} onChange={e => setClub(e.target.value)} aria-label="Club">
          <option value="">All clubs</option>
          <option value="all">Corporate / no club</option>
          {(meta?.clubs || []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <div className="ml-auto flex items-center gap-2">
          <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={preset} onChange={e => setPreset(e.target.value)} aria-label="Columns">
            {Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>Columns: {p.label}</option>)}
            <option value="custom">Columns: Custom</option>
          </select>
          <button type="button" className={btnGhost} onClick={() => setChooser(true)}>Customize</button>
        </div>
      </div>

      {(selected.size > 0 || note) && (
        <div className="px-3 py-2 flex items-center gap-2 bg-bg border-b border-border text-xs flex-wrap">
          {selected.size > 0 && <>
            <span className="font-semibold text-text-primary">{selected.size} selected</span>
            <button type="button" className={btnGhost} disabled={busy} onClick={() => setStatus(rows.filter(r => selected.has(r.id)), 'ACTIVE')}>Turn on</button>
            <button type="button" className={btnGhost} disabled={busy} onClick={() => { if (confirm(`Turn off ${selected.size} ${level === 'ad' ? 'ads' : level === 'adset' ? 'ad sets' : 'campaigns'}?`)) setStatus(rows.filter(r => selected.has(r.id)), 'PAUSED') }}>Turn off</button>
          </>}
          {busy && <span className="text-text-muted">Working…</span>}
          {note && <span className="text-text-muted">{note}</span>}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wider text-text-muted bg-bg/60">
              <th className="py-2 pl-3 w-8"><input type="checkbox" checked={allSel} onChange={() => setSelected(allSel ? new Set() : new Set(rows.map(r => r.id)))} aria-label="Select all" /></th>
              <th className="py-2 px-2 w-14 text-left">On</th>
              <Th label={LEVELS.find(l => l.key === level).label.replace(/s$/, '')} k="name" sort={sort} onSort={toggleSort} left />
              {level !== 'ad' && <Th label="Budget" k="budget" sort={sort} onSort={toggleSort} />}
              {cols.map(c => <Th key={c} label={COLUMNS[c].label} k={c} sort={sort} onSort={toggleSort} title={COLUMNS[c].note} />)}
              <th className="w-10" aria-label="Actions" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {!data && <tr><td colSpan={cols.length + 5} className="py-8 text-center text-xs text-text-muted">Loading…</td></tr>}
            {data && rows.length === 0 && <tr><td colSpan={cols.length + 5} className="py-8 text-center text-xs text-text-muted">Nothing matches. Try “Everything” or a longer date range.</td></tr>}
            {rows.map(r => (
              <tr key={r.id} className="hover:bg-bg/60">
                <td className="py-2 pl-3"><input type="checkbox" checked={selected.has(r.id)} onChange={() => setSelected(s => { const n = new Set(s); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n })} aria-label={`Select ${r.name}`} /></td>
                <td className="py-2 px-2"><Switch on={r.status === 'ACTIVE'} disabled={busy || r.effective_status === 'ARCHIVED'} label={r.name}
                  onChange={(on) => { if (on || confirm(`Turn off “${r.name}”?`)) setStatus([r], on ? 'ACTIVE' : 'PAUSED') }} /></td>
                <td className="py-2 px-2 min-w-[260px] max-w-[380px]">
                  <div className="flex items-start gap-2">
                    {level === 'ad' && r.creative?.thumbnail_url && <img src={r.creative.thumbnail_url} alt="" className="w-9 h-9 rounded object-cover shrink-0 border border-border" loading="lazy" />}
                    <div className="min-w-0">
                      <button type="button" className="text-left font-semibold text-text-primary hover:text-wcs-red truncate block max-w-full" onClick={() => onDrill(r)} title={level === 'ad' ? 'Open details' : 'Open what is inside'}>{r.name}</button>
                      <div className="text-[11px] text-text-muted flex items-center gap-1.5 flex-wrap">
                        <StatusDot s={r.effective_status} />
                        {r.objective && <span>· {OBJECTIVE(r.objective)}</span>}
                        {r.optimization_goal && <span>· {OBJECTIVE(r.optimization_goal)}</span>}
                        <span>· {clubName(meta, r.club)}</span>
                        <button type="button" className="text-wcs-red hover:underline" onClick={() => onDetail(r)}>details</button>
                      </div>
                    </div>
                  </div>
                </td>
                {level !== 'ad' && <td className="py-2 px-2 text-right whitespace-nowrap"><BudgetCell row={r} onSave={(v) => setBudget(r, v)} /></td>}
                {cols.map(c => (
                  <td key={c} className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                    <span className={c === 'spend' || c === 'leads' ? 'font-semibold text-text-primary' : 'text-text-primary'}>{COLUMNS[c].fmt(r.metrics[c])}</span>
                    {compare && r.prev && <Delta className="block" value={chgOf(r.metrics[c], r.prev[c])} goodWhenUp={COLUMNS[c].good !== 'down'} />}
                  </td>
                ))}
                <td className="py-2 pr-3 text-right"><RowMenu row={r} level={level} onEdit={onEdit} onDrill={onDrill} /></td>
              </tr>
            ))}
          </tbody>
          {rows.length > 1 && (
            <tfoot>
              <tr className="border-t-2 border-border bg-bg/60 font-semibold">
                <td /><td />
                <td className="py-2 px-2 text-text-primary">Total of {rows.length}</td>
                {level !== 'ad' && <td className="py-2 px-2 text-right tabular-nums text-text-muted">{fmtMoney(rows.reduce((t, r) => t + (r.daily_budget || 0), 0))}/day</td>}
                {cols.map(c => <td key={c} className="py-2 px-2 text-right tabular-nums" title={c === 'reach' || c === 'frequency' ? 'Reach adds the rows; the same person can be counted more than once.' : undefined}>{COLUMNS[c].fmt(totals[c])}</td>)}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="text-[11px] text-text-muted px-3 py-2 border-t border-border">
        Leads are Meta’s on-platform leads (Instant Forms plus pixel leads). Clubs come from the campaign name; campaigns that name no club count as Corporate.
        Turning a campaign or ad set off stops everything inside it; turning it back on resumes them.
      </p>

      {chooser && <ColumnChooser cols={cols} onClose={() => setChooser(false)} onSave={(list) => { setCustom(list); store.set('mam-cols', list); setPreset('custom'); setChooser(false) }} />}
    </div>
  )
}

// "+ Create" menu. What it offers follows where you are: inside a campaign you
// can add an ad set to it, inside an ad set you can add ads to it.
function CreateMenu({ campaign, adset, onPick }) {
  // "+ Create" opens the builder at the level you're looking at: inside an ad
  // set it adds an ad, inside a campaign an ad set, otherwise a whole campaign.
  const here = adset ? { type: 'newAds', adsetId: adset.id, campaignId: campaign?.id }
    : campaign ? { type: 'newAdset', campaignId: campaign.id } : { type: 'newCampaign' }
  const items = [
    (campaign || adset) && { label: 'New campaign from scratch', req: { type: 'newCampaign' } },
    adset && { label: 'One ad, many versions', req: { type: 'newFlexibleAd', adsetId: adset.id, campaignId: campaign?.id } },
    (campaign || adset) && { divider: true },
    { label: 'Launch to clubs…', req: { type: 'launch' } },
    { label: 'Club setup (Pages, areas)', req: { type: 'clubSetup' } },
  ].filter(Boolean)
  return (
    <>
      <Dropdown label="More" items={items} onPick={onPick} />
      <button type="button" className={btnPrimary} onClick={() => onPick(here)}
        title={adset ? `Add an ad to ${adset.name}` : campaign ? `Add an ad set to ${campaign.name}` : 'New campaign, ad set and ad'}>
        + {adset ? 'Create ad' : campaign ? 'Create ad set' : 'Create'}
      </button>
    </>
  )
}
const trim = (s) => (s && s.length > 28 ? s.slice(0, 27) + '…' : s || '')

function RowMenu({ row, level, onEdit, onDrill }) {
  const items = level === 'campaign' ? [
    { label: 'Edit campaign', req: { type: 'editCampaign', id: row.id } },
    { label: 'Add an ad set', req: { type: 'newAdset', campaignId: row.id, campaignName: row.name } },
    { label: 'Open ad sets', action: () => onDrill(row) },
    { divider: true },
    { label: 'Delete…', danger: true, req: { type: 'delete', level, id: row.id, name: row.name } },
  ] : level === 'adset' ? [
    { label: 'Edit ad set', req: { type: 'editAdset', id: row.id, campaignId: row.campaign_id } },
    { label: 'Add ads', req: { type: 'newAds', adsetId: row.id, campaignId: row.campaign_id } },
    { label: 'Duplicate…', req: { type: 'duplicateAdset', id: row.id, campaignId: row.campaign_id } },
    { label: 'Open ads', action: () => onDrill(row) },
    { divider: true },
    { label: 'Delete…', danger: true, req: { type: 'delete', level, id: row.id, name: row.name } },
  ] : [
    { label: 'Edit ad', req: { type: 'editAd', id: row.id, adsetId: row.adset_id, campaignId: row.campaign_id } },
    { label: 'Add ads to this ad set', req: { type: 'newAds', adsetId: row.adset_id, campaignId: row.campaign_id } },
    { divider: true },
    { label: 'Delete…', danger: true, req: { type: 'delete', level, id: row.id, name: row.name } },
  ]
  return <Dropdown label="⋯" ariaLabel={`Actions for ${row.name}`} items={items} onPick={onEdit} />
}

function Dropdown({ label, ariaLabel, items, onPick, primary, hint }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="relative inline-block text-left" ref={ref}>
      <button type="button" className={primary ? btnPrimary : 'px-2 py-0.5 rounded-md text-text-muted hover:bg-bg hover:text-text-primary text-base leading-none'}
        aria-haspopup="menu" aria-expanded={open} aria-label={ariaLabel} onClick={() => setOpen(o => !o)}>{label}</button>
      {open && (
        <div role="menu" className="absolute right-0 mt-1 z-30 min-w-56 rounded-lg border border-border bg-surface shadow-lg py-1">
          {items.map((it, i) => it.divider
            ? <div key={i} className="my-1 border-t border-border" />
            : <button key={i} type="button" role="menuitem"
                className={`w-full text-left px-3 py-1.5 text-sm hover:bg-bg ${it.danger ? 'text-wcs-red' : 'text-text-primary'}`}
                onClick={() => { setOpen(false); it.action ? it.action() : onPick(it.req) }}>{it.label}</button>)}
          {hint && <p className="px-3 pt-1 pb-1.5 text-[11px] text-text-muted border-t border-border mt-1">{hint}</p>}
        </div>
      )}
    </div>
  )
}

function Th({ label, k, sort, onSort, left, title }) {
  const on = sort.key === k
  return (
    <th className={`py-2 px-2 whitespace-nowrap ${left ? 'text-left' : 'text-right'}`} title={title} aria-sort={on ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => onSort(k)} className={`uppercase tracking-wider hover:text-text-primary ${on ? 'text-text-primary' : ''}`}>
        {label}{on ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}
      </button>
    </th>
  )
}

function Switch({ on, onChange, disabled, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={`${label}: ${on ? 'on' : 'off'}`} disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-40 ${on ? 'bg-emerald-500' : 'bg-zinc-300'}`}>
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </button>
  )
}

export function StatusDot({ s }) {
  const [label, cls] = STATUS[s] || [String(s || '').toLowerCase().replace(/_/g, ' '), 'bg-zinc-300']
  return <span className="inline-flex items-center gap-1"><span className={`inline-block w-1.5 h-1.5 rounded-full ${cls}`} aria-hidden="true" />{label}</span>
}

function BudgetCell({ row, onSave }) {
  const [editing, setEditing] = useState(false)
  const [v, setV] = useState('')
  const amount = row.daily_budget || row.lifetime_budget
  if (!amount) return <span className="text-[11px] text-text-muted" title="Budget is set on the campaign or on each ad set">{row.level === 'adset' ? 'Campaign' : 'Ad sets'}</span>
  const kind = row.daily_budget ? '/day' : ' lifetime'
  if (!editing) {
    return (
      <button type="button" className="tabular-nums text-text-primary hover:text-wcs-red" onClick={() => { setV(String(amount)); setEditing(true) }} title="Change budget">
        {fmtMoney(amount, 2)}<span className="text-text-muted text-[11px]">{kind}</span>
      </button>
    )
  }
  const save = () => {
    const n = Number(v)
    if (!Number.isFinite(n) || n <= 0) return setEditing(false)
    if (n !== amount && (Math.abs(n - amount) / amount < 0.5 || confirm(`Change the budget from ${fmtMoney(amount, 2)} to ${fmtMoney(n, 2)}${kind}?`))) onSave(n)
    setEditing(false)
  }
  return (
    <span className="inline-flex items-center gap-1">
      <input autoFocus type="number" min="1" step="1" value={v} onChange={e => setV(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false) }}
        className="w-20 px-1.5 py-0.5 rounded border border-wcs-red bg-bg text-right text-sm tabular-nums focus:outline-none" aria-label="New budget" />
      <button type="button" className="text-xs font-semibold text-wcs-red" onClick={save}>Save</button>
    </span>
  )
}

function ColumnChooser({ cols, onClose, onSave }) {
  const [list, setList] = useState(cols)
  const move = (i, d) => setList(l => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return n; [n[i], n[j]] = [n[j], n[i]]; return n })
  return (
    <Modal title="Choose columns" onClose={onClose} wide>
      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted mb-2">Available</p>
          <div className="space-y-1 max-h-80 overflow-y-auto">
            {Object.entries(COLUMNS).map(([k, c]) => (
              <label key={k} className="flex items-center gap-2 text-sm text-text-primary">
                <input type="checkbox" checked={list.includes(k)} onChange={() => setList(l => (l.includes(k) ? l.filter(x => x !== k) : [...l, k]))} />
                {c.label}{c.note && <span className="text-[11px] text-text-muted">· {c.note}</span>}
              </label>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted mb-2">Order</p>
          <ol className="space-y-1">
            {list.map((k, i) => (
              <li key={k} className="flex items-center gap-2 text-sm text-text-primary">
                <span className="flex-1">{COLUMNS[k].label}</span>
                <button type="button" className="px-1 text-text-muted hover:text-text-primary" onClick={() => move(i, -1)} aria-label={`Move ${COLUMNS[k].label} up`}>↑</button>
                <button type="button" className="px-1 text-text-muted hover:text-text-primary" onClick={() => move(i, 1)} aria-label={`Move ${COLUMNS[k].label} down`}>↓</button>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} disabled={!list.length} onClick={() => onSave(list)}>Use these columns</button>
      </div>
    </Modal>
  )
}

export const chgOf = (cur, prev) => (prev ? ((cur || 0) - prev) / prev : null)

// Same rules as the server's sumMetrics: add the counts, recompute every ratio.
export function sumRows(rows) {
  const add = ['spend', 'impressions', 'reach', 'clicks', 'link_clicks', 'landing_page_views', 'leads', 'purchases', 'registrations', 'checkouts', 'video_plays', 'thruplays', 'engagement']
  const t = Object.fromEntries(add.map(k => [k, rows.reduce((a, r) => a + (Number(r.metrics[k]) || 0), 0)]))
  const per = (a, b) => (b ? a / b : null)
  return {
    ...t,
    frequency: per(t.impressions, t.reach), cpm: t.impressions ? (t.spend / t.impressions) * 1000 : null,
    ctr: per(t.clicks, t.impressions), cpc: per(t.spend, t.clicks), link_ctr: per(t.link_clicks, t.impressions),
    cost_per_link_click: per(t.spend, t.link_clicks), cost_per_lpv: per(t.spend, t.landing_page_views),
    cost_per_lead: per(t.spend, t.leads), lead_rate: per(t.leads, t.link_clicks), cost_per_purchase: per(t.spend, t.purchases),
    hook_rate: per(t.video_plays, t.impressions), hold_rate: per(t.thruplays, t.video_plays), cost_per_thruplay: per(t.spend, t.thruplays), roas: null,
  }
}

// ---------- Breakdowns ----------

const BREAKDOWNS = [
  { key: 'age', label: 'Age' }, { key: 'gender', label: 'Gender' }, { key: 'age_gender', label: 'Age & gender' },
  { key: 'platform', label: 'Platform' }, { key: 'placement', label: 'Placement' }, { key: 'device', label: 'Device' },
  { key: 'region', label: 'Region' }, { key: 'hour', label: 'Hour of day' },
]

export function Breakdowns({ start, end, id, reload }) {
  const [by, setBy] = useState('age')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [metric, setMetric] = useState('spend')
  useEffect(() => {
    let live = true
    setRows(null); setError('')
    marketingHub.metaBreakdown({ start, end, by, id: id || undefined }).then(r => { if (live) setRows(r.rows) }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [start, end, by, id, reload])
  const list = useMemo(() => {
    if (!rows) return []
    return by === 'hour' ? [...rows].sort((a, b) => a.label.localeCompare(b.label)) : rows
  }, [rows, by])
  const max = Math.max(1e-9, ...list.map(r => Number(r[metric]) || 0))
  const total = list.reduce((t, r) => t + (r.spend || 0), 0)

  return (
    <div className={`${cardCls} p-4`}>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <h3 className="text-sm font-bold text-text-primary mr-2">Who saw it, and where</h3>
        <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={by} onChange={e => setBy(e.target.value)} aria-label="Break down by">
          {BREAKDOWNS.map(b => <option key={b.key} value={b.key}>By {b.label.toLowerCase()}</option>)}
        </select>
        <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={metric} onChange={e => setMetric(e.target.value)} aria-label="Bar shows">
          {['spend', 'leads', 'cost_per_lead', 'link_clicks', 'link_ctr', 'impressions', 'cpm'].map(k => <option key={k} value={k}>Bars: {COLUMNS[k].label}</option>)}
        </select>
      </div>
      <ErrorNote error={error} />
      {!rows && !error && <p className="text-xs text-text-muted">Loading…</p>}
      {rows && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted">
              <th className="text-left py-1.5">{BREAKDOWNS.find(b => b.key === by).label}</th><th className="w-[28%]" />
              <th className="text-right">Spend</th><th className="text-right">Share</th><th className="text-right">Impr.</th><th className="text-right">Link clicks</th><th className="text-right">Link CTR</th><th className="text-right">Leads</th><th className="text-right">Cost / lead</th><th className="text-right">CPM</th>
            </tr></thead>
            <tbody>
              {list.map(r => (
                <tr key={r.label} className="border-t border-border/60">
                  <td className="py-1.5 pr-2 text-text-primary capitalize whitespace-nowrap">{r.label}</td>
                  <td className="pr-3"><div className="h-2 rounded-full" style={{ width: `${Math.max(1, ((Number(r[metric]) || 0) / max) * 100)}%`, background: SERIES_COLORS[0] }} aria-hidden="true" /></td>
                  <td className="text-right tabular-nums font-semibold">{money2(r.spend)}</td>
                  <td className="text-right tabular-nums text-text-muted">{total ? pct0(r.spend / total) : '—'}</td>
                  <td className="text-right tabular-nums">{fmtNum(r.impressions)}</td>
                  <td className="text-right tabular-nums">{fmtNum(r.link_clicks)}</td>
                  <td className="text-right tabular-nums">{pct2(r.link_ctr)}</td>
                  <td className="text-right tabular-nums">{fmtNum(r.leads)}</td>
                  <td className="text-right tabular-nums">{money2(r.cost_per_lead)}</td>
                  <td className="text-right tabular-nums">{money2(r.cpm)}</td>
                </tr>
              ))}
              {list.length === 0 && <tr><td colSpan={10} className="py-6 text-center text-xs text-text-muted">No delivery in this range.</td></tr>}
            </tbody>
          </table>
          {by === 'region' && <p className="text-[11px] text-text-muted mt-2">Meta reports region at the state level.</p>}
          {by === 'hour' && <p className="text-[11px] text-text-muted mt-2">Hours are in the ad account’s time zone. Meta does not report reach by hour.</p>}
        </div>
      )}
    </div>
  )
}

// ---------- Detail panel ----------

function DetailPanel({ row, meta, range, compare, onClose, onDrill, onEdit }) {
  const m = row.metrics
  const facts = [
    ['Status', <StatusDot key="s" s={row.effective_status} />],
    row.objective && ['Objective', OBJECTIVE(row.objective)],
    row.optimization_goal && ['Optimizing for', OBJECTIVE(row.optimization_goal)],
    row.bid_strategy && ['Bid strategy', OBJECTIVE(row.bid_strategy)],
    row.daily_budget && ['Daily budget', fmtMoney(row.daily_budget, 2)],
    row.lifetime_budget && ['Lifetime budget', fmtMoney(row.lifetime_budget, 2)],
    row.budget_remaining != null && row.lifetime_budget && ['Budget left', fmtMoney(row.budget_remaining, 2)],
    row.start_time && ['Starts', new Date(row.start_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })],
    row.stop_time && ['Ends', new Date(row.stop_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })],
    ['Club', clubName(meta, row.club)],
    row.campaign_name && row.level !== 'campaign' && ['Campaign', row.campaign_name],
    row.adset_name && row.level === 'ad' && ['Ad set', row.adset_name],
  ].filter(Boolean)
  const groups = [
    ['Results', ['leads', 'cost_per_lead', 'lead_rate', 'purchases', 'cost_per_purchase', 'registrations']],
    ['Delivery', ['spend', 'impressions', 'reach', 'frequency', 'cpm']],
    ['Clicks', ['link_clicks', 'link_ctr', 'cost_per_link_click', 'landing_page_views', 'cost_per_lpv', 'clicks', 'ctr']],
    ['Video', ['video_plays', 'hook_rate', 'thruplays', 'hold_rate', 'cost_per_thruplay']],
  ]
  return (
    <Modal title={row.name} onClose={onClose} wide>
      <div className="grid md:grid-cols-3 gap-4">
        <div className="space-y-3">
          {row.level === 'ad' && row.creative && (
            <div className="rounded-lg border border-border overflow-hidden">
              {row.creative.thumbnail_url && <img src={row.creative.thumbnail_url} alt="Ad creative" className="w-full aspect-square object-cover bg-bg" />}
              <div className="p-2.5 text-xs space-y-1">
                {row.creative.title && <p className="font-semibold text-text-primary">{row.creative.title}</p>}
                {row.creative.body && <p className="text-text-muted whitespace-pre-line line-clamp-6">{row.creative.body}</p>}
                {row.creative.cta && <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">Button: {OBJECTIVE(row.creative.cta)}</p>}
                {row.creative.post_id && <a className="text-wcs-red font-semibold hover:underline" href={`https://www.facebook.com/${row.creative.post_id}`} target="_blank" rel="noreferrer">See the post →</a>}
              </div>
            </div>
          )}
          <dl className="text-xs space-y-1.5">
            {facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-text-muted">{k}</dt><dd className="text-text-primary text-right capitalize">{v}</dd></div>)}
          </dl>
          <div className="flex gap-2 flex-wrap">
            <button type="button" className={btnPrimary} onClick={() => onEdit(row.level === 'campaign' ? { type: 'editCampaign', id: row.id }
              : row.level === 'adset' ? { type: 'editAdset', id: row.id, campaignId: row.campaign_id }
              : { type: 'editAd', id: row.id, adsetId: row.adset_id, campaignId: row.campaign_id })}>Edit {row.level === 'adset' ? 'ad set' : row.level}</button>
            {row.level !== 'ad' && <button type="button" className={btnGhost} onClick={() => onDrill(row)}>Open its {row.level === 'campaign' ? 'ad sets' : 'ads'} →</button>}
          </div>
          <a className="block text-xs text-wcs-red font-semibold hover:underline" href={`https://adsmanager.facebook.com/adsmanager/manage/${row.level === 'campaign' ? 'campaigns' : row.level === 'adset' ? 'adsets' : 'ads'}?selected_${row.level === 'adset' ? 'adset' : row.level}_ids=${row.id}`} target="_blank" rel="noreferrer">Open in Meta Ads Manager →</a>
        </div>
        <div className="md:col-span-2 space-y-4">
          <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3">
            {groups.map(([title, keys]) => (
              <div key={title}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted mb-1">{title}</p>
                {keys.map(k => (
                  <div key={k} className="flex items-baseline justify-between text-xs py-0.5">
                    <span className="text-text-muted">{COLUMNS[k].label}</span>
                    <span className="tabular-nums text-text-primary font-semibold">{COLUMNS[k].fmt(m[k])}{compare && row.prev && <Delta className="ml-1.5" value={chgOf(m[k], row.prev[k])} goodWhenUp={COLUMNS[k].good !== 'down'} />}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <TrendCard start={range.start} end={range.end} id={row.id} compare={compare} reload={0} width={480} />
        </div>
      </div>
    </Modal>
  )
}
