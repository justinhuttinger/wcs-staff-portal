/**
 * /public/login-style — UNAUTHENTICATED: which sign-in page to show.
 *
 * The sign-in page renders before anyone is signed in, so it can't read the
 * authenticated /config/app-settings. Exposes one value only: app_config
 * `login_style`, set from Admin -> Appearance. 'classic' brings back the old
 * sign-in page; anything else (unset, 'new', or a failed read) is the new one.
 *
 * GET /public/login-style -> { style: 'new' | 'classic' }
 */
const { Router } = require('express')
const { supabaseAdmin } = require('../services/supabase')

const router = Router()
const TTL_MS = 30 * 1000
let cached = null // { at, style }

router.get('/', async (req, res) => {
  if (cached && Date.now() - cached.at < TTL_MS) return res.json({ style: cached.style })
  try {
    const { data, error } = await supabaseAdmin
      .from('app_config').select('value').eq('key', 'login_style').maybeSingle()
    if (error) throw error
    const style = data?.value === 'classic' ? 'classic' : 'new'
    cached = { at: Date.now(), style }
    res.json({ style })
  } catch {
    res.json({ style: 'new' })
  }
})

module.exports = router
