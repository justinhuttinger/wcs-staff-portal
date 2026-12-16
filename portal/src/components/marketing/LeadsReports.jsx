// Leads for the Marketing instance: Meta / Website / Walk-in side by side, a
// deeper Website view, and Web joins. Counts are GoHighLevel opportunities in
// the membership pipelines, bucketed exactly like Analytics → Lead Sources,
// so the numbers agree with that report.
import { useEffect, useMemo, useState } from 'react'
import { marketingHub } from '../../lib/api'
import WebJoins from '../analytics/WebJoins'
import { ErrorNote, cardCls, fmtNum, fmtPct, Tabs, useHubMeta, clubName } from './ui'
import { CHANNEL_COLORS, Delta, Legend, TrendChart, ShareBar } from './charts'

const CHANNELS = [
  { key: 'meta', label: 'Meta' },
  { key: 'website', label: 'Website' },
  { key: 'walkin', label: 'Walk-in' },
  { key: 'other', label: 'Other' },
]
const chg = (cur, prev) => (prev ? (cur - prev) / prev : null)

export function useLeads(range, clubs) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setData(null); setError('')
    marketingHub.leads({ start: range.start, end: range.end, clubs: clubs?.length ? clubs.join(',') : undefined })
      .then(d => { if (live) setData(d) }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [range.start, range.end, (clubs || []).join(',')])
  return { data, error }
}

function Compared({ data }) {
  if (!data) return null
  return (
    <>
      {data.warnings?.map((w, i) => <p key={i} className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-2">{w}</p>)}
      <p className="text-xs text-text-muted mb-3">Changes compare with {data.prior.start} to {data.prior.end}.</p>
    </>
  )
}

function ChannelCard({ c, color }) {
  return (
    <div className={`${cardCls} px-4 py-3`}>
      <div className="flex items-center gap-2">
        <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />
        <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">{c.label} leads</p>
      </div>
      <div className="flex items-baseline gap-2 mt-1">
        <p className="text-2xl font-black text-text-primary tabular-nums">{fmtNum(c.leads)}</p>
        <Delta value={chg(c.leads, c.prev?.leads)} />
      </div>
      <p className="text-xs text-text-muted mt-0.5 tabular-nums">
        {fmtNum(c.tours)} toured · {fmtNum(c.won)} joined · {fmtPct(c.close_rate)} close
      </p>
    </div>
  )
}

// The headline tiles: one per channel plus web joins. Used on Overview too.
export function LeadTiles({ channels, webJoins, vip, compact }) {
  const by = Object.fromEntries((channels || []).map(c => [c.key, c]))
  const n = 3 + (!compact && by.other ? 1 : 0) + (vip ? 1 : 0) + (webJoins ? 1 : 0)
  const cols = { 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5', 6: 'lg:grid-cols-6' }[n] || 'lg:grid-cols-4'
  return (
    <div className={`grid grid-cols-2 ${cols} gap-3`}>
      {['meta', 'website', 'walkin'].map(k => by[k] && <ChannelCard key={k} c={by[k]} color={CHANNEL_COLORS[k]} />)}
      {!compact && by.other && <ChannelCard c={by.other} color={CHANNEL_COLORS.other} />}
      {vip && (
        <div className={`${cardCls} px-4 py-3`} title="GoHighLevel VIP Pipeline: guest passes. Counted on their own, not in the lead total.">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: CHANNEL_COLORS.vip }} aria-hidden="true" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">VIP passes</p>
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <p className="text-2xl font-black text-text-primary tabular-nums">{fmtNum(vip.leads)}</p>
            <Delta value={chg(vip.leads, vip.prev?.leads)} />
          </div>
          <p className="text-xs text-text-muted mt-0.5 tabular-nums">{fmtNum(vip.redeemed)} redeemed · {fmtNum(vip.won)} joined</p>
        </div>
      )}
      {webJoins && (
        <div className={`${cardCls} px-4 py-3`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Web joins</p>
          <div className="flex items-baseline gap-2 mt-1">
            <p className="text-2xl font-black text-text-primary tabular-nums">{fmtNum(webJoins.web)}</p>
            <Delta value={chg(webJoins.web, webJoins.prev?.web)} />
          </div>
          <p className="text-xs text-text-muted mt-0.5 tabular-nums">{fmtPct(webJoins.webShare)} of {fmtNum(webJoins.joins)} new members</p>
        </div>
      )}
    </div>
  )
}

export function LeadsReport({ start, end, clubs }) {
  const meta = useHubMeta()
  const { data, error } = useLeads({ start, end }, clubs)
  const [series, setSeries] = useState(['meta', 'website', 'walkin'])
  const shown = CHANNELS.filter(c => series.includes(c.key)).map(c => ({ ...c, color: CHANNEL_COLORS[c.key] }))

  return (
    <div>
      <Compared data={data} />
      <ErrorNote error={error} />
      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {data && (
        <div className="space-y-4">
          <LeadTiles channels={data.channels} webJoins={data.webJoins} vip={data.vip} />
          <p className="text-[11px] text-text-muted -mt-2"><b>Other</b> is a lead GoHighLevel can't place in Meta, Website or Walk-in: mostly outside forms with no tracking source, plus a few calendar bookings and Zapier imports. VIP guest passes are counted separately and aren't in these totals.</p>

          <div className={`${cardCls} p-4`}>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
              <h3 className="text-sm font-bold text-text-primary">Leads per day</h3>
              <div className="flex items-center gap-1.5">
                {CHANNELS.map(c => (
                  <button key={c.key} type="button" aria-pressed={series.includes(c.key)}
                    onClick={() => setSeries(s => s.includes(c.key) ? s.filter(x => x !== c.key) : [...s, c.key])}
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${series.includes(c.key) ? 'border-text-primary text-text-primary' : 'border-border text-text-muted'}`}>
                    <span className="inline-block w-2 h-2 rounded-full mr-1 align-middle" style={{ background: CHANNEL_COLORS[c.key] }} aria-hidden="true" />{c.label}
                  </button>
                ))}
              </div>
            </div>
            <TrendChart data={data.daily} series={shown} ariaLabel="Leads per day by channel" />
            <div className="mt-2"><Legend series={shown.map(s => ({ ...s, total: fmtNum(data.channels.find(c => c.key === s.key)?.leads) }))} /></div>
          </div>

          <div className={`${cardCls} p-4 overflow-x-auto`}>
            <h3 className="text-sm font-bold text-text-primary mb-2">Funnel by channel</h3>
            <table className="w-full text-sm">
              <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted">
                <th className="text-left py-1.5">Channel</th><th className="text-right">Leads</th><th className="text-right">vs before</th><th className="text-right">Toured</th><th className="text-right">Trial / Day One</th><th className="text-right">Joined</th><th className="text-right">Lost</th><th className="text-right">Tour rate</th><th className="text-right">Close rate</th><th className="text-right">Share</th>
              </tr></thead>
              <tbody>
                {data.channels.map(c => (
                  <tr key={c.key} className="border-t border-border/60">
                    <td className="py-2"><span className="inline-block w-2.5 h-2.5 rounded-full mr-2 align-middle" style={{ background: CHANNEL_COLORS[c.key] }} aria-hidden="true" />{c.label}</td>
                    <td className="text-right tabular-nums font-semibold">{fmtNum(c.leads)}</td>
                    <td className="text-right"><Delta value={chg(c.leads, c.prev?.leads)} /></td>
                    <td className="text-right tabular-nums">{fmtNum(c.tours)}</td>
                    <td className="text-right tabular-nums">{fmtNum(c.trials)}</td>
                    <td className="text-right tabular-nums">{fmtNum(c.won)}</td>
                    <td className="text-right tabular-nums">{fmtNum(c.lost)}</td>
                    <td className="text-right tabular-nums">{fmtPct(c.tour_rate)}</td>
                    <td className="text-right tabular-nums">{fmtPct(c.close_rate)}</td>
                    <td className="text-right tabular-nums">{fmtPct(c.share)}</td>
                  </tr>
                ))}
                <tr className="border-t border-border font-semibold">
                  <td className="py-2">Total</td>
                  <td className="text-right tabular-nums">{fmtNum(data.total.leads)}</td>
                  <td className="text-right"><Delta value={chg(data.total.leads, data.total.prev?.leads)} /></td>
                  <td className="text-right tabular-nums">{fmtNum(data.total.tours)}</td>
                  <td className="text-right tabular-nums">{fmtNum(data.total.trials)}</td>
                  <td className="text-right tabular-nums">{fmtNum(data.total.won)}</td>
                  <td className="text-right tabular-nums">{fmtNum(data.total.lost)}</td>
                  <td className="text-right tabular-nums">{fmtPct(data.total.tour_rate)}</td>
                  <td className="text-right tabular-nums">{fmtPct(data.total.close_rate)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
            <p className="text-[11px] text-text-muted mt-2">Meta counts every Facebook / Instagram lead: Instant Forms and paid website clicks. Website is the site with no paid click. Walk-in is anyone added at the front desk or by hand.</p>
          </div>

          <div className={`${cardCls} p-4 overflow-x-auto`}>
            <h3 className="text-sm font-bold text-text-primary mb-2">By club</h3>
            <table className="w-full text-sm">
              <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted">
                <th className="text-left py-1.5">Club</th>{CHANNELS.map(c => <th key={c.key} className="text-right">{c.label}</th>)}<th className="text-right">Total</th><th className="w-48 pl-4 text-left">Mix</th>
              </tr></thead>
              <tbody>
                {data.byClub.map(r => (
                  <tr key={r.club} className="border-t border-border/60">
                    <td className="py-2">{clubName(meta, r.club)}</td>
                    {CHANNELS.map(c => <td key={c.key} className="text-right tabular-nums">{fmtNum(r[c.key])}</td>)}
                    <td className="text-right tabular-nums font-semibold">{fmtNum(r.total)}</td>
                    <td className="pl-4"><ShareBar parts={CHANNELS.map(c => ({ label: c.label, value: r[c.key], color: CHANNEL_COLORS[c.key] }))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function BreakdownTable({ title, rows, labelKey, label = (v) => v, note }) {
  const max = Math.max(1, ...rows.map(r => r.leads))
  return (
    <div className={`${cardCls} p-4 overflow-x-auto`}>
      <h3 className="text-sm font-bold text-text-primary mb-2">{title}</h3>
      {rows.length === 0 ? <p className="text-xs text-text-muted">Nothing recorded.</p> : (
        <table className="w-full text-sm">
          <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted">
            <th className="text-left py-1.5">{labelKey === 'page' ? 'Page' : labelKey === 'utm' ? 'Source / campaign' : 'Name'}</th>
            <th className="text-right">Leads</th><th className="text-right">Toured</th><th className="text-right">Joined</th><th className="text-right">Close rate</th>
          </tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r[labelKey]} className="border-t border-border/60">
                <td className="py-1.5 pr-3">
                  <div className="truncate max-w-[420px] text-text-primary" title={r[labelKey]}>{label(r[labelKey])}</div>
                  <div className="h-1 mt-1 rounded-full" style={{ width: `${(r.leads / max) * 100}%`, background: CHANNEL_COLORS.website }} aria-hidden="true" />
                </td>
                <td className="text-right tabular-nums font-semibold">{fmtNum(r.leads)}</td>
                <td className="text-right tabular-nums">{fmtNum(r.tours)}</td>
                <td className="text-right tabular-nums">{fmtNum(r.won)}</td>
                <td className="text-right tabular-nums">{fmtPct(r.close_rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {note && <p className="text-[11px] text-text-muted mt-2">{note}</p>}
    </div>
  )
}

export function WebsiteLeadsReport({ start, end, clubs }) {
  const meta = useHubMeta()
  const { data, error } = useLeads({ start, end }, clubs)
  const [view, setView] = useState('pages')
  const w = data?.website
  const series = useMemo(() => [{ key: 'leads', label: 'Website leads', color: CHANNEL_COLORS.website }], [])

  return (
    <div>
      <Compared data={data} />
      <ErrorNote error={error} />
      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {w && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Tile label="Website leads" value={fmtNum(w.leads)} delta={chg(w.leads, w.prev?.leads)} sub={`${fmtPct(data.channels.find(c => c.key === 'website')?.share)} of all leads`} />
            <Tile label="Toured" value={fmtNum(w.tours)} sub={`${fmtPct(w.tour_rate)} of website leads`} />
            <Tile label="Joined" value={fmtNum(w.won)} delta={chg(w.won, w.prev?.won)} sub={`${fmtPct(w.close_rate)} close rate`} />
            <Tile label="Web joins" value={fmtNum(data.webJoins.web)} delta={chg(data.webJoins.web, data.webJoins.prev?.web)} sub="Joined through the online signup" />
            <Tile label="Online share of joins" value={fmtPct(data.webJoins.webShare)} sub={`${fmtNum(data.webJoins.joins)} new members in all`} />
          </div>

          <div className={`${cardCls} p-4`}>
            <h3 className="text-sm font-bold text-text-primary mb-2">Website leads per day</h3>
            <TrendChart data={w.daily} series={series} height={150} ariaLabel="Website leads per day" />
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <BreakdownTable title="What kind of page" rows={w.kinds} labelKey="kind"
              note="Careers and kids pages are counted because GoHighLevel opened an opportunity for them; this shows how much of the website count is membership interest." />
            <BreakdownTable title="By club" rows={w.clubs} labelKey="club" label={(s) => clubName(meta, s)} />
          </div>

          <div>
            <div className="mb-2"><Tabs value={view} onChange={setView} tabs={[{ key: 'pages', label: 'Top pages' }, { key: 'utm', label: 'UTM source / campaign' }, { key: 'medium', label: 'How they came in' }]} /></div>
            {view === 'pages' && <BreakdownTable title="Pages that produced leads" rows={w.pages} labelKey="page" note="The page the form was on, from GoHighLevel's first-touch attribution. Query strings are dropped." />}
            {view === 'utm' && <BreakdownTable title="UTM source / campaign" rows={w.utm} labelKey="utm" note="Only leads that arrived with UTM tags. Most organic website leads carry none." />}
            {view === 'medium' && <BreakdownTable title="Medium (GoHighLevel)" rows={w.mediums} labelKey="medium" />}
          </div>
        </div>
      )}
    </div>
  )
}

function Tile({ label, value, sub, delta }) {
  return (
    <div className={`${cardCls} px-4 py-3`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">{label}</p>
      <div className="flex items-baseline gap-2 mt-1">
        <p className="text-2xl font-black text-text-primary tabular-nums">{value}</p>
        {delta !== undefined && <Delta value={delta} />}
      </div>
      {sub && <p className="text-xs text-text-muted mt-0.5">{sub}</p>}
    </div>
  )
}

export function WebJoinsReport({ start, end, clubs }) {
  return (
    <div>
      {clubs?.length > 1 && <p className="text-xs text-text-muted mb-2">Web joins shows one club at a time or all clubs; showing all clubs.</p>}
      <WebJoins startDate={start} endDate={end} locationSlug={clubs?.length === 1 ? clubs[0] : 'all'} category="all" basis="all" />
    </div>
  )
}

// VIP guest passes: GoHighLevel's VIP Pipeline. Kept apart from the lead
// channels (a VIP guest is usually a member's friend, not an ad lead).
export function VipReport({ start, end, clubs }) {
  const meta = useHubMeta()
  const { data, error } = useLeads({ start, end }, clubs)
  const v = data?.vip
  const series = useMemo(() => [{ key: 'vip', label: 'VIP passes', color: CHANNEL_COLORS.vip }], [])
  return (
    <div>
      <Compared data={data} />
      <ErrorNote error={error} />
      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {v && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Tile label="VIP passes" value={fmtNum(v.leads)} delta={chg(v.leads, v.prev?.leads)} sub="New in the VIP Pipeline" />
            <Tile label="Passes redeemed" value={fmtNum(v.redeemed)} delta={chg(v.redeemed, v.prev?.redeemed)} sub={`${fmtPct(v.redeem_rate)} of passes`} />
            <Tile label="Joined" value={fmtNum(v.won)} delta={chg(v.won, v.prev?.won)} sub={`${fmtPct(v.close_rate)} of passes`} />
            <Tile label="Share of all leads" value={fmtPct(data.total.leads + v.leads ? v.leads / (data.total.leads + v.leads) : null)} sub={`${fmtNum(data.total.leads)} membership leads besides`} />
          </div>
          <div className={`${cardCls} p-4`}>
            <h3 className="text-sm font-bold text-text-primary mb-2">VIP passes by day</h3>
            <TrendChart data={v.daily} series={series} ariaLabel="VIP passes by day" />
          </div>
          <div className={`${cardCls} p-4 overflow-x-auto`}>
            <h3 className="text-sm font-bold text-text-primary mb-2">By club</h3>
            <table className="w-full text-sm">
              <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted">
                <th className="text-left py-1.5">Club</th><th className="text-right">Passes</th><th className="text-right">Redeemed</th><th className="text-right">Joined</th><th className="text-right">Redeem rate</th><th className="text-right">Join rate</th>
              </tr></thead>
              <tbody>
                {v.byClub.map(c => (
                  <tr key={c.club} className="border-t border-border/60">
                    <td className="py-1.5">{clubName(meta, c.club)}</td>
                    <td className="text-right tabular-nums">{fmtNum(c.leads)}</td>
                    <td className="text-right tabular-nums">{fmtNum(c.redeemed)}</td>
                    <td className="text-right tabular-nums">{fmtNum(c.won)}</td>
                    <td className="text-right tabular-nums">{fmtPct(c.redeem_rate)}</td>
                    <td className="text-right tabular-nums">{fmtPct(c.close_rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!v.byClub.length && <p className="text-xs text-text-muted py-3">No VIP passes in this range.</p>}
          </div>
          <p className="text-[11px] text-text-muted">VIP passes are counted on their own and are not part of the Meta / Website / Walk-in lead totals, so those still match Analytics → Lead Sources.</p>
        </div>
      )}
    </div>
  )
}
