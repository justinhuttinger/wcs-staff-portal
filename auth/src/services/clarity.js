// Microsoft Clarity snapshots for the Marketing instance's website report.
//
// Clarity's export API reaches back at most 3 days and allows 10 calls a day
// per project, so a nightly job (11:40pm PT) saves the last 24 hours once per
// dimension (none, URL, Device, Channel, Source: 5 calls) into
// mkt_clarity_snapshots, and the report adds days up from there.
// Needs CLARITY_API_TOKEN (Clarity → Settings → Data Export → Generate new
// API token). Off with CLARITY_SNAPSHOT_DISABLED=1.

const cron = require('node-cron')
const { supabaseAdmin } = require('./supabase')
const { DIMENSIONS } = require('../lib/clarity')

const URL_BASE = 'https://www.clarity.ms/export-data/api/v1/project-live-insights'
const TABLE = 'mkt_clarity_snapshots'

const ready = () => !!process.env.CLARITY_API_TOKEN
const pacificDate = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })

async function fetchInsights(dimension, numOfDays = 1) {
  if (!ready()) throw Object.assign(new Error('Clarity is not connected (CLARITY_API_TOKEN)'), { status: 412 })
  const url = new URL(URL_BASE)
  url.searchParams.set('numOfDays', String(numOfDays))
  if (dimension) url.searchParams.set('dimension1', dimension)
  const r = await fetch(url, { headers: { Authorization: `Bearer ${process.env.CLARITY_API_TOKEN}`, 'Content-Type': 'application/json' } })
  const text = await r.text()
  if (r.status === 429) throw Object.assign(new Error('Clarity allows 10 data pulls a day and today\'s are used up. Try again tomorrow.'), { status: 429 })
  if (!r.ok) throw Object.assign(new Error(`Clarity ${r.status}: ${text.slice(0, 200)}`), { status: r.status === 401 || r.status === 403 ? 412 : 502 })
  try { return JSON.parse(text) } catch { throw new Error('Clarity sent something that is not JSON') }
}

// Save today's snapshots that are missing. Returns what was pulled.
let running = null
function pullToday({ force = false } = {}) {
  if (running) return running
  running = (async () => {
    const day = pacificDate()
    const { data: have, error } = await supabaseAdmin.from(TABLE).select('dimension').eq('day', day)
    if (error) throw error
    const done = new Set((have || []).map(r => r.dimension))
    const pulled = []
    const errors = []
    for (const dim of DIMENSIONS) {
      if (done.has(dim) && !force) continue
      try {
        const payload = await fetchInsights(dim, 1)
        const { error: upErr } = await supabaseAdmin.from(TABLE).upsert({ day, dimension: dim, num_days: 1, payload, pulled_at: new Date().toISOString() })
        if (upErr) throw upErr
        pulled.push(dim || 'totals')
      } catch (e) {
        errors.push(`${dim || 'totals'}: ${e.message}`)
        if (e.status === 429 || e.status === 412) break
      }
    }
    return { day, pulled, errors }
  })().finally(() => { running = null })
  return running
}

async function snapshots(start, end) {
  const { data, error } = await supabaseAdmin.from(TABLE).select('day, dimension, payload, pulled_at')
    .gte('day', start).lte('day', end).order('day').limit(2000)
  if (error) throw error
  return data || []
}

async function firstDay() {
  const { data } = await supabaseAdmin.from(TABLE).select('day').order('day').limit(1)
  return data?.[0]?.day || null
}

function start() {
  if (process.env.CLARITY_SNAPSHOT_DISABLED === '1') return console.log('[clarity] disabled via CLARITY_SNAPSHOT_DISABLED=1')
  cron.schedule('40 23 * * *', () => {
    if (!ready()) return
    pullToday().then(r => console.log(`[clarity] saved ${r.pulled.join(', ') || 'nothing'} for ${r.day}${r.errors.length ? ` · ${r.errors.join('; ')}` : ''}`))
      .catch(e => console.error('[clarity] nightly pull failed:', e.message))
  }, { timezone: 'America/Los_Angeles' })
  console.log('[clarity] scheduled — nightly 11:40pm PT')
}

module.exports = { ready, fetchInsights, pullToday, snapshots, firstDay, start, pacificDate }
