// Marketing → Social: compose, schedule and publish Facebook + Instagram
// posts; approve what comes in through assignment upload links. Owner-only,
// like the rest of the Marketing instance.
'use strict'
const { Router } = require('express')
const { ownerOnly } = require('../lib/ownerGate')
const { supabaseAdmin } = require('../services/supabase')
const { CLUBS } = require('../config/clubs')
const social = require('../services/marketingSocial')
const S = require('../lib/socialPost')

const router = Router()
router.use(ownerOnly)

const PORTAL_BASE = () => (process.env.PORTAL_URL || 'https://portal.wcstrength.com').replace(/\/$/, '')
const uploadUrl = token => `${PORTAL_BASE()}/social-upload.html?t=${encodeURIComponent(token)}`

const str = (v, max = 500) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const slugOrAll = v => (CLUBS.some(c => c.slug === v) ? v : 'all')
const nowIso = () => new Date().toISOString()

function fail(res, e, where) {
  const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500
  if (status >= 500) console.error(`[social] ${where}:`, e.message)
  res.status(status).json({ error: e.message })
}
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status })

// Fields a post may carry, cleaned. Media URLs are rebuilt from their paths,
// never trusted from the browser.
function postFields(b) {
  const platforms = Array.isArray(b.platforms) ? b.platforms.filter(p => S.PLATFORMS.includes(p)) : undefined
  const out = {
    title: b.title !== undefined ? str(b.title, 120) : undefined,
    location_slug: b.location_slug !== undefined ? slugOrAll(b.location_slug) : undefined,
    page_id: b.page_id !== undefined ? str(String(b.page_id || ''), 40) : undefined,
    page_name: b.page_name !== undefined ? str(b.page_name, 200) : undefined,
    ig_user_id: b.ig_user_id !== undefined ? str(String(b.ig_user_id || ''), 40) : undefined,
    ig_username: b.ig_username !== undefined ? str(b.ig_username, 100) : undefined,
    platforms,
    post_type: b.post_type !== undefined ? (S.POST_TYPES.includes(b.post_type) ? b.post_type : 'feed') : undefined,
    caption: b.caption !== undefined ? (typeof b.caption === 'string' ? b.caption.slice(0, 63000) : null) : undefined,
    first_comment: b.first_comment !== undefined ? str(b.first_comment, 2200) : undefined,
    link: b.link !== undefined ? str(b.link, 1000) : undefined,
    media: b.media !== undefined ? S.cleanMedia(b.media).map(m => ({ ...m, url: social.publicUrl(m.path) })) : undefined,
    options: b.options !== undefined ? S.cleanMedia(b.options, undefined, S.OPTIONS_MAX).map(m => ({ ...m, url: social.publicUrl(m.path) })) : undefined,
    assignment_id: b.assignment_id !== undefined ? (b.assignment_id || null) : undefined,
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined))
}

function whenOrThrow(v) {
  const d = new Date(v)
  if (!v || Number.isNaN(d.getTime())) throw bad('Pick a date and time to post')
  if (d.getTime() < Date.now() - 2 * 60 * 1000) throw bad('That time has already passed')
  if (d.getTime() > Date.now() + 75 * 86400000) throw bad('Schedule at most 75 days ahead')
  return d.toISOString()
}

async function getPost(id) {
  const { data, error } = await supabaseAdmin.from('mkt_social_posts').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw bad('Post not found', 404)
  return data
}

function assertReady(post) {
  const problems = S.postProblems(post)
  if (problems.length) { const e = bad(problems.join(' ')); e.problems = problems; throw e }
}

// ---------- Accounts ----------

router.get('/accounts', async (req, res) => {
  try {
    if (!social.ready()) return res.json({ connected: false, pages: [], warnings: ['Meta is not connected (META_ACCESS_TOKEN is not set).'] })
    const a = await social.accounts({ fresh: req.query.fresh === '1' })
    res.json({ connected: true, ...a, clubs: CLUBS.map(c => ({ slug: c.slug, name: c.name })) })
  } catch (e) { fail(res, e, 'accounts') }
})

// ---------- Analytics ----------

router.get('/analytics', async (req, res) => {
  try {
    if (!social.ready()) return res.json({ connected: false, accounts: [], posts: [], warnings: ['Meta is not connected (META_ACCESS_TOKEN is not set).'] })
    const today = new Date().toISOString().slice(0, 10)
    const end = DATE_RE.test(req.query.end || '') && req.query.end <= today ? req.query.end : today
    const start = DATE_RE.test(req.query.start || '') ? req.query.start : new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10)
    if (start > end) throw bad('start must be before end')
    // Instagram keeps account insights for about two years.
    if (new Date(start) < new Date(Date.now() - 730 * 86400000)) throw bad('Instagram and Facebook only keep about two years of results')
    const clubs = String(req.query.clubs || '').split(',').filter(c => CLUBS.some(x => x.slug === c))
    res.json({ connected: true, ...(await social.analytics({ start, end, clubs })) })
  } catch (e) { fail(res, e, 'analytics') }
})

// ---------- Posts ----------

router.get('/posts', async (req, res) => {
  try {
    let q = supabaseAdmin.from('mkt_social_posts').select('*').order('scheduled_at', { ascending: true, nullsFirst: false }).limit(1000)
    if (DATE_RE.test(req.query.start || '')) q = q.or(`scheduled_at.gte.${req.query.start}T00:00:00Z,published_at.gte.${req.query.start}T00:00:00Z,scheduled_at.is.null`)
    if (DATE_RE.test(req.query.end || '')) q = q.or(`scheduled_at.lte.${req.query.end}T23:59:59Z,scheduled_at.is.null`)
    if (req.query.status) q = q.in('status', String(req.query.status).split(',').filter(s => S.STATUSES.includes(s)))
    if (req.query.club && req.query.club !== 'all') q = q.eq('location_slug', req.query.club)
    const { data, error } = await q
    if (error) throw error
    const { count } = await supabaseAdmin.from('mkt_social_posts').select('id', { count: 'exact', head: true }).eq('status', 'in_review')
    res.json({ posts: data || [], in_review: count || 0 })
  } catch (e) { fail(res, e, 'list posts') }
})

router.post('/media/sign', async (req, res) => {
  try {
    const month = nowIso().slice(0, 7)
    res.json({ uploads: await social.signUploads(req.body?.files, `posts/${month}`) })
  } catch (e) { fail(res, e, 'sign media') }
})

// Create. action: 'draft' | 'schedule' | 'now'.
router.post('/posts', async (req, res) => {
  try {
    const b = req.body || {}
    const row = { platforms: ['facebook', 'instagram'], post_type: 'feed', media: [], ...postFields(b), created_by: req.staff.id }
    const action = b.action || 'draft'
    if (action === 'schedule' || action === 'now') {
      assertReady(row)
      row.status = 'scheduled'
      row.scheduled_at = action === 'now' ? nowIso() : whenOrThrow(b.scheduled_at)
      row.approved_by = req.staff.id
      row.approved_at = nowIso()
    } else {
      row.status = 'draft'
      if (b.scheduled_at) row.scheduled_at = new Date(b.scheduled_at).toISOString()
    }
    const { data, error } = await supabaseAdmin.from('mkt_social_posts').insert(row).select('*').single()
    if (error) throw error
    if (action === 'now') setImmediate(() => social.tick())
    res.json({ post: data })
  } catch (e) { fail(res, e, 'create post') }
})

router.patch('/posts/:id', async (req, res) => {
  try {
    const post = await getPost(req.params.id)
    if (!S.EDITABLE.has(post.status)) throw bad('This post has already gone out and cannot be changed', 409)
    const patch = { ...postFields(req.body || {}), updated_at: nowIso() }
    if (req.body?.scheduled_at !== undefined) patch.scheduled_at = req.body.scheduled_at ? new Date(req.body.scheduled_at).toISOString() : null
    const next = { ...post, ...patch }
    // A scheduled post that is edited stays scheduled only while it is still valid.
    if (post.status === 'scheduled') {
      assertReady(next)
      if (patch.scheduled_at) patch.scheduled_at = whenOrThrow(patch.scheduled_at)
    }
    const { data, error } = await supabaseAdmin.from('mkt_social_posts').update(patch).eq('id', post.id).in('status', [...S.EDITABLE]).select('*').single()
    if (error) throw error
    if (patch.title) await supabaseAdmin.from('mkt_social_assignments').update({ title: patch.title, updated_at: nowIso() }).eq('post_id', post.id)
    if (error) throw error
    res.json({ post: data })
  } catch (e) { fail(res, e, 'update post') }
})

// Schedule (or post now) an existing draft, approved, failed or in-review post.
router.post('/posts/:id/schedule', async (req, res) => {
  try {
    const post = await getPost(req.params.id)
    if (!['draft', 'in_review', 'approved', 'scheduled', 'cancelled', 'failed'].includes(post.status)) throw bad('This post cannot be scheduled from here', 409)
    const next = { ...post, ...postFields(req.body || {}) }
    assertReady(next)
    const now = req.body?.now === true
    const patch = {
      ...postFields(req.body || {}),
      status: 'scheduled', scheduled_at: now ? nowIso() : whenOrThrow(req.body?.scheduled_at || post.scheduled_at),
      approved_by: req.staff.id, approved_at: nowIso(), error: null, updated_at: nowIso(),
    }
    const { data, error } = await supabaseAdmin.from('mkt_social_posts').update(patch).eq('id', post.id).eq('status', post.status).select('*').single()
    if (error) throw error
    if (post.assignment_id) await supabaseAdmin.from('mkt_social_assignments').update({ status: 'submitted', updated_at: nowIso() }).eq('id', post.assignment_id).eq('status', 'open')
    if (now) setImmediate(() => social.tick())
    res.json({ post: data })
  } catch (e) { fail(res, e, 'schedule post') }
})

// Back to draft (unschedule).
router.post('/posts/:id/unschedule', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('mkt_social_posts').update({ status: 'draft', updated_at: nowIso() })
      .eq('id', req.params.id).in('status', ['scheduled', 'approved']).select('*')
    if (error) throw error
    if (!data?.length) throw bad('Only a scheduled post can be moved back to drafts', 409)
    res.json({ post: data[0] })
  } catch (e) { fail(res, e, 'unschedule') }
})

// Decline a submission: the assignment reopens and its upload link shows the note.
router.post('/posts/:id/decline', async (req, res) => {
  try {
    const post = await getPost(req.params.id)
    if (post.status !== 'in_review') throw bad('Only posts waiting for review can be declined', 409)
    const note = str(req.body?.note, 1000)
    const link = post.assignment_id
      ? (await supabaseAdmin.from('mkt_social_assignments').select('id, post_id').eq('id', post.assignment_id).maybeSingle()).data
      : null
    let patch
    if (link && link.post_id === post.id) {
      // A post with its own upload link stays: only what came in through the
      // link is taken off, and the post goes back to drafts.
      const mine = m => String(m.path || '').startsWith(`uploads/${link.id}/`)
      patch = { status: 'draft', review_note: note, media: (post.media || []).filter(m => !mine(m)), options: (post.options || []).filter(m => !mine(m)), submitted_by: null, submitter_note: null }
    } else {
      patch = { status: 'cancelled', review_note: note }
    }
    const { data, error } = await supabaseAdmin.from('mkt_social_posts').update({ ...patch, updated_at: nowIso() }).eq('id', post.id).select('*').single()
    if (error) throw error
    if (link) await supabaseAdmin.from('mkt_social_assignments').update({ status: 'open', last_note: note, updated_at: nowIso() }).eq('id', link.id)
    res.json({ post: data })
  } catch (e) { fail(res, e, 'decline') }
})

// Retry a failed or partly-posted post: only the platforms that did not get it.
router.post('/posts/:id/retry', async (req, res) => {
  try {
    const post = await social.claim(req.params.id, ['failed', 'partial'])
    if (!post) throw bad('Only failed posts can be retried', 409)
    const done = await social.publishPost(post)
    res.json({ post: done })
  } catch (e) { fail(res, e, 'retry') }
})

router.post('/posts/:id/stats', async (req, res) => {
  try {
    const post = await getPost(req.params.id)
    if (!['posted', 'partial'].includes(post.status)) throw bad('Stats come in once a post is out', 409)
    res.json({ post: await social.refreshStats(post) })
  } catch (e) { fail(res, e, 'stats') }
})

router.post('/posts/:id/duplicate', async (req, res) => {
  try {
    const p = await getPost(req.params.id)
    const copy = {
      location_slug: p.location_slug, page_id: p.page_id, page_name: p.page_name, ig_user_id: p.ig_user_id, ig_username: p.ig_username,
      title: p.title ? `${p.title} (copy)`.slice(0, 120) : null,
      platforms: p.platforms, post_type: p.post_type, caption: p.caption, first_comment: p.first_comment, link: p.link,
      media: p.media, status: 'draft', created_by: req.staff.id,
    }
    const { data, error } = await supabaseAdmin.from('mkt_social_posts').insert(copy).select('*').single()
    if (error) throw error
    res.json({ post: data })
  } catch (e) { fail(res, e, 'duplicate') }
})

router.delete('/posts/:id', async (req, res) => {
  try {
    const post = await getPost(req.params.id)
    if (['publishing', 'posted', 'partial'].includes(post.status)) throw bad('A post that has gone out stays in the history. Delete it on Facebook or Instagram.', 409)
    const { error } = await supabaseAdmin.from('mkt_social_posts').delete().eq('id', post.id)
    if (error) throw error
    // Files only this post used go too.
    const paths = (post.media || []).map(m => m.path)
    if (paths.length) {
      const { data: others } = await supabaseAdmin.from('mkt_social_posts').select('media')
      const used = new Set((others || []).flatMap(o => (o.media || []).map(m => m.path)))
      await social.removeMedia(paths.filter(p => !used.has(p)))
    }
    res.json({ ok: true })
  } catch (e) { fail(res, e, 'delete post') }
})

// ---------- Assignments ----------

function assignmentFields(b) {
  const out = {
    title: b.title !== undefined ? str(b.title, 200) : undefined,
    brief: b.brief !== undefined ? str(b.brief, 4000) : undefined,
    location_slug: b.location_slug !== undefined ? slugOrAll(b.location_slug) : undefined,
    assignee_name: b.assignee_name !== undefined ? str(b.assignee_name, 120) : undefined,
    assignee_contact: b.assignee_contact !== undefined ? str(b.assignee_contact, 200) : undefined,
    post_type: b.post_type !== undefined ? (['feed', 'reel', 'story', 'carousel'].includes(b.post_type) ? b.post_type : 'feed') : undefined,
    platforms: Array.isArray(b.platforms) ? b.platforms.filter(p => S.PLATFORMS.includes(p)) : undefined,
    due_date: b.due_date !== undefined ? (DATE_RE.test(b.due_date || '') ? b.due_date : null) : undefined,
    post_on: b.post_on !== undefined ? (DATE_RE.test(b.post_on || '') ? b.post_on : null) : undefined,
    status: b.status !== undefined ? (['open', 'submitted', 'done', 'cancelled'].includes(b.status) ? b.status : undefined) : undefined,
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined))
}
const withLink = a => ({ ...a, upload_url: uploadUrl(a.upload_token) })

router.get('/assignments', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('mkt_social_assignments').select('*').order('due_date', { ascending: true, nullsFirst: false }).limit(500)
    if (error) throw error
    const ids = (data || []).map(a => a.id)
    const { data: posts } = ids.length
      ? await supabaseAdmin.from('mkt_social_posts').select('id, assignment_id, status, media, scheduled_at, created_at').in('assignment_id', ids)
      : { data: [] }
    const byA = {}
    for (const p of posts || []) (byA[p.assignment_id] ||= []).push(p)
    res.json({ assignments: (data || []).map(a => ({ ...withLink(a), submissions: byA[a.id] || [] })) })
  } catch (e) { fail(res, e, 'list assignments') }
})

router.post('/assignments', async (req, res) => {
  try {
    const row = assignmentFields(req.body || {})
    if (!row.title) throw bad('Give the assignment a title')
    const { data, error } = await supabaseAdmin.from('mkt_social_assignments').insert({ ...row, created_by: req.staff.id }).select('*').single()
    if (error) throw error
    res.json({ assignment: withLink(data) })
  } catch (e) { fail(res, e, 'create assignment') }
})

router.patch('/assignments/:id', async (req, res) => {
  try {
    const patch = { ...assignmentFields(req.body || {}), updated_at: nowIso() }
    if (patch.title === null) throw bad('Give the assignment a title')
    const { data, error } = await supabaseAdmin.from('mkt_social_assignments').update(patch).eq('id', req.params.id).select('*').single()
    if (error) throw error
    res.json({ assignment: withLink(data) })
  } catch (e) { fail(res, e, 'update assignment') }
})

// A new link: the old one stops working.
router.post('/assignments/:id/new-link', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('mkt_social_assignments')
      .update({ upload_token: require('crypto').randomUUID(), updated_at: nowIso() }).eq('id', req.params.id).select('*').single()
    if (error) throw error
    res.json({ assignment: withLink(data) })
  } catch (e) { fail(res, e, 'new link') }
})

// An upload link for one post. Whatever comes in through it is added to this
// post and sent to Review. One link per post: asking again returns the same.
router.post('/posts/:id/upload-link', async (req, res) => {
  try {
    const post = await getPost(req.params.id)
    if (!S.EDITABLE.has(post.status) || post.status === 'cancelled') throw bad('This post has already gone out', 409)
    const { data: existing } = await supabaseAdmin.from('mkt_social_assignments').select('*')
      .eq('post_id', post.id).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(1)
    const extra = assignmentFields(req.body || {})
    let a = existing?.[0]
    if (a) {
      if (Object.keys(extra).length) {
        const { data, error } = await supabaseAdmin.from('mkt_social_assignments').update({ ...extra, status: 'open', updated_at: nowIso() }).eq('id', a.id).select('*').single()
        if (error) throw error
        a = data
      }
    } else {
      const row = {
        title: post.title || str(String(post.caption || '').split('\n')[0], 60) || 'Social post',
        location_slug: post.location_slug || 'all', platforms: post.platforms,
        post_type: ['feed', 'reel', 'story', 'carousel'].includes(post.post_type) ? post.post_type : 'feed',
        post_on: post.scheduled_at ? new Date(post.scheduled_at).toISOString().slice(0, 10) : null,
        ...extra, post_id: post.id, created_by: req.staff.id,
      }
      const { data, error } = await supabaseAdmin.from('mkt_social_assignments').insert(row).select('*').single()
      if (error) throw error
      a = data
      await supabaseAdmin.from('mkt_social_posts').update({ assignment_id: a.id, updated_at: nowIso() }).eq('id', post.id)
    }
    res.json({ assignment: withLink(a) })
  } catch (e) { fail(res, e, 'post upload link') }
})

router.delete('/assignments/:id', async (req, res) => {
  try {
    const { error } = await supabaseAdmin.from('mkt_social_assignments').delete().eq('id', req.params.id)
    if (error) throw error
    res.json({ ok: true })
  } catch (e) { fail(res, e, 'delete assignment') }
})

module.exports = router
