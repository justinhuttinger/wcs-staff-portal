// WCS Staff app download page (portal.wcstrength.com/app).
//
// Signed-in staff only. Android: the person gives the Google account in their
// Play Store and is added to the Google Group the Play closed-testing track
// lets in, then gets the opt-in link. iPhone: Jamf-managed devices get the app
// on their own; a personal iPhone gets one Apple redemption code, kept for
// that person so reopening the page shows the same link.
//
// Admin: settings, who signed up, and the redemption code pool.
const { Router } = require('express')
const rateLimit = require('express-rate-limit')
const { supabaseAdmin } = require('../services/supabase')
const authenticate = require('../middleware/auth')
const { requireRole } = require('../middleware/role')
const { addGroupMember } = require('../services/googleGroupMembers')
const {
  CONFIG_KEY, parseConfig, validateConfig, normalizeGoogleEmail, parseRedemptionCodes,
} = require('../services/staffAppHelpers')

const router = Router()
router.use(authenticate)

// Signing up and asking for codes are rare; this stops a loop from draining
// the code pool or hammering Google.
const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  // Every route here is behind authenticate, so the staff id is always set.
  keyGenerator: req => String(req.staff.id),
  message: { error: 'Too many requests, please wait a few minutes' },
})

async function loadConfig() {
  const { data, error } = await supabaseAdmin.from('app_config').select('value').eq('key', CONFIG_KEY).maybeSingle()
  if (error) throw error
  return parseConfig(data?.value)
}

async function myAccess(staffId) {
  const { data } = await supabaseAdmin.from('staff_app_access')
    .select('android_google_email, android_added_at, android_error').eq('staff_id', staffId).maybeSingle()
  return data || null
}

async function myCode(staffId) {
  const { data } = await supabaseAdmin.from('staff_app_ios_codes')
    .select('code, url, assigned_at').eq('staff_id', staffId).eq('status', 'assigned')
    .order('assigned_at', { ascending: false }).limit(1).maybeSingle()
  return data || null
}

async function availableCodeCount() {
  const { count } = await supabaseAdmin.from('staff_app_ios_codes')
    .select('code', { count: 'exact', head: true }).eq('status', 'available')
  return count || 0
}

// What the page needs to decide what to show.
router.get('/me', async (req, res) => {
  try {
    const [config, access, code, codesLeft] = await Promise.all([
      loadConfig(), myAccess(req.staff.id), myCode(req.staff.id), availableCodeCount(),
    ])
    res.json({
      first_name: req.staff.first_name || null,
      android: {
        ready: !!config.android_optin_url,
        optin_url: config.android_optin_url || null,
        google_email: access?.android_google_email || null,
        added: !!access?.android_added_at,
      },
      ios: {
        code_url: code?.url || null,
        codes_available: codesLeft > 0 || !!code,
      },
    })
  } catch (e) {
    console.error('[StaffApp] me failed:', e.message)
    res.status(500).json({ error: 'Could not load the download page' })
  }
})

// Android: save the Play Store Google account and add it to the group.
router.post('/android', writeLimiter, async (req, res) => {
  const email = normalizeGoogleEmail(req.body?.google_email)
  if (!email) return res.status(400).json({ error: 'Enter the Google account (email) from your Play Store' })
  try {
    const config = await loadConfig()
    if (!config.android_optin_url) return res.status(409).json({ error: 'Android downloads are not open yet' })

    const result = await addGroupMember({
      groupEmail: config.android_group_email,
      adminEmail: config.google_admin_email,
      memberEmail: email,
    })
    const now = new Date().toISOString()
    const { error } = await supabaseAdmin.from('staff_app_access').upsert({
      staff_id: req.staff.id,
      android_google_email: email,
      android_added_at: result.ok ? now : null,
      android_error: result.ok ? null : result.message,
      updated_at: now,
    }, { onConflict: 'staff_id' })
    if (error) throw error

    if (!result.ok) {
      console.warn('[StaffApp] group add failed for', req.staff.id, result.reason, result.message)
      // The person cannot fix this; an admin can (see Admin > Staff App).
      return res.status(502).json({
        error: "We couldn't add you automatically. Your manager has been told and will add you shortly.",
        saved: true,
      })
    }
    res.json({ ok: true, optin_url: config.android_optin_url, google_email: email })
  } catch (e) {
    console.error('[StaffApp] android signup failed:', e.message)
    res.status(500).json({ error: 'Could not sign you up, please try again' })
  }
})

// iPhone: hand out this person's redemption link (the same one every time).
async function assignCode(staffId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: next } = await supabaseAdmin.from('staff_app_ios_codes')
      .select('code').eq('status', 'available').order('created_at').limit(1).maybeSingle()
    if (!next) return null
    // Only claims it if nobody else did in between.
    const { data: claimed } = await supabaseAdmin.from('staff_app_ios_codes')
      .update({ status: 'assigned', staff_id: staffId, assigned_at: new Date().toISOString() })
      .eq('code', next.code).eq('status', 'available')
      .select('code, url').maybeSingle()
    if (claimed) return claimed
  }
  return null
}

router.post('/ios/code', writeLimiter, async (req, res) => {
  try {
    const existing = await myCode(req.staff.id)
    if (existing) return res.json({ url: existing.url })
    const code = await assignCode(req.staff.id)
    if (!code) return res.status(409).json({ error: 'No iPhone download links are left. Your manager has been told.' })
    res.json({ url: code.url })
  } catch (e) {
    console.error('[StaffApp] ios code failed:', e.message)
    res.status(500).json({ error: 'Could not get your download link, please try again' })
  }
})

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const adminOnly = requireRole('admin')

router.get('/admin', adminOnly, async (req, res) => {
  try {
    const [config, accessRes, codesRes] = await Promise.all([
      loadConfig(),
      supabaseAdmin.from('staff_app_access')
        .select('staff_id, android_google_email, android_added_at, android_error, updated_at, staff:staff_id(first_name, last_name, email)')
        .order('updated_at', { ascending: false }),
      supabaseAdmin.from('staff_app_ios_codes')
        .select('code, status, assigned_at, staff:staff_id(id, first_name, last_name, email)')
        .order('created_at'),
    ])
    if (accessRes.error) throw accessRes.error
    if (codesRes.error) throw codesRes.error
    const codes = codesRes.data || []
    res.json({
      config,
      android: accessRes.data || [],
      ios: {
        available: codes.filter(c => c.status === 'available').length,
        assigned: codes.filter(c => c.status === 'assigned'),
        void: codes.filter(c => c.status === 'void').length,
      },
    })
  } catch (e) {
    console.error('[StaffApp] admin load failed:', e.message)
    res.status(500).json({ error: 'Could not load staff app settings' })
  }
})

router.put('/admin/config', adminOnly, async (req, res) => {
  const { config, error } = validateConfig(req.body?.config)
  if (error) return res.status(400).json({ error })
  const { error: dbErr } = await supabaseAdmin.from('app_config')
    .upsert({ key: CONFIG_KEY, value: JSON.stringify(config), updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (dbErr) {
    console.error('[StaffApp] config save failed:', dbErr.message)
    return res.status(500).json({ error: 'Could not save' })
  }
  res.json({ config })
})

// Paste or upload Apple's code sheet (CSV text) or a list of links/codes.
router.post('/admin/codes', adminOnly, async (req, res) => {
  const codes = parseRedemptionCodes(req.body?.text)
  if (!codes.length) return res.status(400).json({ error: 'No redemption codes or links found in that text' })
  if (codes.length > 5000) return res.status(400).json({ error: 'Too many codes at once (5000 max)' })
  const rows = codes.map(c => ({ code: c.code, url: c.url, uploaded_by: req.staff.id }))
  // ignoreDuplicates: re-uploading a sheet never resets a code already given out.
  const { data, error } = await supabaseAdmin.from('staff_app_ios_codes')
    .upsert(rows, { onConflict: 'code', ignoreDuplicates: true }).select('code')
  if (error) {
    console.error('[StaffApp] code upload failed:', error.message)
    return res.status(500).json({ error: 'Could not save the codes' })
  }
  res.json({ found: codes.length, added: (data || []).length })
})

// Someone used their link on the wrong Apple Account (or lost it): retire it
// so the page hands them a fresh one.
router.post('/admin/ios/:staffId/new-code', adminOnly, async (req, res) => {
  const { error } = await supabaseAdmin.from('staff_app_ios_codes')
    .update({ status: 'void' }).eq('staff_id', req.params.staffId).eq('status', 'assigned')
  if (error) return res.status(500).json({ error: 'Could not reset the code' })
  res.json({ ok: true })
})

// Try the Google Group again (after fixing settings), or with a corrected email.
router.post('/admin/android/:staffId/retry', adminOnly, async (req, res) => {
  try {
    const config = await loadConfig()
    const { data: row } = await supabaseAdmin.from('staff_app_access')
      .select('android_google_email').eq('staff_id', req.params.staffId).maybeSingle()
    const email = normalizeGoogleEmail(req.body?.google_email) || row?.android_google_email
    if (!email) return res.status(400).json({ error: 'No Google account on file' })
    const result = await addGroupMember({
      groupEmail: config.android_group_email, adminEmail: config.google_admin_email, memberEmail: email,
    })
    const now = new Date().toISOString()
    await supabaseAdmin.from('staff_app_access').upsert({
      staff_id: req.params.staffId,
      android_google_email: email,
      android_added_at: result.ok ? now : null,
      android_error: result.ok ? null : result.message,
      updated_at: now,
    }, { onConflict: 'staff_id' })
    if (!result.ok) return res.status(502).json({ error: result.message })
    res.json({ ok: true })
  } catch (e) {
    console.error('[StaffApp] retry failed:', e.message)
    res.status(500).json({ error: 'Retry failed' })
  }
})

module.exports = router
