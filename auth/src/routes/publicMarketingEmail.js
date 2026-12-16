// Unsubscribe page for portal marketing emails (Marketing instance → Email).
// No login: the token in the link is the recipient's own.
//
// GET only shows a button. Mail scanners open every link in a message, so
// unsubscribing on GET would quietly remove people who never asked to go.
// The POST does it: marks the recipient and sets Email DND on their GHL contact.
'use strict'
const { Router } = require('express')
const { unsubscribe } = require('../services/marketingEmail')
const { escapeHtml } = require('../lib/marketingLeads')

const router = Router()
const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title><meta name="robots" content="noindex">
<style>body{font:16px/1.5 -apple-system,Segoe UI,Arial,sans-serif;background:#f5f5f4;color:#111;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{background:#fff;border:1px solid #e5e5e5;border-radius:14px;padding:32px;max-width:420px;margin:16px;text-align:center}
h1{font-size:20px;margin:0 0 8px}p{color:#555;margin:0 0 20px}button{background:#e10600;color:#fff;border:0;border-radius:8px;padding:12px 20px;font-size:15px;font-weight:600;cursor:pointer}</style>
</head><body><main><h1>${escapeHtml(title)}</h1>${body}</main></body></html>`
}

router.get('/unsubscribe/:token', (req, res) => {
  if (!TOKEN_RE.test(req.params.token)) return res.status(404).send(page('Link not recognised', '<p>This unsubscribe link is not valid.</p>'))
  res.set('Cache-Control', 'no-store').send(page('Unsubscribe from West Coast Strength emails?',
    `<p>You'll stop getting marketing emails from us. Messages about your membership still come through.</p>
<form method="post"><button type="submit">Unsubscribe</button></form>`))
})

router.post('/unsubscribe/:token', async (req, res) => {
  if (!TOKEN_RE.test(req.params.token)) return res.status(404).send(page('Link not recognised', '<p>This unsubscribe link is not valid.</p>'))
  try {
    const r = await unsubscribe(req.params.token)
    if (!r.ok) return res.status(404).send(page('Link not recognised', '<p>This unsubscribe link is not valid, or it came from a test email.</p>'))
    res.set('Cache-Control', 'no-store').send(page("You're unsubscribed", `<p>${escapeHtml(r.email)} won't get marketing emails from us any more.</p>`))
  } catch (e) {
    console.error('[marketing-email] unsubscribe failed:', e.message)
    res.status(500).send(page('Something went wrong', '<p>Please try again in a minute, or reply to the email and we will take care of it.</p>'))
  }
})

module.exports = router
