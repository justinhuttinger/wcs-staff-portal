import { useCallback, useEffect, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { Stat, ErrorNote, RangePicker, rangeFor, Tabs, inputCls, btnGhost, cardCls, fmtMoney, fmtNum, fmtPct } from './ui'

const STATUS_CLS = { ENABLED: 'bg-emerald-50 text-emerald-700 border-emerald-200', PAUSED: 'bg-zinc-100 text-zinc-600 border-zinc-200' }

export default function GoogleAdsView({ meta }) {
  const [range, setRange] = useState(() => ({ key: 'last_30', ...rangeFor('last_30') }))
  const [campaigns, setCampaigns] = useState(null)
  const [daily, setDaily] = useState([])
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('ENABLED')
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(null)

  const connected = meta?.connections?.google
  const load = useCallback(() => {
    if (!connected) return
    setError('')
    const p = { start: range.start, end: range.end }
    Promise.all([marketingHub.gadsCampaigns(p), marketingHub.gadsDaily(p)])
      .then(([c, d]) => { setCampaigns(c.campaigns); setDaily(d.daily) })
      .catch(e => setError(e.message))
  }, [connected, range.start, range.end])
  useEffect(() => { load() }, [load])

  if (meta && !connected) return <NotConnected meta={meta} />

  const list = (campaigns || []).filter(c => filter === 'all' || c.status === filter)
  const tot = list.reduce((t, c) => ({ spend: t.spend + c.spend, clicks: t.clicks + c.clicks, conv: t.conv + c.conversions, imp: t.imp + c.impressions }), { spend: 0, clicks: 0, conv: 0, imp: 0 })

  async function toggle(c) {
    const next = c.status === 'ENABLED' ? 'PAUSED' : 'ENABLED'
    if (!confirm(`${next === 'PAUSED' ? 'Pause' : 'Turn on'} “${c.name}” in Google Ads?`)) return
    setBusy(c.id)
    try { await marketingHub.gadsCampaignStatus(c.id, next); setCampaigns(p => p.map(x => x.id === c.id ? { ...x, status: next } : x)) } catch (e) { alert(e.message) } finally { setBusy(null) }
  }
  async function budget(c) {
    if (c.budget_shared) return alert('This campaign uses a shared budget. Change it in Google Ads so the other campaigns on it are not surprised.')
    const v = prompt(`New daily budget for “${c.name}” (now ${fmtMoney(c.daily_budget, 2)}/day):`, c.daily_budget ?? '')
    if (v == null || v === '') return
    setBusy(c.id)
    try { await marketingHub.gadsBudget(c.budget_resource, Number(v)); setCampaigns(p => p.map(x => x.id === c.id ? { ...x, daily_budget: Number(v) } : x)) } catch (e) { alert(e.message) } finally { setBusy(null) }
  }

  const maxDay = Math.max(1, ...daily.map(d => d.spend))
  return (
    <div>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <RangePicker value={range} onChange={setRange} />
        <Tabs value={filter} onChange={setFilter} tabs={[{ key: 'ENABLED', label: 'Active' }, { key: 'PAUSED', label: 'Paused' }, { key: 'all', label: 'All' }]} />
        <button type="button" className={`${btnGhost} ml-auto`} onClick={load}>Refresh</button>
      </div>
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        <Stat label="Spend" value={fmtMoney(tot.spend)} />
        <Stat label="Clicks" value={fmtNum(tot.clicks)} sub={`CTR ${fmtPct(tot.imp ? tot.clicks / tot.imp : null)}`} />
        <Stat label="Avg CPC" value={fmtMoney(tot.clicks ? tot.spend / tot.clicks : null, 2)} />
        <Stat label="Conversions" value={fmtNum(tot.conv)} />
        <Stat label="Cost / conv." value={fmtMoney(tot.conv ? tot.spend / tot.conv : null, 2)} />
      </div>

      {daily.length > 0 && (
        <div className={`${cardCls} p-4 mb-4`}>
          <p className="text-xs font-semibold text-text-muted mb-2">Daily spend</p>
          <div className="flex items-end gap-[2px] h-24">
            {daily.map(d => <div key={d.date} title={`${d.date}: ${fmtMoney(d.spend, 2)}, ${d.clicks} clicks`} className="flex-1 bg-wcs-red/70 hover:bg-wcs-red rounded-t" style={{ height: `${Math.max(2, d.spend / maxDay * 100)}%` }} />)}
          </div>
        </div>
      )}

      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-[0.6px] text-text-muted text-left border-b border-border">
              <th className="p-3">Campaign</th><th className="p-3">Status</th><th className="p-3 text-right">Daily budget</th>
              <th className="p-3 text-right">Spend</th><th className="p-3 text-right">Clicks</th><th className="p-3 text-right">CTR</th>
              <th className="p-3 text-right">CPC</th><th className="p-3 text-right">Conv.</th><th className="p-3 text-right">Cost/conv.</th><th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {!campaigns && !error && <tr><td colSpan={10} className="p-4 text-text-muted">Loading campaigns…</td></tr>}
            {list.map(c => (
              <CampaignRow key={c.id} c={c} range={range} open={open === c.id} onOpen={() => setOpen(o => o === c.id ? null : c.id)}
                busy={busy === c.id} onToggle={() => toggle(c)} onBudget={() => budget(c)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function CampaignRow({ c, range, open, onOpen, busy, onToggle, onBudget }) {
  return (
    <>
      <tr className="hover:bg-bg/60">
        <td className="p-3">
          <button type="button" onClick={onOpen} className="text-left font-semibold text-text-primary hover:text-wcs-red">
            <span className="text-text-muted mr-1">{open ? '▾' : '▸'}</span>{c.name}
          </button>
          <span className="block text-[11px] text-text-muted ml-4">{String(c.channel_type || '').replace(/_/g, ' ').toLowerCase()} · {String(c.bidding || '').replace(/_/g, ' ').toLowerCase()}</span>
        </td>
        <td className="p-3"><span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${STATUS_CLS[c.status] || ''}`}>{c.status === 'ENABLED' ? 'Active' : 'Paused'}</span></td>
        <td className="p-3 text-right tabular-nums">
          <button type="button" onClick={onBudget} disabled={busy} className="hover:text-wcs-red underline decoration-dotted">{c.daily_budget != null ? fmtMoney(c.daily_budget, 2) : '—'}</button>
        </td>
        <td className="p-3 text-right tabular-nums font-semibold">{fmtMoney(c.spend, 2)}</td>
        <td className="p-3 text-right tabular-nums">{fmtNum(c.clicks)}</td>
        <td className="p-3 text-right tabular-nums">{fmtPct(c.ctr)}</td>
        <td className="p-3 text-right tabular-nums">{fmtMoney(c.cpc, 2)}</td>
        <td className="p-3 text-right tabular-nums">{fmtNum(c.conversions)}</td>
        <td className="p-3 text-right tabular-nums">{fmtMoney(c.cost_per_conversion, 2)}</td>
        <td className="p-3 text-right">
          <button type="button" disabled={busy} onClick={onToggle} className={btnGhost}>{busy ? '…' : c.status === 'ENABLED' ? 'Pause' : 'Turn on'}</button>
        </td>
      </tr>
      {open && <tr><td colSpan={10} className="bg-bg/50 p-3"><CampaignDetail campaign={c} range={range} /></td></tr>}
    </>
  )
}

function CampaignDetail({ campaign, range }) {
  const [tab, setTab] = useState('groups')
  const [groups, setGroups] = useState(null)
  const [keywords, setKeywords] = useState(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const p = { start: range.start, end: range.end }
    marketingHub.gadsAdGroups(campaign.id, p).then(r => setGroups(r.adGroups)).catch(e => setError(e.message))
    marketingHub.gadsKeywords(campaign.id, p).then(r => setKeywords(r.keywords)).catch(() => setKeywords([]))
  }, [campaign.id, range.start, range.end])

  async function toggleGroup(g) {
    const next = g.status === 'ENABLED' ? 'PAUSED' : 'ENABLED'
    try { await marketingHub.gadsAdGroupStatus(g.id, next); setGroups(p => p.map(x => x.id === g.id ? { ...x, status: next } : x)) } catch (e) { alert(e.message) }
  }
  async function toggleKw(k) {
    const next = k.status === 'ENABLED' ? 'PAUSED' : 'ENABLED'
    try { await marketingHub.gadsKeywordStatus(k.ad_group_id, k.id, next); setKeywords(p => p.map(x => x.id === k.id && x.ad_group_id === k.ad_group_id ? { ...x, status: next } : x)) } catch (e) { alert(e.message) }
  }
  const rows = tab === 'groups' ? groups : (keywords || []).filter(k => !q || k.text?.toLowerCase().includes(q.toLowerCase()))
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <Tabs value={tab} onChange={setTab} tabs={[{ key: 'groups', label: `Ad groups${groups ? ` (${groups.length})` : ''}` }, { key: 'keywords', label: `Keywords${keywords ? ` (${keywords.length})` : ''}` }]} />
        {tab === 'keywords' && <input className={`${inputCls} !w-56 !py-1 text-xs`} placeholder="Filter keywords" value={q} onChange={e => setQ(e.target.value)} />}
      </div>
      <ErrorNote error={error} />
      {!rows && <p className="text-xs text-text-muted">Loading…</p>}
      {rows && rows.length === 0 && <p className="text-xs text-text-muted">None for this campaign.</p>}
      {rows && rows.length > 0 && (
        <table className="w-full text-xs">
          <tbody className="divide-y divide-border">
            {rows.map(r => (
              <tr key={(r.ad_group_id || '') + r.id}>
                <td className="py-1.5 pr-2 text-text-primary font-medium">{tab === 'groups' ? r.name : r.text}{tab === 'keywords' && <span className="text-text-muted ml-1">[{String(r.match_type || '').toLowerCase()}]</span>}</td>
                <td className="py-1.5 px-2"><span className={`px-1.5 py-0.5 rounded-full border text-[10px] font-semibold ${STATUS_CLS[r.status] || ''}`}>{r.status === 'ENABLED' ? 'Active' : 'Paused'}</span></td>
                <td className="py-1.5 px-2 text-right tabular-nums">{fmtMoney(r.spend, 2)}</td>
                <td className="py-1.5 px-2 text-right tabular-nums">{fmtNum(r.clicks)} clicks</td>
                <td className="py-1.5 px-2 text-right tabular-nums">{fmtPct(r.ctr)}</td>
                <td className="py-1.5 px-2 text-right tabular-nums">{fmtNum(r.conversions)} conv.</td>
                <td className="py-1.5 pl-2 text-right"><button type="button" className="text-[11px] font-semibold text-text-muted hover:text-wcs-red" onClick={() => (tab === 'groups' ? toggleGroup(r) : toggleKw(r))}>{r.status === 'ENABLED' ? 'Pause' : 'Turn on'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function NotConnected({ meta }) {
  return (
    <div className={`${cardCls} p-6`}>
      <h3 className="text-base font-bold text-text-primary">Connect Google Ads</h3>
      <p className="text-sm text-text-muted mt-1">Add these settings to the API service on Render, then reload. The developer token comes from the Google Ads API Center (Tools → API Center); the refresh token needs the <code>adwords</code> scope.</p>
      <ul className="mt-3 space-y-1">
        {(meta.connections.googleMissing || []).map(k => <li key={k}><code className="text-xs bg-bg border border-border rounded px-1.5 py-0.5">{k}</code></li>)}
      </ul>
      <p className="text-xs text-text-muted mt-3">Optional: GOOGLE_ADS_LOGIN_CUSTOMER_ID if the account sits under a manager account; GOOGLE_ADS_API_VERSION (now {meta.connections.googleApiVersion}).</p>
    </div>
  )
}
