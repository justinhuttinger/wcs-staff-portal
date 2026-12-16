// Pure helpers for the WCS Staff app download page (routes/staffApp.js).
// No database or network here, so they are easy to test.

// app_config key holding the page's settings (JSON in `value`).
const CONFIG_KEY = 'staff_app_download'

const DEFAULT_CONFIG = Object.freeze({
  // Closed-testing opt-in link from Play Console (Testers tab).
  android_optin_url: '',
  // Google Group the closed-testing track lets in.
  android_group_email: '',
  // A Workspace admin the service account acts as when adding members.
  google_admin_email: '',
})

function parseConfig(raw) {
  let obj = {}
  if (raw && typeof raw === 'object') obj = raw
  else if (typeof raw === 'string' && raw.trim()) {
    try { obj = JSON.parse(raw) } catch { obj = {} }
  }
  const out = { ...DEFAULT_CONFIG }
  for (const k of Object.keys(DEFAULT_CONFIG)) {
    if (typeof obj[k] === 'string') out[k] = obj[k].trim()
  }
  return out
}

// Admin input: keep only known keys, trimmed. URLs must be https; emails must
// look like emails. Returns { config } or { error }.
function validateConfig(input) {
  const cfg = parseConfig(input || {})
  if (cfg.android_optin_url && !/^https:\/\/\S+$/i.test(cfg.android_optin_url)) {
    return { error: 'The opt-in link must start with https://' }
  }
  for (const k of ['android_group_email', 'google_admin_email']) {
    if (cfg[k] && !isEmail(cfg[k])) return { error: `${k.replace(/_/g, ' ')} is not an email address` }
  }
  return { config: cfg }
}

function isEmail(s) {
  return typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254
}

// The Google account someone types in. Lowercased; Gmail ignores dots and
// +tags, but Google Groups stores the address as typed, so only case and
// whitespace are normalised here.
function normalizeGoogleEmail(s) {
  const e = String(s || '').trim().toLowerCase()
  return isEmail(e) ? e : null
}

// Apple's redemption code export is a CSV/Excel sheet with a code column and
// a "Code Redemption Link" column. Accept that, a list of links, or a list of
// bare codes (one per line), and return unique [{ code, url }].
const LINK_RE = /https:\/\/[^\s,;"']*apps\.apple\.com\/[^\s,;"']*[?&]code=([A-Za-z0-9]+)[^\s,;"']*/g
const BARE_CODE_RE = /^[A-Z0-9]{8,20}$/

function parseRedemptionCodes(text) {
  const byCode = new Map()
  const src = String(text || '')
  for (const m of src.matchAll(LINK_RE)) {
    const code = m[1].toUpperCase()
    if (!byCode.has(code)) byCode.set(code, { code, url: m[0] })
  }
  for (const line of src.split(/\r?\n/)) {
    for (const cell of line.split(/[,;\t]/)) {
      const v = cell.trim().replace(/^"|"$/g, '').toUpperCase()
      if (BARE_CODE_RE.test(v) && !byCode.has(v)) {
        byCode.set(v, { code: v, url: 'https://apps.apple.com/redeem?code=' + v })
      }
    }
  }
  return [...byCode.values()]
}

// Plain-language reason for a Google Admin API failure adding a group member.
function explainGroupError(status, body) {
  const msg = String(body?.error?.message || body?.error_description || body?.error || '')
  if (status === 409 || /already exists/i.test(msg)) return { ok: true, already: true }
  if (/external/i.test(msg) || /not allowed.*domain/i.test(msg)) {
    return { ok: false, reason: 'external_blocked', message: 'The Google Group does not allow members from outside the organization yet.' }
  }
  if (/has not been used|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(msg)) {
    return { ok: false, reason: 'api_disabled', message: 'The Admin SDK API is not turned on in the service account\'s Google Cloud project.' }
  }
  if (status === 403 || /unauthorized_client|not authorized/i.test(msg)) {
    // Keep Google's own words: a 403 can be the delegation scope, an admin
    // account without rights on the group, or something else entirely.
    return { ok: false, reason: 'not_authorized', message: 'Google refused to add the member' + (msg ? ': ' + msg : ' (403).') }
  }
  if (status === 404) return { ok: false, reason: 'group_not_found', message: 'The Google Group was not found.' }
  if (status === 400) return { ok: false, reason: 'bad_email', message: 'Google did not accept that email address.' }
  return { ok: false, reason: 'error', message: msg || 'Google returned an error (' + status + ').' }
}

module.exports = {
  CONFIG_KEY, DEFAULT_CONFIG, parseConfig, validateConfig, isEmail, normalizeGoogleEmail,
  parseRedemptionCodes, explainGroupError,
}
