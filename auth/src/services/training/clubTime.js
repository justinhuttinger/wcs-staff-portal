// auth/src/services/training/clubTime.js
// The practice club's clock (Pacific time) and the CRM's fixed pipeline and
// calendars. Same maths as the browser copy (portal .../training/sim/clubTime.js),
// so a tour booked "tomorrow at 5:30 PM" on screen grades the same here.
const TZ = 'America/Los_Angeles'

const PIPELINE = {
  name: 'Membership Pipeline',
  stages: ['New Lead', 'Contacted', 'Tour Booked', 'No Show', 'Trial Started', 'Joined'],
}
// minutes = slot length on the calendar.
const CALENDARS = {
  tour: { name: 'Gym Tour', minutes: 30 },
  day_one: { name: 'Day One', minutes: 60 },
}

const FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function zoned(ms) {
  const p = Object.fromEntries(FMT.formatToParts(new Date(ms)).map(x => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute }
}

// Minutes the club's clock is ahead of UTC at this instant (-480 or -420).
function offsetAt(ms) {
  const p = zoned(ms)
  return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - Math.floor(ms / 60000) * 60000) / 60000)
}

// Club wall-clock time -> UTC ms (DST-safe: re-check the offset at the answer).
function fromClub(y, m, d, h, mi) {
  const guess = Date.UTC(y, m - 1, d, h, mi)
  let t = guess - offsetAt(guess) * 60000
  const again = guess - offsetAt(t) * 60000
  if (again !== t) t = again
  return t
}

// ISO for "today + days at HH:MM" on the club's clock.
function clubTime(now, days, hhmm) {
  const p = zoned(new Date(now).getTime())
  const day = new Date(Date.UTC(p.y, p.m - 1, p.d + Number(days || 0)))
  const [h, mi] = String(hhmm || '00:00').split(':').map(Number)
  return new Date(fromClub(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), h || 0, mi || 0)).toISOString()
}

// { date: 'YYYY-MM-DD', time: 'HH:MM' } on the club's clock.
function clubParts(iso) {
  const p = zoned(new Date(iso).getTime())
  const two = (n) => String(n).padStart(2, '0')
  return { date: `${p.y}-${two(p.m)}-${two(p.d)}`, time: `${two(p.h)}:${two(p.mi)}` }
}

// Whole club days from `fromIso`'s date to `toIso`'s date (tomorrow = 1).
function clubDayDiff(fromIso, toIso) {
  const a = clubParts(fromIso).date.split('-').map(Number)
  const b = clubParts(toIso).date.split('-').map(Number)
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000)
}

module.exports = { TZ, fromClub, PIPELINE, CALENDARS, clubTime, clubParts, clubDayDiff }
