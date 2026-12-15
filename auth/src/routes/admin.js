const { Router } = require('express')
const { supabaseAdmin } = require('../services/supabase')
const authenticate = require('../middleware/auth')
const { requireRole, resolveRole, ROLE_HIERARCHY } = require('../middleware/role')
const { getBaseTier } = require('../services/roles')
const { roleBaseKeys } = require('../services/permissions')
const { buildPermissionGrid, planOverrideWrites, tileLabelsFromRows } = require('../services/rolesAdmin')
const memoryCache = require('../services/memoryCache')

const router = Router()

router.use(authenticate)

// Validate a role for assignment. A role is assignable if it exists in the
// roles table — built-in, alias (front_desk/director/…), or admin-created
// custom. Its escalation level is its canonical base_tier, so a custom role can
// never be used to assign above the role's real trust tier. Never throws —
// returns { ok, status, error, requestedLevel } so the caller can respond.
async function resolveAssignableRole(role) {
  try {
    const { data: roleRow, error } = await supabaseAdmin
      .from('roles').select('base_tier').eq('name', role).maybeSingle()
    // A backend/RLS error must read as a 500, not be misreported as bad input.
    if (error) return { ok: false, status: 500, error: 'Role validation failed' }
    if (!roleRow) return { ok: false, status: 400, error: 'Invalid role' }
    return { ok: true, requestedLevel: ROLE_HIERARCHY.indexOf(roleRow.base_tier) }
  } catch (err) {
    return { ok: false, status: 500, error: 'Role validation failed' }
  }
}

// --- Per-staff permission fields (marketing add-on + custom role) ----------
// Keep these allow-lists in sync with portal/src/config/portalTiles.js,
// portal/src/config/locations.js and portal/src/config/marketingTypes.js.
const MARKETING_LOCATION_SLUGS = new Set(require('../config/clubs').CLUBS.map(c => c.slug))
const { parseAbcLocationId, abcLocationIdsFor } = require('../lib/staffAbcLocation')
const MARKETING_TYPE_SLUGS = new Set([
  'meta_ad', 'social_post', 'flyer', 'facebook_event', 'event',
  'email', 'sms', 'app_blast', 'ad_tvs', 'website',
])
// Marketing Tracker (rides on the add-on) and HR Docs (manager-gated, above the
// custom tier) are intentionally absent from the custom tile picker.
const CUSTOM_TILE_KEYS = new Set([
  'grow', 'abc', 'paychex', 'gmail', 'drive', 'insights', 'notifications',
  'calendar', 'leaderboard', 'helpCenter', 'ordering', 'ticketing',
  'trainerAvail', 'reporting', 'forms', 'quizzes', 'groupX', 'facility', 'till', 'inventory',
  'ghlScripts', 'coaching', 'memos', 'training', 'receipts',
  // Capabilities on the tiles above rather than tiles themselves — the write
  // routes gate on these exact keys. Keep in sync with PORTAL_TILE_CATALOG.
  'groupX:schedule-edit', 'groupX:attendance', 'facility:schedule-edit',
  'receipts-accounting',
])
// Reports an admin may grant to a custom-role member. Lead-tier reports the
// custom role can already load, plus the higher-tier reports now unlocked per
// grant via requireReportAccess: KPIs (manager-gated sources) and the marketing
// reports Meta Ads + Google (corporate-gated). Keep in sync with the frontend
// CUSTOM_REPORT_CATALOG.
const CUSTOM_REPORT_KEYS = new Set([
  'club-health', 'membership', 'cancels', 'pt', 'pt-roster', 'checkins', 'pt-sessions',
  'pt-new-clients', 'session-frequency', 'deactivated-pt', 'pt-health', 'pt-projections',
  'kpis', 'training', 'meta-ads', 'google-marketing', 'email-marketing', 'marketing-engagement',
  'challenge',
])

// Filter an incoming array down to allowed values. `null`/non-array → null
// (meaning "no restriction" for marketing scope, or "nothing granted" for the
// custom role — interpreted by the readers).
function cleanList(arr, allowed) {
  if (!Array.isArray(arr)) return null
  const out = [...new Set(arr.map(v => String(v)).filter(v =>
    allowed === 'tiles'
      ? (CUSTOM_TILE_KEYS.has(v) || /^tile:[0-9a-f-]+$/i.test(v))
      : allowed.has(v),
  ))]
  return out
}

// Normalize the permission columns from a staff create/update body. Returns an
// object suitable for spreading into the staff insert/update. An empty
// marketing scope array means "all" → stored as null so it stays unrestricted.
function permissionFields(body) {
  const marketing_addon = !!body.marketing_addon
  const locs = marketing_addon ? cleanList(body.marketing_locations, MARKETING_LOCATION_SLUGS) : null
  const types = marketing_addon ? cleanList(body.marketing_types, MARKETING_TYPE_SLUGS) : null
  return {
    marketing_addon,
    marketing_locations: locs && locs.length ? locs : null,
    marketing_types: types && types.length ? types : null,
    custom_tiles: cleanList(body.custom_tiles, 'tiles') || [],
    custom_reports: cleanList(body.custom_reports, CUSTOM_REPORT_KEYS) || [],
  }
}

// GET /admin/staff — manager+ (returns staff at caller's locations)
router.get('/staff', requireRole('manager'), async (req, res) => {
  try {
    if (!req.staff.location_ids.length) return res.json({ staff: [] })

    const { data: locStaff } = await supabaseAdmin
      .from('staff_locations')
      .select('staff_id')
      .in('location_id', req.staff.location_ids)

    const staffIds = [...new Set((locStaff || []).map(ls => ls.staff_id))]

    if (staffIds.length === 0) return res.json({ staff: [] })

    const { data: staffList } = await supabaseAdmin
      .from('staff')
      .select('id, email, display_name, first_name, last_name, role, must_change_password, created_at, is_active, marketing_addon, marketing_locations, marketing_types, custom_tiles, custom_reports')
      .in('id', staffIds)
      .order('display_name')

    const { data: allLocs } = await supabaseAdmin
      .from('staff_locations')
      .select('staff_id, location_id, is_primary, can_sign_in, can_view_reports, locations(id, name)')
      .in('staff_id', staffIds)

    const staffWithLocs = (staffList || []).map(s => ({
      ...s,
      locations: (allLocs || [])
        .filter(sl => sl.staff_id === s.id)
        .map(sl => ({
          id: sl.locations.id,
          name: sl.locations.name,
          is_primary: sl.is_primary,
          can_sign_in: sl.can_sign_in,
          can_view_reports: sl.can_view_reports,
        })),
    }))

    // Read separately so the list still loads before migration 291 adds the column.
    const abcIds = await abcLocationIdsFor(staffIds)
    for (const s of staffWithLocs) s.abc_location_id = abcIds.get(s.id) || null

    res.json({ staff: staffWithLocs })
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch staff' })
  }
})

// GET /admin/staff/:id/overrides — admin: data for the per-person override
// editor. Returns the member's role + canonical base tier, the full permission
// grid (Apps/Tools/Reports), the role's inherited baseline (perms on by
// default), and the member's current overrides. The UI renders a three-state
// control (Inherit/Force on/Force off) per row, locking rows above the ceiling.
router.get('/staff/:id/overrides', requireRole('admin'), async (req, res) => {
  try {
    const { data: member } = await supabaseAdmin
      .from('staff').select('id, role, custom_tiles').eq('id', req.params.id).maybeSingle()
    if (!member) return res.status(404).json({ error: 'Staff not found' })

    const [{ data: catalog }, { data: tiles }, { data: overrides }] = await Promise.all([
      supabaseAdmin.from('permission_catalog').select('perm_key, label, category, min_tier'),
      supabaseAdmin.from('custom_tiles').select('id, label, parent_id'),
      supabaseAdmin.from('staff_permission_overrides').select('perm_key, visible').eq('staff_id', member.id),
    ])
    const tileLabels = tileLabelsFromRows(tiles)

    const [baseTier, baseKeys] = await Promise.all([getBaseTier(member.role), roleBaseKeys(member)])

    res.json({
      rbac_v2_enabled: process.env.RBAC_V2_ENABLED === 'true',
      role: member.role,
      base_tier: baseTier,
      grid: buildPermissionGrid(catalog || [], tileLabels),
      base_keys: baseKeys, // inherited-on baseline (before overrides)
      overrides: overrides || [], // [{ perm_key, visible }]
    })
  } catch (err) {
    res.status(500).json({ error: 'Failed to load overrides' })
  }
})

// PUT /admin/staff/:id/overrides — admin: set per-person overrides.
// Body: { items: [{ perm_key, state: 'inherit' | 'on' | 'off' }] }. 'inherit'
// deletes the row (follow the role); 'on'/'off' upsert visible true/false.
// No tier ceiling — an override grants exactly what it states.
router.put('/staff/:id/overrides', requireRole('admin'), async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : null
  if (!items) return res.status(400).json({ error: 'items array is required' })
  // The grid has a few dozen rows; cap well above that to bound the delete/upsert
  // payloads (and keep the .in(...) filter inside PostgREST URL limits).
  if (items.length > 500) return res.status(400).json({ error: 'Too many items' })
  try {
    const { data: member } = await supabaseAdmin
      .from('staff').select('id, role').eq('id', req.params.id).maybeSingle()
    if (!member) return res.status(404).json({ error: 'Staff not found' })

    // Plan the writes in a pure, tested helper (no tier ceiling).
    const { toDelete, toUpsert } = planOverrideWrites(items, member.id)

    if (toDelete.length) {
      const { error } = await supabaseAdmin.from('staff_permission_overrides')
        .delete().eq('staff_id', member.id).in('perm_key', toDelete)
      if (error) return res.status(500).json({ error: 'Failed to clear overrides' })
    }
    if (toUpsert.length) {
      const { error } = await supabaseAdmin.from('staff_permission_overrides')
        .upsert(toUpsert, { onConflict: 'staff_id,perm_key' })
      if (error) return res.status(500).json({ error: 'Failed to save overrides' })
    }
    // Invalidate the cached overrides so /me and tile gates reflect immediately.
    memoryCache.del('staff_overrides:' + member.id)
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ error: 'Failed to save overrides' })
  }
})

// POST /admin/staff — director+
router.post('/staff', requireRole('admin'), async (req, res) => {
  const { email, display_name, first_name, last_name, role, location_ids, temp_password } = req.body

  if (!email || !role || !location_ids?.length || !temp_password) {
    return res.status(400).json({ error: 'email, role, location_ids, and temp_password are required' })
  }
  const abcLoc = parseAbcLocationId(req.body.abc_location_id)
  if (abcLoc.error) return res.status(400).json({ error: abcLoc.error })

  // Validate role exists (built-in, alias, or custom) and prevent privilege
  // escalation using the role's canonical base tier.
  const roleCheck = await resolveAssignableRole(role)
  if (!roleCheck.ok) return res.status(roleCheck.status).json({ error: roleCheck.error })
  const callerLevel = ROLE_HIERARCHY.indexOf(resolveRole(req.staff.role))
  if (roleCheck.requestedLevel > callerLevel) {
    return res.status(403).json({ error: 'Cannot assign a role higher than your own' })
  }

  try {
    const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: temp_password,
      email_confirm: true,
    })

    if (authError) {
      return res.status(400).json({ error: authError.message })
    }

    const { error: staffError } = await supabaseAdmin.from('staff').insert({
      id: authUser.user.id,
      email,
      display_name: display_name || ((first_name || '') + ' ' + (last_name || '')).trim(),
      first_name: first_name || null,
      last_name: last_name || null,
      role,
      must_change_password: true,
      ...permissionFields(req.body),
    })

    if (staffError) {
      await supabaseAdmin.auth.admin.deleteUser(authUser.user.id)
      return res.status(500).json({ error: 'Failed to create staff record' })
    }

    const assignments = location_ids.map((locId, i) => {
      const perms = (req.body.location_permissions || {})[locId] || {}
      return {
        staff_id: authUser.user.id,
        location_id: locId,
        is_primary: i === 0,
        can_sign_in: perms.can_sign_in !== false,
        can_view_reports: perms.can_view_reports !== false,
      }
    })

    const { error: assignError } = await supabaseAdmin.from('staff_locations').insert(assignments)
    if (assignError) {
      return res.status(500).json({ error: 'Staff created but location assignment failed' })
    }

    if (abcLoc.value) {
      const { error: abcError } = await supabaseAdmin.from('staff')
        .update({ abc_location_id: abcLoc.value }).eq('id', authUser.user.id)
      if (abcError) {
        console.error('[admin/staff POST] abc location failed', { error: abcError })
        return res.status(500).json({ error: 'Staff created but the ABC location could not be saved: ' + abcError.message })
      }
    }

    res.status(201).json({
      staff: {
        id: authUser.user.id,
        email,
        display_name,
        role,
        must_change_password: true,
      },
    })
  } catch (err) {
    res.status(500).json({ error: 'Failed to create staff' })
  }
})

// PUT /admin/staff/:id — director+
router.put('/staff/:id', requireRole('admin'), async (req, res) => {
  const { role, location_ids, display_name, first_name, last_name, email, temp_password } = req.body
  const staffId = req.params.id
  const abcLoc = parseAbcLocationId(req.body.abc_location_id)
  if (abcLoc.error) return res.status(400).json({ error: abcLoc.error })

  // Validate role if being changed (built-in, alias, or custom) and prevent
  // privilege escalation using the role's canonical base tier.
  if (role) {
    const roleCheck = await resolveAssignableRole(role)
    if (!roleCheck.ok) return res.status(roleCheck.status).json({ error: roleCheck.error })
    const callerLevel = ROLE_HIERARCHY.indexOf(resolveRole(req.staff.role))
    if (roleCheck.requestedLevel > callerLevel) {
      return res.status(403).json({ error: 'Cannot assign a role higher than your own' })
    }
  }

  try {
    // Update auth user (email and/or password)
    const authUpdates = {}
    if (email) authUpdates.email = email
    if (temp_password) authUpdates.password = temp_password
    if (Object.keys(authUpdates).length > 0) {
      const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(staffId, authUpdates)
      if (authError) return res.status(500).json({ error: 'Failed to update auth: ' + authError.message })
    }

    const updates = {}
    if (email) updates.email = email
    if (role) updates.role = role
    if (first_name !== undefined) updates.first_name = first_name
    if (last_name !== undefined) updates.last_name = last_name
    if (first_name !== undefined || last_name !== undefined || display_name) {
      updates.display_name = display_name || ((first_name || '') + ' ' + (last_name || '')).trim()
    }

    // Permission columns (marketing add-on + custom role) are only touched when
    // the client sends the marketing_addon flag — keeps unrelated PUTs clean.
    if (req.body.marketing_addon !== undefined) {
      Object.assign(updates, permissionFields(req.body))
    }

    // ABC location is written on its own so every other edit still saves
    // before migration 291 adds the column; the client only sends it when an
    // admin changed it.
    if (abcLoc.value !== undefined) {
      const { error } = await supabaseAdmin.from('staff')
        .update({ abc_location_id: abcLoc.value }).eq('id', staffId)
      if (error) {
        console.error('[admin/staff PUT] abc location update failed', { staffId, error })
        return res.status(500).json({ error: 'Failed to save ABC location: ' + error.message })
      }
    }

    if (Object.keys(updates).length > 0) {
      const { error } = await supabaseAdmin.from('staff').update(updates).eq('id', staffId)
      if (error) {
        console.error('[admin/staff PUT] staff update failed', { staffId, updates, error })
        return res.status(500).json({ error: 'Failed to update staff: ' + error.message })
      }
    }

    if (location_ids) {
      await supabaseAdmin.from('staff_locations').delete().eq('staff_id', staffId)

      const assignments = location_ids.map((locId, i) => {
        const perms = (req.body.location_permissions || {})[locId] || {}
        return {
          staff_id: staffId,
          location_id: locId,
          is_primary: i === 0,
          can_sign_in: perms.can_sign_in !== false,
          can_view_reports: perms.can_view_reports !== false,
        }
      })
      const { error } = await supabaseAdmin.from('staff_locations').insert(assignments)
      if (error) {
        console.error('[admin/staff PUT] location assignment failed', { staffId, assignments, error })
        return res.status(500).json({ error: 'Failed to update location assignments: ' + error.message })
      }
    }

    res.json({ message: 'Staff updated' })
  } catch (err) {
    console.error('[admin/staff PUT] uncaught error', { staffId, err })
    res.status(500).json({ error: 'Failed to update staff: ' + (err.message || 'unknown error') })
  }
})

// PUT /admin/staff/:id/active — director+. Deactivate/reactivate a login.
// Deactivating flips the is_active flag AND bans the Supabase auth user so the
// person cannot sign in; reactivating clears both. The record and its location
// assignments are untouched (unlike DELETE), so it's fully reversible.
router.put('/staff/:id/active', requireRole('admin'), async (req, res) => {
  const staffId = req.params.id
  const isActive = req.body.is_active === true

  if (staffId === req.staff.id && !isActive) {
    return res.status(400).json({ error: 'Cannot deactivate your own account' })
  }

  try {
    // Ban (~100 years) to block login, or 'none' to lift the ban.
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(staffId, {
      ban_duration: isActive ? 'none' : '876000h',
    })
    if (authError) return res.status(500).json({ error: 'Failed to update login: ' + authError.message })

    const { error } = await supabaseAdmin.from('staff').update({ is_active: isActive }).eq('id', staffId)
    if (error) {
      // Roll the auth ban back so the flag and login can't drift apart.
      await supabaseAdmin.auth.admin.updateUserById(staffId, { ban_duration: isActive ? '876000h' : 'none' }).catch(() => {})
      return res.status(500).json({ error: 'Failed to update staff: ' + error.message })
    }

    res.json({ message: isActive ? 'Staff reactivated' : 'Staff deactivated' })
  } catch (err) {
    console.error('[admin/staff active] uncaught error', { staffId, err })
    res.status(500).json({ error: 'Failed to update staff status: ' + (err.message || 'unknown error') })
  }
})

// DELETE /admin/staff/:id — admin only
router.delete('/staff/:id', requireRole('admin'), async (req, res) => {
  const staffId = req.params.id

  if (staffId === req.staff.id) {
    return res.status(400).json({ error: 'Cannot delete your own account' })
  }

  try {
    // Delete in order: junction table first, then staff record, then auth user
    await supabaseAdmin.from('staff_locations').delete().eq('staff_id', staffId)

    const { error: staffError } = await supabaseAdmin.from('staff').delete().eq('id', staffId)
    if (staffError) return res.status(500).json({ error: 'Failed to delete staff record' })

    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(staffId)
    if (authError) return res.status(500).json({ error: 'Staff record deleted but auth user removal failed' })

    res.json({ message: 'Staff deleted' })
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete staff' })
  }
})

// GET /admin/webhook-logs — manager+ (webhook send history)
router.get('/webhook-logs', requireRole('admin'), async (req, res) => {
  try {
    const { location_slug, status, start_date, end_date } = req.query
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25))
    const offset = (page - 1) * limit

    let query = supabaseAdmin
      .from('ghl_dayone_webhooks')
      .select('*', { count: 'exact' })
      .order('sent_at', { ascending: false })
      .range(offset, offset + limit - 1)

    if (location_slug) query = query.eq('payload->>locationSlug', location_slug)
    if (status) query = query.eq('status', status)
    if (start_date) query = query.gte('sent_at', start_date + 'T00:00:00Z')
    if (end_date) query = query.lte('sent_at', end_date + 'T23:59:59Z')

    const { data, count, error } = await query
    if (error) throw error

    res.json({ logs: data || [], total: count || 0 })
  } catch (err) {
    console.error('[Admin] webhook-logs error:', err.message)
    res.status(500).json({ error: 'Failed to fetch webhook logs' })
  }
})

// GET /admin/staff/template — director+ (download Excel template)
router.get('/staff/template', requireRole('admin'), async (req, res) => {
  const XLSX = require('xlsx')

  try {
    const { data: locations } = await supabaseAdmin.from('locations').select('name')
    const locationNames = (locations || []).map(l => l.name).join(', ')

    const wb = XLSX.utils.book_new()

    const headers = ['first_name', 'last_name', 'email', 'role', 'locations', 'temporary_password']
    const example = ['Jane', 'Doe', 'jane@wcstrength.com', 'front_desk', 'Salem, Keizer', 'changeme123']
    const ws = XLSX.utils.aoa_to_sheet([headers, example])
    ws['!cols'] = [{ wch: 15 }, { wch: 15 }, { wch: 30 }, { wch: 18 }, { wch: 40 }, { wch: 20 }]

    const instrWs = XLSX.utils.aoa_to_sheet([
      ['WCS Staff Import Template — Instructions'],
      [],
      ['Column', 'Required', 'Description'],
      ['first_name', 'Yes', 'Staff member first name'],
      ['last_name', 'Yes', 'Staff member last name'],
      ['email', 'Yes', 'Unique email address'],
      ['role', 'Yes', 'One of: front_desk, personal_trainer, lead, manager, director, admin (see Roles sheet for details)'],
      ['locations', 'Yes', 'Comma-separated location names: ' + locationNames],
      ['temporary_password', 'Yes', 'Initial password (staff must change on first login)'],
      [],
      ['Available Locations: ' + locationNames],
      ['Available Roles: front_desk, personal_trainer, lead, manager, director, admin'],
    ])
    instrWs['!cols'] = [{ wch: 22 }, { wch: 10 }, { wch: 80 }]

    // Roles reference sheet
    const rolesWs = XLSX.utils.aoa_to_sheet([
      ['WCS Staff Roles — Reference Guide'],
      [],
      ['Role Key', 'Display Name', 'Level', 'Description', 'Portal Access'],
      ['front_desk', 'Front Desk', '0', 'Front desk staff — basic portal access, leaderboard, limited tools', 'Desktop portal only, no mobile app, no reports'],
      ['personal_trainer', 'Personal Trainer', '0', 'Personal trainers — same level as front desk, trainer-specific views', 'Desktop portal only, no mobile app, sees own Day One appointments'],
      ['lead', 'Lead', '1', 'Team leads — can view membership and PT reports', 'Desktop portal, no mobile app, membership + PT + PT roster reports'],
      ['manager', 'Manager', '2', 'Location managers — full location access, HR documents, club health reports', 'Desktop + mobile app, all reports except marketing, HR documents, single location'],
      ['director', 'Director', '3', 'Directors — multi-location visibility, same as corporate', 'Desktop + mobile app, all reports, all locations, marketing reports'],
      ['corporate', 'Corporate', '3', 'Corporate staff — multi-location visibility, marketing reports', 'Desktop + mobile app, all reports, all locations, marketing reports'],
      ['admin', 'Admin', '4', 'System administrators — full access to everything including admin panel', 'Full access — admin panel, all locations, all reports, all features'],
      [],
      ['Notes:'],
      ['- Roles are hierarchical: each role includes all permissions of lower roles'],
      ['- Mobile app access requires manager role or above'],
      ['- Multi-location view requires corporate/director role or above'],
      ['- Marketing reports require corporate/director role or above'],
      ['- Admin panel access requires admin role'],
      ['- HR documents require manager role or above'],
    ])
    rolesWs['!cols'] = [{ wch: 18 }, { wch: 18 }, { wch: 6 }, { wch: 60 }, { wch: 60 }]

    XLSX.utils.book_append_sheet(wb, ws, 'Staff')
    XLSX.utils.book_append_sheet(wb, instrWs, 'Instructions')
    XLSX.utils.book_append_sheet(wb, rolesWs, 'Roles')

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

    res.setHeader('Content-Disposition', 'attachment; filename="wcs-staff-import-template.xlsx"')
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.send(buf)
  } catch (err) {
    console.error('[Admin] template error:', err.message)
    res.status(500).json({ error: 'Failed to generate template' })
  }
})

// POST /admin/staff/import — director+ (bulk import from Excel)
router.post('/staff/import', requireRole('admin'), async (req, res) => {
  const XLSX = require('xlsx')
  const VALID_ROLES = ['front_desk', 'personal_trainer', 'lead', 'manager', 'director', 'admin']

  try {
    const wb = XLSX.read(req.body, { type: 'buffer' })
    const sheet = wb.Sheets[wb.SheetNames[0]]
    if (!sheet) return res.status(400).json({ error: 'No sheets found in workbook' })

    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' })
    if (!rows.length) return res.status(400).json({ error: 'No data rows found' })

    // Fetch locations for validation
    const { data: dbLocations } = await supabaseAdmin.from('locations').select('id, name')
    const locMap = {}
    for (const loc of (dbLocations || [])) {
      locMap[loc.name.toLowerCase().trim()] = loc.id
    }

    // Validate all rows
    const errors = []
    const parsed = []

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      const rowNum = i + 2
      const rowErrors = []

      const firstName = (row.first_name || '').toString().trim()
      const lastName = (row.last_name || '').toString().trim()
      const email = (row.email || '').toString().trim().toLowerCase()
      const role = (row.role || '').toString().trim().toLowerCase()
      const locationsStr = (row.locations || '').toString().trim()
      const tempPassword = (row.temporary_password || '').toString().trim()

      if (!firstName) rowErrors.push('first_name is required')
      if (!lastName) rowErrors.push('last_name is required')
      if (!email) rowErrors.push('email is required')
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) rowErrors.push('invalid email format')
      if (!role) rowErrors.push('role is required')
      else if (!VALID_ROLES.includes(role)) rowErrors.push('invalid role: ' + role)
      if (!locationsStr) rowErrors.push('locations is required')
      if (!tempPassword) rowErrors.push('temporary_password is required')
      else if (tempPassword.length < 8) rowErrors.push('password must be at least 8 characters')

      const locationIds = []
      if (locationsStr) {
        const locNames = locationsStr.split(',').map(s => s.trim().toLowerCase())
        for (const name of locNames) {
          if (locMap[name]) {
            locationIds.push(locMap[name])
          } else if (name) {
            rowErrors.push('unknown location: ' + name)
          }
        }
        if (locNames.length > 0 && locationIds.length === 0 && !rowErrors.some(e => e.includes('locations is required'))) {
          rowErrors.push('no valid locations found')
        }
      }

      if (rowErrors.length > 0) {
        errors.push({ row: rowNum, errors: rowErrors })
      } else {
        parsed.push({ firstName, lastName, email, role, locationIds, tempPassword })
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({
        error: 'Validation failed for ' + errors.length + ' row(s)',
        row_errors: errors,
        valid_count: parsed.length,
        total_count: rows.length,
      })
    }

    // Check for duplicate emails within the file
    const emailSet = new Set()
    for (const p of parsed) {
      if (emailSet.has(p.email)) {
        return res.status(400).json({ error: 'Duplicate email in file: ' + p.email })
      }
      emailSet.add(p.email)
    }

    // Import all valid rows
    const results = { created: 0, failed: 0, failures: [] }

    for (const staff of parsed) {
      try {
        const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
          email: staff.email,
          password: staff.tempPassword,
          email_confirm: true,
        })

        if (authError) {
          results.failed++
          results.failures.push({ email: staff.email, error: authError.message })
          continue
        }

        const { error: staffError } = await supabaseAdmin.from('staff').insert({
          id: authUser.user.id,
          email: staff.email,
          display_name: (staff.firstName + ' ' + staff.lastName).trim(),
          first_name: staff.firstName,
          last_name: staff.lastName,
          role: staff.role,
          must_change_password: true,
        })

        if (staffError) {
          await supabaseAdmin.auth.admin.deleteUser(authUser.user.id)
          results.failed++
          results.failures.push({ email: staff.email, error: 'Failed to create staff record' })
          continue
        }

        const assignments = staff.locationIds.map((locId, i) => ({
          staff_id: authUser.user.id,
          location_id: locId,
          is_primary: i === 0,
        }))

        const { error: locError } = await supabaseAdmin.from('staff_locations').insert(assignments)
        if (locError) {
          results.failed++
          results.failures.push({ email: staff.email, error: 'Created but location assignment failed' })
          continue
        }

        results.created++
      } catch (err) {
        results.failed++
        results.failures.push({ email: staff.email, error: err.message })
      }
    }

    res.json({
      message: results.created + ' staff imported, ' + results.failed + ' failed',
      created: results.created,
      failed: results.failed,
      failures: results.failures,
    })
  } catch (err) {
    console.error('[Admin] import error:', err.message)
    res.status(500).json({ error: 'Failed to process import file' })
  }
})

// GET /admin/day-one-programs — admin-gated monitor for the Day One PT program
// generator. Lists pt_programs rows (newest first) with optional filters, plus
// aggregate counts so the page can show how many were created / completed /
// emailed / uploaded to ABC / errored.
router.get('/day-one-programs', requireRole('admin'), async (req, res) => {
  try {
    const { status, search, start_date, end_date } = req.query
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50))
    const offset = (page - 1) * limit

    // Shared filter builder so the list and the counts stay in sync.
    const applyFilters = (q) => {
      if (status) q = q.eq('status', status)
      if (start_date) q = q.gte('created_at', start_date + 'T00:00:00Z')
      if (end_date) q = q.lte('created_at', end_date + 'T23:59:59Z')
      if (search) {
        const s = String(search).replace(/[%,]/g, ' ').trim()
        if (s) q = q.or(`contact_name.ilike.%${s}%,contact_email.ilike.%${s}%,trainer_name.ilike.%${s}%`)
      }
      return q
    }

    // Page of rows for the table (program_json omitted — it's large and unused here).
    const cols = 'id, created_at, completed_at, contact_name, contact_email, trainer_name, club_code, location_id, brand, status, progress, emailed, uploaded_abc, abc_member_id, error_message'
    let listQuery = supabaseAdmin
      .from('pt_programs')
      .select(cols, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1)
    const { data, count, error } = await applyFilters(listQuery)
    if (error) throw error

    // Aggregate counts over the full filtered set (head:true = count only, no rows).
    const countOf = async (build) => {
      const { count, error } = await build(applyFilters(
        supabaseAdmin.from('pt_programs').select('id', { count: 'exact', head: true })
      ))
      if (error) throw error
      return count || 0
    }
    const [completed, errored, emailed, uploadedAbc] = await Promise.all([
      countOf((q) => q.eq('status', 'complete')),
      countOf((q) => q.eq('status', 'error')),
      countOf((q) => q.eq('emailed', true)),
      countOf((q) => q.eq('uploaded_abc', true)),
    ])

    res.json({
      programs: data || [],
      total: count || 0,
      stats: { total: count || 0, completed, errored, emailed, uploadedAbc },
    })
  } catch (err) {
    console.error('[Admin] day-one-programs error:', err.message)
    res.status(500).json({ error: 'Failed to fetch Day One programs' })
  }
})

// POST /admin/impersonate/:staffId — start a read-only "view as" session.
// Runs as the real admin (no impersonation header yet). Validates the target
// and writes one audit row. The frontend then stores the id and reloads.
router.post('/impersonate/:staffId', requireRole('admin'), async (req, res) => {
  try {
    const { staffId } = req.params
    const { data: target, error } = await supabaseAdmin
      .from('staff')
      .select('id, display_name, first_name, last_name, role, is_active')
      .eq('id', staffId)
      .single()
    if (error && error.code !== 'PGRST116') {
      // PGRST116 = no rows found (treated as a real 404 below); anything else is an infra error.
      console.error('[Admin] impersonate lookup error:', error.message)
      return res.status(500).json({ error: 'Failed to start view-as' })
    }
    if (!target || target.is_active === false) {
      return res.status(404).json({ error: 'Staff member not found or inactive' })
    }
    const { error: logError } = await supabaseAdmin.from('impersonation_log').insert({
      actor_staff_id: req.realStaff?.id || req.staff.id,
      target_staff_id: target.id,
    })
    if (logError) {
      console.error('[Admin] impersonate audit-log error:', logError.message)
      return res.status(500).json({ error: 'Failed to start view-as' })
    }
    const name = target.display_name || [target.first_name, target.last_name].filter(Boolean).join(' ')
    res.json({ target: { id: target.id, name, role: target.role } })
  } catch (err) {
    console.error('[Admin] impersonate error:', err.message)
    res.status(500).json({ error: 'Failed to start view-as' })
  }
})

module.exports = router
