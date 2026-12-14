// The practice club's event schedule (classes and appointments), shared by
// Club Home's Upcoming Events, Quick Enroll and the Calendar tab, so a member
// enrolled in one place shows as booked everywhere. Instructors, trainers
// and rooms are invented. Times are club (Pacific) wall-clock times.
import { clubParts, clubTime } from '../sim/clubTime.js'

// [kind, 'HH:MM', minutes, name, employee|null, location, max, booked]
const WEEKDAY = [
  ['class', '05:30', 45, 'Cycle 45', 'Tatum Fox', 'STUDIO B', 24, 18],
  ['class', '06:00', 45, 'Sets and Reps', 'Darby Knox', 'STUDIO A', 20, 14],
  ['appt', '07:00', 30, 'PT 30 MIN', 'Adrian Cole', 'PT ROOM', 1, 1],
  ['class', '09:00', 45, 'Mobility Flow', 'Hazel Ortiz', 'STUDIO A', 20, 9],
  ['appt', '10:30', 60, 'Day One', 'Bianca Torres', 'TURF', 1, 1],
  ['class', '12:00', 30, 'Express HIIT', 'Juno Hale', 'TURF', 16, 12],
  ['appt', '13:15', 30, 'PT 30 MIN', 'Cyrus Webb', 'PT ROOM', 1, 0],
  ['appt', '15:30', 30, 'PT 30 MIN', null, 'PT ROOM', 1, 0],
  ['appt', '16:00', 60, 'Day One', 'Elise Navarro', 'TURF', 1, 1],
  ['class', '17:30', 45, 'Cycle 45', 'Fallon Reid', 'STUDIO B', 24, 22],
  ['class', '18:00', 60, 'Zumba', 'Lyla Grant', 'STUDIO A', 30, 17],
  ['appt', '18:30', 30, 'PT 30 MIN', 'Kara Stone', 'PT ROOM', 1, 0],
  ['class', '19:00', 45, 'Sets and Reps', 'Darby Knox', 'STUDIO A', 20, 8],
]
const WEEKEND = [
  ['class', '08:00', 60, 'Saturday Sweat', 'Juno Hale', 'TURF', 30, 21],
  ['class', '09:30', 45, 'Cycle 45', 'Tatum Fox', 'STUDIO B', 24, 15],
  ['appt', '10:00', 60, 'Day One', 'Bianca Torres', 'TURF', 1, 0],
  ['class', '11:00', 60, 'Yoga Flow', 'Hazel Ortiz', 'STUDIO A', 25, 12],
]

export const EMPLOYEES = [...new Set([...WEEKDAY, ...WEEKEND].map(e => e[4]).filter(Boolean))].sort()
export const LOCATIONS = [...new Set([...WEEKDAY, ...WEEKEND].map(e => e[5]))].sort()
export const EVENT_TYPES = [...new Set([...WEEKDAY, ...WEEKEND].map(e => e[3]))].sort()

const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

// Events for the club day `days` from `nowIso` (0 = today).
export function eventsOn(nowIso, days) {
  const date = clubParts(clubTime(nowIso, days, '12:00')).date
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay()
  const list = dow === 0 ? [] : dow === 6 ? WEEKEND : WEEKDAY
  return list.map((e, i) => ({
    id: `${date}#${i}`,
    date,
    kind: e[0],
    start: e[1],
    end: hhmm(toMin(e[1]) + e[2]),
    minutes: e[2],
    name: e[3],
    employee: e[4],
    location: e[5],
    max: e[6],
    booked: e[7],
    at: clubTime(nowIso, days, e[1]),
  }))
}

// Booked count including practice enrollments (members[].enrollments).
export function bookedCount(event, members) {
  const extra = (members || []).filter(m => (m.enrollments || []).some(x => x.event_id === event.id)).length
  return event.booked + extra
}
export const enrolledMembers = (event, members) => (members || []).filter(m => (m.enrollments || []).some(x => x.event_id === event.id))

export function clockRange(e) {
  const ap = (m) => (m >= 720 ? 'PM' : 'AM')
  const c = (m) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')}`
  const a = toMin(e.start); const b = toMin(e.end)
  return ap(a) === ap(b) ? `${c(a)} - ${c(b)} ${ap(b)}` : `${c(a)} ${ap(a)} - ${c(b)} ${ap(b)}`
}
export const startMinutes = (e) => toMin(e.start)
export const endMinutes = (e) => toMin(e.end)
