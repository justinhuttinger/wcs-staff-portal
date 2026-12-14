// Practice GHL Calendars, from GHL's help screenshots: Calendar View
// (day / week / month), the Book Appointment dialog, and the Appointment List
// View with its inline status dropdown. Everything goes through the sim's
// book / reschedule / set-status actions, so the contact page shows the same.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { CALENDARS, clubParts } from '../sim/clubTime'
import { Icon } from './icons'
import { Avatar, Menu, useOutside } from './ui'
import { APPT_LABEL, fullName } from './crmData'
import { ContactPicker, Field, GModal, Select } from './Form'
import { DOW, apptTitle, blockTiles, dayNum, fmt12, lanes, listView, monthDays, rangeLabel, slots, step, tiles, toIso, weekDays } from './calendarData'

const START_H = 6
const END_H = 21
const HOUR = 52
const STATUS_OPTS = Object.entries(APPT_LABEL)
const VIEWS = [['day', 'Day view'], ['week', 'Week view'], ['month', 'Month view']]

function Dd({ label, value, options, onPick, blue, width = 150 }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="gx-ddw">
      <button type="button" className={`ghl-btn${blue ? ' blue' : ''}`} style={{ minWidth: width, justifyContent: 'space-between' }} onClick={() => setOpen(o => !o)}>
        {label}<Icon n="chevD" size={16} />
      </button>
      {open && <Menu options={options.map(([v, l]) => ({ value: v, label: l }))} value={value} width={width + 20} style={{ top: 40, left: 0, padding: '4px 0' }}
        onPick={(v) => { onPick(v); setOpen(false) }} onClose={() => setOpen(false)} />}
    </span>
  )
}

// Half-hour times for blocked off time, 6:00 AM to 9:00 PM.
const BLOCK_TIMES = Array.from({ length: 31 }, (_, i) => { const n = 6 * 60 + i * 30; return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}` })

function BlockForm({ f, set }) {
  return (
    <>
      <Field label="Title"><input className="gx-in" placeholder="(eg) Staff meeting" value={f.title} onChange={(e) => set('title')(e.target.value)} aria-label="Block title" /></Field>
      <Field label="Calendar"><Select value={f.calendar} onChange={set('calendar')} options={[['all', 'All calendars'], ...Object.entries(CALENDARS).map(([k, c]) => [k, c.name])]} aria-label="Block calendar" /></Field>
      <div className="gx-row2">
        <Field label="Date" half><input className="gx-in" type="date" value={f.date} onChange={(e) => set('date')(e.target.value)} aria-label="Block date" /></Field>
        <div className="gx-row2 half" style={{ flex: 1 }}>
          <Field label="From" half><Select value={f.from} onChange={set('from')} options={BLOCK_TIMES.slice(0, -1).map(t => [t, fmt12(t)])} aria-label="From" /></Field>
          <Field label="To" half><Select value={f.to} onChange={set('to')} options={BLOCK_TIMES.slice(1).map(t => [t, fmt12(t)])} aria-label="To" /></Field>
        </div>
      </div>
      <div className="gx-hint">No one can book these calendars during blocked off time. Pacific Time.</div>
      {f.to <= f.from && <div className="gx-hint" style={{ color: '#d92d20' }}>End time must be after the start time.</div>}
    </>
  )
}

function BookDialog({ init, contacts, onClose, onSave, onSaveBlock, onDeleteBlock }) {
  const editing = !!init.id
  const [mode, setMode] = useState(init.mode || 'appt')
  const [f, setF] = useState(() => ({ calendar: 'tour', title: '', status: 'confirmed', contact_id: '', ...init }))
  const [b, setB] = useState(() => {
    const from = BLOCK_TIMES.includes(init.from || init.time) ? (init.from || init.time) : '12:00'
    const to = init.to || BLOCK_TIMES[Math.min(BLOCK_TIMES.length - 1, BLOCK_TIMES.indexOf(from) + 2)]
    return { calendar: init.mode === 'block' ? init.calendar : 'all', title: init.mode === 'block' ? init.title : '', date: init.date, from, to }
  })
  const set = (k) => (v) => setF(x => ({ ...x, [k]: v }))
  const setBk = (k) => (v) => setB(x => ({ ...x, [k]: v }))
  const times = slots(f.calendar)
  const time = times.includes(f.time) ? f.time : (f.time || times[0])
  const contact = contacts.find(c => c.id === f.contact_id)
  const ok = mode === 'block' ? !!(b.date && b.to > b.from) : !!(f.contact_id && f.date && time)
  const blockEdit = editing && init.mode === 'block'
  const title = blockEdit ? 'Edit Blocked Off Time' : editing ? 'Edit Appointment' : mode === 'block' ? 'Blocked Off Time' : 'Book Appointment'
  return (
    <GModal title={title} onClose={onClose} width={640}
      left={mode === 'appt' ? <label className="gx-stsel">Status <Select value={f.status} onChange={set('status')} options={STATUS_OPTS} aria-label="Status" /></label>
        : blockEdit ? <button type="button" className="ghl-btn" style={{ color: '#d92d20' }} onClick={() => onDeleteBlock(init.id)}><Icon n="trash" size={16} />Delete</button> : null}
      foot={<>
        <button type="button" className="ghl-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="ghl-btn pri" disabled={!ok} onClick={() => (mode === 'block' ? onSaveBlock({ ...b, id: init.mode === 'block' ? init.id : null }) : onSave({ ...f, time }))}>
          {mode === 'block' ? 'Save' : editing ? 'Update' : 'Book Appointment'}
        </button>
      </>}>
      <div className="gx-mtabs" role="tablist">
        {[['appt', 'Appointment'], ['block', 'Blocked off time']].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={mode === k} className={mode === k ? 'on' : ''} disabled={editing && mode !== k} onClick={() => setMode(k)}>{l}</button>
        ))}
      </div>
      {mode === 'block' ? <BlockForm f={b} set={setBk} /> : <>
        <Field label="Calendar"><Select value={f.calendar} onChange={set('calendar')} options={Object.entries(CALENDARS).map(([k, c]) => [k, c.name])} disabled={editing} aria-label="Calendar" /></Field>
        <Field label="Appointment Title"><input className="gx-in" placeholder="(eg) Appointment with Bob" value={f.title} onChange={(e) => set('title')(e.target.value)} /></Field>
        <div className="gx-row2">
          <Field label="Date" half><input className="gx-in" type="date" value={f.date} onChange={(e) => set('date')(e.target.value)} aria-label="Date" /></Field>
          <Field label="Time" half><Select value={time} onChange={set('time')} options={times.map(t => [t, fmt12(t)])} aria-label="Time" /></Field>
        </div>
        <div className="gx-hint">Slot length {CALENDARS[f.calendar].minutes} mins · Pacific Time</div>
        <Field label="Select Contact" req>
          {editing ? <div className="gx-in ro">{fullName(contact)}</div> : <ContactPicker contacts={contacts} value={f.contact_id} onChange={set('contact_id')} />}
        </Field>
      </>}
    </GModal>
  )
}

function Tile({ t, pos, onOpen, compact }) {
  const st = t.a.status
  return (
    <button type="button" className={`gx-ev ${st}`} data-appt={t.id} title={`${t.title}\n${t.time}\nAppointment`}
      style={pos} onClick={(e) => { e.stopPropagation(); onOpen(t.a) }}>
      <b className="trunc">{t.title}</b>
      {!compact && <span className="trunc">{t.time}</span>}
    </button>
  )
}

function TimeGrid({ days, today, nowMin, byDay, onSlot, onOpen, gmt }) {
  const ref = useRef(null)
  useEffect(() => { if (ref.current) ref.current.scrollTop = HOUR * 2 }, [])
  const hours = Array.from({ length: END_H - START_H }, (_, i) => START_H + i)
  return (
    <div className="gx-cal">
      <div className="gx-cal-hd" style={{ gridTemplateColumns: `72px repeat(${days.length}, 1fr)` }}>
        <div className="gmt">GMT<br />{gmt}</div>
        {days.map(d => <div key={d} className={d === today ? 'today' : ''}>{dayNum(d)} {DOW[new Date(`${d}T12:00:00Z`).getUTCDay()]}</div>)}
      </div>
      <div className="gx-cal-ad" style={{ gridTemplateColumns: `72px repeat(${days.length}, 1fr)` }}>
        <div>All day</div>{days.map(d => <div key={d} />)}
      </div>
      <div className="gx-cal-sc" ref={ref}>
        <div className="gx-cal-g" style={{ gridTemplateColumns: `72px repeat(${days.length}, 1fr)`, height: hours.length * HOUR }}>
          <div className="gx-cal-hrs">{hours.map(h => <div key={h} style={{ height: HOUR }}>{fmt12(`${String(h).padStart(2, '0')}:00`)}</div>)}</div>
          {days.map(d => {
            const list = byDay[d] || []
            const lay = lanes(list)
            return (
              <div key={d} className="gx-cal-day" data-date={d}
                onClick={(e) => {
                  const y = e.clientY - e.currentTarget.getBoundingClientRect().top
                  const m = START_H * 60 + Math.floor(y / (HOUR / 2)) * 30
                  onSlot(d, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
                }}>
                {hours.map(h => <div key={h} className="ln" style={{ height: HOUR }} />)}
                {list.map(t => {
                  const l = lay.get(t.id) || { lane: 0, lanes: 1 }
                  const top = (t.start - START_H * 60) / 60 * HOUR
                  const h = Math.max(20, (t.end - t.start) / 60 * HOUR - 2)
                  return <Tile key={t.id} t={t} compact={h < 36} onOpen={onOpen}
                    pos={{ top, height: h, left: `calc(${(l.lane / l.lanes) * 100}% + 2px)`, width: `calc(${100 / l.lanes}% - 4px)` }} />
                })}
                {d === today && nowMin >= START_H * 60 && nowMin <= END_H * 60 && <div className="gx-now" style={{ top: (nowMin - START_H * 60) / 60 * HOUR }} />}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function MonthGrid({ date, today, byDay, onSlot, onOpen }) {
  const days = monthDays(date)
  const month = date.slice(0, 7)
  return (
    <div className="gx-mon">
      <div className="gx-mon-hd">{DOW.map(d => <div key={d}>{d}</div>)}</div>
      <div className="gx-mon-g">
        {days.map(d => {
          const list = (byDay[d] || []).sort((a, b) => a.start - b.start)
          return (
            <div key={d} className={`gx-mon-c${d.slice(0, 7) !== month ? ' out' : ''}`} data-date={d} onClick={() => onSlot(d, '10:00')}>
              <span className={`n${d === today ? ' today' : ''}`}>{dayNum(d)}</span>
              {list.slice(0, 3).map(t => (
                <button key={t.id} type="button" className={`gx-mev ${t.a.status}`} data-appt={t.id} onClick={(e) => { e.stopPropagation(); onOpen(t.a) }}>
                  <i />{t.time.split(' - ')[0].replace(':00', '').replace(' AM', 'a').replace(' PM', 'p')} <span className="trunc">{t.title}</span>
                </button>
              ))}
              {list.length > 3 && <span className="more">+{list.length - 3} more</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function RowMenu({ onEdit, onClose }) {
  const ref = useRef(null)
  useOutside(ref, onClose)
  return (
    <div ref={ref} className="ghl-menu" style={{ right: 8, top: 34, width: 140, padding: '4px 0' }}>
      <button type="button" className="ghl-opt" onClick={onEdit}>Edit</button>
      <button type="button" className="ghl-opt" onClick={onEdit}>Reschedule</button>
    </div>
  )
}

function ListView({ appts, byId, now, onOpen, onStatus, onOpenContact }) {
  const [tab, setTab] = useState('upcoming')
  const [q, setQ] = useState('')
  const [menu, setMenu] = useState(null)
  const rows = listView(appts, byId, now, tab, q)
  return (
    <div className="gx-alv">
      <div className="gx-alv-tb">
        <div className="gx-mtabs">
          {[['upcoming', 'Upcoming'], ['cancelled', 'Cancelled'], ['all', 'All']].map(([k, l]) => (
            <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <span className="gx-sbox"><Icon n="search" size={16} /><input placeholder="Search by title" value={q} onChange={(e) => setQ(e.target.value)} /></span>
      </div>
      <table className="gx-otbl">
        <thead><tr><th style={{ width: 40 }}>#</th><th>Title</th><th>Contact</th><th>Status</th><th>Appointment Time</th><th>Calendar</th><th style={{ width: 40 }} /></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={7} className="none">No appointments found</td></tr>}
          {rows.map((a, i) => {
            const c = byId[a.contact_id]
            const p = clubParts(a.at)
            return (
              <tr key={a.id} data-appt={a.id}>
                <td>{i + 1}</td>
                <td><button type="button" className="lnk" onClick={() => onOpen(a)}>{apptTitle(a, c)}</button></td>
                <td><span className="gx-otbl-c" onClick={() => c && onOpenContact && onOpenContact(c.id)}>{c && <Avatar contact={c} size={24} font={10} />}{fullName(c)}</span></td>
                <td>
                  <span className={`gx-sts ${a.status}`}>
                    <select value={a.status} aria-label="Appointment status" onChange={(e) => onStatus(a, e.target.value)}>
                      {STATUS_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <Icon n="chevD" size={14} />
                  </span>
                </td>
                <td>{new Date(`${p.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}, {fmt12(p.time)}</td>
                <td>{CALENDARS[a.calendar]?.name}</td>
                <td style={{ position: 'relative' }}>
                  <button type="button" className="ghl-kebab" aria-label="Row actions" onClick={() => setMenu(menu === a.id ? null : a.id)}><Icon n="dotsV" size={18} /></button>
                  {menu === a.id && <RowMenu onEdit={() => { setMenu(null); onOpen(a) }} onClose={() => setMenu(null)} />}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// Calendar Settings: the club's calendars, from GHL's Calendars settings list.
// Practice-only: status toggles and details don't change booking rules.
const CAL_INFO = {
  tour: { type: 'Event', desc: 'Free tour of the club with a coach.', team: 'Front Desk', interval: 30, buffer: 0, notice: '1 hour' },
  day_one: { type: 'Event', desc: 'First workout with a coach after joining.', team: 'Coaches', interval: 60, buffer: 15, notice: '12 hours' },
}
function CalendarSettings({ appts, now }) {
  const [on, setOn] = useState(() => Object.fromEntries(Object.keys(CALENDARS).map(k => [k, true])))
  const [open, setOpen] = useState(null)
  const [copied, setCopied] = useState(null)
  const upcoming = (k) => appts.filter(a => a.calendar === k && a.status !== 'cancelled' && Date.parse(a.at) >= Date.parse(now)).length
  return (
    <div className="gx-cs">
      <div className="gx-ma-hd"><div><h1>Calendars</h1><p>Create and manage the calendars people book into.</p></div></div>
      <div className="gx-ma-card">
        <table className="gx-ma-t">
          <thead><tr><th>Calendar Name</th><th>Type</th><th>Duration</th><th>Upcoming</th><th>Status</th><th /></tr></thead>
          <tbody>
            {Object.entries(CALENDARS).map(([k, c]) => (
              <Fragment key={k}>
                <tr data-cal={k}>
                  <td><button type="button" className="lnk" style={{ color: '#155eef', fontWeight: 500 }} onClick={() => setOpen(open === k ? null : k)}>{c.name}</button></td>
                  <td>{CAL_INFO[k]?.type || 'Event'}</td>
                  <td>{c.minutes} mins</td>
                  <td>{upcoming(k)}</td>
                  <td><button type="button" className={`gx-tog${on[k] ? ' on' : ''}`} role="switch" aria-checked={on[k]} aria-label={`${c.name} active`} onClick={() => setOn(o => ({ ...o, [k]: !o[k] }))} /></td>
                  <td style={{ width: 150 }}>
                    <button type="button" className="ghl-btn" style={{ height: 30 }} onClick={() => { navigator.clipboard?.writeText(`https://example.com/book/${k}`).catch(() => {}); setCopied(k) }}>
                      {copied === k ? 'Copied' : 'Copy link'}
                    </button>
                  </td>
                </tr>
                {open === k && (
                  <tr><td colSpan={6} style={{ padding: 0 }}>
                    <div className="gx-cs-det">
                      <span>Description</span><b>{CAL_INFO[k]?.desc}</b>
                      <span>Team</span><b>{CAL_INFO[k]?.team}</b>
                      <span>Availability</span><b>Mon to Sun, 6:00 AM to 9:00 PM (Pacific Time)</b>
                      <span>Slot interval</span><b>{CAL_INFO[k]?.interval} mins</b>
                      <span>Buffer after</span><b>{CAL_INFO[k]?.buffer} mins</b>
                      <span>Minimum notice</span><b>{CAL_INFO[k]?.notice}</b>
                      <span>Booking link</span><b>https://example.com/book/{k}</b>
                    </div>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function Calendars({ state, dispatch, now, tab = 'Calendar View', onOpenContact }) {
  const today = clubParts(now).date
  const nowMin = (() => { const [h, m] = clubParts(now).time.split(':').map(Number); return h * 60 + m })()
  const off = Math.round((Date.parse(`${clubParts(now).date}T${clubParts(now).time}:00Z`) - Date.parse(now)) / 3600000)
  const gmt = `${off < 0 ? '-' : '+'}${String(Math.abs(off)).padStart(2, '0')}:00`
  const [view, setView] = useState('week')
  const [date, setDate] = useState(today)
  const [cal, setCal] = useState('all')
  const [manage, setManage] = useState(false)
  const [kind, setKind] = useState('all')
  const [dialog, setDialog] = useState(null)
  const contacts = state.contacts || []
  const byId = useMemo(() => Object.fromEntries(contacts.map(c => [c.id, c])), [contacts])
  const appts = state.appointments || []
  const blocks = state.blocked_slots
  const shown = useMemo(() => [
    ...(kind === 'blocked' ? [] : tiles(appts.filter(a => (cal === 'all' || a.calendar === cal)), byId)),
    ...(kind === 'appointments' ? [] : blockTiles(blocks, cal)),
  ], [appts, blocks, byId, cal, kind])
  const byDay = useMemo(() => {
    const m = {}
    for (const t of shown) (m[t.date] = m[t.date] || []).push(t)
    return m
  }, [shown])

  const openNew = (d = today, time) => setDialog({ date: d, time: time || '10:00', calendar: cal === 'all' ? 'tour' : cal })
  const openAppt = (a) => {
    if (a._block) { const s0 = clubParts(a.start); const e0 = clubParts(a.end); setDialog({ mode: 'block', id: a.id, calendar: a.calendar, title: a.title, date: s0.date, from: s0.time, to: e0.time }); return }
    const p = clubParts(a.at); setDialog({ ...a, title: a.title || '', date: p.date, time: p.time })
  }
  const saveBlock = (b) => {
    dispatch({ type: 'block_time', block_id: b.id || `block-${Date.now().toString(36)}`, calendar: b.calendar, title: b.title, start: toIso(b.date, b.from), end: toIso(b.date, b.to) })
    setDialog(null)
  }
  const deleteBlock = (id) => { dispatch({ type: 'remove_blocked_time', block_id: id }); setDialog(null) }
  const save = (f) => {
    const start = toIso(f.date, f.time)
    if (!f.id) {
      dispatch({ type: 'book_appointment', appointment_id: `appt-${Date.now().toString(36)}`, contact_id: f.contact_id, calendar: f.calendar, start, status: f.status, title: f.title })
    } else {
      const a = appts.find(x => x.id === f.id)
      const moved = a && Date.parse(a.at) !== Date.parse(start)
      if (moved) dispatch({ type: 'reschedule_appointment', appointment_id: f.id, start })
      if (f.status !== (moved ? 'confirmed' : a?.status)) dispatch({ type: 'set_appointment_status', appointment_id: f.id, status: f.status })
    }
    setDialog(null)
  }
  const setStatus = (a, status) => { if (status !== a.status) dispatch({ type: 'set_appointment_status', appointment_id: a.id, status }) }

  if (tab === 'Calendar Settings') return <CalendarSettings appts={appts} now={now} />

  return (
    <div className="gx-cals">
      {tab === 'Appointment List View' ? (
        <ListView appts={appts} byId={byId} now={now} onOpen={openAppt} onStatus={setStatus} onOpenContact={onOpenContact} />
      ) : (
        <div className={`gx-cv${manage ? ' with-panel' : ''}`}>
          <div className="gx-cv-tb">
            <button type="button" className="ghl-btn" onClick={() => setDate(today)}>Today</button>
            <span className="gx-rng">
              <button type="button" aria-label="Previous" onClick={() => setDate(d => step(view, d, -1))}><Icon n="chevL" size={18} /></button>
              <b>{rangeLabel(view, date)}</b>
              <button type="button" aria-label="Next" onClick={() => setDate(d => step(view, d, 1))}><Icon n="chevR" size={18} /></button>
            </span>
            <Dd label={VIEWS.find(v => v[0] === view)[1]} value={view} options={VIEWS} onPick={setView} width={140} />
            <Dd blue label={cal === 'all' ? 'Meetings' : CALENDARS[cal].name} value={cal} width={150}
              options={[['all', 'All calendars'], ...Object.entries(CALENDARS).map(([k, c]) => [k, c.name])]} onPick={setCal} />
            <span className="sp" />
            <button type="button" className={`ghl-btn blue${manage ? ' focus' : ''}`} onClick={() => setManage(m => !m)}><Icon n="funnelLine" size={16} />Manage view</button>
            <button type="button" className="ghl-btn icon" aria-label="More"><Icon n="dotsV" size={18} /></button>
            <button type="button" className="ghl-btn pri" onClick={() => openNew(view === 'day' ? date : today)}><Icon n="plus" size={16} />New</button>
          </div>
          <div className="gx-cv-body">
            {view === 'month'
              ? <MonthGrid date={date} today={today} byDay={byDay} onSlot={openNew} onOpen={openAppt} />
              : <TimeGrid days={view === 'day' ? [date] : weekDays(date)} today={today} nowMin={nowMin} byDay={byDay} onSlot={openNew} onOpen={openAppt} gmt={gmt} />}
            {manage && (
              <aside className="gx-mv">
                <div className="gx-mv-h"><b>Manage view</b><button type="button" aria-label="Close" onClick={() => setManage(false)}><Icon n="x" size={18} /></button></div>
                <div className="gx-mv-box">
                  <b>View by type</b>
                  {[['all', 'All'], ['appointments', 'Appointments'], ['blocked', 'Blocked slots']].map(([k, l]) => (
                    <label key={k}><input type="radio" name="vbt" checked={kind === k} onChange={() => setKind(k)} />{l}</label>
                  ))}
                </div>
                <div className="gx-mv-f"><b>Filters</b><button type="button" onClick={() => { setCal('all'); setKind('all') }}><Icon n="x" size={14} />Clear all</button></div>
                <div className="gx-mv-sec"><Icon n="chevD" size={16} />Calendars</div>
                {Object.entries(CALENDARS).map(([k, c]) => (
                  <label key={k} className="gx-mv-cb"><input type="checkbox" checked={cal === 'all' || cal === k}
                    onChange={(e) => setCal(e.target.checked ? 'all' : Object.keys(CALENDARS).find(x => x !== k))} />{c.name}</label>
                ))}
              </aside>
            )}
          </div>
        </div>
      )}
      {dialog && <BookDialog init={dialog} contacts={contacts} onClose={() => setDialog(null)} onSave={save} onSaveBlock={saveBlock} onDeleteBlock={deleteBlock} />}
    </div>
  )
}
