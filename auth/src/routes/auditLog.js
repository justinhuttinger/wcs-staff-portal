const { Router } = require('express')
const authenticate = require('../middleware/auth')
const { requireRole } = require('../middleware/role')
const { supabaseAdmin } = require('../services/supabase')
const audit = require('../services/auditLog')
const { computeStats, kindOf, areaOf, labelOf } = require('../lib/activityStats')
const { clientOf } = require('../lib/activityTracking')

const router = Router()
router.use(authenticate)

const PAGE = 1000            // PostgREST's default max rows per request
const STATS_MAX_ROWS = 50000 // ceiling for one stats window
const EXPORT_MAX_ROWS = 50000

// POST /audit-log — record an event from portal / launcher.
// Returns 202 immediately; the actual insert is fire-and-forget so the
// caller never waits on the DB.
router.post('/', (req, res) => {
  const { event_type, target, metadata, hostname } = req.body
  if (!event_type) {
    return res.status(400).json({ error: 'event_type required' })
  }
  res.status(202).json({ ok: true })
  // Impersonated views are the admin's, not the person being viewed as.
  const actorId = req.impersonating && req.realStaff ? req.realStaff.id : req.staff.id
  const meta = metadata && typeof metadata === 'object' ? { ...metadata } : {}
  if (req.impersonating) {
    meta.impersonating = true
    meta.viewing_as_staff_id = req.staff.id
  }
  const client = clientOf(req.headers['user-agent'], req.headers['x-wcs-client'])
  if (client && !meta.client) meta.client = client
  audit.record(actorId, String(event_type).slice(0, 120), {
    target: target ? String(target).slice(0, 300) : null,
    metadata: Object.keys(meta).length ? meta : null,
    hostname,
    ip: req.ip,
  }).catch(() => {})
})

// PostgREST `or=()` values can't carry commas or parens; strip them.
function cleanSearch(q) {
  return String(q || '').replace(/[,()*\\%]/g, ' ').trim().slice(0, 80)
}

// Apply the shared filter set to a query on audit_log.
// Filters: staff_id, event_type, kind, area, q, start_date, end_date,
// plus staffIds (already resolved from location_id).
function applyFilters(query, f) {
  if (f.staff_id) query = query.eq('staff_id', f.staff_id)
  else if (f.staffIds) query = query.in('staff_id', f.staffIds.length ? f.staffIds : ['00000000-0000-0000-0000-000000000000'])
  if (f.event_type) query = query.eq('event_type', f.event_type)
  switch (f.kind) {
    case 'session': query = query.like('event_type', 'session.%').neq('event_type', 'session.login_failed'); break
    case 'view': query = query.like('event_type', 'view.%'); break
    case 'change': query = query.eq('metadata->>kind', 'change').not('event_type', 'like', '%.failed'); break
    case 'read': query = query.eq('metadata->>kind', 'read').not('event_type', 'like', '%.failed'); break
    case 'autofill': query = query.eq('metadata->>kind', 'autofill').not('event_type', 'like', '%.failed'); break
    case 'failed': query = query.like('event_type', '%failed'); break
    default: break
  }
  if (f.area) query = query.eq('metadata->>area', f.area)
  if (f.client) query = query.eq('metadata->>client', f.client)
  const q = cleanSearch(f.q)
  if (q) {
    query = query.or([
      `target.ilike.*${q}*`,
      `event_type.ilike.*${q}*`,
      `metadata->>label.ilike.*${q}*`,
      `metadata->>area.ilike.*${q}*`,
      `ip.ilike.*${q}*`,
    ].join(','))
  }
  if (f.start_date) query = query.gte('created_at', f.start_date)
  if (f.end_date) query = query.lte('created_at', f.end_date)
  return query
}

async function resolveFilters(qs) {
  const f = {
    staff_id: qs.staff_id || null,
    event_type: qs.event_type || null,
    kind: qs.kind || null,
    area: qs.area || null,
    client: qs.client || null,
    q: qs.q || null,
    start_date: qs.start_date || null,
    end_date: qs.end_date || null,
  }
  if (qs.location_id && !f.staff_id) {
    const { data } = await supabaseAdmin
      .from('staff_locations').select('staff_id').eq('location_id', qs.location_id)
    f.staffIds = [...new Set((data || []).map(r => r.staff_id))]
  }
  return f
}

async function staffMapFor(ids) {
  const map = {}
  const unique = [...new Set(ids.filter(Boolean))]
  for (let i = 0; i < unique.length; i += 200) {
    const { data } = await supabaseAdmin
      .from('staff')
      .select('id, display_name, first_name, last_name, email, role, is_active')
      .in('id', unique.slice(i, i + 200))
    for (const s of (data || [])) map[s.id] = s
  }
  return map
}

// Page through a filtered query, newest first, up to `max` rows.
async function fetchAll(f, columns, max) {
  const rows = []
  for (let from = 0; from < max; from += PAGE) {
    let query = supabaseAdmin.from('audit_log').select(columns)
    query = applyFilters(query, f)
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .range(from, Math.min(from + PAGE, max) - 1)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < PAGE) break
  }
  return rows
}

// GET /audit-log — admin only. Newest first, cursor-paginated.
// Query: staff_id, location_id, event_type, kind, area, q, start_date,
// end_date, before (ISO created_at cursor), limit (max 500).
router.get('/', requireRole('admin'), async (req, res) => {
  try {
    const lim = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500)
    const f = await resolveFilters(req.query)

    let query = supabaseAdmin
      .from('audit_log')
      .select('id, staff_id, event_type, target, metadata, hostname, ip, created_at')
    query = applyFilters(query, f)
    if (req.query.before) query = query.lt('created_at', req.query.before)
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(lim + 1)
    if (error) throw error

    const page = (data || []).slice(0, lim)
    const hasMore = (data || []).length > lim
    const ids = page.flatMap(r => [r.staff_id, r.metadata && r.metadata.viewing_as_staff_id])
    const staffMap = await staffMapFor(ids)

    const events = page.map(r => ({
      ...r,
      kind: kindOf(r),
      area: areaOf(r),
      label: labelOf(r),
      staff: r.staff_id ? staffMap[r.staff_id] || null : null,
      viewing_as: r.metadata && r.metadata.viewing_as_staff_id ? staffMap[r.metadata.viewing_as_staff_id] || null : null,
    }))

    res.json({
      events,
      next_cursor: hasMore && page.length ? page[page.length - 1].created_at : null,
    })
  } catch (err) {
    console.error('[audit-log GET] failed:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// GET /audit-log/stats — admin only. Aggregates for the dashboard over a
// window (default: last 24h). Takes the same filters as GET /.
router.get('/stats', requireRole('admin'), async (req, res) => {
  try {
    const since = req.query.since || req.query.start_date || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const f = await resolveFilters({ ...req.query, start_date: since })
    const rows = await fetchAll(f, 'staff_id, event_type, target, metadata, ip, created_at', STATS_MAX_ROWS)
    const stats = computeStats(rows)
    const staffMap = await staffMapFor(stats.people.map(p => p.staff_id))
    stats.people = stats.people.map(p => ({ ...p, staff: staffMap[p.staff_id] || null }))

    // Areas seen in the window, for the filter dropdown.
    const areas = [...new Set(rows.map(r => areaOf(r)))].sort()

    res.json({
      since,
      until: f.end_date || null,
      truncated: rows.length >= STATS_MAX_ROWS,
      areas,
      ...stats,
      // Legacy shape, kept for any older client still reading it.
      total_events: stats.totals.events,
      active_staff_count: stats.totals.active_staff,
    })
  } catch (err) {
    console.error('[audit-log stats] failed:', err.message)
    res.status(500).json({ error: err.message })
  }
})

function csvCell(v) {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

// GET /audit-log/export.csv — admin only. Same filters as GET /.
router.get('/export.csv', requireRole('admin'), async (req, res) => {
  try {
    const f = await resolveFilters(req.query)
    const rows = await fetchAll(f, 'id, staff_id, event_type, target, metadata, hostname, ip, created_at', EXPORT_MAX_ROWS)
    const staffMap = await staffMapFor(rows.map(r => r.staff_id))
    const header = ['time', 'staff', 'email', 'role', 'kind', 'area', 'action', 'event_type', 'status', 'target', 'ip', 'client', 'details']
    const lines = [header.join(',')]
    for (const r of rows) {
      const s = staffMap[r.staff_id] || {}
      const m = r.metadata || {}
      lines.push([
        r.created_at, s.display_name || '', s.email || '', s.role || '',
        kindOf(r), areaOf(r), labelOf(r), r.event_type, m.status ?? '',
        r.target, r.ip, m.client || r.hostname || '', m,
      ].map(csvCell).join(','))
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="activity-${new Date().toISOString().slice(0, 10)}.csv"`)
    res.send(lines.join('\n'))
  } catch (err) {
    console.error('[audit-log export] failed:', err.message)
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
module.exports._test = { cleanSearch, csvCell }
