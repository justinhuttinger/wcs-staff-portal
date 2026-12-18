// Settings for the WCS ABC plan picker (Admin > WCS ABC Plan Picker), stored
// as JSON in app_config under 'abc_plan_picker'. WCS ABC reads them from the
// open GET /launcher/abc-plan-picker; the rules that apply them live in
// launcher/src/abc-scraper.js (pickerFilter and friends).
//
// { tabs:  [{ name, label, hidden, start, end }],   // array order = tab order
//   plans: [{ match, hidden, start, end }],
//   clubs: { [clubNumber]: { tabs, plans } } }        // clubs with their own
// Dates are YYYY-MM-DD: shown from `start`, gone from `end` (the "remove on" day).

const CONFIG_KEY = 'abc_plan_picker'
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_RULES = 200

function text(v, max) {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

function date(v, field, errors, where) {
  if (v == null || v === '') return null
  if (typeof v !== 'string' || !DATE_RE.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) {
    errors.push(`${where}: ${field} must be a date like 2026-12-20`)
    return null
  }
  return v
}

function dateWindow(rule, out, errors, where) {
  out.start = date(rule.start, 'start', errors, where)
  out.end = date(rule.end, 'end', errors, where)
  if (out.start && out.end && out.end <= out.start) errors.push(`${where}: the remove date must be after the start date`)
  out.hidden = rule.hidden === true
  return out
}

// One set of settings (all clubs, or one club's own): { tabs, plans }.
function normalizeSet(src, errors, prefix) {
  const tabs = []
  const seen = new Set()
  for (const t of (Array.isArray(src.tabs) ? src.tabs : []).slice(0, MAX_RULES)) {
    const name = text(t && t.name, 80)
    if (!name) continue
    const where = `${prefix}tab "${name}"`
    if (name.toLowerCase() === 'other') { errors.push(`${where}: "Other" is always last and can't be set`); continue }
    if (seen.has(name.toLowerCase())) { errors.push(`${where} is listed twice`); continue }
    seen.add(name.toLowerCase())
    tabs.push(dateWindow(t, { name, label: text(t.label, 80) || null }, errors, where))
  }
  const plans = []
  for (const p of (Array.isArray(src.plans) ? src.plans : []).slice(0, MAX_RULES)) {
    const match = text(p && p.match, 200)
    if (!match) continue
    const where = `${prefix}plan rule "${match}"`
    const rule = dateWindow(p, { match }, errors, where)
    if (!rule.hidden && !rule.start && !rule.end) errors.push(`${where}: set a start or remove date, or hide it`)
    plans.push(rule)
  }
  return { tabs, plans }
}

// Returns { config, errors }. config is clean (trimmed, no blank rules, no
// duplicate tab names); errors lists what the admin must fix before saving.
// config.clubs: { [clubNumber]: { tabs, plans } } for clubs with their own
// settings; every other club uses the top-level tabs and plans.
// clubName(number) labels a club in error messages.
function normalizePickerConfig(input, clubName = (n) => n) {
  const errors = []
  const src = input && typeof input === 'object' ? input : {}
  const config = normalizeSet(src, errors, 'All clubs: ')
  const clubs = {}
  const srcClubs = src.clubs && typeof src.clubs === 'object' ? src.clubs : {}
  for (const [num, set] of Object.entries(srcClubs).slice(0, 100)) {
    if (!/^\d{1,10}$/.test(num) || !set || typeof set !== 'object') continue
    clubs[num] = normalizeSet(set, errors, `${clubName(num)}: `)
  }
  config.clubs = clubs
  return { config, errors }
}

// The settings one club's WCS ABC applies: its own if it has them.
function resolveForClub(config, club) {
  if (!config) return null
  const own = club && config.clubs && config.clubs[String(club)]
  const set = own || config
  return { tabs: set.tabs || [], plans: set.plans || [] }
}

function parseStored(value) {
  if (!value) return null
  try {
    const { config } = normalizePickerConfig(JSON.parse(value))
    return config
  } catch {
    return null
  }
}

module.exports = { CONFIG_KEY, normalizePickerConfig, parseStored, resolveForClub }
