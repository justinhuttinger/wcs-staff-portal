// Microsoft Clarity Data Export API: pure helpers.
//
// GET https://www.clarity.ms/export-data/api/v1/project-live-insights
//   ?numOfDays=1..3&dimension1=URL   Authorization: Bearer <token>
// returns [{ metricName, information: [{ ...fields }] }]. Microsoft publishes
// only a sample, so field names are read loosely (e.g. distinctUserCount vs
// the sample's distantUserCount, numbers vs numeric strings). The API only
// reaches back 3 days and allows 10 calls a day, so the service saves one
// snapshot per day per dimension and the report adds the days up.

const DIMENSIONS = ['', 'URL', 'Device', 'Channel', 'Source']

const num = (v) => {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[%,]/g, ''))
  return Number.isFinite(n) ? n : null
}
const lc = (k) => String(k).toLowerCase()

// Fields that add across days/rows. Everything else numeric is a rate or an
// average and is weighted by sessions when combined.
function isCount(k) {
  const n = lc(k)
  return /count$|subtotal$|^pagesviews$|^pageviews$|visitscount|totaltime$|activetime$/.test(n) && !/percent/.test(n)
}

// The dimension value of a row: the first string field whose key matches the
// dimension (URL rows carry "Url" or "URL", device rows "Device", ...).
function dimValue(row, dim) {
  if (!dim) return ''
  const want = lc(dim).replace(/\W/g, '')
  for (const [k, v] of Object.entries(row || {})) {
    if (typeof v === 'string' && lc(k).replace(/\W/g, '') === want) return v
  }
  for (const [k, v] of Object.entries(row || {})) if (typeof v === 'string' && !num(v) && lc(k) !== 'metricname') return v
  return '(unknown)'
}

// The sessions a row speaks for, to weight its rates. Frustration rows carry
// the sessions WITH the issue and the share, so the total is derived.
function sessionsOf(row) {
  const t = pick(row, 'totalSessionCount', 'visitsCount')
  if (t) return t
  const n = pick(row, 'sessionsCount', 'subTotal')
  const p = pick(row, 'sessionsWithMetricPercentage')
  if (n && p) return n * 100 / p
  return 0
}

// Combine many rows of one metric into one: counts add, rates are weighted by
// sessions (plain mean when no row has sessions).
// Microsoft's sample and live responses spell some fields differently.
const ALIASES = { distantusercount: 'distinctUserCount', pagespersessionpercentage: 'pagesPerSessionPercentage' }
function normalizeRow(r) {
  const o = {}
  for (const [k, v] of Object.entries(r || {})) o[ALIASES[lc(k)] || k] = v
  return o
}

function combine(rows) {
  const out = {}
  const weights = {}
  for (const raw of rows) {
    const r = normalizeRow(raw)
    const w = sessionsOf(r)
    for (const [k, v] of Object.entries(r)) {
      const n = num(v)
      if (n == null || typeof v === 'boolean') continue
      if (isCount(k)) out[k] = (out[k] || 0) + n
      else {
        const wt = w || 1
        out[k] = (out[k] || 0) + n * wt
        weights[k] = (weights[k] || 0) + wt
      }
    }
  }
  for (const k of Object.keys(weights)) out[k] = out[k] / weights[k]
  return out
}

// snapshots: [{ day, dimension, payload }] -> per metric, per dimension value,
// the combined fields over every day.
//   { [metricName]: { [dimValue]: { ...fields } } }
function aggregate(snapshots, dimension = '') {
  const groups = {}
  for (const s of snapshots || []) {
    if ((s.dimension || '') !== dimension || !Array.isArray(s.payload)) continue
    for (const m of s.payload) {
      if (!m || !m.metricName || !Array.isArray(m.information)) continue
      for (const row of m.information) {
        const key = dimValue(row, dimension)
        ;((groups[m.metricName] ||= {})[key] ||= []).push(row)
      }
    }
  }
  const out = {}
  for (const [metric, byKey] of Object.entries(groups)) {
    out[metric] = {}
    for (const [key, rows] of Object.entries(byKey)) out[metric][key] = combine(rows)
  }
  return out
}

// Read a field by any of several spellings.
function pick(obj, ...names) {
  if (!obj) return null
  const map = Object.fromEntries(Object.entries(obj).map(([k, v]) => [lc(k), v]))
  for (const n of names) if (map[lc(n)] != null) return num(map[lc(n)])
  return null
}

const FRUSTRATION = [
  ['DeadClickCount', 'Dead clicks', 'Clicks that did nothing'],
  ['RageClickCount', 'Rage clicks', 'Repeated fast clicks in one spot'],
  ['QuickbackClick', 'Quick backs', 'Left a page and came straight back'],
  ['ExcessiveScroll', 'Excessive scrolling', 'Scrolled more than expected, likely looking for something'],
  ['ScriptErrorCount', 'JavaScript errors', 'Sessions with a script error'],
  ['ErrorClickCount', 'Error clicks', 'Clicks that hit an error'],
]

// The headline numbers from an aggregate with no dimension.
function headline(agg) {
  const one = (metric) => {
    const g = agg[metric] || agg[Object.keys(agg).find(k => lc(k) === lc(metric))]
    return g ? Object.values(g)[0] : null
  }
  const t = one('Traffic')
  const sessions = pick(t, 'totalSessionCount')
  const frustration = FRUSTRATION.map(([metric, label, hint]) => {
    const r = one(metric)
    return {
      key: metric, label, hint,
      sessions: pick(r, 'sessionsCount', 'subTotal'),
      pct: pick(r, 'sessionsWithMetricPercentage'),
    }
  }).filter(f => f.sessions != null || f.pct != null)
  const eng = one('EngagementTime')
  return {
    sessions,
    bot_sessions: pick(t, 'totalBotSessionCount'),
    users: pick(t, 'distinctUserCount', 'distantUserCount'),
    pages_per_session: pick(t, 'pagesPerSessionPercentage', 'PagesPerSessionPercentage'),
    scroll_depth: pick(one('ScrollDepth'), 'averageScrollDepth'),
    total_time: pick(eng, 'totalTime'),
    active_time: pick(eng, 'activeTime'),
    frustration,
  }
}

// One row per dimension value with the numbers the report shows.
function dimensionTable(agg, limit = 100) {
  const keys = new Set()
  for (const g of Object.values(agg)) Object.keys(g).forEach(k => keys.add(k))
  const val = (metric, key, ...names) => pick((agg[metric] || {})[key], ...names)
  const rows = [...keys].map(key => ({
    key,
    sessions: val('Traffic', key, 'totalSessionCount') ?? val('PopularPages', key, 'visitsCount'),
    users: val('Traffic', key, 'distinctUserCount', 'distantUserCount'),
    pages_per_session: val('Traffic', key, 'pagesPerSessionPercentage'),
    scroll_depth: val('ScrollDepth', key, 'averageScrollDepth'),
    active_time: val('EngagementTime', key, 'activeTime'),
    dead_pct: val('DeadClickCount', key, 'sessionsWithMetricPercentage'),
    rage_pct: val('RageClickCount', key, 'sessionsWithMetricPercentage'),
    quickback_pct: val('QuickbackClick', key, 'sessionsWithMetricPercentage'),
    error_pct: val('ScriptErrorCount', key, 'sessionsWithMetricPercentage'),
  }))
  return rows.sort((a, b) => (b.sessions || 0) - (a.sessions || 0)).slice(0, limit)
}

// Sessions per day for the trend line.
function dailySessions(snapshots) {
  const out = {}
  for (const s of snapshots || []) {
    if (s.dimension) continue
    const h = headline(aggregate([s]))
    out[s.day] = h.sessions || 0
  }
  return Object.entries(out).sort().map(([day, sessions]) => ({ day, sessions }))
}

module.exports = { DIMENSIONS, aggregate, headline, dimensionTable, dailySessions, combine, num, FRUSTRATION }
