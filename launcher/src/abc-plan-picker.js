// WCS ABC: plan picker settings and plan list.
//
// Settings (Admin > WCS ABC Plans in the portal: tab order and names, hidden
// plans, start and end dates, for all clubs or one club) come from the open
// GET /launcher/abc-plan-picker?club=, so changing them needs no WCS ABC release.
// The last good copy is kept in the data dir: a PC that can't reach the API
// keeps applying the same rules (an ended promo stays hidden) and doesn't fall
// back to showing everything.
//
// The plan picker also reports the club's plan names (as ABC lists them on the
// agreement screen) so the admin page can show what staff will see on a date.
const fs = require('fs')
const path = require('path')
const { ipcMain } = require('electron')
const { API_URL, getLocation } = require('./config')
const { CLUB_NUMBERS } = require('./locations')

const FETCH_TIMEOUT_MS = 5000

function clubNumber() {
  const loc = String(getLocation() || '').toLowerCase()
  const hit = Object.entries(CLUB_NUMBERS).find(([name]) => name.toLowerCase() === loc)
  return hit ? hit[1] : ''
}

function headers(json) {
  const h = json ? { 'Content-Type': 'application/json' } : {}
  if (process.env.WCS_LAUNCHER_KEY) h['x-launcher-key'] = process.env.WCS_LAUNCHER_KEY
  return h
}

function cacheFile() {
  return path.join(require('./paths').dataDir(), 'abc-plan-picker.json')
}

function readCache() {
  try { return JSON.parse(fs.readFileSync(cacheFile(), 'utf8')).config || null } catch { return null }
}

function writeCache(config) {
  try {
    require('./paths').ensureDir(path.dirname(cacheFile()))
    fs.writeFileSync(cacheFile(), JSON.stringify({ config }))
  } catch {}
}

async function fetchWithTimeout(url, opts = {}) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS)
  try { return await fetch(url, { ...opts, signal: ctl.signal }) } finally { clearTimeout(timer) }
}

function setup(log = () => {}) {
  // Never rejects: the API's settings, else the last saved copy, else null
  // (the picker's built-in rules).
  ipcMain.handle('abc-plan-picker:get', async () => {
    try {
      const res = await fetchWithTimeout(`${API_URL}/launcher/abc-plan-picker?club=${encodeURIComponent(clubNumber())}`, { headers: headers(false) })
      if (res.ok) {
        const body = await res.json()
        const config = (body && body.config) || null
        writeCache(config)
        return { config }
      }
      log('[plan-picker] settings non-OK ' + res.status)
    } catch (err) {
      log('[plan-picker] settings failed: ' + (err && err.message))
    }
    return { config: readCache() }
  })

  ipcMain.on('abc-plan-list', async (_e, names) => {
    const club = clubNumber()
    if (!club || !Array.isArray(names) || !names.length) return
    try {
      const res = await fetchWithTimeout(`${API_URL}/launcher/abc-plan-list`, {
        method: 'POST',
        headers: headers(true),
        body: JSON.stringify({ club, names: names.slice(0, 500).map(n => String(n).slice(0, 200)) }),
      })
      if (!res.ok) log('[plan-picker] plan list non-OK ' + res.status)
    } catch (err) {
      log('[plan-picker] plan list failed: ' + (err && err.message))
    }
  })
}

module.exports = { setup }
