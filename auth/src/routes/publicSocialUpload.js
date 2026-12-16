// The upload link behind a Social assignment (portal page: /social-upload.html).
// No login: the token names one assignment, and it can only add files and a
// caption idea to that assignment. Nothing is posted until someone approves
// it in Marketing → Social.
'use strict'
const { Router } = require('express')
const rateLimit = require('express-rate-limit')
const { supabaseAdmin } = require('../services/supabase')
const { CLUBS } = require('../config/clubs')
const social = require('../services/marketingSocial')
const S = require('../lib/socialPost')

const router = Router()
router.use(rateLimit({ windowMs: 10 * 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }))

const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

async function assignmentFor(token) {
  if (!TOKEN_RE.test(String(token || ''))) return null
  const { data, error } = await supabaseAdmin.from('mkt_social_assignments').select('*').eq('upload_token', token).maybeSingle()
  if (error) throw error
  return data && data.status !== 'cancelled' ? data : null
}

function fail(res, e) {
  const status = e.status && e.status < 500 ? e.status : 500
  if (status >= 500) console.error('[social-upload]', e.message)
  res.status(status).json({ error: status >= 500 ? 'Something went wrong, please try again' : e.message })
}

router.get('/:token', async (req, res) => {
  try {
    const a = await assignmentFor(req.params.token)
    if (!a) return res.status(404).json({ error: 'This link is no longer active. Ask for a new one.' })
    const { data: posts } = await supabaseAdmin.from('mkt_social_posts')
      .select('status, review_note, created_at, media').eq('assignment_id', a.id).order('created_at', { ascending: false })
    const declined = (posts || []).find(p => p.status === 'cancelled' && p.review_note)
    res.set('Cache-Control', 'no-store').json({
      title: a.title, brief: a.brief, post_type: a.post_type, platforms: a.platforms,
      due_date: a.due_date, post_on: a.post_on, status: a.status,
      club: CLUBS.find(c => c.slug === a.location_slug)?.name || null,
      assignee_name: a.assignee_name,
      sent: (posts || []).filter(p => p.status !== 'cancelled').length,
      last_note: a.status === 'open' ? (a.last_note || declined?.review_note || null) : null,
    })
  } catch (e) { fail(res, e) }
})

router.post('/:token/sign', async (req, res) => {
  try {
    const a = await assignmentFor(req.params.token)
    if (!a) return res.status(404).json({ error: 'This link is no longer active. Ask for a new one.' })
    res.json({ uploads: await social.signUploads(req.body?.files, `uploads/${a.id}`) })
  } catch (e) { fail(res, e) }
})

router.post('/:token/submit', async (req, res) => {
  try {
    const a = await assignmentFor(req.params.token)
    if (!a) return res.status(404).json({ error: 'This link is no longer active. Ask for a new one.' })
    const b = req.body || {}
    const media = S.cleanMedia(b.media, `uploads/${a.id}/`).map(m => ({ ...m, url: social.publicUrl(m.path) }))
    if (!media.length) return res.status(400).json({ error: 'Add at least one photo or video' })
    const doneAssignment = () => supabaseAdmin.from('mkt_social_assignments')
      .update({ status: 'submitted', last_note: null, updated_at: new Date().toISOString() }).eq('id', a.id).eq('status', 'open')
    const meta = {
      submitted_by: str(b.name, 120) || a.assignee_name,
    }
    // A link made for one post adds to that post, while it can still change.
    if (a.post_id) {
      const { data: post } = await supabaseAdmin.from('mkt_social_posts').select('*').eq('id', a.post_id).maybeSingle()
      if (post && S.EDITABLE.has(post.status) && post.status !== 'cancelled') {
        const split = S.splitUploads(post.post_type, post.media || [], post.options || [], media)
        const patch = {
          ...split, status: 'in_review',
          post_type: post.post_type === 'text' ? 'feed' : post.post_type,
          caption: post.caption || str(b.caption, 2200),
          submitted_by: meta.submitted_by || post.submitted_by,
          submitter_note: [post.submitter_note, str(b.note, 1000)].filter(Boolean).join('\n').slice(0, 2000) || null,
          review_note: null,
          updated_at: new Date().toISOString(),
        }
        const { error } = await supabaseAdmin.from('mkt_social_posts').update(patch).eq('id', post.id).in('status', [...S.EDITABLE])
        if (error) throw error
        await doneAssignment()
        return res.json({ ok: true })
      }
    }
    const row = {
      title: a.title,
      assignment_id: a.id, location_slug: a.location_slug, platforms: a.platforms, post_type: a.post_type,
      caption: str(b.caption, 2200), ...S.splitUploads(a.post_type, [], [], media), status: 'in_review',
      submitted_by: meta.submitted_by, submitter_note: str(b.note, 1000),
      scheduled_at: a.post_on ? `${a.post_on}T17:00:00Z` : null,
    }
    const { error } = await supabaseAdmin.from('mkt_social_posts').insert(row)
    if (error) throw error
    await doneAssignment()
    res.json({ ok: true })
  } catch (e) { fail(res, e) }
})

module.exports = router
