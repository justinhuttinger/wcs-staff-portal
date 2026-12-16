// Pure helpers for the automatic activity tracker (middleware/activityTracker.js).
// No Supabase or Express here so every rule is unit-testable.
//
// The tracker turns each signed-in API request into one audit_log row:
//   * every write (POST / PUT / PATCH / DELETE), and
//   * reads of sensitive or report-like data (reports, analytics, exports,
//     HR files, the credential vault), de-duplicated per person per minute.
// Everything about the action lives in `metadata`, so no schema change is
// needed for the tracker to work.

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// Requests never worth a row: the logger itself, background housekeeping
// the UI fires on its own, and auth endpoints that log themselves.
const IGNORED_PREFIXES = [
  '/audit-log',
  '/health',
  '/auth/login',
  '/auth/logout',
  '/auth/refresh',
  '/auth/kiosk',
  '/oidc',
  '/ui-preferences',
  '/telephony',
  '/render-status',
  '/public/',
  '/webhooks',
  '/launcher/heartbeat',
  '/print/poll',
  '/media/search',
]

// Reads that are worth recording ("who looked at payroll?").
const TRACKED_READ_PREFIXES = [
  '/reports',
  '/analytics',
  '/revenue',
  '/admin/exports',
  '/hr-documents',
  '/vault',
  '/admin/shared-credentials',
  '/sms-history',
]

// Friendly names for the first path segment. Anything missing falls back to
// a title-cased version of the segment.
const AREA_LABELS = {
  admin: 'Admin',
  analytics: 'Analytics',
  appointments: 'Appointments',
  'abc-sync': 'ABC Sync',
  'abc-scheduler': 'ABC Scheduler',
  'blog-automation': 'Blog Automation',
  'class-seeding': 'Class Seeding',
  'club-memo': 'Club Memo',
  coaching: 'Coaching',
  'communication-notes': 'Comm Notes',
  'custom-fields': 'Custom Fields',
  'custom-values': 'Custom Values',
  'day-one-program': 'Day One',
  'day-one-tracker': 'Day One',
  'drive-folders': 'Drive',
  'email-marketing': 'Email Marketing',
  'event-calendar': 'Event Calendar',
  exercises: 'Exercises',
  'facility-schedule': 'Facility',
  'follow-ups': 'Follow-ups',
  forms: 'Forms',
  'ghl-workflows': 'Workflow Transfer',
  'google-business': 'Google Business',
  'group-x': 'Group X',
  'help-center': 'Help Center',
  'hr-documents': 'HR Docs',
  hub: 'Hub',
  inventory: 'Inventory',
  'kpi-digest': 'KPI Digest',
  launcher: 'Launcher',
  'marketing-tracker': 'Marketing',
  media: 'Media',
  'meeting-goals': 'Meeting Goals',
  'meeting-notes': 'Meeting Notes',
  'member-alerts': 'Member Alerts',
  'member-app': 'Member App',
  memos: 'Memos',
  'meta-ads': 'Meta Ads',
  'meta-ads-manager': 'Meta Ads',
  nps: 'NPS',
  print: 'Print',
  projects: 'Projects',
  'projects-chat': 'Projects',
  quizzes: 'Quizzes',
  receipts: 'Receipts',
  'referral-rewards': 'Referral Rewards',
  reports: 'Reports',
  revenue: 'Revenue',
  'sms-history': 'SMS',
  'sms-marketing': 'SMS Marketing',
  ticketing: 'Tickets',
  till: 'Till',
  tours: 'Tours',
  training: 'Training',
  'trainer-availability': 'Trainer Availability',
  vault: 'Vault',
  'workflow-maps': 'Workflow Maps',
  auth: 'Account',
}

const VERB_BY_METHOD = { POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'delete', GET: 'view' }

// Body keys whose values are never stored.
const SECRET_KEY = /pass(word|code)|secret|token|api[_-]?key|credential|cookie|signature|ssn|cvv|card[_-]?(number|num)|private[_-]?key|pin[_-]?code|(^|_)pin($|_)|(^|_)otp($|_)|(^|_)auth($|_)|^password$/i

// Body keys whose short scalar values help describe the action.
const SUMMARY_KEYS = [
  'name', 'title', 'subject', 'label', 'status', 'state', 'role', 'type', 'kind',
  'action', 'priority', 'display_name', 'email', 'first_name', 'last_name',
  'location_id', 'location', 'club', 'category', 'assignee_id', 'is_active', 'enabled',
  'date', 'start_date', 'end_date', 'amount', 'quantity',
]

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NUMERIC = /^\d+$/
const LONG_TOKEN = /^[A-Za-z0-9_-]{20,}$/

function isIdSegment(seg) {
  return UUID.test(seg) || NUMERIC.test(seg) || (LONG_TOKEN.test(seg) && /\d/.test(seg))
}

// '/ticketing/tickets/1b2c…/comments?x=1' → { path: '/ticketing/tickets/:id/comments', ids: ['1b2c…'] }
function normalizePath(url) {
  const raw = String(url || '').split('?')[0].split('#')[0]
  const ids = []
  const segs = raw.split('/').filter(Boolean).map(s => {
    let seg = s
    try { seg = decodeURIComponent(s) } catch {}
    if (isIdSegment(seg)) { ids.push(seg); return ':id' }
    return seg
  })
  return { path: '/' + segs.join('/'), ids }
}

function titleCase(s) {
  return String(s || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase())
    .trim()
}

// The area is the feature the request belongs to. '/admin/<x>' uses <x>
// (Admin › Save Offers), everything else the first segment.
function areaOf(path) {
  const segs = path.split('/').filter(Boolean)
  if (!segs.length) return { key: 'other', label: 'Other' }
  if (segs[0] === 'admin' && segs[1] && segs[1] !== ':id') {
    return { key: 'admin', label: 'Admin › ' + titleCase(segs[1]) }
  }
  const key = segs[0]
  return { key, label: AREA_LABELS[key] || titleCase(key) }
}

// Human label: "Created Tickets › comments", "Deleted Inventory › items".
function describe(method, path) {
  const m = String(method || 'GET').toUpperCase()
  const verb = VERB_BY_METHOD[m] || m.toLowerCase()
  const area = areaOf(path)
  const segs = path.split('/').filter(Boolean)
  const skip = area.key === 'admin' ? 2 : 1
  const rest = segs.slice(skip).filter(s => s !== ':id')
  const thing = rest.length ? rest.map(titleCase).join(' › ') : ''
  const past = { create: 'Created', update: 'Updated', delete: 'Deleted', view: 'Viewed' }[verb] || titleCase(verb)
  // POST '/x/:id/send' reads better as "Send" than "Created … Send".
  const last = segs[segs.length - 1]
  // Plural nouns ('/:id/comments') are still creates; verbs ('/:id/send') are actions.
  const looksLikeNoun = /s$/.test(last) && !/(ss|us|access)$/.test(last)
  const actionVerb = m === 'POST' && segs.length > 1 && segs[segs.length - 2] === ':id' && last !== ':id' && !looksLikeNoun
  const label = actionVerb
    ? `${titleCase(last)} · ${area.label}${rest.length > 1 ? ' › ' + rest.slice(0, -1).map(titleCase).join(' › ') : ''}`
    : `${past} ${area.label}${thing ? ' › ' + thing : ''}`
  return { verb, area, label }
}

function isIgnored(path) {
  return IGNORED_PREFIXES.some(p => (p.endsWith('/') ? path.startsWith(p) : path === p || path.startsWith(p + '/')))
}

function isTrackedRead(path) {
  return TRACKED_READ_PREFIXES.some(p => path === p || path.startsWith(p + '/'))
}

// Should this request become an audit row at all?
function shouldTrack(method, path) {
  const m = String(method || '').toUpperCase()
  if (isIgnored(path)) return false
  if (WRITE_METHODS.has(m)) return true
  if (m === 'GET') return isTrackedRead(path)
  return false
}

function truncate(v, n = 120) {
  const s = String(v)
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}

// Never store a request body. Keep its field names (minus secrets) and a few
// short, descriptive scalar values.
function summarizeBody(body) {
  if (!body || typeof body !== 'object' || Buffer.isBuffer(body)) return null
  if (Array.isArray(body)) return { fields: [], summary: { items: body.length } }
  const keys = Object.keys(body)
  const fields = keys.filter(k => !SECRET_KEY.test(k)).slice(0, 25)
  const summary = {}
  for (const k of SUMMARY_KEYS) {
    if (!(k in body) || SECRET_KEY.test(k)) continue
    const v = body[k]
    if (v === null || v === undefined || v === '') continue
    if (typeof v === 'object') continue
    summary[k] = typeof v === 'string' ? truncate(v) : v
  }
  for (const k of keys) {
    if (Array.isArray(body[k]) && !SECRET_KEY.test(k) && Object.keys(summary).length < 12) {
      summary[k + '_count'] = body[k].length
    }
  }
  if (!fields.length && !Object.keys(summary).length) return null
  return { fields, summary }
}

// Query string, minus anything secret, for tracked reads (date ranges, club).
function summarizeQuery(query) {
  if (!query || typeof query !== 'object') return null
  const out = {}
  for (const [k, v] of Object.entries(query)) {
    if (SECRET_KEY.test(k)) continue
    if (v === undefined || v === '') continue
    out[k] = typeof v === 'string' ? truncate(v, 80) : truncate(JSON.stringify(v), 80)
    if (Object.keys(out).length >= 10) break
  }
  return Object.keys(out).length ? out : null
}

// Build the audit_log row (minus staff_id, which the caller supplies).
// The kiosk launcher reads the vault on its own to auto-fill sign-in pages.
// Newer launchers say so in a header; older ones are recognised by the
// Electron user agent (the portal itself never reads /vault/credentials).
function isAutofill({ method, path, purpose, userAgent }) {
  if (String(method || '').toUpperCase() !== 'GET') return false
  if (path !== '/vault/credentials') return false
  if (String(purpose || '').toLowerCase() === 'autofill') return true
  return clientOf(userAgent) === 'launcher'
}

function buildEvent({ method, url, status, durationMs, body, query, viewingAsStaffId, ip, userAgent, clientHint, purpose, extra }) {
  const m = String(method || 'GET').toUpperCase()
  const { path, ids } = normalizePath(url)
  const { verb, area, label: baseLabel } = describe(m, path)
  const ok = status < 400
  const autofill = isAutofill({ method: m, path, purpose, userAgent })
  const service = query && typeof query.service === 'string' ? truncate(query.service, 60) : null
  const label = autofill ? `Kiosk auto-fill lookup · ${service || 'all logins'}` : baseLabel
  const metadata = {
    kind: autofill ? 'autofill' : m === 'GET' ? 'read' : 'change',
    label,
    area: area.label,
    area_key: area.key,
    verb,
    method: m,
    route: path,
    status,
    ok,
    duration_ms: Math.round(durationMs || 0),
  }
  if (ids.length) metadata.resource_id = ids[ids.length - 1]
  if (ids.length > 1) metadata.resource_ids = ids.slice(0, 5)
  const b = m === 'GET' ? null : summarizeBody(body)
  if (b) {
    if (b.fields.length) metadata.fields = b.fields
    if (Object.keys(b.summary).length) metadata.summary = b.summary
  }
  if (m === 'GET') {
    const q = summarizeQuery(query)
    if (q) metadata.query = q
  }
  if (viewingAsStaffId) {
    metadata.impersonating = true
    metadata.viewing_as_staff_id = viewingAsStaffId
  }
  const client = clientOf(userAgent, clientHint)
  if (client) metadata.client = client
  if (autofill) {
    metadata.autofill = true
    if (service) metadata.service = service
  }
  // Route-supplied facts (res.locals.activity), e.g. how many logins the
  // vault returned. Scalars and short string arrays only.
  if (extra && typeof extra === 'object') {
    for (const [k, v] of Object.entries(extra)) {
      if (k in metadata) continue
      if (typeof v === 'number' || typeof v === 'boolean') metadata[k] = v
      else if (typeof v === 'string') metadata[k] = truncate(v)
      else if (Array.isArray(v)) metadata[k] = v.filter(x => typeof x === 'string').slice(0, 20).map(x => truncate(x, 60))
    }
  }
  return {
    event_type: `api.${verb}${ok ? '' : '.failed'}`,
    target: truncate(String(url || '').split('?')[0], 300),
    metadata,
    ip: ip || null,
  }
}

// `hint` is the X-WCS-Client header: the native WCS Staff app sends 'app'.
function clientOf(ua, hint) {
  if (String(hint || '').toLowerCase() === 'app') return 'app'
  const s = String(ua || '')
  if (/Electron/i.test(s)) return 'launcher'
  if (/iPad/i.test(s)) return 'ipad'
  if (/iPhone|Android.*Mobile/i.test(s)) return 'phone'
  if (/Android/i.test(s)) return 'tablet'
  if (s) return 'browser'
  return null
}

// Per-person de-dupe for reads: the same person loading the same report
// route more than once a minute (re-renders, pagination) is one row.
function createReadDeduper(windowMs = 60_000, maxEntries = 5000) {
  const seen = new Map()
  return function isDuplicate(staffId, route, now = Date.now()) {
    const key = staffId + ' ' + route
    const last = seen.get(key)
    if (last !== undefined && now - last < windowMs) return true
    seen.set(key, now)
    if (seen.size > maxEntries) {
      for (const [k, t] of seen) {
        if (now - t >= windowMs) seen.delete(k)
      }
      if (seen.size > maxEntries) seen.clear()
    }
    return false
  }
}

module.exports = {
  normalizePath,
  areaOf,
  describe,
  shouldTrack,
  summarizeBody,
  summarizeQuery,
  buildEvent,
  clientOf,
  isAutofill,
  createReadDeduper,
  AREA_LABELS,
}
