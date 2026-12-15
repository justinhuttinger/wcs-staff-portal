// Pure aggregation for Admin › Activity (routes/auditLog.js /stats).
// Input: audit_log rows { staff_id, event_type, target, metadata, created_at, ip }.

const TZ = 'America/Los_Angeles'
const SESSION_GAP_MS = 30 * 60 * 1000

// What kind of thing an event is, for colors and filters.
function kindOf(e) {
  const t = String(e.event_type || '')
  if (t === 'session.login_failed' || t.endsWith('.failed')) return 'failed'
  if (t.startsWith('session.')) return 'session'
  if (t.startsWith('view.')) return 'view'
  const k = e.metadata && e.metadata.kind
  if (k === 'change' || k === 'read' || k === 'autofill') return k
  return 'other'
}

// Area for grouping: tracker rows carry one; view.* rows use the view name.
function areaOf(e) {
  const m = e.metadata || {}
  if (m.area) return m.area
  const t = String(e.event_type || '')
  if (t.startsWith('view.')) return words(t.slice(5).split('.')[0])
  if (t.startsWith('session.')) return 'Sign-in'
  const first = t.split(/[._]/)[0]
  if (!first) return 'Other'
  return first.length <= 3 ? first.toUpperCase() : first[0].toUpperCase() + first.slice(1)
}

const SESSION_LABELS = {
  'session.login': 'Signed in',
  'session.logout': 'Signed out',
  'session.login_failed': 'Failed sign-in',
  'session.password_reset': 'Reset password',
}

// 'help_center' → 'Help Center', 'hr' → 'HR'
function words(s) {
  return String(s || '').split(/[_-]+/).filter(Boolean)
    .map(w => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ')
}

function labelOf(e) {
  const m = e.metadata || {}
  if (m.label) return m.label
  const t = String(e.event_type || '')
  if (SESSION_LABELS[t]) return SESSION_LABELS[t]
  if (t.startsWith('view.')) return 'Opened ' + t.slice(5).split('.').map(words).join(' › ')
  return t
}

const fmtCache = new Map()
function parts(iso, tz = TZ) {
  let f = fmtCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', hourCycle: 'h23', weekday: 'short',
    })
    fmtCache.set(tz, f)
  }
  const o = {}
  for (const p of f.formatToParts(new Date(iso))) o[p.type] = p.value
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday)
  return { day: `${o.year}-${o.month}-${o.day}`, hour: Number(o.hour) % 24, dow }
}

function inc(obj, key, n = 1) { obj[key] = (obj[key] || 0) + n }

function topN(obj, n) {
  return Object.entries(obj)
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, n)
    .map(([key, count]) => ({ key, count }))
}

// Split one person's events (any order) into sessions: a gap of more than
// 30 minutes starts a new one. Active minutes = sum of session spans, with a
// one-minute floor per session so a single click still counts.
function sessionsOf(times) {
  const ts = [...times].sort((a, b) => a - b)
  const sessions = []
  let start = null
  let last = null
  for (const t of ts) {
    if (start === null) { start = t; last = t; continue }
    if (t - last > SESSION_GAP_MS) {
      sessions.push({ start, end: last })
      start = t
    }
    last = t
  }
  if (start !== null) sessions.push({ start, end: last })
  const activeMinutes = sessions.reduce((sum, s) => sum + Math.max(1, Math.round((s.end - s.start) / 60000)), 0)
  return { count: sessions.length, activeMinutes }
}

function computeStats(rows, { tz = TZ } = {}) {
  const totals = { events: 0, changes: 0, reads: 0, views: 0, autofill: 0, sessions: 0, logins: 0, failed: 0, failed_logins: 0, other: 0 }
  const byKind = {}
  const byDay = {}
  const byHour = Array(24).fill(0)
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0))
  const byArea = {}
  const byAction = {}
  const staff = {}

  for (const e of rows || []) {
    totals.events++
    const kind = kindOf(e)
    inc(byKind, kind)
    if (kind === 'change') totals.changes++
    else if (kind === 'read') totals.reads++
    else if (kind === 'view') totals.views++
    else if (kind === 'failed') totals.failed++
    else if (kind === 'autofill') totals.autofill++
    else if (kind === 'other') totals.other++
    if (e.event_type === 'session.login') totals.logins++
    if (e.event_type === 'session.login_failed') totals.failed_logins++

    const p = parts(e.created_at, tz)
    if (!byDay[p.day]) byDay[p.day] = { day: p.day, total: 0, change: 0, read: 0, view: 0, session: 0, failed: 0, other: 0, staff: new Set() }
    const d = byDay[p.day]
    d.total++
    d[kind] = (d[kind] || 0) + 1
    if (e.staff_id) d.staff.add(e.staff_id)
    byHour[p.hour]++
    if (p.dow >= 0) heat[p.dow][p.hour]++

    const area = areaOf(e)
    const isSession = String(e.event_type || '').startsWith('session.')
    if (!isSession) inc(byArea, area)
    if (kind === 'change' || kind === 'failed' || kind === 'other') inc(byAction, labelOf(e))

    if (!e.staff_id) continue
    let s = staff[e.staff_id]
    if (!s) {
      s = staff[e.staff_id] = {
        staff_id: e.staff_id, events: 0, changes: 0, reads: 0, views: 0, logins: 0, failed: 0,
        first_seen: e.created_at, last_seen: e.created_at, last_event: null, last_ip: null, last_client: null,
        days: new Set(), areas: {}, times: [],
      }
    }
    s.events++
    if (kind === 'change') s.changes++
    else if (kind === 'read') s.reads++
    else if (kind === 'view') s.views++
    else if (kind === 'failed') s.failed++
    if (e.event_type === 'session.login') s.logins++
    if (e.created_at < s.first_seen) s.first_seen = e.created_at
    if (e.created_at >= s.last_seen) {
      s.last_seen = e.created_at
      s.last_event = labelOf(e)
      if (e.ip) s.last_ip = e.ip
      if (e.metadata && e.metadata.client) s.last_client = e.metadata.client
    }
    s.days.add(p.day)
    if (!isSession) inc(s.areas, area)
    s.times.push(new Date(e.created_at).getTime())
  }

  const people = Object.values(staff).map(s => {
    const sess = sessionsOf(s.times)
    totals.sessions += sess.count
    return {
      staff_id: s.staff_id,
      events: s.events,
      changes: s.changes,
      reads: s.reads,
      views: s.views,
      logins: s.logins,
      failed: s.failed,
      first_seen: s.first_seen,
      last_seen: s.last_seen,
      last_event: s.last_event,
      last_ip: s.last_ip,
      last_client: s.last_client,
      days_active: s.days.size,
      sessions: sess.count,
      active_minutes: sess.activeMinutes,
      top_areas: topN(s.areas, 3),
    }
  }).sort((a, b) => b.events - a.events)

  return {
    totals: { ...totals, active_staff: people.length },
    by_kind: byKind,
    by_day: Object.values(byDay)
      .map(d => ({ ...d, staff: d.staff.size }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    by_hour: byHour,
    heatmap: heat,
    top_areas: topN(byArea, 12),
    top_actions: topN(byAction, 12),
    people,
  }
}

module.exports = { computeStats, kindOf, areaOf, labelOf, sessionsOf, parts }
