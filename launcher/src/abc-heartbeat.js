// WCS ABC check-in: on startup and every 15 minutes this PC reports its
// install_id, club and WCS ABC version, so Admin > Force Update can show how
// many WCS ABCs are on the newest release.
//
// Separate from heartbeat.js (the Portal launcher's install registry): both
// apps share this machine's install_id in config.json, and the Portal heartbeat
// also hands back location changes that WCS ABC must not apply. Best-effort:
// any failure is logged and ignored.
const { app } = require('electron')
const { API_URL, getLocation } = require('./config')
const { getInstallId, getHostname } = require('./install-id')

const EVERY_MS = 15 * 60 * 1000
const FIRST_DELAY_MS = 30 * 1000

let timer = null

async function beatOnce(log) {
  try {
    const headers = { 'Content-Type': 'application/json' }
    if (process.env.WCS_LAUNCHER_KEY) headers['x-launcher-key'] = process.env.WCS_LAUNCHER_KEY
    const res = await fetch(API_URL + '/launcher/abc-heartbeat', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        install_id: getInstallId(),
        hostname: getHostname(),
        location: getLocation(),
        app_version: app.getVersion(),
      }),
    })
    if (!res.ok) log('[abc-heartbeat] non-OK ' + res.status)
  } catch (err) {
    log('[abc-heartbeat] failed: ' + (err && err.message))
  }
}

function start(log = () => {}) {
  if (timer) return
  setTimeout(() => beatOnce(log), FIRST_DELAY_MS)
  timer = setInterval(() => beatOnce(log), EVERY_MS)
}

module.exports = { start }
