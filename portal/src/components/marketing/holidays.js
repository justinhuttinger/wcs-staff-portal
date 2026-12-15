// Holidays and marketing moments for a year, as { date: 'YYYY-MM-DD', title, major }.
// Fixed dates plus the "nth weekday of the month" US holidays.

const pad = (n) => String(n).padStart(2, '0')
const d = (y, m, day) => `${y}-${pad(m)}-${pad(day)}`

// nth (1-based) weekday (0=Sun) of month m (1-12); n = -1 for the last one.
export function nthWeekday(y, m, weekday, n) {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
    return d(y, m, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7)
  }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const last = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay()
  return d(y, m, lastDay - ((last - weekday + 7) % 7))
}

// Western Easter (Anonymous Gregorian algorithm).
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100
  const dd = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - dd - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return d(y, month, day)
}

function shift(date, days) {
  const t = new Date(date + 'T12:00:00Z')
  t.setUTCDate(t.getUTCDate() + days)
  return t.toISOString().slice(0, 10)
}

export function holidaysFor(y) {
  const thanksgiving = nthWeekday(y, 11, 4, 4)
  return [
    { date: d(y, 1, 1), title: "New Year's Day", major: true },
    { date: d(y, 1, 2), title: 'New Year resolution season starts' },
    { date: nthWeekday(y, 1, 1, 3), title: 'MLK Day', major: true },
    { date: nthWeekday(y, 2, 0, 2), title: 'Super Bowl Sunday' },
    { date: d(y, 2, 14), title: "Valentine's Day" },
    { date: nthWeekday(y, 2, 1, 3), title: "Presidents' Day", major: true },
    { date: d(y, 3, 17), title: "St. Patrick's Day" },
    { date: easter(y), title: 'Easter' },
    { date: nthWeekday(y, 5, 0, 2), title: "Mother's Day" },
    { date: nthWeekday(y, 5, 1, -1), title: 'Memorial Day', major: true },
    { date: d(y, 6, 1), title: 'Summer push / school out' },
    { date: nthWeekday(y, 6, 0, 3), title: "Father's Day" },
    { date: d(y, 6, 19), title: 'Juneteenth', major: true },
    { date: d(y, 7, 4), title: 'Independence Day', major: true },
    { date: nthWeekday(y, 9, 1, 1), title: 'Labor Day', major: true },
    { date: d(y, 9, 1), title: 'Back-to-school / fall reset' },
    { date: d(y, 10, 31), title: 'Halloween' },
    { date: d(y, 11, 11), title: 'Veterans Day', major: true },
    { date: thanksgiving, title: 'Thanksgiving', major: true },
    { date: shift(thanksgiving, 1), title: 'Black Friday' },
    { date: shift(thanksgiving, 4), title: 'Cyber Monday' },
    { date: shift(thanksgiving, 5), title: 'Giving Tuesday' },
    { date: d(y, 12, 24), title: 'Christmas Eve' },
    { date: d(y, 12, 25), title: 'Christmas Day', major: true },
    { date: d(y, 12, 31), title: "New Year's Eve" },
  ]
}
