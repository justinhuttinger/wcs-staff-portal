// POST /webhooks/lead-touch/website
//
// The wcs-custom theme relays every forwarded westcoaststrength.com Gravity
// Forms entry here, server to server, with its UTMs / gclid / fbclid. Each one
// becomes a 'website_form' row in lead_touches (migration 273); ghl-sync then
// mirrors it to the GHL Lead Touch object on the contact.
//
// Auth: x-lead-touch-secret must equal LEAD_TOUCH_WEBHOOK_SECRET. Fails closed
// when the env var is unset. Re-sends are harmless (keyed on the entry id).

const { Router } = require('express')
const { supabaseAdmin } = require('../services/supabase')
const { websiteEntryToTouch } = require('../lib/leadTouchWebsite')

const router = Router()

function verifySecret(req, res, next) {
  const secret = process.env.LEAD_TOUCH_WEBHOOK_SECRET
  if (!secret) {
    console.error('[lead-touch] LEAD_TOUCH_WEBHOOK_SECRET not configured')
    return res.status(503).json({ error: 'webhook not configured' })
  }
  if (req.headers['x-lead-touch-secret'] !== secret) {
    return res.status(401).json({ error: 'invalid secret' })
  }
  next()
}

router.post('/lead-touch/website', verifySecret, async (req, res) => {
  const { touch, error } = websiteEntryToTouch(req.body)
  if (error) return res.status(400).json({ error })

  try {
    const { data: club, error: clubErr } = await supabaseAdmin
      .from('clubs').select('slug').eq('slug', touch.location_slug).maybeSingle()
    if (clubErr) throw clubErr
    if (!club) return res.status(400).json({ error: 'unknown location' })

    const { error: upErr } = await supabaseAdmin
      .from('lead_touches')
      .upsert(touch, { onConflict: 'source_record_id', ignoreDuplicates: true })
    if (upErr) throw upErr

    res.json({ success: true, id: touch.source_record_id })
  } catch (err) {
    console.error('[lead-touch] website save failed:', err.message)
    res.status(500).json({ error: 'failed to save' })
  }
})

module.exports = router
