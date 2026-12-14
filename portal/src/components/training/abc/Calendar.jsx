// Calendar tab, from ABC's help screenshots (Calendar, Edit Event): the top
// bar (Calendar options button, Event, Employee/Location view, the week Date
// range with arrows, Member Search, Create Group), the options panel
// (Category, Level, Default Duration, Create Event Duration, Events list) and
// a week grid of event boxes. Clicking a box opens Edit Event, where members
// are added (Manage > Add Member) or removed; enrollments are the same ones
// Quick Enroll and Club Home's + ADD make. Placing a new event from the
// options list is practice-only screen state.
import { useMemo, useState } from 'react'
import { fullName, mdy } from './people'
import { Button, Modal, Select } from './ui'
import { EMPLOYEES, EVENT_TYPES, LOCATIONS, bookedCount, clockRange, endMinutes, enrolledMembers, eventsOn, startMinutes } from './schedule'
import { clubTime } from '../sim/clubTime'

const START = 5 * 60
const END = 21 * 60
const ROW = 22 // px per 15 minutes
const COLORS = { class: ['#3A0CA3', '#FFE14D'], appt: ['#0073BA', '#FFFFFF'] }
const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: '2-digit', day: '2-digit', timeZone: 'UTC' })

function weekStartOffset(nowIso) {
  const d = new Date(clubTime(nowIso, 0, '12:00'))
  return -new Date(d.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }) + 'T12:00:00Z').getUTCDay()
}

// Side-by-side lanes for events that overlap in time, like ABC's week view.
export function layoutDay(events) {
  const sorted = [...events].sort((a, b) => startMinutes(a) - startMinutes(b) || endMinutes(b) - endMinutes(a))
  const out = new Map()
  let group = []; let groupEnd = -1
  const flush = () => { const n = Math.max(...group.map(g => g.lane)) + 1; group.forEach(g => out.set(g.e.id, { lane: g.lane, lanes: n })); group = [] }
  for (const e of sorted) {
    if (group.length && startMinutes(e) >= groupEnd) flush()
    const used = new Set(group.filter(g => endMinutes(g.e) > startMinutes(e)).map(g => g.lane))
    let lane = 0; while (used.has(lane)) lane++
    group.push({ e, lane }); groupEnd = Math.max(groupEnd, endMinutes(e))
  }
  if (group.length) flush()
  return out
}

function EditEvent({ event, members, member, onClose, onEnroll, onRemove, openFind, onOpenMember }) {
  const [menu, setMenu] = useState(false)
  const [status, setStatus] = useState('Pending')
  const list = enrolledMembers(event, members)
  const full = bookedCount(event, members) >= event.max
  const add = (m) => onEnroll(m, event)
  return (
    <Modal title="Edit Event" onClose={onClose} width={560} footer={<><Button>Print</Button><Button onClick={onClose}>Close</Button></>}>
      <div className="abc-modal-body" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #E6E6E6', paddingBottom: 8 }}>
          <span style={{ fontSize: 16 }}>Event: {event.name}</span><span style={{ fontSize: 11 }}>{event.kind === 'appt' ? 'APPT' : 'CLASS'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative' }}>
          <a className="abc-link" style={{ fontSize: 12 }}>Event Group: None</a>
          <Button kind="primary" size="sm" onClick={() => setMenu(m => !m)}>Manage <span className="abc-caret" /></Button>
          {menu && (
            <div className="ch-menu" style={{ top: 34 }} onMouseLeave={() => setMenu(false)}>
              <button type="button" disabled={full} onClick={() => { setMenu(false); openFind(add) }}>Add Member</button>
              <button type="button" disabled>Remove Event</button>
            </div>
          )}
        </div>
        <b style={{ fontSize: 16 }}>Members</b>
        <div style={{ border: '1px solid #F0F0F0', minHeight: 120 }}>
          <div style={{ fontSize: 11, color: '#75707D', padding: '6px 8px', borderBottom: '1px solid #F0F0F0' }}>MEMBER ({bookedCount(event, members)}/{event.max}{event.booked ? `, ${event.booked} booked before practice` : ''})</div>
          {list.length === 0 && <div style={{ padding: 12, color: '#75707D' }}>No practice members on this event yet.</div>}
          {list.map(m => (
            <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '1fr 120px 1fr 60px', alignItems: 'center', padding: '8px', gap: 8, borderBottom: '1px solid #F7F7F7' }}>
              <a className="abc-link" onClick={() => onOpenMember(m.id)}>{fullName(m)}</a>
              <Select value="Pending" onChange={() => {}} options={[{ value: 'Pending', label: 'Pending' }, { value: 'Completed', label: 'Completed' }]} />
              <span style={{ fontSize: 12 }}>Status: {m.status === 'active' ? 'Ok' : m.status.replace('_', ' ')}<br />Next Due Date: {mdy(new Date(Date.now() + 25 * 86400000).toISOString())}</span>
              <a className="abc-link" onClick={() => onRemove(m, event)}>Remove</a>
            </div>
          ))}
          {member && !list.some(m => m.id === member.id) && (
            <div style={{ padding: 8 }}><Button size="sm" disabled={full} onClick={() => add(member)}>Add {fullName(member)}</Button></div>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr 1fr 1fr', gap: 12, alignItems: 'end' }}>
          <div><label className="abc-label">STATUS</label><Select value={status} onChange={setStatus} options={['Pending', 'Completed', 'Cancel Event (charge)', 'Cancel Event (no charge)'].map(x => ({ value: x, label: x }))} /></div>
          <div><label className="abc-label">EMPLOYEE</label>{event.employee || 'Unbooked'}</div>
          <div><label className="abc-label">LOCATION</label>{event.location}</div>
          <div><label className="abc-label">DATE/TIME</label>{mdy(event.at)} {clockRange(event)}</div>
        </div>
      </div>
    </Modal>
  )
}

export default function AbcCalendar({ state, now, member, setMember, openFind, onEnroll, dispatch, toast, busy, onOpenMember }) {
  const [week, setWeek] = useState(0)
  const [view, setView] = useState('Employee')
  const [who, setWho] = useState('All')
  const [options, setOptions] = useState(false)
  const [picked, setPicked] = useState(EVENT_TYPES[0])
  const [duration, setDuration] = useState(30)
  const [placed, setPlaced] = useState([]) // practice-only events placed from the options list
  const [open, setOpen] = useState(null)
  const base = weekStartOffset(now) + week * 7
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const offset = base + i
    const list = [...eventsOn(now, offset), ...placed.filter(p => p.offset === offset)]
    return { offset, date: clubTime(now, offset, '12:00'), events: list }
  }), [now, base, placed])
  const filter = (e) => who === 'All' || (view === 'Employee' ? (e.employee || 'Unbooked') === who : e.location === who)
  const label = `${mdy(days[0].date)} - ${mdy(days[6].date)}`
  const choices = view === 'Employee' ? ['All', ...EMPLOYEES, 'Unbooked'] : ['All', ...LOCATIONS]
  const openEvent = days.flatMap(d => d.events).find(e => e.id === open)

  const place = (offset, minute) => {
    if (!options) return
    const hh = String(Math.floor(minute / 60)).padStart(2, '0'); const mm = String(minute % 60).padStart(2, '0')
    const date = clubTime(now, offset, '12:00').slice(0, 10)
    const endM = minute + duration
    setPlaced(p => [...p, {
      id: `placed-${p.length + 1}-${offset}-${minute}`, date, kind: /PT|Day One/.test(picked) ? 'appt' : 'class', start: `${hh}:${mm}`,
      end: `${String(Math.floor(endM / 60)).padStart(2, '0')}:${String(endM % 60).padStart(2, '0')}`, minutes: duration, name: picked,
      employee: view === 'Employee' && who !== 'All' && who !== 'Unbooked' ? who : null, location: view === 'Location' && who !== 'All' ? who : 'PT ROOM',
      max: /PT|Day One/.test(picked) ? 1 : 20, booked: 0, at: clubTime(now, offset, `${hh}:${mm}`), offset,
    }])
    toast(`${picked} scheduled.`, 'success')
  }

  return (
    <div className="cal">
      <div className="cal-bar">
        <button type="button" className={`cal-opt${options ? ' on' : ''}`} aria-label="Calendar options" onClick={() => setOptions(o => !o)}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#0073BA" strokeWidth="1.5" aria-hidden="true"><path d="M6 3v14M14 3v14M4 7h4M12 13h4" /></svg>
        </button>
        <div className="cal-f"><label className="abc-label">Event</label><b>{picked}</b></div>
        <div className="cal-f"><label className="abc-label">View</label><Select value={view} onChange={(v) => { setView(v); setWho('All') }} width={130} options={[{ value: 'Employee', label: 'Employee' }, { value: 'Location', label: 'Location' }]} /></div>
        <div className="cal-f"><label className="abc-label">{view}</label><Select value={who} onChange={setWho} width={220} options={choices.map(x => ({ value: x, label: x }))} /></div>
        <div className="cal-f"><label className="abc-label">Date</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button type="button" className="cal-arrow" aria-label="Previous week" onClick={() => setWeek(w => w - 1)}>‹</button>
            <div className="abc-input" style={{ width: 230 }}>{label}</div>
            <button type="button" className="cal-arrow" aria-label="Next week" onClick={() => setWeek(w => w + 1)}>›</button>
          </div>
        </div>
        <div className="cal-f"><label className="abc-label">Member Search</label>
          {member
            ? <div className="abc-input" style={{ width: 230, display: 'flex', justifyContent: 'space-between' }}><span className="trunc">{fullName(member)}</span><a className="abc-link" onClick={() => setMember(null)}>Clear</a></div>
            : <button type="button" className="abc-input" style={{ width: 230, textAlign: 'left', color: '#CECED9', cursor: 'pointer' }} onClick={() => openFind(setMember)}>Search</button>}
        </div>
        <Button kind="primary" size="md" style={{ marginLeft: 'auto', alignSelf: 'flex-end' }} onClick={() => toast('Not part of practice yet.')}>Create Group</Button>
      </div>
      {options && (
        <div className="cal-options">
          <div style={{ display: 'grid', gap: 10, width: 300 }}>
            <div><label className="abc-label">Category</label><Select value="All" onChange={() => {}} options={[{ value: 'All', label: 'All' }]} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label className="abc-label">Level</label><Select value="All" onChange={() => {}} options={[{ value: 'All', label: 'All' }]} /></div>
              <div><label className="abc-label">Default Duration</label><Select value="All" onChange={() => {}} options={[{ value: 'All', label: 'All' }]} /></div>
            </div>
            <div><label className="abc-label">Create Event Duration</label><Select value={duration} onChange={setDuration} options={[15, 30, 45, 60, 90].map(x => ({ value: x, label: `${x} minutes` }))} /></div>
            <div style={{ color: '#75707D', fontSize: 12 }}>Pick an event, then click a time on the calendar to schedule it.</div>
          </div>
          <div className="cal-evlist">
            <div className="cal-evrow cal-evhead"><span>EVENT ({EVENT_TYPES.length})</span><span>UNSCHEDULED</span></div>
            {EVENT_TYPES.map(t => <button key={t} type="button" className={`cal-evrow${t === picked ? ' on' : ''}`} onClick={() => setPicked(t)}><span>{t} <small>Level 1</small></span><span>0</span></button>)}
          </div>
        </div>
      )}
      <div className="cal-grid abc-scroll">
        <div className="cal-head"><span />{days.map(d => <span key={d.offset} className={d.offset === 0 ? 'today' : ''}>{DAY.format(new Date(d.date.slice(0, 10) + 'T12:00:00Z'))}</span>)}</div>
        <div className="cal-body" style={{ height: ((END - START) / 15) * ROW }}>
          <div className="cal-times">{Array.from({ length: (END - START) / 60 }, (_, i) => <span key={i} style={{ top: i * 4 * ROW }}>{((START / 60 + i) % 12) || 12} {START / 60 + i < 12 ? 'AM' : 'PM'}</span>)}</div>
          {days.map(d => (
            <div key={d.offset} className={`cal-day${options ? ' placing' : ''}`}
              onClick={(e) => { if (e.target !== e.currentTarget) return; const y = e.nativeEvent.offsetY; place(d.offset, START + Math.floor(y / ROW) * 15) }}>
              {(() => { const shown = d.events.filter(filter); const lanes = layoutDay(shown); return shown.map(e => {
                const { lane, lanes: n } = lanes.get(e.id)
                const top = ((startMinutes(e) - START) / 15) * ROW
                const h = Math.max(ROW, ((endMinutes(e) - startMinutes(e)) / 15) * ROW - 2)
                const [bg, fg] = COLORS[e.kind]
                const mine = member && enrolledMembers(e, state.members).some(m => m.id === member.id)
                return (
                  <button key={e.id} type="button" className="cal-ev" style={{ top, height: h, left: `calc(${(lane / n) * 100}% + 3px)`, width: `calc(${100 / n}% - 6px)`, background: bg, color: fg, outline: mine ? '3px solid #76B856' : undefined }}
                    onClick={() => setOpen(e.id)} title={`${e.name} ${clockRange(e)}`}>
                    <b>{e.name}</b><span>{clockRange(e)}</span>{h > 50 && <span>{bookedCount(e, state.members)}/{e.max} · {e.employee || 'Unbooked'}</span>}
                  </button>
                )
              }) })()}
            </div>
          ))}
        </div>
      </div>
      {openEvent && (
        <EditEvent event={openEvent} members={state.members} member={member} onClose={() => setOpen(null)}
          onEnroll={(m, e) => busy(600, () => onEnroll(m, e))}
          onRemove={(m, e) => busy(600, () => { dispatch({ type: 'unenroll_event', member_id: m.id, event_id: e.id }); toast(`${m.first_name} ${m.last_name} was removed.`, 'success') })}
          openFind={openFind} onOpenMember={onOpenMember} />
      )}
    </div>
  )
}
