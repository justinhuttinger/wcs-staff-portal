// Reads a staff member's Google data WITHOUT them connecting anything, using a
// service account that the Workspace admin has allowed (domain-wide
// delegation) to act for people in the domain, for the scopes listed in the
// Admin console only.
//
// The key lives in GOOGLE_CALENDAR_SA_KEY: the whole JSON key file Google
// downloads. It never leaves this server.

const jwt = require('jsonwebtoken')

const TOKEN_URL = 'https://oauth2.googleapis.com/token'

let cachedKey
function serviceAccountKey() {
  if (cachedKey !== undefined) return cachedKey
  cachedKey = parseKey(process.env.GOOGLE_CALENDAR_SA_KEY)
  return cachedKey
}

// Accepts the file as pasted. Some hosts turn the key's line breaks into the
// two characters "\n", so those are put back.
function parseKey(raw) {
  if (!raw || !String(raw).trim()) return null
  try {
    const k = JSON.parse(String(raw).trim())
    if (!k.client_email || !k.private_key) return null
    return { client_email: k.client_email, private_key: String(k.private_key).replace(/\\n/g, '\n') }
  } catch {
    console.error('[google-delegated] GOOGLE_CALENDAR_SA_KEY is not valid JSON')
    return null
  }
}

function isConfigured() {
  return !!serviceAccountKey()
}

// The signed request Google trades for an access token acting as `subject`.
function buildAssertion(key, subject, scope, nowSec = Math.floor(Date.now() / 1000)) {
  return jwt.sign(
    { iss: key.client_email, sub: subject, scope, aud: TOKEN_URL, iat: nowSec, exp: nowSec + 3600 },
    key.private_key,
    { algorithm: 'RS256' },
  )
}

// One token per person and scope, reused until a few minutes before it ends.
const cache = new Map()

async function getDelegatedAccessToken(subject, scope) {
  const key = serviceAccountKey()
  if (!key) { const e = new Error('Service account not configured'); e.notConfigured = true; throw e }
  const email = String(subject || '').trim().toLowerCase()
  if (!email) { const e = new Error('No email for this staff member'); e.notInDomain = true; throw e }
  const ck = email + ' ' + scope
  const hit = cache.get(ck)
  if (hit && hit.expires > Date.now() + 5 * 60 * 1000) return hit.token

  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: buildAssertion(key, email, scope),
    }),
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok || !data.access_token) {
    // invalid_grant: not a user in the Workspace domain (a personal Gmail, say).
    // unauthorized_client: delegation or the scope is not allowed in Admin.
    const e = new Error(data.error_description || data.error || 'Token request failed')
    e.code = data.error
    e.notInDomain = data.error === 'invalid_grant'
    throw e
  }
  cache.set(ck, { token: data.access_token, expires: Date.now() + (Number(data.expires_in) || 3600) * 1000 })
  return data.access_token
}

module.exports = { isConfigured, getDelegatedAccessToken, buildAssertion, parseKey }
