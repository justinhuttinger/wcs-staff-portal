// Marketing → Ideas. Owner only, like the rest of the Marketing instance.
'use strict'
const { Router } = require('express')
const { ownerOnly } = require('../lib/ownerGate')
const { supabaseAdmin } = require('../services/supabase')
const { CLUBS } = require('../config/clubs')
const ideas = require('../services/marketingIdeas')
const I = require('../lib/marketingIdeas')

const router = Router()
router.use(ownerOnly)

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status })
const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const nowIso = () => new Date().toISOString()
function fail(res, e, where) {
  const status = e.status && e.status < 600 ? e.status : 500
  if (status >= 500) console.error(`[ideas] ${where}:`, e.message)
  res.status(status).json({ error: status >= 500 && !e.status ? 'Something went wrong' : e.message })
}

router.get('/meta', async (req, res) => {
  try {
    const t = await ideas.latestTrends()
    res.json({
      ai: ideas.aiReady(), formats: I.FORMATS, goals: I.GOALS, statuses: I.STATUSES,
      clubs: CLUBS.map(c => ({ slug: c.slug, name: c.name })),
      trends: t.latest ? { id: t.latest.id, created_at: t.latest.created_at, count: t.latest.report?.trends?.length || 0 } : null,
      trends_running: !!t.running,
    })
  } catch (e) { fail(res, e, 'meta') }
})

// ---------- Trends ----------

router.get('/trends', async (req, res) => {
  try { res.json(await ideas.latestTrends()) } catch (e) { fail(res, e, 'trends') }
})

router.get('/trends/history', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('mkt_trend_reports').select('id, status, focus, created_at, finished_at, searches, error').order('created_at', { ascending: false }).limit(20)
  if (error) return fail(res, error, 'trend history')
  res.json({ reports: (data || []).map(ideas.settle) })
})

router.get('/trends/:id', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('mkt_trend_reports').select('*').eq('id', req.params.id).maybeSingle()
  if (error) return fail(res, error, 'trend get')
  if (!data) return res.status(404).json({ error: 'Not found' })
  res.json({ report: ideas.settle(data) })
})

router.post('/trends', async (req, res) => {
  try {
    const { running } = await ideas.latestTrends()
    if (running) return res.json({ report: running })
    res.json({ report: await ideas.startTrends({ focus: str(req.body?.focus, 500), staffId: req.staff?.id }) })
  } catch (e) { fail(res, e, 'trends start') }
})

// ---------- Runs ----------

router.post('/runs', async (req, res) => {
  try { res.json({ run: await ideas.startRun({ brief: req.body || {}, staffId: req.staff?.id }) }) } catch (e) { fail(res, e, 'run start') }
})

router.get('/runs', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('mkt_idea_runs').select('*').order('created_at', { ascending: false }).limit(30)
  if (error) return fail(res, error, 'runs')
  res.json({ runs: (data || []).map(ideas.settle) })
})

router.get('/runs/:id', async (req, res) => {
  try {
    const { data: run, error } = await supabaseAdmin.from('mkt_idea_runs').select('*').eq('id', req.params.id).maybeSingle()
    if (error) throw error
    if (!run) throw bad('Not found', 404)
    const { data: list } = await supabaseAdmin.from('mkt_ideas').select('*').eq('run_id', run.id).order('created_at')
    res.json({ run: ideas.settle(run), ideas: list || [] })
  } catch (e) { fail(res, e, 'run get') }
})

// ---------- The idea library ----------

router.get('/', async (req, res) => {
  try {
    let q = supabaseAdmin.from('mkt_ideas').select('*').order('created_at', { ascending: false }).limit(300)
    if (I.STATUSES.includes(req.query.status)) q = q.eq('status', req.query.status)
    else if (req.query.status !== 'all') q = q.neq('status', 'passed')
    if (I.IDEA_FORMATS.includes(req.query.format)) q = q.eq('format', req.query.format)
    const term = str(req.query.q, 100)
    if (term) q = q.ilike('title', `%${term.replace(/[%_,()]/g, ' ')}%`)
    const { data, error } = await q
    if (error) throw error
    res.json({ ideas: data || [] })
  } catch (e) { fail(res, e, 'list') }
})

router.patch('/:id', async (req, res) => {
  try {
    const b = req.body || {}
    const patch = { updated_at: nowIso() }
    if (I.STATUSES.includes(b.status)) patch.status = b.status
    if ([-1, 0, 1].includes(b.rating)) patch.rating = b.rating
    if (b.notes !== undefined) patch.notes = str(b.notes, 4000)
    if (b.data && typeof b.data === 'object') { patch.data = I.cleanIdea(b.data); patch.title = patch.data.title; patch.format = patch.data.format }
    const { data, error } = await supabaseAdmin.from('mkt_ideas').update(patch).eq('id', req.params.id).select('*').single()
    if (error) throw error
    res.json({ idea: data })
  } catch (e) { fail(res, e, 'update') }
})

router.delete('/:id', async (req, res) => {
  const { error } = await supabaseAdmin.from('mkt_ideas').delete().eq('id', req.params.id)
  if (error) return fail(res, error, 'delete')
  res.json({ ok: true })
})

// ---------- Make it: turn an idea into real work elsewhere in Marketing ----------

router.post('/:id/make', async (req, res) => {
  try {
    const { data: idea, error } = await supabaseAdmin.from('mkt_ideas').select('*').eq('id', req.params.id).maybeSingle()
    if (error) throw error
    if (!idea) throw bad('Not found', 404)
    const d = idea.data || {}
    const b = req.body || {}
    const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : null
    const text = I.ideaText(d)
    let made
    if (b.kind === 'need') {
      const { data: row, error: e } = await supabaseAdmin.from('marketing_needs').insert({
        title: d.title, kind: I.needKindFor(d.format), description: text, status: 'open', priority: 'normal',
        locations: idea.location_slugs || [], due_date: date, requested_by: req.staff?.id || null,
        requested_by_name: req.staff?.display_name || req.staff?.first_name || null,
      }).select('id').single()
      if (e) throw e
      made = { kind: 'need', id: row.id }
    } else if (b.kind === 'calendar') {
      if (!date) throw bad('Pick a date')
      const { data: row, error: e } = await supabaseAdmin.from('mkt_calendar_events').insert({
        title: d.title, description: text, kind: I.calendarKindFor(d.format), status: 'planned', all_day: true,
        starts_at: `${date}T12:00:00Z`, location_slugs: idea.location_slugs || [], tags: ['idea'],
        checklist: (d.shot_list || []).slice(0, 20).map(s => ({ text: s.slice(0, 200), done: false })), created_by: req.staff?.id || null,
      }).select('id').single()
      if (e) throw e
      made = { kind: 'calendar', id: row.id }
    } else if (b.kind === 'social') {
      const c = d.copy || {}
      const tags = (c.hashtags || []).map(t => (t.startsWith('#') ? t : `#${t}`)).join(' ')
      const caption = [c.caption || c.primary_text || d.hook, tags].filter(Boolean).join('\n\n').slice(0, 2200)
      const slug = (idea.location_slugs || []).length === 1 ? idea.location_slugs[0] : 'all'
      const { data: row, error: e } = await supabaseAdmin.from('mkt_social_posts').insert({
        title: d.title.slice(0, 120), status: 'draft', post_type: I.socialTypeFor(d.format), platforms: ['facebook', 'instagram'],
        caption, location_slug: slug, media: [], scheduled_at: date ? `${date}T17:00:00Z` : null, created_by: req.staff?.id || null,
      }).select('id').single()
      if (e) throw e
      made = { kind: 'social', id: row.id }
    } else {
      throw bad('Pick what to make')
    }
    const status = idea.status === 'new' || idea.status === 'liked' ? 'in_production' : idea.status
    const { data: updated } = await supabaseAdmin.from('mkt_ideas')
      .update({ made: [...(idea.made || []), { ...made, at: nowIso() }], status, updated_at: nowIso() }).eq('id', idea.id).select('*').single()
    res.json({ idea: updated, made })
  } catch (e) { fail(res, e, 'make') }
})

module.exports = router
