// Pure helpers behind useTodayBoard, kept free of React and the API client so
// node --test can import them.

export function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function cap(s) {
  return (s || '').replace(/\b\w/g, c => c.toUpperCase())
}

/**
 * Merge raw tours and Day One appointments into display rows, sorted by time.
 * Exported for tests: it is the only logic here that is not a fetch.
 */
export function mergeToday(tours, dayOnes, today = localDateStr()) {
  const rows = []
  for (const t of tours || []) {
    if (!t?.start_time) continue
    if (localDateStr(new Date(t.start_time)) !== today) continue
    rows.push({
      id: 'tour-' + t.id,
      type: 'tour',
      time: t.start_time,
      name: cap(t.contact_name || t.title || 'Tour'),
      who: t.assigned_user_name || t.staff_name || '',
    })
  }
  for (const a of dayOnes || []) {
    if (!a?.appointment_time) continue
    if (localDateStr(new Date(a.appointment_time)) !== today) continue
    rows.push({
      id: 'dayone-' + a.id,
      type: 'dayone',
      time: a.appointment_time,
      name: cap(a.contact_name || 'Unknown'),
      who: a.assigned_user_name || '',
    })
  }
  rows.sort((x, y) => new Date(x.time) - new Date(y.time))
  return rows
}

// How long each kind of appointment runs (the calendar's booked slot can be
// longer than the appointment itself, so it isn't used).
export const DEFAULT_MINUTES = { tour: 15, dayone: 60 }
// Everything still to come that starts within this long of the first upcoming
// appointment is "next" too, so two bookings at 5:00 are both flagged.
export const NEXT_WINDOW_MIN = 30

function endOf(r) {
  return new Date(r.time).getTime() + (DEFAULT_MINUTES[r.type] ?? 60) * 60 * 1000
}

/**
 * Mark each row past / live / next / later relative to `now`.
 * - live: started and not yet over (a tour runs 15 min, a Day One an hour).
 * - next: not started, and starts within 30 min of the first one still to come.
 */
export function withState(rows, now = Date.now()) {
  const upcoming = rows.map(r => new Date(r.time).getTime()).filter(t => t > now)
  const firstUp = upcoming.length ? Math.min(...upcoming) : null
  return rows.map(r => {
    const t = new Date(r.time).getTime()
    if (endOf(r) <= now) return { ...r, state: 'past' }
    if (t <= now) return { ...r, state: 'live' }
    if (firstUp != null && t - firstUp <= NEXT_WINDOW_MIN * 60 * 1000) return { ...r, state: 'next' }
    return { ...r, state: 'later' }
  })
}

export function greeting(d = new Date()) {
  const h = d.getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export function timeLabel(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
