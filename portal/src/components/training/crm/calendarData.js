// Pure helpers for the practice GHL Calendars: club-clock dates, the week /
// month grids, appointment tiles and the Appointment List View tabs.
import { CALENDARS, clubParts, fromClub } from '../sim/clubTime.js'
import { fullName } from './crmData.js'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const ymd = (s) => s.split('-').map(Number)
const iso = (t) => new Date(t).toISOString().slice(0, 10)
export const addDays = (date, n) => { const [y, m, d] = ymd(date); return iso(Date.UTC(y, m - 1, d + n)) }
export const dow = (date) => { const [y, m, d] = ymd(date); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() }
export const weekStart = (date) => addDays(date, -dow(date))
export const weekDays = (date) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i))
export const dayNum = (date) => ymd(date)[2]

// 6 rows of 7 days covering the month `date` is in.
export function monthDays(date) {
  const [y, m] = ymd(date)
  const first = `${y}-${String(m).padStart(2, '0')}-01`
  const start = weekStart(first)
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

export function rangeLabel(view, date) {
  const [y, m, d] = ymd(date)
  if (view === 'day') return `${DOW[dow(date)]}, ${MON[m - 1]} ${d}, ${y}`
  if (view === 'month') return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${y}`
  const days = weekDays(date)
  const [ay, am, ad] = ymd(days[0]); const [by, bm, bd] = ymd(days[6])
  if (ay !== by) return `${MON[am - 1]} ${ad}, ${ay} – ${MON[bm - 1]} ${bd}, ${by}`
  return am === bm ? `${MON[am - 1]} ${ad} – ${bd}, ${ay}` : `${MON[am - 1]} ${ad} – ${MON[bm - 1]} ${bd}, ${ay}`
}

export const step = (view, date, dir) => {
  if (view === 'day') return addDays(date, dir)
  if (view === 'week') return addDays(date, 7 * dir)
  const [y, m] = ymd(date)
  return iso(Date.UTC(y, m - 1 + dir, 1))
}

export const fmt12 = (hhmm) => {
  const [h, mi] = hhmm.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const mins = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }
const hhmm = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`

export const apptTitle = (a, contact) => a.title || `${CALENDARS[a.calendar]?.name || 'Appointment'} - ${fullName(contact) || 'Guest'}`

// Appointments as calendar tiles on the club clock.
export function tiles(appts, contactsById) {
  return (appts || []).map(a => {
    const p = clubParts(a.at)
    const start = mins(p.time)
    const end = start + (CALENDARS[a.calendar]?.minutes || 30)
    return { a, id: a.id, date: p.date, start, end, time: `${fmt12(p.time)} - ${fmt12(hhmm(end))}`, title: apptTitle(a, contactsById[a.contact_id]) }
  })
}

// Overlapping tiles share the column side by side: id -> { lane, lanes }.
export function lanes(list) {
  const sorted = [...list].sort((a, b) => a.start - b.start || b.end - a.end)
  const out = new Map()
  let group = []; let groupEnd = -1
  const flush = () => { const n = Math.max(...group.map(g => g.lane)) + 1; group.forEach(g => out.set(g.t.id, { lane: g.lane, lanes: n })); group = [] }
  for (const t of sorted) {
    if (group.length && t.start >= groupEnd) flush()
    const used = new Set(group.filter(g => g.t.end > t.start).map(g => g.lane))
    let lane = 0; while (used.has(lane)) lane++
    group.push({ t, lane }); groupEnd = Math.max(groupEnd, t.end)
  }
  if (group.length) flush()
  return out
}

// Appointment List View: Upcoming (not cancelled, from now), Cancelled, All.
export function listView(appts, contactsById, now, tab, q) {
  const query = String(q || '').trim().toLowerCase()
  const t = Date.parse(now)
  return (appts || [])
    .filter(a => (tab === 'cancelled' ? a.status === 'cancelled' : tab === 'upcoming' ? a.status !== 'cancelled' && Date.parse(a.at) >= t : true))
    .filter(a => !query || apptTitle(a, contactsById[a.contact_id]).toLowerCase().includes(query))
    .sort((a, b) => (tab === 'upcoming' ? 1 : -1) * (Date.parse(a.at) - Date.parse(b.at)))
}

// Booking-form slot list for a calendar, 6 AM to 9 PM in its slot length.
export function slots(calendar) {
  const len = CALENDARS[calendar]?.minutes || 30
  const out = []
  for (let n = 6 * 60; n + len <= 21 * 60; n += len) out.push(hhmm(n))
  return out
}

export const toIso = (date, time) => { const [y, m, d] = ymd(date); const [h, mi] = time.split(':').map(Number); return new Date(fromClub(y, m, d, h, mi)).toISOString() }

// Blocked off time as calendar tiles (same shape as tiles(); a._block marks
// them). A block for 'all' shows on every calendar filter.
export function blockTiles(blocks, cal = 'all') {
  return (blocks || []).filter(b => cal === 'all' || b.calendar === 'all' || b.calendar === cal).map(b => {
    const s = clubParts(b.start)
    const e = clubParts(b.end)
    const start = mins(s.time)
    const end = e.date === s.date ? mins(e.time) : 24 * 60
    return { a: { ...b, status: 'blocked', _block: true }, id: b.id, date: s.date, start, end, time: `${fmt12(s.time)} - ${fmt12(hhmm(end))}`, title: b.title || 'Blocked off time' }
  })
}
