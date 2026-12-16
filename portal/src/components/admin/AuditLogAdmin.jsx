import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { api, getStaff, getLocations, downloadActivityCsv } from '../../lib/api'

// Admin › Activity. Every signed-in action lands in audit_log: sign-ins,
// screens opened (portal), every change made through the API, and views of
// reports / analytics / exports / HR files / the vault (auth API tracker).

const RANGES = [
  { key: 'today', label: 'Today' },
  { key: '24h', label: '24h' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
  { key: 'custom', label: 'Custom' },
]

const KINDS = [
  { key: '', label: 'Everything' },
  { key: 'change', label: 'Changes' },
  { key: 'read', label: 'Data views' },
  { key: 'view', label: 'Screens' },
  { key: 'session', label: 'Sign-ins' },
  { key: 'autofill', label: 'Kiosk auto-fill' },
  { key: 'failed', label: 'Failed' },
]

const KIND_STYLE = {
  change: { chip: 'bg-purple-50 text-purple-700 border-purple-200', dot: 'bg-purple-500', label: 'Change' },
  read: { chip: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500', label: 'Data view' },
  view: { chip: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500', label: 'Screen' },
  session: { chip: 'bg-green-50 text-green-700 border-green-200', dot: 'bg-green-500', label: 'Sign-in' },
  failed: { chip: 'bg-red-50 text-red-700 border-red-200', dot: 'bg-red-500', label: 'Failed' },
  autofill: { chip: 'bg-slate-50 text-slate-600 border-slate-200', dot: 'bg-slate-400', label: 'Auto-fill' },
  other: { chip: 'bg-gray-100 text-gray-700 border-gray-200', dot: 'bg-gray-400', label: 'Event' },
}

const EVENT_LABELS = {
  'session.login': 'Signed in',
  'session.logout': 'Signed out',
  'session.login_failed': 'Failed sign-in',
  'session.password_reset': 'Reset password',
}

const CLIENT_LABELS = { app: 'WCS Staff app', launcher: 'Kiosk launcher', browser: 'Browser', phone: 'Phone browser', ipad: 'iPad browser', tablet: 'Tablet browser' }

const TZ = 'America/Los_Angeles'
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function rangeStart(key, customStart) {
  const now = new Date()
  if (key === 'custom') return customStart ? new Date(customStart + 'T00:00:00').toISOString() : new Date(now - 7 * 864e5).toISOString()
  if (key === 'today') { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString() }
  const days = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 }[key] || 1
  return new Date(now - days * 864e5).toISOString()
}

function rangeEnd(key, customEnd) {
  if (key === 'custom' && customEnd) return new Date(customEnd + 'T23:59:59.999').toISOString()
  return ''
}

function relTime(iso) {
  const diff = (Date.now() - new Date(iso)) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago'
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago'
  if (diff < 7 * 86400) return Math.floor(diff / 86400) + 'd ago'
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function clockTime(iso) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })
}

function dayKey(iso) {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ })
}

function dayHeading(key) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: TZ })
  const yest = new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: TZ })
  if (key === today) return 'Today'
  if (key === yest) return 'Yesterday'
  return new Date(key + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

function minutes(m) {
  if (!m) return '—'
  if (m < 60) return m + 'm'
  const h = Math.floor(m / 60)
  return h + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '')
}

function staffName(s) {
  if (!s) return null
  return s.display_name || [s.first_name, s.last_name].filter(Boolean).join(' ') || s.email
}

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()
}

function eventLabel(e) {
  if (EVENT_LABELS[e.event_type]) return EVENT_LABELS[e.event_type]
  if (e.metadata?.label) return e.metadata.label
  if (e.label && e.label !== e.event_type) return e.label
  if (e.event_type?.startsWith('view.')) {
    return 'Opened ' + e.event_type.slice(5).replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  }
  return e.event_type
}

function Avatar({ name, size = 'w-8 h-8 text-xs' }) {
  return (
    <span className={`${size} shrink-0 rounded-full bg-bg border border-border flex items-center justify-center font-semibold text-text-primary`}>
      {initials(name)}
    </span>
  )
}

function KindChip({ kind }) {
  const k = KIND_STYLE[kind] || KIND_STYLE.other
  return <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-medium border whitespace-nowrap ${k.chip}`}>{k.label}</span>
}

function Stat({ label, value, sub, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`text-left bg-surface border rounded-xl p-4 transition-colors ${active ? 'border-wcs-red ring-1 ring-wcs-red' : 'border-border hover:border-text-muted'}`}
    >
      <p className="text-2xl font-bold text-text-primary tabular-nums">{value ?? '—'}</p>
      <p className="text-[11px] text-text-muted uppercase tracking-wide mt-1">{label}</p>
      {sub && <p className="text-[11px] text-text-muted mt-0.5">{sub}</p>}
    </button>
  )
}

function DetailRow({ k, children }) {
  if (children === null || children === undefined || children === '') return null
  return (
    <div className="flex gap-3 py-1">
      <span className="w-28 shrink-0 text-text-muted">{k}</span>
      <span className="text-text-primary break-all">{children}</span>
    </div>
  )
}

function EventDetails({ e }) {
  const m = e.metadata || {}
  const summary = m.summary ? Object.entries(m.summary).map(([k, v]) => `${k}: ${v}`).join(' · ') : null
  const query = m.query ? Object.entries(m.query).map(([k, v]) => `${k}=${v}`).join('  ') : null
  const known = new Set(['kind', 'label', 'area', 'area_key', 'verb', 'method', 'route', 'status', 'ok', 'duration_ms', 'resource_id', 'resource_ids', 'fields', 'summary', 'query', 'client', 'impersonating', 'viewing_as_staff_id', 'autofill', 'service', 'returned', 'services'])
  const extra = Object.entries(m).filter(([k]) => !known.has(k))
  return (
    <div className="mt-2 ml-11 rounded-lg bg-bg border border-border p-3 text-xs">
      <DetailRow k="When">{new Date(e.created_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' })}</DetailRow>
      <DetailRow k="Who">{staffName(e.staff) ? `${staffName(e.staff)} (${e.staff.role || 'staff'}) · ${e.staff.email}` : null}</DetailRow>
      {m.impersonating && <DetailRow k="Viewing as">{staffName(e.viewing_as) || m.viewing_as_staff_id}</DetailRow>}
      <DetailRow k="Area">{e.area || m.area}</DetailRow>
      <DetailRow k="Request">{m.method ? <span className="font-mono">{m.method} {m.route}</span> : null}</DetailRow>
      <DetailRow k="Result">{m.status ? `${m.status}${m.ok === false ? ' (failed)' : ''}${m.duration_ms !== undefined ? ` in ${m.duration_ms} ms` : ''}` : null}</DetailRow>
      {m.autofill && (
        <DetailRow k="Auto-fill">
          {m.returned === undefined
            ? 'The kiosk launcher looked up saved logins to fill a sign-in page.'
            : m.returned === 0
              ? `Nothing returned: no saved login${m.service ? ' for ' + m.service : ''}. Repeats are logged once per 12 hours.`
              : `Handed the launcher ${m.returned} saved login${m.returned === 1 ? '' : 's'}${m.services?.length ? ' (' + m.services.join(', ') + ')' : ''} to fill a sign-in page.`}
        </DetailRow>
      )}
      <DetailRow k="Record">{m.resource_id ? <span className="font-mono">{m.resource_id}</span> : null}</DetailRow>
      <DetailRow k="Values">{summary}</DetailRow>
      <DetailRow k="Fields sent">{m.fields?.length ? m.fields.join(', ') : null}</DetailRow>
      <DetailRow k="Filters">{query ? <span className="font-mono">{query}</span> : null}</DetailRow>
      <DetailRow k="Target">{e.target ? <span className="font-mono">{e.target}</span> : null}</DetailRow>
      <DetailRow k="Device">{CLIENT_LABELS[m.client] || m.client || e.hostname}</DetailRow>
      <DetailRow k="IP">{e.ip ? <span className="font-mono">{e.ip}</span> : null}</DetailRow>
      {extra.map(([k, v]) => (
        <DetailRow key={k} k={k.replace(/_/g, ' ')}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</DetailRow>
      ))}
    </div>
  )
}

function FeedRow({ e, open, onToggle, onPickStaff }) {
  const name = staffName(e.staff) || (e.event_type === 'session.login_failed' ? e.target : 'Unknown')
  const m = e.metadata || {}
  return (
    <li className="px-4 py-2.5 border-t border-border first:border-t-0">
      <div className="flex items-center gap-3 cursor-pointer" onClick={onToggle}>
        <Avatar name={name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={ev => { ev.stopPropagation(); if (e.staff_id) onPickStaff(e.staff_id) }}
              className="font-semibold text-sm text-text-primary hover:underline"
            >
              {name}
            </button>
            <KindChip kind={e.kind} />
            <span className="text-sm text-text-primary truncate">{eventLabel(e)}</span>
            {m.summary?.title || m.summary?.name ? (
              <span className="text-xs text-text-muted truncate max-w-[16rem]">“{m.summary.title || m.summary.name}”</span>
            ) : null}
            {m.impersonating && <span className="text-[10px] px-1.5 py-0.5 rounded border border-border text-text-muted">viewing as {staffName(e.viewing_as) || 'another user'}</span>}
          </div>
          <div className="text-[11px] text-text-muted flex gap-2 flex-wrap mt-0.5">
            {e.area && e.kind !== 'session' && <span>{e.area}</span>}
            {m.status && m.ok === false && <span className="text-red-600 font-medium">HTTP {m.status}</span>}
            {m.autofill && m.returned !== undefined && <span>{m.returned === 0 ? 'no login returned' : `${m.returned} login${m.returned === 1 ? '' : 's'} returned`}</span>}
            {m.client === 'app'
              ? <span className="px-1.5 rounded border border-wcs-red text-wcs-red font-medium">WCS Staff app</span>
              : m.client && <span>{CLIENT_LABELS[m.client] || m.client}</span>}
            {e.ip && <span className="font-mono">{e.ip}</span>}
          </div>
        </div>
        <span className="text-xs text-text-muted whitespace-nowrap tabular-nums" title={new Date(e.created_at).toLocaleString()}>
          {clockTime(e.created_at)}
        </span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`w-4 h-4 text-text-muted transition-transform ${open ? 'rotate-180' : ''}`}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </div>
      {open && <EventDetails e={e} />}
    </li>
  )
}

function Feed({ events, loading, loadingMore, nextCursor, onMore, onPickStaff }) {
  const [openId, setOpenId] = useState(null)
  const groups = useMemo(() => {
    const out = []
    for (const e of events) {
      const k = dayKey(e.created_at)
      if (!out.length || out[out.length - 1].key !== k) out.push({ key: k, items: [] })
      out[out.length - 1].items.push(e)
    }
    return out
  }, [events])

  if (loading) return <p className="loading-card mx-auto block my-6">Loading…</p>
  if (!events.length) return <p className="empty-card mx-auto block my-6">No activity matches these filters</p>
  return (
    <div className="space-y-4">
      {groups.map(g => (
        <div key={g.key} className="bg-surface border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-2 bg-bg/60 border-b border-border flex justify-between text-xs font-semibold text-text-muted uppercase tracking-wide">
            <span>{dayHeading(g.key)}</span>
            <span>{g.items.length} event{g.items.length === 1 ? '' : 's'}</span>
          </div>
          <ul>
            {g.items.map(e => (
              <FeedRow key={e.id} e={e} open={openId === e.id} onToggle={() => setOpenId(openId === e.id ? null : e.id)} onPickStaff={onPickStaff} />
            ))}
          </ul>
        </div>
      ))}
      {nextCursor && (
        <button
          onClick={onMore}
          disabled={loadingMore}
          className="w-full py-2.5 text-sm font-semibold rounded-xl border border-border bg-surface text-text-muted hover:text-text-primary disabled:opacity-50"
        >
          {loadingMore ? 'Loading…' : 'Load older activity'}
        </button>
      )}
    </div>
  )
}

const PEOPLE_COLS = [
  { key: 'name', label: 'Person' },
  { key: 'last_seen', label: 'Last active' },
  { key: 'events', label: 'Events', num: true },
  { key: 'changes', label: 'Changes', num: true },
  { key: 'reads', label: 'Data views', num: true },
  { key: 'views', label: 'Screens', num: true },
  { key: 'sessions', label: 'Sessions', num: true },
  { key: 'active_minutes', label: 'Active time', num: true },
  { key: 'days_active', label: 'Days', num: true },
  { key: 'failed', label: 'Failed', num: true },
]

function People({ people, staff, locationStaffIds, onPickStaff }) {
  const [sort, setSort] = useState({ key: 'events', dir: -1 })
  const [showIdle, setShowIdle] = useState(false)

  const rows = useMemo(() => {
    const seen = new Set(people.map(p => p.staff_id))
    const active = people.map(p => ({ ...p, name: staffName(p.staff) || 'Unknown' }))
    const idle = showIdle
      ? staff
          .filter(s => s.is_active !== false && !seen.has(s.id) && (!locationStaffIds || locationStaffIds.has(s.id)))
          .map(s => ({ staff_id: s.id, staff: s, name: staffName(s), idle: true, events: 0, changes: 0, reads: 0, views: 0, sessions: 0, active_minutes: 0, days_active: 0, failed: 0, top_areas: [] }))
      : []
    const all = [...active, ...idle]
    const { key, dir } = sort
    return all.sort((a, b) => {
      const av = a[key] ?? ''
      const bv = b[key] ?? ''
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir
      return String(av).localeCompare(String(bv)) * dir
    })
  }, [people, staff, sort, showIdle, locationStaffIds])

  const idleCount = useMemo(() => {
    const seen = new Set(people.map(p => p.staff_id))
    return staff.filter(s => s.is_active !== false && !seen.has(s.id) && (!locationStaffIds || locationStaffIds.has(s.id))).length
  }, [people, staff, locationStaffIds])

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm text-text-muted">
        <input type="checkbox" checked={showIdle} onChange={e => setShowIdle(e.target.checked)} />
        Also show active staff with no activity in this range ({idleCount})
      </label>
      <div className="bg-surface border border-border rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-bg/50">
            <tr className="text-left text-[11px] uppercase tracking-wide text-text-muted">
              {PEOPLE_COLS.map(c => (
                <th key={c.key} className={`px-3 py-3 whitespace-nowrap ${c.num ? 'text-right' : ''}`}>
                  <button onClick={() => setSort(s => ({ key: c.key, dir: s.key === c.key ? -s.dir : (c.num || c.key === 'last_seen' ? -1 : 1) }))} className="hover:text-text-primary">
                    {c.label}{sort.key === c.key ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
              <th className="px-3 py-3">Mostly in</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(p => (
              <tr key={p.staff_id} onClick={() => onPickStaff(p.staff_id)} className={`border-t border-border cursor-pointer hover:bg-bg/60 ${p.idle ? 'opacity-60' : ''}`}>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <Avatar name={p.name} size="w-7 h-7 text-[10px]" />
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary truncate">{p.name}</p>
                      <p className="text-[11px] text-text-muted truncate">{p.staff?.role || ''}{p.last_client ? ' · ' + (CLIENT_LABELS[p.last_client] || p.last_client) : ''}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-xs text-text-muted whitespace-nowrap" title={p.last_event || ''}>
                  {p.last_seen ? relTime(p.last_seen) : 'No activity'}
                  {p.last_event && <p className="truncate max-w-[12rem]">{p.last_event}</p>}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{p.events}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{p.changes}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{p.reads}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{p.views}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{p.sessions}</td>
                <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{minutes(p.active_minutes)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{p.days_active}</td>
                <td className={`px-3 py-2.5 text-right tabular-nums ${p.failed ? 'text-red-600 font-semibold' : ''}`}>{p.failed}</td>
                <td className="px-3 py-2.5 text-xs text-text-muted">{(p.top_areas || []).map(a => a.key).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-text-muted">A session is a run of activity with no gap longer than 30 minutes. Active time adds up those runs, so it is an estimate.</p>
    </div>
  )
}

function Panel({ title, sub, children }) {
  return (
    <div className="bg-surface border border-border rounded-xl p-4">
      <p className="text-sm font-semibold text-text-primary">{title}</p>
      {sub && <p className="text-[11px] text-text-muted mb-3">{sub}</p>}
      {children}
    </div>
  )
}

// Single-series daily bars with a hover readout.
function DailyBars({ days }) {
  const [hover, setHover] = useState(null)
  if (!days.length) return <p className="text-xs text-text-muted">No data</p>
  const max = Math.max(...days.map(d => d.total), 1)
  const h = hover !== null ? days[hover] : days[days.length - 1]
  return (
    <div>
      <p className="text-xs text-text-muted mb-2 h-4">
        <span className="font-semibold text-text-primary">{dayHeading(h.day)}</span>
        {' · '}{h.total} events · {h.staff} people · {h.change || 0} changes · {h.read || 0} data views · {h.view || 0} screens{h.failed ? ` · ${h.failed} failed` : ''}
      </p>
      <div className="flex items-end gap-[2px] h-40" onMouseLeave={() => setHover(null)}>
        {days.map((d, i) => (
          <div key={d.day} className="flex-1 h-full flex items-end cursor-default" onMouseEnter={() => setHover(i)}>
            <div
              className="w-full rounded-t-[4px]"
              style={{ height: `${Math.max(2, (d.total / max) * 100)}%`, background: 'var(--color-wcs-red)', opacity: hover === null || hover === i ? 1 : 0.45 }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[10px] text-text-muted mt-1">
        <span>{new Date(days[0].day + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
        <span>{new Date(days[days.length - 1].day + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
      </div>
    </div>
  )
}

function hourLabel(h) {
  return h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : (h - 12) + 'p'
}

// Day-of-week × hour heatmap, one hue light→dark.
function Heatmap({ grid }) {
  const [hover, setHover] = useState(null)
  const max = Math.max(...grid.flat(), 1)
  return (
    <div>
      <p className="text-xs text-text-muted mb-2 h-4">
        {hover ? <><span className="font-semibold text-text-primary">{DOW[hover.d]} {hourLabel(hover.h)}</span> · {grid[hover.d][hover.h]} events</> : 'Hover a cell for the count (Pacific time)'}
      </p>
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: '2.25rem repeat(24, minmax(0, 1fr))' }} onMouseLeave={() => setHover(null)}>
        {grid.map((row, d) => [
          <span key={'l' + d} className="text-[10px] text-text-muted self-center">{DOW[d]}</span>,
          ...row.map((v, h) => (
            <div
              key={d + '-' + h}
              onMouseEnter={() => setHover({ d, h })}
              className={`h-5 rounded-[3px] border ${hover && hover.d === d && hover.h === h ? 'border-text-primary' : 'border-transparent'}`}
              style={{ background: v ? 'var(--color-wcs-red)' : 'var(--color-bg)', opacity: v ? 0.15 + 0.85 * (v / max) : 1 }}
            />
          )),
        ])}
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={'h' + h} className="text-[9px] text-text-muted text-center">{h % 3 === 0 ? hourLabel(h) : ''}</span>
        ))}
      </div>
    </div>
  )
}

function RankBars({ items, onPick }) {
  if (!items?.length) return <p className="text-xs text-text-muted">No data</p>
  const max = Math.max(...items.map(i => i.count), 1)
  return (
    <ul className="space-y-1.5">
      {items.map(i => (
        <li key={i.key}>
          <button onClick={onPick ? () => onPick(i.key) : undefined} className={`w-full text-left ${onPick ? 'hover:opacity-80' : 'cursor-default'}`}>
            <div className="flex justify-between text-xs mb-0.5">
              <span className="text-text-primary truncate pr-2">{EVENT_LABELS[i.key] || i.key}</span>
              <span className="text-text-muted tabular-nums">{i.count}</span>
            </div>
            <div className="h-2 rounded-full bg-bg overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${(i.count / max) * 100}%`, background: 'var(--color-wcs-red)' }} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Insights({ stats, onPickArea }) {
  if (!stats) return <p className="loading-card mx-auto block my-6">Loading…</p>
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="lg:col-span-2">
        <Panel title="Activity by day" sub="All events per day in the selected range">
          <DailyBars days={stats.by_day || []} />
        </Panel>
      </div>
      <div className="lg:col-span-2">
        <Panel title="When people are working" sub="Events by day of week and hour">
          <Heatmap grid={stats.heatmap || Array.from({ length: 7 }, () => Array(24).fill(0))} />
        </Panel>
      </div>
      <Panel title="Busiest areas" sub="Click one to filter the feed">
        <RankBars items={stats.top_areas} onPick={onPickArea} />
      </Panel>
      <Panel title="Most common actions" sub="Writes, failures and other recorded actions">
        <RankBars items={stats.top_actions} />
      </Panel>
    </div>
  )
}

export default function AuditLogAdmin() {
  const [tab, setTab] = useState('feed')
  const [range, setRange] = useState('24h')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [staffFilter, setStaffFilter] = useState('')
  const [locationFilter, setLocationFilter] = useState('')
  const [kind, setKind] = useState('')
  const [area, setArea] = useState('')
  const [client, setClient] = useState('')
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [live, setLive] = useState(false)

  const [events, setEvents] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [stats, setStats] = useState(null)
  const [staff, setStaff] = useState([])
  const [locations, setLocations] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const reqId = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    getStaff().then(r => setStaff(r.staff || [])).catch(() => {})
    getLocations().then(r => setLocations(r.locations || [])).catch(() => {})
  }, [])

  const params = useMemo(() => ({
    start_date: rangeStart(range, customStart),
    end_date: rangeEnd(range, customEnd),
    staff_id: staffFilter,
    location_id: locationFilter,
    kind,
    area,
    client,
    q: debounced,
  }), [range, customStart, customEnd, staffFilter, locationFilter, kind, area, client, debounced])

  const toQs = p => new URLSearchParams(Object.entries(p).filter(([, v]) => v)).toString()

  const load = useCallback((quiet = false) => {
    const id = ++reqId.current
    if (!quiet) setLoading(true)
    setError('')
    // Stats ignore kind/area so the KPI tiles always show the whole picture.
    const statsParams = { ...params, kind: '', area: '' }
    Promise.all([
      api('/audit-log?limit=100&' + toQs(params)),
      api('/audit-log/stats?' + toQs(statsParams)),
    ])
      .then(([ev, st]) => {
        if (id !== reqId.current) return
        setEvents(ev.events || [])
        setNextCursor(ev.next_cursor || null)
        setStats(st)
      })
      .catch(err => { if (id === reqId.current) setError(err.message || 'Failed to load') })
      .finally(() => { if (id === reqId.current) setLoading(false) })
  }, [params])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!live) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(true) }, 20000)
    return () => clearInterval(t)
  }, [live, load])

  function loadMore() {
    if (!nextCursor) return
    setLoadingMore(true)
    api('/audit-log?limit=100&' + toQs({ ...params, before: nextCursor }))
      .then(r => {
        setEvents(prev => [...prev, ...(r.events || [])])
        setNextCursor(r.next_cursor || null)
      })
      .catch(err => setError(err.message || 'Failed to load'))
      .finally(() => setLoadingMore(false))
  }

  async function exportCsv() {
    setExporting(true)
    try { await downloadActivityCsv(params) } catch (err) { setError(err.message) } finally { setExporting(false) }
  }

  function pickStaff(id) {
    setStaffFilter(id)
    setTab('feed')
  }

  function clearFilters() {
    setStaffFilter(''); setLocationFilter(''); setKind(''); setArea(''); setClient(''); setSearch('')
  }

  const locationStaffIds = useMemo(() => {
    if (!locationFilter) return null
    return new Set(staff.filter(s => (s.locations || []).some(l => (l.id || l.location_id) === locationFilter)).map(s => s.id))
  }, [locationFilter, staff])

  const selectedStaff = staff.find(s => s.id === staffFilter)
  const t = stats?.totals || {}
  const selectCls = 'px-3 py-2 rounded-lg border border-border bg-bg text-text-primary text-sm focus:outline-none focus:border-wcs-red'
  const anyFilter = staffFilter || locationFilter || kind || area || client || search

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* Range + actions */}
      <div className="bg-surface border border-border rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border border-border overflow-hidden">
          {RANGES.map(r => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`px-3 py-1.5 text-sm ${range === r.key ? 'bg-wcs-red text-white font-semibold' : 'bg-bg text-text-muted hover:text-text-primary'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        {range === 'custom' && (
          <div className="flex items-center gap-2 text-sm">
            <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} className={selectCls} />
            <span className="text-text-muted">to</span>
            <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} className={selectCls} />
          </div>
        )}
        <div className="flex-1" />
        <label className="flex items-center gap-2 text-sm text-text-muted cursor-pointer">
          <input type="checkbox" checked={live} onChange={e => setLive(e.target.checked)} />
          <span className="flex items-center gap-1.5">
            {live && <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />}
            Live
          </span>
        </label>
        <button onClick={() => load()} className="px-3 py-1.5 text-sm font-semibold rounded-lg border border-border bg-bg text-text-muted hover:text-text-primary">Refresh</button>
        <button onClick={exportCsv} disabled={exporting} className="px-3 py-1.5 text-sm font-semibold rounded-lg border border-border bg-bg text-text-muted hover:text-text-primary disabled:opacity-50">
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>

      {/* KPI tiles (click to filter) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat label="Active people" value={t.active_staff} sub={t.sessions ? `${t.sessions} sessions` : null} active={tab === 'people'} onClick={() => setTab('people')} />
        <Stat label="Changes" value={t.changes} sub="creates, edits, deletes" active={kind === 'change'} onClick={() => { setKind(kind === 'change' ? '' : 'change'); setTab('feed') }} />
        <Stat label="Data views" value={t.reads} sub={t.autofill ? `+ ${t.autofill} kiosk auto-fill` : 'reports, exports, HR, vault'} active={kind === 'read'} onClick={() => { setKind(kind === 'read' ? '' : 'read'); setTab('feed') }} />
        <Stat label="Screens opened" value={t.views} active={kind === 'view'} onClick={() => { setKind(kind === 'view' ? '' : 'view'); setTab('feed') }} />
        <Stat label="Sign-ins" value={t.logins} active={kind === 'session'} onClick={() => { setKind(kind === 'session' ? '' : 'session'); setTab('feed') }} />
        <Stat label="Failed" value={t.failed} sub={t.failed_logins ? `${t.failed_logins} failed sign-ins` : 'errors & denied'} active={kind === 'failed'} onClick={() => { setKind(kind === 'failed' ? '' : 'failed'); setTab('feed') }} />
      </div>

      {/* Filters */}
      <div className="bg-surface border border-border rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            placeholder="Search actions, records, IPs…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-border bg-bg text-text-primary text-sm focus:outline-none focus:border-wcs-red"
          />
          <select value={staffFilter} onChange={e => setStaffFilter(e.target.value)} className={selectCls}>
            <option value="">All people</option>
            {staff.map(s => <option key={s.id} value={s.id}>{staffName(s)}</option>)}
          </select>
          <select value={locationFilter} onChange={e => setLocationFilter(e.target.value)} className={selectCls}>
            <option value="">All clubs</option>
            {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <select value={area} onChange={e => setArea(e.target.value)} className={selectCls}>
            <option value="">All areas</option>
            {(stats?.areas || []).filter(a => a !== 'Sign-in').map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <select value={client} onChange={e => setClient(e.target.value)} className={selectCls}>
            <option value="">All devices</option>
            {Object.entries(CLIENT_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          {anyFilter && (
            <button onClick={clearFilters} className="text-sm text-wcs-red hover:underline">Clear filters</button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {KINDS.map(k => (
            <button
              key={k.key}
              onClick={() => setKind(k.key)}
              className={`px-3 py-1 rounded-full text-xs border ${kind === k.key ? 'bg-text-primary text-surface border-text-primary font-semibold' : 'border-border text-text-muted hover:text-text-primary'}`}
            >
              {k.key && <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle ${KIND_STYLE[k.key].dot}`} />}
              {k.label}
            </button>
          ))}
        </div>
        {selectedStaff && (
          <div className="flex items-center gap-3 pt-1">
            <Avatar name={staffName(selectedStaff)} size="w-10 h-10 text-sm" />
            <div className="text-sm">
              <p className="font-semibold text-text-primary">{staffName(selectedStaff)}</p>
              <p className="text-xs text-text-muted">
                {selectedStaff.role} · {selectedStaff.email}
                {stats?.people?.[0] && stats.people[0].staff_id === selectedStaff.id && (
                  <> · {stats.people[0].sessions} sessions · {minutes(stats.people[0].active_minutes)} active · last seen {relTime(stats.people[0].last_seen)}</>
                )}
              </p>
            </div>
          </div>
        )}
      </div>

      {error && <p className="text-sm text-wcs-red">{error}</p>}
      {stats?.truncated && <p className="text-xs text-text-muted">Totals cover the newest 50,000 events in this range.</p>}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border">
        {[['feed', 'Feed'], ['people', 'People'], ['insights', 'Insights']].map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm -mb-px border-b-2 ${tab === k ? 'border-wcs-red text-text-primary font-semibold' : 'border-transparent text-text-muted hover:text-text-primary'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'feed' && (
        <Feed events={events} loading={loading} loadingMore={loadingMore} nextCursor={nextCursor} onMore={loadMore} onPickStaff={pickStaff} />
      )}
      {tab === 'people' && (
        loading && !stats
          ? <p className="loading-card mx-auto block my-6">Loading…</p>
          : <People people={stats?.people || []} staff={staff} locationStaffIds={locationStaffIds} onPickStaff={pickStaff} />
      )}
      {tab === 'insights' && <Insights stats={stats} onPickArea={a => { setArea(a); setTab('feed') }} />}

      <p className="text-[11px] text-text-muted leading-relaxed">
        Recorded automatically: sign-ins (and failed attempts), every screen opened in the portal, every create, edit and delete made by a signed-in user,
        and every view of reports, analytics, exports, HR files and the credential vault (once per person per minute). Passwords, tokens and free-text bodies are never stored.
      </p>
    </div>
  )
}
