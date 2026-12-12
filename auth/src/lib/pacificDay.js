// Today's date in Pacific time and that day's bounds as UTC instants,
// DST-correct (the offset is read for the instant, not fixed at -08:00).

const TZ = 'America/Los_Angeles'

/** Today's date in Pacific time, and that day's bounds as ISO instants. */
function pacificToday(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now).map(p => [p.type, p.value])
  )
  const date = `${parts.year}-${parts.month}-${parts.day}`
  // Offset of Pacific time at this instant, e.g. "GMT-8" / "GMT-7".
  const tzName = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' })
    .formatToParts(now).find(p => p.type === 'timeZoneName')?.value || 'GMT-8'
  const m = tzName.match(/GMT([+-]\d+)/)
  const hours = m ? Number(m[1]) : -8
  const sign = hours < 0 ? '-' : '+'
  const offset = `${sign}${String(Math.abs(hours)).padStart(2, '0')}:00`
  const start = new Date(`${date}T00:00:00${offset}`)
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1)
  return { date, startISO: start.toISOString(), endISO: end.toISOString() }
}

module.exports = { pacificToday }
