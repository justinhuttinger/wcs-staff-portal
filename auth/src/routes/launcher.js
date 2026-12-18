// Desktop-launcher install registry + one-time location deep links.
//
//  - POST /launcher/heartbeat  (open) — every launcher checks in on startup and
//    every 15 min with its install_id + current location/abc_url/version. The
//    response carries a pending admin "target" (new location/abc_url) which the
//    launcher applies and reports back on its next beat.
//  - POST /launcher/redeem     (open, token = credential) — the wcsportal://
//    deep link hands a one-time token here; we return the location/abc_url to
//    apply and burn the token.
//  - GET/PATCH/DELETE /launcher/installs, POST/GET /launcher/links — admin only.
//
// heartbeat + redeem are intentionally unauthenticated: the launcher hits them
// before any user logs in. The data is low-sensitivity (which club a kiosk
// shows). An optional shared key (LAUNCHER_KEY env) gates heartbeat if set.

const crypto = require('crypto')
const { Router } = require('express')
const { supabaseAdmin } = require('../services/supabase')
const authenticate = require('../middleware/auth')
const { requireRole } = require('../middleware/role')
const { clubByNumber } = require('../config/clubs')
const { CONFIG_KEY: PICKER_KEY, normalizePickerConfig, parseStored, resolveForClub } = require('../lib/abcPlanPickerConfig')

const router = Router()

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : null)

// Resolve a club's ABC workstation URL from the locations table (case-insensitive).
async function abcUrlForLocation(location) {
  if (!location) return null
  const { data } = await supabaseAdmin
    .from('locations').select('abc_url').ilike('name', location).maybeSingle()
  return data?.abc_url || null
}

// --- Launcher-facing (open) -------------------------------------------------

// POST /heartbeat — upsert the install, hand back any pending target.
router.post('/heartbeat', async (req, res) => {
  try {
    const requiredKey = process.env.LAUNCHER_KEY
    if (requiredKey && req.get('x-launcher-key') !== requiredKey) {
      return res.status(401).json({ error: 'Bad launcher key' })
    }
    const installId = str(req.body.install_id, 100)
    if (!installId) return res.status(400).json({ error: 'install_id required' })

    const location = str(req.body.location, 100)
    const abcUrl = str(req.body.abc_url, 1000)

    const { data: existing } = await supabaseAdmin
      .from('launcher_installs').select('*').eq('install_id', installId).maybeSingle()

    // If the reported state already matches a pending target, the change took —
    // mark it applied and clear the target so it doesn't re-fire.
    let clearTarget = false
    if (existing?.target_location) {
      const locMatches = (existing.target_location || null) === (location || null)
      const abcMatches = !existing.target_abc_url || existing.target_abc_url === abcUrl
      if (locMatches && abcMatches) clearTarget = true
    }

    const row = {
      install_id: installId,
      hostname: str(req.body.hostname, 200),
      location,
      abc_url: abcUrl,
      app_version: str(req.body.app_version, 50),
      last_seen_at: new Date().toISOString(),
      ...(clearTarget ? { target_location: null, target_abc_url: null, applied_at: new Date().toISOString() } : {}),
    }
    if (!existing) row.first_seen_at = new Date().toISOString()

    const { data: saved, error } = await supabaseAdmin
      .from('launcher_installs')
      .upsert(row, { onConflict: 'install_id' })
      .select()
      .single()
    if (error) throw error

    // Pending target still set (and not just-applied) → tell the launcher.
    const target = (!clearTarget && saved.target_location)
      ? { location: saved.target_location, abc_url: saved.target_abc_url || await abcUrlForLocation(saved.target_location) }
      : null

    res.json({ ok: true, target })
  } catch (err) {
    console.error('[Launcher] heartbeat error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// POST /redeem — burn a one-time link token, return what to apply.
router.post('/redeem', async (req, res) => {
  try {
    const token = str(req.body.token, 200)
    if (!token) return res.status(400).json({ error: 'token required' })
    const installId = str(req.body.install_id, 100)

    const { data: link } = await supabaseAdmin
      .from('launcher_location_links').select('*').eq('token', token).maybeSingle()
    if (!link) return res.status(404).json({ error: 'Link not found' })
    if (link.used_at) return res.status(410).json({ error: 'This link has already been used' })
    if (new Date(link.expires_at) < new Date()) return res.status(410).json({ error: 'This link has expired' })
    if (link.install_id && installId && link.install_id !== installId) {
      return res.status(403).json({ error: 'This link is for a different machine' })
    }

    const abcUrl = link.abc_url || await abcUrlForLocation(link.location)

    await supabaseAdmin
      .from('launcher_location_links')
      .update({ used_at: new Date().toISOString(), used_by_install: installId })
      .eq('id', link.id)

    res.json({ location: link.location, abc_url: abcUrl })
  } catch (err) {
    console.error('[Launcher] redeem error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// GET /abc-version (open) — the minimum WCS ABC version an admin has pinned
// (Admin > Launcher version). WCS ABC has no sign-in, so it reads this with
// no token; below it, the app installs the newest build straight away.
router.get('/abc-version', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('app_config').select('value').eq('key', 'min_abc_version').maybeSingle()
    if (error) throw error
    res.json({ min_version: data?.value || null })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// --- WCS ABC (open, optional launcher key) -----------------------------------

function launcherKeyOk(req, res) {
  const requiredKey = process.env.LAUNCHER_KEY
  if (requiredKey && req.get('x-launcher-key') !== requiredKey) {
    res.status(401).json({ error: 'Bad launcher key' })
    return false
  }
  return true
}

// POST /abc-heartbeat — WCS ABC's version check-in (abc-heartbeat.js).
router.post('/abc-heartbeat', async (req, res) => {
  try {
    if (!launcherKeyOk(req, res)) return
    const installId = str(req.body.install_id, 100)
    if (!installId) return res.status(400).json({ error: 'install_id required' })
    const { error } = await supabaseAdmin.from('wcs_abc_installs').upsert({
      install_id: installId,
      hostname: str(req.body.hostname, 200),
      location: str(req.body.location, 100),
      app_version: str(req.body.app_version, 50),
      last_seen_at: new Date().toISOString(),
    }, { onConflict: 'install_id' })
    if (error) throw error
    res.json({ ok: true })
  } catch (err) {
    console.error('[Launcher] abc-heartbeat error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// GET /abc-plan-picker?club=30935 — the plan picker settings for that club:
// its own if it has them, else the all-clubs ones (null = built-in rules).
// 0.0.30 sends no club and gets the all-clubs settings.
router.get('/abc-plan-picker', async (req, res) => {
  try {
    if (!launcherKeyOk(req, res)) return
    res.json({ config: resolveForClub(await loadPickerConfig(), String(req.query.club || '')) })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /abc-plan-list — the plan names WCS ABC saw at a club, for the preview.
router.post('/abc-plan-list', async (req, res) => {
  try {
    if (!launcherKeyOk(req, res)) return
    const club = clubByNumber(String(req.body.club || ''))
    if (!club) return res.status(400).json({ error: 'Unknown club' })
    const names = (Array.isArray(req.body.names) ? req.body.names : [])
      .map(n => str(n, 200)).filter(Boolean).slice(0, 500)
    if (!names.length) return res.status(400).json({ error: 'names required' })
    const { error } = await supabaseAdmin.from('abc_club_plan_lists').upsert({
      club_number: club.clubNumber, names, seen_at: new Date().toISOString(),
    }, { onConflict: 'club_number' })
    if (error) throw error
    res.json({ ok: true })
  } catch (err) {
    console.error('[Launcher] abc-plan-list error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

async function loadPickerConfig() {
  const { data, error } = await supabaseAdmin
    .from('app_config').select('value').eq('key', PICKER_KEY).maybeSingle()
  if (error) throw error
  return parseStored(data?.value)
}

// The newest WCS ABC on the update feed (the abc.yml electron-updater reads).
// Cached 5 minutes; null if the feed can't be read.
const ABC_FEED_URL = 'https://downloads.westcoaststrength.com/abc/abc.yml'
let latestAbc = { version: null, at: 0 }
async function latestAbcVersion() {
  if (Date.now() - latestAbc.at < 5 * 60 * 1000) return latestAbc.version
  let version = null
  try {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), 5000)
    try {
      const r = await fetch(ABC_FEED_URL, { signal: ctl.signal })
      if (r.ok) version = (/^version:\s*['"]?([\d.]+)/m.exec(await r.text()) || [])[1] || null
    } finally { clearTimeout(timer) }
  } catch {}
  latestAbc = { version, at: Date.now() }
  return version
}

// --- Admin -------------------------------------------------------------------

router.use(authenticate)
router.use(requireRole('admin'))

// --- WCS ABC admin ------------------------------------------------------------

// GET /abc-installs — every WCS ABC that has checked in, plus the newest
// release on the update feed.
router.get('/abc-installs', async (req, res) => {
  try {
    const [{ data, error }, latest] = await Promise.all([
      supabaseAdmin.from('wcs_abc_installs').select('*').order('last_seen_at', { ascending: false }).limit(2000),
      latestAbcVersion(),
    ])
    if (error) throw error
    res.json({ installs: data || [], latest_version: latest })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// DELETE /abc-installs/:installId — drop a retired PC from the count.
router.delete('/abc-installs/:installId', async (req, res) => {
  try {
    const { error } = await supabaseAdmin.from('wcs_abc_installs').delete().eq('install_id', req.params.installId)
    if (error) throw error
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /abc-plan-picker/settings — the settings and each club's plan list.
router.get('/abc-plan-picker/settings', async (req, res) => {
  try {
    const [config, lists] = await Promise.all([
      loadPickerConfig(),
      supabaseAdmin.from('abc_club_plan_lists').select('club_number, names, seen_at'),
    ])
    if (lists.error) throw lists.error
    res.json({ config, plan_lists: lists.data || [] })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PUT /abc-plan-picker/settings — body { config } (all clubs + config.clubs for
// clubs with their own). Every WCS ABC picks it up
// within 5 minutes (sooner on its next restart).
router.put('/abc-plan-picker/settings', async (req, res) => {
  try {
    const { config, errors } = normalizePickerConfig(req.body && req.body.config, n => clubByNumber(n)?.name || n)
    if (errors.length) return res.status(400).json({ error: errors.join('\n'), errors })
    const { error } = await supabaseAdmin.from('app_config').upsert(
      { key: PICKER_KEY, value: JSON.stringify(config), updated_at: new Date().toISOString() },
      { onConflict: 'key' },
    )
    if (error) throw error
    res.json({ config })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /installs — every known machine, newest check-in first.
router.get('/installs', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('launcher_installs').select('*').order('last_seen_at', { ascending: false }).limit(2000)
    if (error) throw error
    res.json({ installs: data || [] })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PATCH /installs/:id — set (or clear) the pending target location + ABC URL.
// Pass { target_location: null } to cancel a pending change.
router.patch('/installs/:id', async (req, res) => {
  try {
    const patch = {}
    if ('nickname' in req.body) patch.nickname = str(req.body.nickname, 120)
    if ('target_location' in req.body) {
      const loc = str(req.body.target_location, 100)
      patch.target_location = loc
      // ABC URL follows the location unless explicitly provided.
      patch.target_abc_url = 'target_abc_url' in req.body
        ? str(req.body.target_abc_url, 1000)
        : (loc ? await abcUrlForLocation(loc) : null)
      patch.target_set_at = loc ? new Date().toISOString() : null
      patch.target_set_by = loc ? (req.staff.display_name || req.staff.email || null) : null
      patch.applied_at = null
    } else if ('target_abc_url' in req.body) {
      patch.target_abc_url = str(req.body.target_abc_url, 1000)
    }
    if (Object.keys(patch).length === 0) return res.status(400).json({ error: 'Nothing to update' })

    const { data, error } = await supabaseAdmin
      .from('launcher_installs').update(patch).eq('id', req.params.id).select().maybeSingle()
    if (error) throw error
    if (!data) return res.status(404).json({ error: 'Install not found' })
    res.json({ install: data })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// DELETE /installs/:id — drop a stale/retired machine.
router.delete('/installs/:id', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('launcher_installs').delete().eq('id', req.params.id).select().maybeSingle()
    if (error) throw error
    if (!data) return res.status(404).json({ error: 'Install not found' })
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /links — mint a one-time deep link. Body: { location, abc_url?,
// install_id?, expires_in_hours? }. Returns the wcsportal:// url to send.
router.post('/links', async (req, res) => {
  try {
    const location = str(req.body.location, 100)
    if (!location) return res.status(400).json({ error: 'location required' })
    const abcUrl = 'abc_url' in req.body ? str(req.body.abc_url, 1000) : await abcUrlForLocation(location)
    const hours = Math.min(Math.max(parseInt(req.body.expires_in_hours) || 72, 1), 720)
    const token = crypto.randomBytes(24).toString('base64url')

    const { data, error } = await supabaseAdmin
      .from('launcher_location_links')
      .insert({
        token,
        location,
        abc_url: abcUrl,
        install_id: str(req.body.install_id, 100),
        created_by: req.staff.id,
        created_by_name: req.staff.display_name || req.staff.email || null,
        expires_at: new Date(Date.now() + hours * 3600 * 1000).toISOString(),
      })
      .select()
      .single()
    if (error) throw error

    res.status(201).json({ link: { ...data, url: `wcsportal://set-location?token=${token}` } })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /links — recent links with status.
router.get('/links', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('launcher_location_links')
      .select('*').order('created_at', { ascending: false }).limit(100)
    if (error) throw error
    const now = Date.now()
    res.json({
      links: (data || []).map(l => ({
        ...l,
        url: `wcsportal://set-location?token=${l.token}`,
        status: l.used_at ? 'used' : (new Date(l.expires_at).getTime() < now ? 'expired' : 'active'),
      })),
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
