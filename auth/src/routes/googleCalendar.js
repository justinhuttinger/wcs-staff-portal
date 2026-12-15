/**
 * Google Calendar on the portal Home: today's events for the signed-in person,
 * with a Join button for any that carry a Google Meet link.
 *
 * Same per-person OAuth as Google Chat (routes/googleChatAuth.js): each person
 * connects once, the token lands in staff_google_tokens, and
 * include_granted_scopes stacks calendar access on top of whatever they had
 * already granted, so connecting here never takes Chat or Sheets away.
 *
 * Setup (Google Cloud console, the project behind GOOGLE_BUSINESS_CLIENT_ID):
 *   - add the scope https://www.googleapis.com/auth/calendar.events.readonly
 *     to the OAuth consent screen;
 *   - register `${AUTH_API_URL}/google-calendar/callback` as a redirect URI.
 * A Workspace admin can also mark the app as trusted (Admin console >
 * Security > API controls) so staff do not see an "unverified app" warning.
 */

const { Router } = require('express')
const crypto = require('crypto')
const authenticate = require('../middleware/auth')
const { supabaseAdmin } = require('../services/supabase')
const { getStaffGoogleAccessToken } = require('../services/googleUserToken')
const delegated = require('../services/googleDelegated')
const { pacificToday } = require('../lib/pacificDay')
const { shapeEvent } = require('../lib/calendarEvent')

const router = Router()

const GOOGLE_CLIENT_ID = process.env.GOOGLE_BUSINESS_CLIENT_ID
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_BUSINESS_CLIENT_SECRET
const AUTH_API_URL = process.env.AUTH_API_URL || 'https://api.wcstrength.com'
const REDIRECT_URI = `${AUTH_API_URL}/google-calendar/callback`
const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly'
const SCOPES = [CAL_SCOPE, 'openid', 'email'].join(' ')

function hasCalendarScope(scope) {
  return /auth\/calendar(\.events)?(\.readonly)?\b/.test(scope || '')
}

const STATE_TTL_MS = 10 * 60 * 1000
const stateMap = new Map()
function setState(staffId) {
  const state = crypto.randomBytes(24).toString('base64url')
  stateMap.set(state, { staffId, expires: Date.now() + STATE_TTL_MS })
  for (const [k, v] of stateMap) if (v.expires < Date.now()) stateMap.delete(k)
  return state
}
function consumeState(state) {
  const entry = stateMap.get(state)
  if (!entry) return null
  stateMap.delete(state)
  return entry.expires < Date.now() ? null : entry
}

// GET /google-calendar/status
router.get('/status', authenticate, async (req, res) => {
  if (delegated.isConfigured() && req.staff.email) return res.json({ connected: true, email: req.staff.email, automatic: true })
  try {
    const { data, error } = await supabaseAdmin
      .from('staff_google_tokens')
      .select('email, scope')
      .eq('staff_id', req.staff.id)
      .maybeSingle()
    if (error) throw error
    res.json({ connected: !!data && hasCalendarScope(data.scope), email: data?.email || null })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /google-calendar/authorize-url
router.post('/authorize-url', authenticate, (req, res) => {
  if (!GOOGLE_CLIENT_ID) return res.status(500).json({ error: 'Google OAuth not configured' })
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    login_hint: req.staff.email || '',
    state: setState(req.staff.id),
  })
  res.json({ url })
})

// GET /google-calendar/callback — public; bound to the staff member via state.
router.get('/callback', async (req, res) => {
  const { code, error, state } = req.query
  const page = (msg, ok = true) => `<!DOCTYPE html>
<html><head><title>Google Calendar</title>
<style>body{font:14px/1.5 system-ui,sans-serif;padding:32px;text-align:center;color:#333}.ok{color:#2e7d32}.err{color:#c62828}</style></head>
<body><h1 class="${ok ? 'ok' : 'err'}">${ok ? 'Google Calendar connected ✓' : 'Connection failed'}</h1><p>${msg}</p><p>You can close this window.</p>
<script>try{window.opener&&window.opener.postMessage({type:'google-calendar-auth',ok:${ok}},'*')}catch(e){}setTimeout(function(){window.close()},${ok ? 1200 : 4000});</script>
</body></html>`
  if (error) return res.status(400).send(page('Authorization denied: ' + String(error).replace(/[<>&"]/g, ''), false))
  if (!code || !state) return res.status(400).send(page('Missing code or state', false))
  const entry = consumeState(String(state))
  if (!entry) return res.status(400).send(page('Invalid or expired link. Please try again from the portal.', false))
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    })
    const tokens = await tokenRes.json()
    if (tokens.error || !tokens.access_token) throw new Error(tokens.error_description || tokens.error || 'Token exchange failed')
    const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + tokens.access_token },
    }).then(r => (r.ok ? r.json() : {})).catch(() => ({}))
    const { data: existing } = await supabaseAdmin
      .from('staff_google_tokens').select('refresh_token').eq('staff_id', entry.staffId).maybeSingle()
    const refresh = tokens.refresh_token || existing?.refresh_token
    if (!refresh) throw new Error('No refresh token returned. Please try again.')
    const { error: upErr } = await supabaseAdmin.from('staff_google_tokens').upsert({
      staff_id: entry.staffId,
      email: info.email || '',
      access_token: tokens.access_token,
      refresh_token: refresh,
      expires_at: new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString(),
      scope: tokens.scope || SCOPES,
    }, { onConflict: 'staff_id' })
    if (upErr) throw upErr
    if (!hasCalendarScope(tokens.scope)) return res.send(page('Connected, but calendar access was not allowed. Try again and tick the calendar box.', false))
    res.send(page(`Showing today's events for ${info.email || 'your account'}.`))
  } catch (err) {
    res.status(500).send(page(String(err.message || 'Something went wrong').replace(/[<>&"]/g, ''), false))
  }
})

// GET /google-calendar/today — the caller's events for today (Pacific).
router.get('/today', authenticate, async (req, res) => {
  // Viewing the portal as someone else never shows their private calendar.
  if (req.impersonating) return res.json({ connected: true, events: [], impersonating: true })
  // First choice: the admin-approved service account, so nobody has to connect
  // anything. If it is not set up, or this person is outside the Workspace
  // domain, fall back to a calendar they connected themselves.
  let token = null
  if (delegated.isConfigured() && req.staff.email) {
    try {
      token = { accessToken: await delegated.getDelegatedAccessToken(req.staff.email, CAL_SCOPE), email: req.staff.email }
    } catch (err) {
      if (!err.notInDomain) console.error('[google-calendar] delegated token failed:', err.code || err.message)
    }
  }
  if (!token) {
    try {
      token = await getStaffGoogleAccessToken(req.staff.id)
    } catch (err) {
      if (err.notConnected) return res.json({ connected: false, events: [] })
      return res.status(500).json({ error: err.message })
    }
  }
  try {
    const { startISO, endISO, date } = pacificToday()
    const url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events?' + new URLSearchParams({
      timeMin: startISO,
      timeMax: endISO,
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '25',
      timeZone: 'America/Los_Angeles',
    })
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token.accessToken } })
    if (r.status === 401 || r.status === 403) return res.json({ connected: false, events: [] })
    const data = await r.json()
    if (!r.ok) throw new Error(data?.error?.message || 'Calendar request failed')
    const events = (data.items || [])
      .filter(e => e.status !== 'cancelled')
      .map(shapeEvent)
      .filter(e => e.response !== 'declined')
    res.json({ connected: true, date, email: token.email, events })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
