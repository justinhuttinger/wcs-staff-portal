// Reporting → Website behavior: Microsoft Clarity, from the daily snapshots
// the API saves (Clarity itself only exports the last 3 days).
import { useEffect, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { ErrorNote, Tabs, btnGhost, cardCls, fmtNum } from './ui'
import { Delta, TrendChart } from './charts'
import { PALETTE } from '../analytics/chartPalette'

const pctOf = (n) => (n == null ? '—' : `${Number(n).toFixed(1)}%`)
const dur = (s) => {
  if (s == null) return '—'
  const n = Math.round(Number(s))
  return n >= 60 ? `${Math.floor(n / 60)}m ${n % 60}s` : `${n}s`
}
const chg = (a, b) => (a == null || !b ? null : (a - b) / b)

export default function ClarityReport({ start, end }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('pages')
  const [pulling, setPulling] = useState(false)
  const [note, setNote] = useState('')
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let live = true
    setError('')
    marketingHub.clarity({ start, end }).then(r => { if (live) setD(r) }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [start, end, reload])

  async function pull() {
    setPulling(true); setNote('')
    try {
      const r = await marketingHub.clarityPull()
      setNote(r.pulled.length ? `Saved today's ${r.pulled.join(', ')}.` : r.errors.length ? r.errors[0] : 'Today is already saved.')
      setReload(x => x + 1)
    } catch (e) { setNote(e.message) } finally { setPulling(false) }
  }

  if (error) return <ErrorNote error={error} />
  if (!d) return <p className="text-sm text-text-muted">Loading…</p>
  if (!d.connected && !d.first_day) return (
    <div className={`${cardCls} p-5 text-sm text-text-primary space-y-2 max-w-2xl`}>
      <p className="font-bold">Connect Microsoft Clarity</p>
      <ol className="list-decimal pl-5 space-y-1 text-text-muted">
        <li>In Clarity, open the website's project → <b>Settings → Data Export → Generate new API token</b>.</li>
        <li>Add it to the API service on Render as <code className="text-text-primary">CLARITY_API_TOKEN</code>.</li>
        <li>From then on the portal saves a snapshot every night at 11:40pm. Clarity only exports the last 3 days, so this report starts filling from the day it's connected.</li>
      </ol>
    </div>
  )

  const h = d.headline
  const p = d.prev
  const tiles = [
    ['Sessions', fmtNum(h.sessions), chg(h.sessions, p?.sessions), true],
    ['Visitors', fmtNum(h.users), chg(h.users, p?.users), true],
    ['Pages / session', h.pages_per_session == null ? '—' : Number(h.pages_per_session).toFixed(2), chg(h.pages_per_session, p?.pages_per_session), true],
    ['Scroll depth', pctOf(h.scroll_depth), chg(h.scroll_depth, p?.scroll_depth), true],
    ['Active time', dur(h.active_time), chg(h.active_time, p?.active_time), true],
    ['Bot sessions', fmtNum(h.bot_sessions), null, false],
  ]
  const rows = d[tab] || []
  const series = [{ key: 'sessions', label: 'Sessions', color: PALETTE[0] }]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap text-xs text-text-muted">
        <span>{d.days_with_data} of {d.days_in_range} days saved{d.first_day ? ` · saving since ${new Date(d.first_day + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}</span>
        {!d.connected && <span className="text-amber-700">· CLARITY_API_TOKEN is not set, so no new days are being saved</span>}
        {d.connected && <button type="button" className={`${btnGhost} ml-auto`} disabled={pulling} onClick={pull} title="Uses up to 5 of Clarity's 10 pulls a day">{pulling ? 'Saving…' : 'Save today now'}</button>}
        {note && <span className="w-full text-text-primary">{note}</span>}
      </div>
      {d.last_pull?.errors?.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs px-3 py-2">
          Clarity didn't send data on the last try: {d.last_pull.errors[0]}
          {/40[13]|token|unauthor/i.test(d.last_pull.errors[0]) && ' Check that CLARITY_API_TOKEN on Render is the Data Export token for this site.'}
        </div>
      )}
      {d.days_with_data < d.days_in_range && d.days_with_data > 0 && <p className="text-[11px] text-text-muted -mt-2">Totals cover only the saved days.</p>}

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {tiles.map(([label, v, c, up]) => (
          <div key={label} className={`${cardCls} px-4 py-3`}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">{label}</p>
            <div className="flex items-baseline gap-2 mt-1"><p className="text-xl font-black text-text-primary tabular-nums">{v}</p>{c != null && <Delta value={c} goodWhenUp={up} />}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className={`${cardCls} p-4 lg:col-span-2`}>
          <h3 className="text-sm font-bold text-text-primary mb-2">Sessions by day</h3>
          <TrendChart data={d.daily} series={series} height={170} ariaLabel="Website sessions by day" />
        </div>
        <div className={`${cardCls} p-4`}>
          <h3 className="text-sm font-bold text-text-primary mb-1">Frustration signals</h3>
          <p className="text-[11px] text-text-muted mb-3">Share of sessions where it happened. Lower is better.</p>
          {h.frustration.length === 0 && <p className="text-xs text-text-muted">Nothing saved for this range.</p>}
          <ul className="space-y-2">
            {h.frustration.map(f => (
              <li key={f.key} className="text-xs" title={f.hint}>
                <div className="flex justify-between"><span className="text-text-primary">{f.label}</span><span className="tabular-nums font-semibold text-text-primary">{pctOf(f.pct)}{f.sessions != null && <span className="font-normal text-text-muted"> · {fmtNum(f.sessions)}</span>}</span></div>
                <div className="h-1.5 rounded-full bg-bg mt-1 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.min(100, f.pct || 0)}%`, background: PALETTE[1] }} /></div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className={`${cardCls} overflow-hidden`}>
        <div className="p-3 border-b border-border">
          <Tabs value={tab} onChange={setTab} tabs={[{ key: 'pages', label: 'Pages' }, { key: 'channels', label: 'Channels' }, { key: 'sources', label: 'Sources' }, { key: 'devices', label: 'Devices' }]} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted bg-bg/60">
              <th className="text-left py-2 px-4">{{ pages: 'Page', channels: 'Channel', sources: 'Source', devices: 'Device' }[tab]}</th>
              <th className="text-right px-2">Sessions</th><th className="text-right px-2">Visitors</th><th className="text-right px-2">Pages / session</th><th className="text-right px-2">Scroll</th><th className="text-right px-2">Active time</th>
              <th className="text-right px-2" title="Sessions with dead clicks">Dead clicks</th><th className="text-right px-2" title="Sessions with rage clicks">Rage clicks</th><th className="text-right px-4" title="Sessions with quick backs">Quick backs</th>
            </tr></thead>
            <tbody className="divide-y divide-border/70">
              {rows.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-xs text-text-muted">Nothing saved for this range.</td></tr>}
              {rows.map(r => (
                <tr key={r.key}>
                  <td className="py-2 px-4 max-w-[420px] truncate text-text-primary" title={r.key}>{tab === 'pages' ? r.key.replace(/^https?:\/\/[^/]+/, '') || '/' : r.key}</td>
                  <td className="text-right px-2 tabular-nums font-semibold">{fmtNum(r.sessions)}</td>
                  <td className="text-right px-2 tabular-nums">{fmtNum(r.users)}</td>
                  <td className="text-right px-2 tabular-nums">{r.pages_per_session == null ? '—' : Number(r.pages_per_session).toFixed(2)}</td>
                  <td className="text-right px-2 tabular-nums">{pctOf(r.scroll_depth)}</td>
                  <td className="text-right px-2 tabular-nums">{dur(r.active_time)}</td>
                  <td className="text-right px-2 tabular-nums">{pctOf(r.dead_pct)}</td>
                  <td className="text-right px-2 tabular-nums">{pctOf(r.rage_pct)}</td>
                  <td className="text-right px-4 tabular-nums">{pctOf(r.quickback_pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] text-text-muted">From Microsoft Clarity. Each night the portal saves the day's numbers. Clarity's own dashboard has the recordings and heatmaps.</p>
    </div>
  )
}
