import { useState, useEffect, useCallback, useMemo } from 'react'
import { api } from '../../lib/api'
import { startOfWeekMonday, addDays, toISODate, fmtTime12, parseLocalTimestamp, MONTH_LABELS } from '../../lib/weekGrid'
import WeekGrid from '../groupx/WeekGrid'
import BoardLinks from './FacilityBoardLinks'
import PrintBoardModal from '../schedule/PrintBoardModal'
import CreateEventModal from './CreateEventModal'
import EditEventModal from './EditEventModal'
import ToolPage from '../shell/ToolPage'
import { WeekNav, ClubPicker } from '../groupx/CalendarControls'

function weekLabel(weekStart) {
  const end = addDays(weekStart, 6)
  const a = `${MONTH_LABELS[weekStart.getMonth()]} ${weekStart.getDate()}`
  const b = weekStart.getMonth() === end.getMonth()
    ? `${end.getDate()}`
    : `${MONTH_LABELS[end.getMonth()]} ${end.getDate()}`
  return `${a} - ${b}, ${end.getFullYear()}`
}

// The shared WeekGrid speaks the Group X shape, so facility events are mapped
// onto it rather than forking a second grid.
function toGridShape(e) {
  return {
    event_id: e.id,
    event_type_id: e.title,      // colours the block by event name
    class_name: e.title,
    instructor_name: e.staff_name || null,
    event_timestamp_local: e.starts_at_local,
    duration_minutes: e.duration_minutes,
    status: 'Pending',
    series_id: e.series_id,
    series_weekdays: e.series_weekdays,
  }
}

// "Court free now" / "Pool busy until 5:00 PM" for the header, worked out from
// the week already loaded. Back-to-back bookings are merged, so "busy until"
// is when it actually comes free. Null when the shown week is not this week.
function facilityStatus(events, label, now = new Date()) {
  const todayISO = toISODate(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const today = []
  for (const e of events) {
    const p = parseLocalTimestamp(e.starts_at_local)
    if (!p || p.date !== todayISO) continue
    const start = p.hour * 60 + p.min
    today.push({ start, end: start + (Number(e.duration_minutes) || 60) })
  }
  today.sort((a, b) => a.start - b.start)
  const cur = today.find(e => e.start <= nowMin && nowMin < e.end)
  const at = m => fmtTime12(Math.floor(m / 60) % 24, m % 60)
  if (!cur) {
    const next = today.find(e => e.start > nowMin)
    return { free: true, text: `${label} free now${next ? ` · next booking ${at(next.start)}` : ''}` }
  }
  let end = cur.end
  for (const e of today) if (e.start <= end && e.end > end) end = e.end
  return { free: false, text: `${label} busy until ${at(end)}` }
}

// `canEdit` splits the two audiences, exactly as GroupXView does. Everyone can
// read and print the court and pool weeks; lead and above get the write
// controls. Defaults to FALSE so a caller that forgets to pass it hands out the
// read-only screen.
//
// `showBoardLinks` is separate: the TV and website embed URLs are an admin
// concern, handed out once when a board is set up.
//
// `onBack` draws a .redundant-back button: hidden wherever the shell's one Back
// is on screen, kept so the view still works where that chrome is absent.
export default function FacilityView({ canEdit = false, showBoardLinks = false, onBack }) {
  const [clubs, setClubs] = useState([])
  const [allFacilities, setAllFacilities] = useState([])
  const [club, setClub] = useState(null)
  const [facility, setFacility] = useState(null)
  const [weekStart, setWeekStart] = useState(() => startOfWeekMonday(new Date()))
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState(null)
  const [createOpen, setCreateOpen] = useState(null)
  const [linksOpen, setLinksOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('/facility-schedule/facilities')
      .then(r => {
        const list = r.clubs || []
        setClubs(list)
        // Prefer a club that has a facility. Falling back to list[0] keeps the
        // "none of my clubs have one" case on a real club, so the message
        // above can name it.
        setClub(list.find(c => !Array.isArray(c.facilities) || c.facilities.length) || list[0] || null)
        setAllFacilities(r.facilities)
      })
      .catch(e => setError(e.message))
  }, [])

  // Only the facilities this club actually has. A club with no pool should not
  // be offered a Pool pill that leads to a permanently empty week -- which
  // reads as "nothing booked" rather than "there is no pool". The server sends
  // the list per club; see Admin -> Courts & Pool -> Locations.
  const facilities = useMemo(() => {
    if (!club) return []
    // A club with no facilities list at all is one the server has not scoped,
    // so show everything rather than an empty screen.
    if (!Array.isArray(club.facilities)) return allFacilities
    return allFacilities.filter(f => club.facilities.includes(f.slug))
  }, [club, allFacilities])

  // Keep the selection valid as the club changes: the facility that was picked
  // may not exist at the new one.
  useEffect(() => {
    if (!facilities.length) { setFacility(null); return }
    setFacility(prev => (prev && facilities.some(f => f.slug === prev.slug) ? prev : facilities[0]))
  }, [facilities])

  const load = useCallback(async () => {
    if (!club || !facility) return
    setLoading(true); setError(null)
    const start = toISODate(weekStart)
    const end = toISODate(addDays(weekStart, 6))
    try {
      const r = await api(`/facility-schedule/events?club_number=${club.clubNumber}&facility=${facility.slug}&start=${start}&end=${end}`)
      setEvents(r.events || [])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [club, facility, weekStart])

  useEffect(() => { load() }, [load])


  const backButton = onBack
    ? <button type="button" onClick={onBack} className="redundant-back tp-back">&larr; Back</button>
    : null

  async function cancelEvent() {
    if (!selected) return
    if (!window.confirm(`Remove ${selected.class_name} on ${String(selected.event_timestamp_local).slice(0, 16)}?`)) return
    setBusy(true)
    try {
      await api(`/facility-schedule/events/${encodeURIComponent(selected.event_id)}?club_number=${club.clubNumber}&facility=${facility.slug}`, { method: 'DELETE' })
      setSelected(null)
      await load()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  // Three different states used to render as "Loading..." forever. A manager
  // covering one club with a pool and one without lands on whichever club sorts
  // first; if that is the one with neither facility, there is nothing to select
  // and the screen used to hang. Say which it is.
  if (!club || !facility) {
    const message = error ? `Could not load: ${error}`
      : !clubs.length ? 'No clubs are assigned to you yet. Ask an admin to add one.'
      : !club ? 'Loading...'
      : !facilities.length ? `${club.name} does not have courts or a pool set up. Pick another club above, or turn one on in Admin - Courts & Pool.`
      : 'Loading...'
    // The club picker stays reachable, or a manager with a second club that
    // DOES have a pool has no way to get to it.
    return (
      <>
        {backButton}
        <ToolPage eyebrow={club?.name} title="Courts & pools"
          actions={<ClubPicker clubs={clubs} club={club} onChange={c => c && setClub(c)} />}>
          <div className="tp-card tp-empty">{message}</div>
        </ToolPage>
      </>
    )
  }

  const gridEvents = events.map(toGridShape)

  const todayISO = toISODate(new Date())
  const weekHasToday = toISODate(weekStart) <= todayISO && todayISO <= toISODate(addDays(weekStart, 6))
  const status = weekHasToday && !loading ? facilityStatus(events, facility.label) : null
  const eyebrow = status
    ? <><span className={status.free ? 'wg-status--free' : 'wg-status--busy'}>&#9679; {status.text}</span> · {club.name}</>
    : club.name

  const actions = (
    <>
      <WeekNav weekStart={weekStart} title={weekLabel(weekStart)}
        onPrev={() => setWeekStart(addDays(weekStart, -7))}
        onNext={() => setWeekStart(addDays(weekStart, 7))} />
      <button type="button" className="tp-btn" onClick={() => setWeekStart(startOfWeekMonday(new Date()))}>Today</button>
      <ClubPicker clubs={clubs} club={club} onChange={c => c && setClub(c)} />
      {showBoardLinks && (
        <button type="button" className="tp-btn" onClick={() => setLinksOpen(v => !v)}>
          {linksOpen ? 'Hide board links' : 'Board links'}
        </button>
      )}
      <button type="button" className="tp-btn" onClick={() => setPrintOpen(true)}
        title="Print a Monday-Sunday sheet for a chosen week">
        Print
      </button>
      {canEdit && (
        <button type="button" className="tp-btn tp-btn--red"
          onClick={() => setCreateOpen({ date: toISODate(weekStart), time: '06:00' })}>
          + Book
        </button>
      )}
    </>
  )

  return (
    <>
    {backButton}
    <ToolPage eyebrow={eyebrow} title="Courts & pools" actions={actions}
      tabs={facilities.map(f => ({ key: f.slug, label: f.label }))}
      tab={facility.slug}
      onTab={slug => { const f = facilities.find(x => x.slug === slug); if (f) setFacility(f) }}>
      {canEdit && (
        <p className="wg-note">
          {facility.label} events live in the portal only, they are not sent to ABC.
          Click any empty spot on the calendar to add one at that time.
        </p>
      )}

      {error && <div className="wg-error">{error}</div>}

      {showBoardLinks && linksOpen && <div className="mb-3"><BoardLinks clubs={clubs} facilities={facilities} /></div>}

      <WeekGrid
        weekStart={weekStart}
        classes={gridEvents}
        loading={loading}
        onClassClick={setSelected}
        onSlotClick={canEdit ? (slot => setCreateOpen(slot)) : undefined}
      />

      {selected && canEdit && String(selected.event_timestamp_local).slice(0, 10) >= toISODate(new Date()) && (
        <EditEventModal
          club={club}
          facility={facility}
          event={selected}
          onClose={() => setSelected(null)}
          onSaved={async () => { setSelected(null); await load() }}
        />
      )}

      {selected && (!canEdit || String(selected.event_timestamp_local).slice(0, 10) < toISODate(new Date())) && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setSelected(null)}>
          <div className="bg-surface rounded-xl border border-border shadow-2xl max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-border flex items-center justify-between">
              <h3 className="font-semibold text-text-primary">{selected.class_name}</h3>
              <button type="button" onClick={() => setSelected(null)}
                className="text-text-muted hover:text-text-primary text-xl leading-none">&times;</button>
            </div>
            <div className="p-5 space-y-2 text-sm text-text-primary">
              {(() => {
                const p = parseLocalTimestamp(selected.event_timestamp_local)
                return <div><span className="text-text-muted">When: </span>{p ? `${p.date} at ${fmtTime12(p.hour, p.min)}` : selected.event_timestamp_local}</div>
              })()}
              <div><span className="text-text-muted">Length: </span>{selected.duration_minutes} min</div>
              <div><span className="text-text-muted">Staff: </span>{selected.instructor_name || 'Nobody assigned'}</div>
            </div>
            <div className="px-5 py-4 border-t border-border flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setSelected(null)}
                className="px-4 py-2 text-sm rounded-lg border border-border text-text-primary hover:bg-bg">Close</button>
              {canEdit && (
                <button type="button" onClick={cancelEvent} disabled={busy}
                  className="px-4 py-2 text-sm rounded-lg border border-red-300 bg-red-50 text-red-900 font-medium hover:bg-red-100 disabled:opacity-50">
                  {busy ? 'Removing...' : 'Remove'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {createOpen && (
        <CreateEventModal
          club={club}
          facility={facility}
          defaultDate={createOpen.date}
          defaultTime={createOpen.time}
          onClose={() => setCreateOpen(null)}
          onCreated={async () => { setCreateOpen(null); await load() }}
        />
      )}

      {printOpen && (
        <PrintBoardModal club={club} facility={facility} onClose={() => setPrintOpen(false)} />
      )}
    </ToolPage>
    </>
  )
}
