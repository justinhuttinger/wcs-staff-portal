// Date math for the practice CRM's dashboard date range picker. Pure and
// string based ('YYYY-MM-DD'), computed in UTC so the browser's time zone
// never shifts a day. Weeks start on Sunday, like the recorded picker.

// Recorded order up to "Last month"; the tail was not visible in the
// recording, so it is a guess (see the build sheet, not-captured item 6).
export const PRESETS = [
  { key: 'last_30_days', label: 'Last 30 days' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'today', label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'this_week', label: 'This week' },
  { key: 'next_week', label: 'Next week' },
  { key: 'last_week', label: 'Last week' },
  { key: 'last_7_days', label: 'Last 7 days' },
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'this_year', label: 'This year' },
  { key: 'last_year', label: 'Last year' },
  { key: 'custom', label: 'Custom' },
]

export const COMPARISONS = ['No comparison', 'Previous period', 'Previous year']

const pad = (n) => String(n).padStart(2, '0')
const toUtc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) }
const fromUtc = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` }
export const addDays = (s, n) => fromUtc(toUtc(s) + n * 86400000)
const ymd = (y, m, d) => fromUtc(Date.UTC(y, m, d))

export function shiftMonth(y, m, n) {
  const t = y * 12 + m + n
  return [Math.floor(t / 12), ((t % 12) + 12) % 12]
}

// The calendar date in the club's time zone (Pacific) for an ISO instant.
export function todayIn(iso, timeZone = 'America/Los_Angeles') {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
  return parts
}

export function presetRange(key, today) {
  const t = toUtc(today)
  const d = new Date(t)
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth()
  const dow = d.getUTCDay()
  const sunday = addDays(today, -dow)
  switch (key) {
    case 'yesterday': { const v = addDays(today, -1); return { from: v, to: v } }
    case 'today': return { from: today, to: today }
    case 'tomorrow': { const v = addDays(today, 1); return { from: v, to: v } }
    case 'this_week': return { from: sunday, to: addDays(sunday, 6) }
    case 'next_week': return { from: addDays(sunday, 7), to: addDays(sunday, 13) }
    case 'last_week': return { from: addDays(sunday, -7), to: addDays(sunday, -1) }
    case 'last_7_days': return { from: addDays(today, -6), to: today }
    case 'last_30_days': return { from: addDays(today, -29), to: today }
    case 'this_month': return { from: ymd(y, m, 1), to: ymd(y, m + 1, 0) }
    case 'last_month': return { from: ymd(y, m - 1, 1), to: ymd(y, m, 0) }
    case 'this_year': return { from: ymd(y, 0, 1), to: ymd(y, 11, 31) }
    case 'last_year': return { from: ymd(y - 1, 0, 1), to: ymd(y - 1, 11, 31) }
    default: return null
  }
}

// 6 x 7 cells starting on the Sunday before the 1st (a whole week before when
// the 1st is a Sunday, as the recorded November 2026 shows). month is 0-based.
export function monthGrid(year, month) {
  const first = ymd(year, month, 1)
  const start = addDays(first, -(new Date(toUtc(first)).getUTCDay() || 7))
  return Array.from({ length: 42 }, (_, i) => {
    const date = addDays(start, i)
    const d = new Date(toUtc(date))
    return { date, day: d.getUTCDate(), outside: d.getUTCMonth() !== month }
  })
}

// Click selection: a complete range restarts; an open one closes (swapping).
export function pickDay(range, date) {
  if (!range || !range.from || range.to) return { from: date, to: null }
  return date < range.from ? { from: date, to: range.from } : { from: range.from, to: date }
}

export function cellState(date, range) {
  if (!range || !range.from) return null
  const to = range.to || range.from
  if (range.from === to) return date === to ? 'single' : null
  if (date === range.from) return 'start'
  if (date === to) return 'end'
  return date > range.from && date < to ? 'in' : null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthLabel = (y, m) => `${MONTHS[m]} ${y}`
export const monthOf = (s) => { const d = new Date(toUtc(s)); return [d.getUTCFullYear(), d.getUTCMonth()] }
export const shortDate = (s) => { const d = new Date(toUtc(s)); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}` }
export const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000)
