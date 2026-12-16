import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { holidaysFor } from './holidays'
import { Modal, Field, ErrorNote, Tabs, inputCls, btnPrimary, btnGhost, cardCls, fmtMoney, useHubMeta, clubName, ymd } from './ui'

// ---------- constants ----------

const KIND_COLORS = {
  campaign: '#C8102E', social_post: '#7c3aed', email: '#0284c7', sms: '#0891b2', promo: '#ea580c', event: '#16a34a',
  photo_shoot: '#db2777', video_shoot: '#be185d', print: '#854d0e', ad_launch: '#2563eb', blog: '#0d9488',
  deadline: '#dc2626', meeting: '#64748b', holiday: '#a16207', other: '#71717a',
}
const CHANNEL_COLORS = {
  meta: '#1877f2', instagram: '#d62976', facebook: '#1877f2', google: '#f59e0b', tiktok: '#111827', youtube: '#ff0000',
  email: '#0284c7', sms: '#0891b2', web: '#0d9488', print: '#854d0e', in_club: '#16a34a', radio: '#9333ea', outdoor: '#65a30d', other: '#71717a',
}
const STATUS_COLORS = { idea: '#a1a1aa', planned: '#3b82f6', in_progress: '#f59e0b', scheduled: '#8b5cf6', live: '#16a34a', done: '#15803d', cancelled: '#d4d4d8' }
const SOURCE_META = {
  own: { label: 'Marketing calendar', color: '#C8102E' },
  tracker: { label: 'Marketing Tracker', color: '#0ea5e9' },
  needs: { label: 'Needs list (due)', color: '#f97316' },
  projects: { label: 'Project tasks (due)', color: '#6366f1' },
  google_ads: { label: 'Google Ads flights', color: '#f59e0b' },
  social: { label: 'Social posts', color: '#d62976' },
  holiday: { label: 'Holidays & moments', color: '#a16207' },
}
const CLUB_PALETTE = ['#C8102E', '#2563eb', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#db2777', '#65a30d', '#854d0e', '#475569']
const VIEWS = [
  { key: 'month', label: 'Month' }, { key: 'week', label: 'Week' }, { key: 'day', label: 'Day' },
  { key: 'agenda', label: 'Agenda' }, { key: 'timeline', label: 'Timeline' }, { key: 'year', label: 'Year' },
]
const label = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())
const PREFS_KEY = 'wcs-mkt-calendar'
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const HOURS = Array.from({ length: 18 }, (_, i) => i + 5) // 5am-10pm

// ---------- date helpers (local time) ----------

const parseDay = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const startOfWeek = (d) => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -d.getDay())
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1)
const dayKeyOf = (iso) => ymd(new Date(iso))
const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

// Every day key an item covers (capped so a bad end date cannot blow up a view).
function itemDays(it) {
  const s = parseDay(dayKeyOf(it.starts_at))
  const e = it.ends_at ? parseDay(dayKeyOf(it.ends_at)) : s
  const out = []
  for (let d = s, i = 0; d <= e && i < 120; d = addDays(d, 1), i++) out.push(ymd(d))
  return out
}

function viewRange(view, cursor) {
  if (view === 'month') { const s = startOfWeek(startOfMonth(cursor)); return [s, addDays(s, 41)] }
  if (view === 'week') { const s = startOfWeek(cursor); return [s, addDays(s, 6)] }
  if (view === 'day') return [cursor, cursor]
  if (view === 'agenda') return [cursor, addDays(cursor, 59)]
  if (view === 'timeline') return [startOfMonth(cursor), new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0)]
  return [new Date(cursor.getFullYear(), 0, 1), new Date(cursor.getFullYear(), 11, 31)]
}

function readPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') } catch { return {} }
}

// ---------- component ----------

export default function MarketingCalendar() {
  const meta = useHubMeta()
  const saved = useMemo(readPrefs, [])
  const [view, setView] = useState(saved.view || 'month')
  const [cursor, setCursor] = useState(() => new Date())
  const [colorBy, setColorBy] = useState(saved.colorBy || 'kind')
  const [sources, setSources] = useState({ own: true, tracker: true, needs: true, projects: true, google_ads: false, social: true, holiday: true, ...(saved.sources || {}) })
  const [hidden, setHidden] = useState(saved.hidden || { kind: [], channel: [], status: ['cancelled'], club: [] })
  const [q, setQ] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [data, setData] = useState({ events: [], overlays: [] })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(null)
  const [peek, setPeek] = useState(null)
  const dragRef = useRef(null)

  useEffect(() => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ view, colorBy, sources, hidden })) } catch { /* private mode */ }
  }, [view, colorBy, sources, hidden])

  const [from, to] = viewRange(view, cursor)
  const fromKey = ymd(from), toKey = ymd(to)
  const load = useCallback(() => {
    setLoading(true); setError('')
    marketingHub.calendar({ from: fromKey, to: toKey, ads: sources.google_ads ? '1' : undefined })
      .then(setData).catch(e => setError(e.message)).finally(() => setLoading(false))
  }, [fromKey, toKey, sources.google_ads])
  useEffect(() => { load() }, [load])

  const clubIndex = useMemo(() => Object.fromEntries((meta?.clubs || []).map((c, i) => [c.slug, i])), [meta])

  // Every item in one shape.
  const items = useMemo(() => {
    const out = []
    if (sources.own) for (const e of data.events) out.push({ ...e, src: 'own', key: e.id + '|' + e.occurrence })
    for (const o of data.overlays) if (sources[o.source]) out.push({ ...o, src: o.source, key: o.source + '|' + o.id })
    if (sources.holiday) {
      for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
        for (const h of holidaysFor(y)) {
          if (h.date < fromKey || h.date > toKey) continue
          out.push({ key: 'h|' + h.date + h.title, src: 'holiday', title: h.title, kind: 'holiday', starts_at: h.date + 'T12:00:00Z', all_day: true, location_slugs: [], major: h.major })
        }
      }
    }
    const needle = q.trim().toLowerCase()
    return out.filter(it => {
      if (it.src === 'own') {
        if (hidden.kind.includes(it.kind) || hidden.status.includes(it.status)) return false
        if (it.channel && hidden.channel.includes(it.channel)) return false
      }
      if (hidden.club.length && it.location_slugs?.length && it.location_slugs.every(s => hidden.club.includes(s))) return false
      if (needle && !`${it.title} ${it.description || ''} ${(it.tags || []).join(' ')} ${it.owner_name || ''}`.toLowerCase().includes(needle)) return false
      return true
    }).sort((a, b) => (a.all_day === b.all_day ? a.starts_at.localeCompare(b.starts_at) : a.all_day ? -1 : 1))
  }, [data, sources, hidden, q, from, to, fromKey, toKey])

  const byDay = useMemo(() => {
    const m = {}
    for (const it of items) for (const k of itemDays(it)) (m[k] = m[k] || []).push(it)
    return m
  }, [items])

  const colorOf = useCallback((it) => {
    if (it.src !== 'own') return SOURCE_META[it.src]?.color || '#71717a'
    if (it.color) return it.color
    if (colorBy === 'channel') return CHANNEL_COLORS[it.channel] || '#71717a'
    if (colorBy === 'status') return STATUS_COLORS[it.status] || '#71717a'
    if (colorBy === 'club') return it.location_slugs?.length === 1 ? CLUB_PALETTE[(clubIndex[it.location_slugs[0]] || 0) % CLUB_PALETTE.length] : '#475569'
    if (colorBy === 'source') return SOURCE_META.own.color
    return KIND_COLORS[it.kind] || '#71717a'
  }, [colorBy, clubIndex])

  // Navigation
  const step = (dir) => {
    const c = new Date(cursor)
    if (view === 'month' || view === 'timeline') c.setMonth(c.getMonth() + dir, 1)
    else if (view === 'week') c.setDate(c.getDate() + 7 * dir)
    else if (view === 'day') c.setDate(c.getDate() + dir)
    else if (view === 'agenda') c.setDate(c.getDate() + 30 * dir)
    else c.setFullYear(c.getFullYear() + dir)
    setCursor(c)
  }
  const newAt = (dayKey, hour) => setEditing({
    starts_at: hour == null ? dayKey + 'T12:00:00Z' : new Date(parseDay(dayKey).setHours(hour)).toISOString(),
    all_day: hour == null,
  })

  // Keyboard shortcuts (ignored while typing).
  useEffect(() => {
    const onKey = (e) => {
      if (editing || /input|textarea|select/i.test(e.target.tagName) || e.metaKey || e.ctrlKey) return
      const k = e.key.toLowerCase()
      if (k === 't') setCursor(new Date())
      else if (k === 'arrowleft' || k === 'j') step(-1)
      else if (k === 'arrowright' || k === 'k') step(1)
      else if (k === 'n') newAt(ymd(cursor))
      else if (k === 'm') setView('month')
      else if (k === 'w') setView('week')
      else if (k === 'd') setView('day')
      else if (k === 'a') setView('agenda')
      else if (k === 'l') setView('timeline')
      else if (k === 'y') setView('year')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Drag an own event to another day: the whole series moves by the same number of days.
  async function dropOn(dayKey) {
    const it = dragRef.current
    dragRef.current = null
    if (!it || it.src !== 'own') return
    const delta = Math.round((parseDay(dayKey) - parseDay(dayKeyOf(it.starts_at))) / 86400000)
    if (!delta) return
    const move = (iso) => (iso ? new Date(new Date(iso).getTime() + delta * 86400000).toISOString() : null)
    try {
      await marketingHub.updateEvent(it.id, { starts_at: move(it.series_starts_at || it.starts_at), ends_at: move(it.series_ends_at || it.ends_at) })
      load()
    } catch (e) { setError(e.message) }
  }

  const open = (it) => (it.src === 'own' ? setEditing(it) : setPeek(it))
  const chipProps = { colorOf, onOpen: open, dragRef }

  const title = view === 'year' ? String(cursor.getFullYear())
    : view === 'day' ? cursor.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : view === 'week' ? `${from.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${to.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
    : view === 'agenda' ? `From ${cursor.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
    : cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  const ownInView = items.filter(i => i.src === 'own')
  const budgetInView = ownInView.reduce((t, i) => t + Number(i.budget || 0), 0)
  const hiddenCount = Object.values(hidden).reduce((t, a) => t + a.length, 0)

  return (
    <div className="mkt-calendar">
      {/* Toolbar */}
      <div className={`${cardCls} px-4 py-3 mb-3 flex items-center gap-2 flex-wrap print:hidden`}>
        <button type="button" className={btnGhost} onClick={() => setCursor(new Date())}>Today</button>
        <button type="button" className={btnGhost} onClick={() => step(-1)} aria-label="Previous">‹</button>
        <button type="button" className={btnGhost} onClick={() => step(1)} aria-label="Next">›</button>
        <h2 className="text-lg font-bold text-text-primary mx-1">{title}</h2>
        <input type="date" className={`${inputCls} !w-auto !py-1 text-xs`} value={ymd(cursor)} onChange={e => e.target.value && setCursor(parseDay(e.target.value))} title="Jump to date" />
        {loading && <span className="text-xs text-text-muted">Loading…</span>}
        <div className="ml-auto flex items-center gap-2 flex-wrap">
          <input className={`${inputCls} !w-44 !py-1.5 text-xs`} placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} />
          <Tabs value={view} onChange={setView} tabs={VIEWS} />
          <button type="button" className={btnGhost} onClick={() => setShowFilters(s => !s)}>Filters{hiddenCount ? ` (${hiddenCount})` : ''}</button>
          <button type="button" className={btnGhost} onClick={() => exportIcs(items, fromKey, toKey, meta)}>Export .ics</button>
          <button type="button" className={btnGhost} onClick={() => window.print()}>Print</button>
          <button type="button" className={btnPrimary} onClick={() => newAt(ymd(cursor))}>+ New</button>
        </div>
      </div>
      <ErrorNote error={error} />

      <div className="flex gap-3 items-start">
        <div className="flex-1 min-w-0">
          {view === 'month' && <MonthView cursor={cursor} from={from} byDay={byDay} onNew={newAt} onDrop={dropOn} onDay={k => { setCursor(parseDay(k)); setView('day') }} {...chipProps} />}
          {(view === 'week' || view === 'day') && <TimeGrid days={view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(from, i)) : [cursor]} byDay={byDay} onNew={newAt} onDrop={dropOn} {...chipProps} />}
          {view === 'agenda' && <AgendaView from={from} to={to} byDay={byDay} meta={meta} {...chipProps} />}
          {view === 'timeline' && <TimelineView from={from} to={to} items={items} meta={meta} {...chipProps} />}
          {view === 'year' && <YearView year={cursor.getFullYear()} byDay={byDay} onDay={k => { setCursor(parseDay(k)); setView('day') }} />}
        </div>

        {/* Side panel: legend, sources, stats, filters */}
        <aside className={`${showFilters ? 'block' : 'hidden xl:block'} w-64 shrink-0 space-y-3 print:hidden`}>
          <div className={`${cardCls} p-3`}>
            <p className="text-[11px] font-bold uppercase tracking-[0.6px] text-text-muted mb-2">Show</p>
            {Object.entries(SOURCE_META).map(([k, s]) => (
              <label key={k} className="flex items-center gap-2 text-xs py-0.5 text-text-primary">
                <input type="checkbox" checked={!!sources[k]} onChange={e => setSources(p => ({ ...p, [k]: e.target.checked }))} />
                <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />{s.label}
              </label>
            ))}
          </div>
          <div className={`${cardCls} p-3`}>
            <p className="text-[11px] font-bold uppercase tracking-[0.6px] text-text-muted mb-2">Color by</p>
            <select className={`${inputCls} !py-1 text-xs`} value={colorBy} onChange={e => setColorBy(e.target.value)}>
              {['kind', 'channel', 'status', 'club', 'source'].map(c => <option key={c} value={c}>{label(c)}</option>)}
            </select>
          </div>
          <div className={`${cardCls} p-3`}>
            <p className="text-[11px] font-bold uppercase tracking-[0.6px] text-text-muted mb-2">In view</p>
            <p className="text-xs text-text-primary">{ownInView.length} planned items · {items.length - ownInView.length} other</p>
            {budgetInView > 0 && <p className="text-xs text-text-primary">Event budgets {fmtMoney(budgetInView)}</p>}
            <div className="mt-2 space-y-0.5">
              {Object.entries(ownInView.reduce((m, i) => { m[i.kind] = (m[i.kind] || 0) + 1; return m }, {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
                <div key={k} className="flex items-center justify-between text-xs"><span className="flex items-center gap-1.5 capitalize"><span className="w-2 h-2 rounded-full" style={{ background: KIND_COLORS[k] }} />{label(k)}</span><span className="text-text-muted">{n}</span></div>
              ))}
            </div>
          </div>
          <FilterGroup title="Types" values={meta?.eventKinds || []} hidden={hidden.kind} colors={KIND_COLORS} onChange={v => setHidden(p => ({ ...p, kind: v }))} />
          <FilterGroup title="Channels" values={meta?.channels || []} hidden={hidden.channel} colors={CHANNEL_COLORS} onChange={v => setHidden(p => ({ ...p, channel: v }))} />
          <FilterGroup title="Status" values={meta?.eventStatuses || []} hidden={hidden.status} colors={STATUS_COLORS} onChange={v => setHidden(p => ({ ...p, status: v }))} />
          <FilterGroup title="Clubs" values={(meta?.clubs || []).map(c => c.slug)} labels={Object.fromEntries((meta?.clubs || []).map(c => [c.slug, c.name]))} hidden={hidden.club} onChange={v => setHidden(p => ({ ...p, club: v }))} />
          <p className="text-[11px] text-text-muted px-1">Keys: T today · ←/→ move · N new · M W D A L Y switch view. Drag an item to another day to move it.</p>
        </aside>
      </div>

      {editing && <EventModal event={editing} meta={meta} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {peek && <PeekModal item={peek} meta={meta} onClose={() => setPeek(null)} />}
    </div>
  )
}

function FilterGroup({ title, values, hidden, onChange, colors = {}, labels = {} }) {
  if (!values.length) return null
  return (
    <div className={`${cardCls} p-3`}>
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-[11px] font-bold uppercase tracking-[0.6px] text-text-muted">{title}</p>
        <button type="button" className="text-[10px] font-semibold text-wcs-red" onClick={() => onChange(hidden.length ? [] : [...values])}>{hidden.length ? 'All' : 'None'}</button>
      </div>
      <div className="flex flex-wrap gap-1">
        {values.map(v => {
          const off = hidden.includes(v)
          return (
            <button key={v} type="button" onClick={() => onChange(off ? hidden.filter(x => x !== v) : [...hidden, v])}
              className={`px-2 py-0.5 rounded-full text-[11px] border capitalize flex items-center gap-1 ${off ? 'border-border text-text-muted line-through opacity-60' : 'border-border text-text-primary bg-bg'}`}>
              {colors[v] && <span className="w-1.5 h-1.5 rounded-full" style={{ background: colors[v] }} />}{labels[v] || label(v)}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ---------- chips ----------

function Chip({ it, colorOf, onOpen, dragRef, compact }) {
  const c = colorOf(it)
  const done = it.status === 'done' || it.status === 'complete' || it.status === 'cancelled'
  const checklist = Array.isArray(it.checklist) && it.checklist.length ? ` ${it.checklist.filter(x => x.done).length}/${it.checklist.length}` : ''
  return (
    <button
      type="button"
      draggable={it.src === 'own'}
      onDragStart={() => { dragRef.current = it }}
      onClick={(e) => { e.stopPropagation(); onOpen(it) }}
      title={`${it.title}${it.src !== 'own' ? ' · ' + SOURCE_META[it.src]?.label : ''}`}
      className={`w-full text-left truncate rounded px-1.5 ${compact ? 'py-0 text-[10px]' : 'py-0.5 text-[11px]'} font-medium leading-snug ${done ? 'opacity-50 line-through' : ''} ${it.src === 'own' ? 'text-white' : 'border'}`}
      style={it.src === 'own' ? { background: c } : { borderColor: c, color: c, background: c + '14' }}
    >
      {!it.all_day && <span className="opacity-80 mr-1">{fmtTime(it.starts_at)}</span>}
      {it.priority === 'high' || it.priority === 'urgent' ? '! ' : ''}{it.title}{checklist && <span className="opacity-80">{checklist}</span>}
    </button>
  )
}

// ---------- views ----------

function MonthView({ cursor, from, byDay, onNew, onDrop, onDay, ...chip }) {
  const today = ymd(new Date())
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i))
  const [over, setOver] = useState(null)
  return (
    <div className={`${cardCls} overflow-hidden`}>
      <div className="grid grid-cols-7 border-b border-border bg-bg/60">
        {DOW.map(d => <div key={d} className="px-2 py-1.5 text-[11px] font-bold uppercase tracking-[0.6px] text-text-muted">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map(d => {
          const k = ymd(d)
          const list = byDay[k] || []
          const inMonth = d.getMonth() === cursor.getMonth()
          const holiday = list.find(i => i.src === 'holiday' && i.major)
          return (
            <div key={k}
              onDoubleClick={() => onNew(k)}
              onDragOver={e => { e.preventDefault(); setOver(k) }}
              onDragLeave={() => setOver(o => (o === k ? null : o))}
              onDrop={e => { e.preventDefault(); setOver(null); onDrop(k) }}
              className={`min-h-[118px] border-b border-r border-border p-1 flex flex-col gap-0.5 ${inMonth ? '' : 'bg-bg/50'} ${isWeekend(d) && inMonth ? 'bg-bg/30' : ''} ${over === k ? 'ring-2 ring-inset ring-wcs-red' : ''}`}>
              <div className="flex items-center justify-between">
                <button type="button" onClick={() => onDay(k)} className={`text-xs font-semibold w-6 h-6 rounded-full flex items-center justify-center ${k === today ? 'bg-wcs-red text-white' : inMonth ? 'text-text-primary hover:bg-bg' : 'text-text-muted'}`}>{d.getDate()}</button>
                {holiday && <span className="text-[9px] text-amber-700 truncate ml-1">{holiday.title}</span>}
                <button type="button" onClick={() => onNew(k)} className="text-text-muted hover:text-wcs-red text-sm leading-none opacity-0 hover:opacity-100 focus:opacity-100 px-1" aria-label={`New on ${k}`}>+</button>
              </div>
              {list.filter(i => !(i.src === 'holiday' && i.major)).slice(0, 4).map(it => <Chip key={it.key} it={it} {...chip} />)}
              {list.length > 5 && <button type="button" onClick={() => onDay(k)} className="text-[10px] text-text-muted hover:text-wcs-red text-left px-1">+{list.length - 4} more</button>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// Week and Day: all-day row plus an hourly grid.
function TimeGrid({ days, byDay, onNew, onDrop, ...chip }) {
  const today = ymd(new Date())
  const ROW = 44
  return (
    <div className={`${cardCls} overflow-hidden`}>
      <div className="grid border-b border-border" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
        <div />
        {days.map(d => (
          <div key={ymd(d)} className={`px-2 py-1.5 border-l border-border text-xs font-semibold ${ymd(d) === today ? 'text-wcs-red' : 'text-text-primary'}`}>
            {DOW[d.getDay()]} {d.getMonth() + 1}/{d.getDate()}
          </div>
        ))}
        <div className="text-[10px] text-text-muted px-1 py-1 border-t border-border">all day</div>
        {days.map(d => {
          const k = ymd(d)
          return (
            <div key={k} className="border-l border-t border-border p-1 space-y-0.5 min-h-[40px]" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onDrop(k) }} onDoubleClick={() => onNew(k)}>
              {(byDay[k] || []).filter(i => i.all_day).map(it => <Chip key={it.key} it={it} {...chip} />)}
            </div>
          )
        })}
      </div>
      <div className="grid relative max-h-[70vh] overflow-y-auto" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
        <div>{HOURS.map(h => <div key={h} style={{ height: ROW }} className="text-[10px] text-text-muted text-right pr-1.5 relative -top-1.5">{h % 12 || 12}{h < 12 ? 'a' : 'p'}</div>)}</div>
        {days.map(d => {
          const k = ymd(d)
          const timed = (byDay[k] || []).filter(i => !i.all_day && dayKeyOf(i.starts_at) === k)
          // Greedy lanes so overlapping items sit side by side.
          const lanes = []
          const placed = timed.map(it => {
            const s = new Date(it.starts_at), e = it.ends_at ? new Date(it.ends_at) : new Date(s.getTime() + 3600000)
            let lane = lanes.findIndex(end => end <= s)
            if (lane < 0) { lane = lanes.length; lanes.push(e) } else lanes[lane] = e
            return { it, s, e, lane }
          })
          return (
            <div key={k} className="relative border-l border-border">
              {HOURS.map(h => <div key={h} style={{ height: ROW }} className="border-t border-border/60 hover:bg-bg/50 cursor-pointer" onDoubleClick={() => onNew(k, h)} />)}
              {placed.map(({ it, s, e, lane }) => {
                const top = ((s.getHours() + s.getMinutes() / 60) - HOURS[0]) * ROW
                const height = Math.max(20, ((e - s) / 3600000) * ROW)
                const w = 100 / lanes.length
                return (
                  <div key={it.key} className="absolute px-0.5" style={{ top: Math.max(0, top), height, left: `${lane * w}%`, width: `${w}%` }}>
                    <div className="h-full rounded overflow-hidden" style={{ background: chip.colorOf(it) }}>
                      <Chip it={it} {...chip} compact />
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function AgendaView({ from, to, byDay, meta, colorOf, onOpen }) {
  const days = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  const shown = days.filter(d => (byDay[ymd(d)] || []).length)
  return (
    <div className={`${cardCls} divide-y divide-border`}>
      {!shown.length && <p className="p-6 text-sm text-text-muted text-center">Nothing in the next 60 days.</p>}
      {shown.map(d => (
        <div key={ymd(d)} className="flex gap-4 p-3">
          <div className="w-24 shrink-0">
            <p className="text-xs font-bold uppercase text-text-muted">{DOW[d.getDay()]}</p>
            <p className="text-sm font-semibold text-text-primary">{d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>
          </div>
          <div className="flex-1 space-y-1.5">
            {byDay[ymd(d)].map(it => (
              <button key={it.key} type="button" onClick={() => onOpen(it)} className="w-full text-left flex items-start gap-2 hover:bg-bg rounded-lg px-2 py-1">
                <span className="mt-1 w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: colorOf(it) }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-text-primary">{it.title}</span>
                  <span className="block text-xs text-text-muted capitalize">
                    {it.all_day ? 'All day' : fmtTime(it.starts_at)}{it.kind ? ` · ${label(it.kind)}` : ''}{it.channel ? ` · ${label(it.channel)}` : ''}{it.status ? ` · ${label(it.status)}` : ''}
                    {it.location_slugs?.length ? ` · ${it.location_slugs.map(s => clubName(meta, s)).join(', ')}` : ''}
                    {it.src !== 'own' ? ` · ${SOURCE_META[it.src]?.label}` : ''}
                  </span>
                </span>
                {it.budget ? <span className="text-xs text-text-muted">{fmtMoney(it.budget)}</span> : null}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// One row per club (and "All clubs"), bars across the month.
function TimelineView({ from, to, items, meta, colorOf, onOpen }) {
  const days = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  const rows = [{ slug: '', name: 'All clubs' }, ...(meta?.clubs || [])]
  const today = ymd(new Date())
  const colOf = (iso) => Math.max(0, Math.min(days.length - 1, Math.round((parseDay(dayKeyOf(iso)) - from) / 86400000)))
  return (
    <div className={`${cardCls} overflow-x-auto`}>
      <div style={{ minWidth: 140 + days.length * 30 }}>
        <div className="grid border-b border-border" style={{ gridTemplateColumns: `140px repeat(${days.length}, 1fr)` }}>
          <div />
          {days.map(d => <div key={ymd(d)} className={`text-[10px] text-center py-1 border-l border-border ${ymd(d) === today ? 'text-wcs-red font-bold' : isWeekend(d) ? 'text-text-muted bg-bg/50' : 'text-text-muted'}`}>{DOW[d.getDay()][0]}<br />{d.getDate()}</div>)}
        </div>
        {rows.map(r => {
          const rowItems = items.filter(it => (r.slug ? it.location_slugs?.includes(r.slug) : !it.location_slugs?.length) && it.src !== 'holiday')
          // Stack bars into lanes so they do not overlap.
          const lanes = []
          const bars = rowItems.map(it => {
            const s = colOf(it.starts_at), e = colOf(it.ends_at || it.starts_at)
            let lane = lanes.findIndex(end => end < s)
            if (lane < 0) { lane = lanes.length; lanes.push(e) } else lanes[lane] = e
            return { it, s, e, lane }
          })
          return (
            <div key={r.slug || 'all'} className="grid border-b border-border relative" style={{ gridTemplateColumns: `140px repeat(${days.length}, 1fr)`, minHeight: Math.max(36, lanes.length * 22 + 10) }}>
              <div className="text-xs font-semibold text-text-primary px-2 py-2 border-r border-border">{r.name}</div>
              {days.map(d => <div key={ymd(d)} className={`border-l border-border/50 ${isWeekend(d) ? 'bg-bg/40' : ''}`} />)}
              {bars.map(({ it, s, e, lane }) => (
                <button key={it.key + r.slug} type="button" onClick={() => onOpen(it)} title={it.title}
                  className="absolute h-[18px] rounded text-[10px] font-medium text-white truncate px-1 text-left"
                  style={{ top: 5 + lane * 22, left: `calc(140px + (100% - 140px) * ${s / days.length})`, width: `calc((100% - 140px) * ${(e - s + 1) / days.length} - 2px)`, background: colorOf(it) }}>
                  {it.title}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function YearView({ year, byDay, onDay }) {
  const today = ymd(new Date())
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
      {Array.from({ length: 12 }, (_, m) => {
        const first = new Date(year, m, 1)
        const start = startOfWeek(first)
        const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i))
        return (
          <div key={m} className={`${cardCls} p-3`}>
            <p className="text-sm font-bold text-text-primary mb-1.5">{first.toLocaleDateString('en-US', { month: 'long' })}</p>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {DOW.map(d => <span key={d} className="text-[9px] text-text-muted">{d[0]}</span>)}
              {cells.map(d => {
                const k = ymd(d)
                const n = (byDay[k] || []).filter(i => i.src !== 'holiday').length
                const inMonth = d.getMonth() === m
                const hol = (byDay[k] || []).some(i => i.src === 'holiday')
                return (
                  <button key={k} type="button" onClick={() => onDay(k)} disabled={!inMonth}
                    title={inMonth ? `${n} item(s)` : ''}
                    className={`text-[10px] rounded h-5 ${!inMonth ? 'opacity-0' : k === today ? 'ring-1 ring-wcs-red' : ''} ${hol && inMonth ? 'underline decoration-amber-500' : ''}`}
                    style={inMonth && n ? { background: `rgba(200,16,46,${Math.min(0.85, 0.15 + n * 0.15)})`, color: n > 2 ? '#fff' : undefined } : undefined}>
                    {d.getDate()}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ---------- modals ----------

function toLocalInput(iso) {
  const d = new Date(iso)
  return `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function EventModal({ event, meta, onClose, onSaved }) {
  const isNew = !event.id
  const [f, setF] = useState(() => ({
    title: event.title || '', description: event.description || '', kind: event.kind || 'campaign', channel: event.channel || '',
    status: event.status || 'planned', priority: event.priority || 'normal', location_slugs: event.location_slugs || [],
    all_day: event.all_day !== false,
    start: event.all_day !== false ? dayKeyOf(event.series_starts_at || event.starts_at) : toLocalInput(event.series_starts_at || event.starts_at),
    end: (event.series_ends_at || event.ends_at) ? (event.all_day !== false ? dayKeyOf(event.series_ends_at || event.ends_at) : toLocalInput(event.series_ends_at || event.ends_at)) : '',
    repeat: event.recurrence?.freq || '', interval: event.recurrence?.interval || 1, until: event.recurrence?.until || '',
    color: event.color || '', owner_name: event.owner_name || '', budget: event.budget ?? '', link_url: event.link_url || '',
    tags: (event.tags || []).join(', '), checklist: event.checklist || [],
  }))
  const [newItem, setNewItem] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  function toggleAllDay(on) {
    setF(p => ({
      ...p, all_day: on,
      start: on ? p.start.slice(0, 10) : (p.start.length === 10 ? p.start + 'T09:00' : p.start),
      end: p.end ? (on ? p.end.slice(0, 10) : (p.end.length === 10 ? p.end + 'T10:00' : p.end)) : '',
    }))
  }

  function body() {
    const iso = (v) => (!v ? null : f.all_day ? v.slice(0, 10) + 'T12:00:00Z' : new Date(v).toISOString())
    return {
      title: f.title, description: f.description, kind: f.kind, channel: f.channel || null, status: f.status, priority: f.priority,
      location_slugs: f.location_slugs, all_day: f.all_day, starts_at: iso(f.start), ends_at: iso(f.end),
      recurrence: f.repeat ? { freq: f.repeat, interval: Number(f.interval) || 1, until: f.until || null } : null,
      color: f.color || null, owner_name: f.owner_name, budget: f.budget, link_url: f.link_url,
      tags: f.tags.split(',').map(s => s.trim()).filter(Boolean), checklist: f.checklist,
    }
  }
  async function save(asCopy) {
    setSaving(true); setError('')
    try {
      if (isNew || asCopy) await marketingHub.createEvent({ ...body(), title: asCopy ? `${f.title} (copy)` : f.title })
      else await marketingHub.updateEvent(event.id, body())
      onSaved()
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }
  async function remove() {
    if (!confirm(event.recurrence ? 'Delete every occurrence of this repeating item?' : 'Delete this item?')) return
    try { await marketingHub.deleteEvent(event.id); onSaved() } catch (e) { setError(e.message) }
  }

  return (
    <Modal title={isNew ? 'New calendar item' : 'Edit calendar item'} onClose={onClose} wide>
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="col-span-2 md:col-span-4"><Field label="Title"><input className={inputCls} value={f.title} onChange={set('title')} autoFocus placeholder="Spring Free Week launch" /></Field></div>
        <Field label="Type"><select className={inputCls} value={f.kind} onChange={set('kind')}>{(meta?.eventKinds || []).filter(k => k !== 'holiday').map(k => <option key={k} value={k}>{label(k)}</option>)}</select></Field>
        <Field label="Channel"><select className={inputCls} value={f.channel} onChange={set('channel')}><option value="">—</option>{(meta?.channels || []).map(k => <option key={k} value={k}>{label(k)}</option>)}</select></Field>
        <Field label="Status"><select className={inputCls} value={f.status} onChange={set('status')}>{(meta?.eventStatuses || []).map(k => <option key={k} value={k}>{label(k)}</option>)}</select></Field>
        <Field label="Priority"><select className={inputCls} value={f.priority} onChange={set('priority')}>{['low', 'normal', 'high'].map(k => <option key={k} value={k}>{label(k)}</option>)}</select></Field>

        <div className="col-span-2 md:col-span-4 flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={f.all_day} onChange={e => toggleAllDay(e.target.checked)} /> All day</label>
        </div>
        <Field label="Starts"><input className={inputCls} type={f.all_day ? 'date' : 'datetime-local'} value={f.start} onChange={set('start')} /></Field>
        <Field label="Ends (optional)"><input className={inputCls} type={f.all_day ? 'date' : 'datetime-local'} value={f.end} onChange={set('end')} /></Field>
        <Field label="Repeats">
          <select className={inputCls} value={f.repeat} onChange={set('repeat')}>
            <option value="">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
          </select>
        </Field>
        {f.repeat ? (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Every"><input className={inputCls} type="number" min="1" value={f.interval} onChange={set('interval')} /></Field>
            <Field label="Until"><input className={inputCls} type="date" value={f.until} onChange={set('until')} /></Field>
          </div>
        ) : <div />}

        <div className="col-span-2 md:col-span-4">
          <Field label="Clubs (none = every club)">
            <div className="flex flex-wrap gap-1.5">
              {(meta?.clubs || []).map(c => {
                const on = f.location_slugs.includes(c.slug)
                return <button key={c.slug} type="button" onClick={() => setF(p => ({ ...p, location_slugs: on ? p.location_slugs.filter(x => x !== c.slug) : [...p.location_slugs, c.slug] }))}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${on ? 'bg-wcs-red text-white border-wcs-red' : 'bg-bg border-border text-text-muted'}`}>{c.name}</button>
              })}
            </div>
          </Field>
        </div>

        <Field label="Owner"><input className={inputCls} value={f.owner_name} onChange={set('owner_name')} placeholder="Who's on it" /></Field>
        <Field label="Budget"><input className={inputCls} type="number" step="0.01" value={f.budget} onChange={set('budget')} placeholder="0" /></Field>
        <Field label="Link"><input className={inputCls} value={f.link_url} onChange={set('link_url')} placeholder="https://…" /></Field>
        <Field label="Color override">
          <div className="flex items-center gap-2">
            <input type="color" value={f.color || '#C8102E'} onChange={set('color')} className="h-9 w-12 rounded border border-border" />
            {f.color && <button type="button" className="text-xs text-text-muted" onClick={() => setF(p => ({ ...p, color: '' }))}>Clear</button>}
          </div>
        </Field>
        <div className="col-span-2 md:col-span-4"><Field label="Tags (comma separated)"><input className={inputCls} value={f.tags} onChange={set('tags')} placeholder="free week, q1, new members" /></Field></div>
        <div className="col-span-2 md:col-span-4"><Field label="Notes"><textarea className={`${inputCls} min-h-[90px]`} value={f.description} onChange={set('description')} /></Field></div>

        <div className="col-span-2 md:col-span-4">
          <Field label={`Checklist${f.checklist.length ? ` (${f.checklist.filter(c => c.done).length}/${f.checklist.length})` : ''}`}>
            <div className="space-y-1">
              {f.checklist.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input type="checkbox" checked={c.done} onChange={e => setF(p => ({ ...p, checklist: p.checklist.map((x, j) => j === i ? { ...x, done: e.target.checked } : x) }))} />
                  <span className={`text-sm flex-1 ${c.done ? 'line-through text-text-muted' : 'text-text-primary'}`}>{c.text}</span>
                  <button type="button" className="text-xs text-text-muted hover:text-wcs-red" onClick={() => setF(p => ({ ...p, checklist: p.checklist.filter((_, j) => j !== i) }))}>Remove</button>
                </div>
              ))}
              <div className="flex gap-2">
                <input className={inputCls} value={newItem} onChange={e => setNewItem(e.target.value)} placeholder="Add a step: book photographer, approve copy…"
                  onKeyDown={e => { if (e.key === 'Enter' && newItem.trim()) { e.preventDefault(); setF(p => ({ ...p, checklist: [...p.checklist, { text: newItem.trim(), done: false }] })); setNewItem('') } }} />
                <button type="button" className={btnGhost} onClick={() => { if (newItem.trim()) { setF(p => ({ ...p, checklist: [...p.checklist, { text: newItem.trim(), done: false }] })); setNewItem('') } }}>Add</button>
              </div>
            </div>
          </Field>
        </div>
      </div>
      <div className="flex items-center gap-2 mt-5">
        {!isNew && <button type="button" className="text-xs font-semibold text-text-muted hover:text-wcs-red" onClick={remove}>Delete</button>}
        {!isNew && <button type="button" className={btnGhost} disabled={saving} onClick={() => save(true)}>Duplicate</button>}
        <div className="ml-auto flex gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={saving || !f.title || !f.start} onClick={() => save(false)}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  )
}

function PeekModal({ item, meta, onClose }) {
  const where = { tracker: 'the Marketing Tracker', needs: 'the Needs list', projects: 'Projects', google_ads: 'Ads Manager → Google', social: 'Social', holiday: '' }[item.src]
  return (
    <Modal title={item.title} onClose={onClose}>
      <dl className="grid grid-cols-3 gap-y-1.5 text-sm">
        <dt className="text-text-muted">From</dt><dd className="col-span-2">{SOURCE_META[item.src]?.label}</dd>
        <dt className="text-text-muted">Date</dt><dd className="col-span-2">{new Date(item.starts_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}{item.ends_at ? ` – ${new Date(item.ends_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}</dd>
        {item.kind && <><dt className="text-text-muted">Type</dt><dd className="col-span-2 capitalize">{label(item.kind)}</dd></>}
        {item.status && <><dt className="text-text-muted">Status</dt><dd className="col-span-2 capitalize">{label(item.status)}</dd></>}
        {item.priority && <><dt className="text-text-muted">Priority</dt><dd className="col-span-2 capitalize">{item.priority}</dd></>}
        {item.location_slugs?.length > 0 && <><dt className="text-text-muted">Clubs</dt><dd className="col-span-2">{item.location_slugs.map(s => clubName(meta, s)).join(', ')}</dd></>}
      </dl>
      {where && <p className="text-xs text-text-muted mt-4">Edit this in {where}.</p>}
    </Modal>
  )
}

// ---------- export ----------

function exportIcs(items, fromKey, toKey, meta) {
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
  const dt = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const dd = (iso) => dayKeyOf(iso).replace(/-/g, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//WCS//Marketing Calendar//EN', 'CALSCALE:GREGORIAN']
  for (const it of items) {
    lines.push('BEGIN:VEVENT', `UID:${it.key.replace(/[^\w.-]/g, '')}@wcstrength`, `DTSTAMP:${dt(new Date().toISOString())}`)
    if (it.all_day) {
      const end = ymd(addDays(parseDay(dayKeyOf(it.ends_at || it.starts_at)), 1)).replace(/-/g, '')
      lines.push(`DTSTART;VALUE=DATE:${dd(it.starts_at)}`, `DTEND;VALUE=DATE:${end}`)
    } else {
      lines.push(`DTSTART:${dt(it.starts_at)}`, `DTEND:${dt(it.ends_at || new Date(new Date(it.starts_at).getTime() + 3600000).toISOString())}`)
    }
    lines.push(`SUMMARY:${esc(it.title)}`)
    const desc = [it.kind && label(it.kind), it.channel && label(it.channel), it.status && label(it.status), it.location_slugs?.map(s => clubName(meta, s)).join(', '), it.description].filter(Boolean).join('\n')
    if (desc) lines.push(`DESCRIPTION:${esc(desc)}`)
    if (it.link_url) lines.push(`URL:${it.link_url}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }))
  const a = document.createElement('a'); a.href = url; a.download = `wcs-marketing-${fromKey}-to-${toKey}.ics`; a.click()
  URL.revokeObjectURL(url)
}
