const { Router } = require('express')
const { supabaseAdmin } = require('../services/supabase')
const authenticate = require('../middleware/auth')
const { getVisibleTools } = require('../services/visibleTools')
const { isProjectsMember } = require('../services/projects/members')
const { createClient } = require('@supabase/supabase-js')
const rateLimit = require('express-rate-limit')

const router = Router()

// Rate limit login attempts: 10 per 15 minutes per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many login attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
})

// Rate limit refresh: 100 per 15 min per IP. Active sessions hit this on each
// access-token expiry, so the limit is generous compared to login.
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { error: 'Too many refresh attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
})

// Rate limit logout: 20 per minute per IP. Logout is a once-per-session op;
// 20/min is generous and prevents log flooding.
const logoutLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: { error: 'Too many logout attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
})

// POST /auth/kiosk — public, authenticates with shared secret
router.post('/kiosk', loginLimiter, async (req, res) => {
  try {
    const { key } = req.body
    const kioskSecret = process.env.KIOSK_SECRET
    const kioskEmail = process.env.KIOSK_EMAIL
    const kioskPassword = process.env.KIOSK_PASSWORD

    if (!kioskSecret || !kioskEmail || !kioskPassword) {
      return res.status(500).json({ error: 'Kiosk not configured' })
    }
    if (key !== kioskSecret) {
      return res.status(401).json({ error: 'Invalid kiosk key' })
    }

    const anonClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    const { data: authData, error: authError } = await anonClient.auth.signInWithPassword({
      email: kioskEmail,
      password: kioskPassword,
    })

    if (authError) {
      return res.status(500).json({ error: 'Kiosk auth failed' })
    }

    const { data: staff } = await supabaseAdmin
      .from('staff')
      .select('id, email, display_name, first_name, last_name, role')
      .eq('id', authData.user.id)
      .single()

    const { data: staffLocs } = await supabaseAdmin
      .from('staff_locations')
      .select('location_id, is_primary, locations(id, name)')
      .eq('staff_id', authData.user.id)

    const locations = (staffLocs || []).map(sl => ({
      id: sl.locations.id,
      name: sl.locations.name,
      is_primary: sl.is_primary,
    }))

    res.json({
      token: authData.session.access_token,
      refresh_token: authData.session.refresh_token,
      expires_at: authData.session.expires_at,
      staff: { ...(staff || {}), locations },
    })
  } catch (err) {
    console.error('[Auth] Kiosk login error:', err.message)
    res.status(500).json({ error: 'Kiosk login failed' })
  }
})

// POST /auth/login — public
router.post('/login', loginLimiter, async (req, res) => {
  try {
  const { email, password } = req.body
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' })
  }

  const anonClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)

  const { data: authData, error: authError } = await anonClient.auth.signInWithPassword({
    email,
    password,
  })

  if (authError) {
    res.status(401).json({ error: 'Invalid email or password' })
    // Failed sign-ins show in Admin › Activity. Tie the row to the staff
    // member when the email is one of ours; never store the password.
    const triedEmail = String(email).trim().toLowerCase().slice(0, 200)
    supabaseAdmin.from('staff').select('id').ilike('email', triedEmail.replace(/[%_\\]/g, '\\$&')).limit(1).maybeSingle()
      .then(({ data }) => require('../services/auditLog').record(data?.id || null, 'session.login_failed', {
        ip: req.ip,
        target: triedEmail,
        metadata: { reason: 'invalid credentials', known_account: !!data },
      }))
      .catch(() => {})
    return
  }

  const { data: staff, error: staffError } = await supabaseAdmin
    .from('staff')
    .select('id, email, display_name, first_name, last_name, role, must_change_password')
    .eq('id', authData.user.id)
    .single()

  if (staffError || !staff) {
    return res.status(401).json({ error: 'Staff account not found' })
  }

  const { data: staffLocs } = await supabaseAdmin
    .from('staff_locations')
    .select('location_id, is_primary, can_sign_in, can_view_reports, locations(id, name)')
    .eq('staff_id', staff.id)

  const locations = (staffLocs || []).map(sl => ({
    id: sl.locations.id,
    name: sl.locations.name,
    is_primary: sl.is_primary,
    can_sign_in: sl.can_sign_in,
    can_view_reports: sl.can_view_reports,
  }))

  // Set SSO session cookie so OIDC authorize can auto-authenticate
  res.cookie('wcs_session', authData.session.access_token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days, matches Supabase refresh token lifetime
    path: '/',
  })

  res.json({
    token: authData.session.access_token,
    refresh_token: authData.session.refresh_token,
    expires_at: authData.session.expires_at,
    staff: {
      id: staff.id,
      email: staff.email,
      display_name: staff.display_name,
      first_name: staff.first_name,
      last_name: staff.last_name,
      role: staff.role,
      locations,
    },
    must_change_password: staff.must_change_password,
  })

  // Fire-and-forget audit event. Don't await — caller already got their response.
  require('../services/auditLog').record(staff.id, 'session.login', {
    ip: req.ip,
    metadata: {
      role: staff.role,
      location_count: locations.length,
      client: require('../lib/activityTracking').clientOf(req.headers['user-agent'], req.headers['x-wcs-client']),
    },
  }).catch(() => {})
  } catch (err) {
    console.error('[Auth] Login error:', err.message)
    res.status(500).json({ error: 'Login failed' })
  }
})

// POST /auth/change-password — authenticated
router.post('/change-password', authenticate, async (req, res) => {
  const { new_password } = req.body
  if (!new_password || new_password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' })
  }

  const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
    req.staff.id,
    { password: new_password }
  )

  if (updateError) {
    return res.status(500).json({ error: 'Failed to update password' })
  }

  await supabaseAdmin
    .from('staff')
    .update({ must_change_password: false })
    .eq('id', req.staff.id)

  // The admin password update revokes every existing Supabase session for
  // this user — including the one that authorized this request. Sign back in
  // with the new password and hand the client a fresh session, otherwise the
  // very next authenticated call 401s and the user gets stranded on the
  // set-password screen ("Missing or invalid authorization header").
  try {
    const anonClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    const { data: authData, error: signInError } = await anonClient.auth.signInWithPassword({
      email: req.staff.email,
      password: new_password,
    })
    if (!signInError && authData?.session) {
      res.cookie('wcs_session', authData.session.access_token, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days, matches Supabase refresh token lifetime
        path: '/',
      })
      return res.json({
        message: 'Password updated',
        token: authData.session.access_token,
        refresh_token: authData.session.refresh_token,
        expires_at: authData.session.expires_at,
      })
    }
  } catch (err) {
    console.error('[Auth] Post-change-password re-login failed:', err.message)
  }

  // Fallback: password IS changed but we couldn't mint a new session. The
  // client treats a token-less response as "sign in again with your new
  // password" instead of silently keeping a dead session.
  res.json({ message: 'Password updated', reauth_required: true })
})

// POST /auth/logout — clears the SSO session cookie and revokes the Supabase
// session so refresh tokens stop working. Best-effort: even if Supabase signout
// fails, the cookie still gets cleared.
router.post('/logout', logoutLimiter, async (req, res) => {
  res.clearCookie('wcs_session', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  })

  const authHeader = req.headers.authorization
  let staffId = null
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7)
    try {
      const { data: { user } } = await supabaseAdmin.auth.getUser(token)
      if (user) staffId = user.id
    } catch {}
    try {
      await supabaseAdmin.auth.admin.signOut(token, 'local')
    } catch (err) {
      console.log('[Auth] Supabase signout failed (cookie still cleared):', err.message)
    }
  }

  res.json({ message: 'Logged out' })

  // Fire-and-forget audit event.
  if (staffId) {
    require('../services/auditLog').record(staffId, 'session.logout', { ip: req.ip }).catch(() => {})
  }
})

// POST /auth/refresh — public; exchanges a refresh token for a new access token
router.post('/refresh', refreshLimiter, async (req, res) => {
  try {
    const { refresh_token } = req.body
    if (!refresh_token) {
      return res.status(400).json({ error: 'refresh_token required' })
    }

    const anonClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    const { data, error } = await anonClient.auth.refreshSession({ refresh_token })

    if (error || !data?.session) {
      return res.status(401).json({ error: 'Invalid refresh token' })
    }

    res.cookie('wcs_session', data.session.access_token, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/',
    })

    res.json({
      token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
    })
  } catch (err) {
    console.error('[Auth] Refresh error:', err.message)
    res.status(500).json({ error: 'Refresh failed' })
  }
})

// Both reset endpoints are rate limited: the first leaks which addresses exist
// if hammered, the second is a password setter guarded only by a token.
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
})

// POST /auth/reset-password — public
router.post('/reset-password', resetLimiter, async (req, res) => {
  try {
    const { email } = req.body
    if (!email) {
      return res.status(400).json({ error: 'Email is required' })
    }

    // WITHOUT redirectTo the link goes to the project's default Site URL,
    // which is not this portal — the reason resets never worked. The portal
    // reads the recovery token out of the hash and posts it back to
    // /auth/reset-password/complete below.
    //
    // The URL must also be on the project's Redirect URL allow-list in the
    // Supabase dashboard, or Supabase silently falls back to the Site URL.
    const { error } = await supabaseAdmin.auth.resetPasswordForEmail(email, {
      redirectTo: (process.env.PORTAL_URL || 'https://portal.wcstrength.com') + '/',
    })
    if (error) {
      console.error('[Auth] Reset password send error:', error.message)
      return res.status(500).json({ error: 'Failed to send reset email' })
    }

    res.json({ message: 'Password reset email sent' })
  } catch (err) {
    console.error('[Auth] Reset password error:', err.message)
    res.status(500).json({ error: 'Failed to send reset email' })
  }
})

// POST /auth/reset-password/complete — public, but only with a live recovery
// token from the emailed link.
//
// Supabase does the verifying: the link lands on the portal with an access
// token in the URL hash, and getUser(token) both proves it is real and says
// who it belongs to. The portal holds no Supabase key of its own, so the
// password itself is set here with the service role, exactly like
// /auth/change-password and Admin -> Staff.
router.post('/reset-password/complete', resetLimiter, async (req, res) => {
  const { access_token, new_password } = req.body || {}
  if (!access_token) return res.status(400).json({ error: 'Reset link is missing or invalid' })
  if (!new_password || new_password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' })
  }
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(access_token)
    const user = data?.user
    if (error || !user) {
      // Recovery tokens are one-shot and short-lived; a stale one is the
      // common case, so say what to do about it.
      return res.status(400).json({ error: 'This reset link has expired. Request a new one.' })
    }

    // A deactivated or deleted staff member must not be able to set a password
    // from an old email. Staff rows share the auth user id.
    const { data: staff } = await supabaseAdmin
      .from('staff').select('id, is_active').eq('id', user.id).maybeSingle()
    if (!staff || staff.is_active === false) {
      return res.status(403).json({ error: 'This account cannot be reset. Ask an admin.' })
    }

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
      user.id, { password: new_password }
    )
    if (updateError) {
      console.error('[Auth] Reset complete error:', updateError.message)
      return res.status(500).json({ error: 'Failed to set password' })
    }

    await supabaseAdmin.from('staff').update({ must_change_password: false }).eq('id', user.id)

    require('../services/auditLog').record(user.id, 'session.password_reset', {
      ip: req.ip, metadata: { via: 'email link' },
    }).catch(() => {})

    // Deliberately no session back: the password change revokes every session
    // this user had, so they sign in fresh with the new password.
    res.json({ message: 'Password updated' })
  } catch (err) {
    console.error('[Auth] Reset complete error:', err.message)
    res.status(500).json({ error: 'Failed to set password' })
  }
})

// GET /auth/me — authenticated
router.get('/me', authenticate, async (req, res) => {
  const { data: staffLocs } = await supabaseAdmin
    .from('staff_locations')
    .select('location_id, is_primary, can_sign_in, can_view_reports, locations(id, name, abc_url, booking_url, vip_survey_url)')
    .eq('staff_id', req.staff.id)

  const locations = (staffLocs || []).map(sl => ({
    ...sl.locations,
    is_primary: sl.is_primary,
    can_sign_in: sl.can_sign_in,
    can_view_reports: sl.can_view_reports,
  }))

  const [visible_tools, projects_member, abc_location] = await Promise.all([
    getVisibleTools(req.staff),
    isProjectsMember(req.staff.id),
    // Admin-set club for the ABC tile in a browser; null = primary location.
    require('../lib/staffAbcLocation').abcLocationFor(req.staff.id),
  ])

  res.json({
    staff: {
      id: req.staff.id,
      email: req.staff.email,
      display_name: req.staff.display_name,
      first_name: req.staff.first_name,
      last_name: req.staff.last_name,
      role: req.staff.role,
      locations,
      marketing_addon: !!req.staff.marketing_addon,
      marketing_locations: req.staff.marketing_locations || null,
      marketing_types: req.staff.marketing_types || null,
      custom_tiles: req.staff.custom_tiles || [],
      custom_reports: req.staff.custom_reports || [],
      projects_member,
      abc_location,
    },
    visible_tools,
    ...(req.impersonating ? {
      impersonating: {
        active: true,
        target: {
          name: req.staff.display_name || [req.staff.first_name, req.staff.last_name].filter(Boolean).join(' '),
          role: req.staff.role,
        },
        by: req.realStaff?.email || null,
      },
    } : {}),
  })
})

module.exports = router
