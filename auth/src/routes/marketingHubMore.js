// Marketing instance, round two. Mounted in app.js at /marketing-hub next to
// routes/marketingHub.js, behind the same owner-only gate.
//
//   /settings          editable budget categories + seasonality
//   /targets           annual budget: total, per club, per category, grid
//   /leads             Meta / Website / Walk-in leads with funnel + web joins
//   /meta-ads/*        Meta Ads Manager read side (writes use /meta-ads-manager)
//   /email/*           portal email sends through GoHighLevel
'use strict'
const { Router } = require('express')
const { ownerOnly } = require('../lib/ownerGate')
const { supabaseAdmin } = require('../services/supabase')
const { CLUBS } = require('../config/clubs')
const { fetchAll } = require('../lib/supabaseFetchAll')
const { getSkipList } = require('../utils/membershipSkipList')
const { isWebSource } = require('../lib/webJoins')
const h = require('../lib/marketingHub')
const L = require('../lib/marketingLeads')
const { sumMetrics, pctChange } = require('../lib/metaMetrics')
const metaInsights = require('../services/metaInsights')
const email = require('../services/marketingEmail')
const { budgetPace } = require('../lib/budgetPace')

const router = Router()
router.use(ownerOnly)
router.use(require('../lib/freshClubs').freshClubs)

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const str = (v, max = 500) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })

function fail(res, e, where) {
  const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500
  if (status >= 500) console.error(`[MarketingHub] ${where}:`, e.message)
  res.status(status).json({ error: e.message })
}
function range(q) {
  const t = today()
  const start = DATE_RE.test(q.start || '') ? q.start : t.slice(0, 8) + '01'
  const end = DATE_RE.test(q.end || '') ? q.end : t
  if (start > end) throw Object.assign(new Error('start must be before end'), { status: 400 })
  return { start, end }
}
const memo = new Map()
async function remember(key, ms, fn) {
  const hit = memo.get(key)
  if (hit && Date.now() - hit.at < ms) return hit.value
  const value = await fn()
  memo.set(key, { at: Date.now(), value })
  if (memo.size > 200) memo.delete(memo.keys().next().value)
  return value
}

// ---------- Settings ----------

async function getSetting(key, fallback) {
  const { data } = await supabaseAdmin.from('mkt_settings').select('value').eq('key', key).maybeSingle()
  return data?.value ?? fallback
}
async function putSetting(key, value, staff) {
  const { error } = await supabaseAdmin.from('mkt_settings').upsert({ key, value, updated_by: staff?.id, updated_at: new Date().toISOString() })
  if (error) throw error
}
// The budget categories in use: the admin's list, always keeping the two the
// ad platforms post into.
async function categories() {
  const list = await getSetting('categories', null)
  const base = Array.isArray(list) && list.length ? list : h.CATEGORIES
  return [...new Set([h.META_CATEGORY, h.GOOGLE_CATEGORY, ...base])]
}

router.get('/settings', async (req, res) => {
  try {
    res.json({ categories: await categories(), defaultCategories: h.CATEGORIES, locked: [h.META_CATEGORY, h.GOOGLE_CATEGORY], seasonality: await getSetting('seasonality', null) })
  } catch (e) { fail(res, e, 'settings') }
})

router.put('/settings/categories', async (req, res) => {
  try {
    const list = (Array.isArray(req.body?.categories) ? req.body.categories : []).map(c => str(String(c ?? ''), 80)).filter(Boolean)
    const unique = [...new Set(list)].slice(0, 60)
    if (!unique.length) return res.status(400).json({ error: 'Keep at least one category' })
    await putSetting('categories', unique, req.staff)
    res.json({ categories: await categories() })
  } catch (e) { fail(res, e, 'settings categories') }
})

router.put('/settings/seasonality', async (req, res) => {
  try {
    const w = req.body?.weights
    const ok = Array.isArray(w) && w.length === 12 && w.every(x => Number.isFinite(Number(x)) && Number(x) >= 0) && w.some(x => Number(x) > 0)
    await putSetting('seasonality', ok ? w.map(Number) : null, req.staff)
    res.json({ seasonality: ok ? w.map(Number) : null })
  } catch (e) { fail(res, e, 'settings seasonality') }
})

// ---------- Annual budget targets ----------

function yearOf(q) {
  const y = Number(q)
  return Number.isInteger(y) && y >= 2020 && y <= 2100 ? y : Number(today().slice(0, 4))
}

async function targetsPayload(year) {
  const [cats, tq, lq] = await Promise.all([
    categories(),
    supabaseAdmin.from('mkt_budget_targets').select('*').eq('year', year),
    supabaseAdmin.from('mkt_budget_lines').select('month, category, location_slug, amount').gte('month', `${year}-01-01`).lte('month', `${year}-12-01`),
  ])
  if (tq.error) throw tq.error
  if (lq.error) throw lq.error
  const clubs = CLUBS.map(c => c.slug)
  // What the month-by-month plan adds up to, so Admin can compare it with the targets.
  const plan = { total: 0, byClub: {}, byCategory: {}, byCell: {}, byMonth: {} }
  for (const l of lq.data || []) {
    const a = Number(l.amount || 0)
    plan.total += a
    plan.byClub[l.location_slug] = (plan.byClub[l.location_slug] || 0) + a
    plan.byCategory[l.category] = (plan.byCategory[l.category] || 0) + a
    const k = `${l.category}|${l.location_slug}`
    plan.byCell[k] = (plan.byCell[k] || 0) + a
    const m = String(l.month).slice(0, 7)
    plan.byMonth[m] = (plan.byMonth[m] || 0) + a
  }
  plan.total = h.round2(plan.total)
  return {
    year, categories: cats,
    clubs: [{ slug: 'all', name: 'Corporate' }, ...CLUBS.map(c => ({ slug: c.slug, name: c.name }))],
    targets: tq.data || [],
    reconcile: L.reconcileTargets(tq.data || [], { categories: cats, clubs }),
    plan,
    seasonality: await getSetting('seasonality', null),
  }
}

router.get('/targets', async (req, res) => {
  try { res.json(await targetsPayload(yearOf(req.query.year))) } catch (e) { fail(res, e, 'targets') }
})

// Replace any of the four layers: items [{ dimension, key, amount }]. An empty
// or zero amount removes the target.
router.put('/targets', async (req, res) => {
  try {
    const year = yearOf(req.body?.year)
    const cats = new Set(await categories())
    const clubs = new Set(['all', ...CLUBS.map(c => c.slug)])
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 3000) : []
    const upserts = [], removes = []
    for (const it of items) {
      const dim = it.dimension
      const key = String(it.key || '')
      let valid = false
      if (dim === 'total') valid = key === 'all'
      else if (dim === 'club') valid = clubs.has(key)
      else if (dim === 'category') valid = cats.has(key)
      else if (dim === 'cell') { const [c, cl] = key.split('|'); valid = cats.has(c) && clubs.has(cl) }
      if (!valid) continue
      const amount = Number(it.amount)
      if (!Number.isFinite(amount) || amount <= 0) removes.push({ dim, key })
      else upserts.push({ year, dimension: dim, key, amount: h.round2(amount), updated_by: req.staff.id, updated_at: new Date().toISOString() })
    }
    if (upserts.length) {
      const { error } = await supabaseAdmin.from('mkt_budget_targets').upsert(upserts, { onConflict: 'year,dimension,key' })
      if (error) throw error
    }
    for (const r of removes) await supabaseAdmin.from('mkt_budget_targets').delete().eq('year', year).eq('dimension', r.dim).eq('key', r.key)
    res.json(await targetsPayload(year))
  } catch (e) { fail(res, e, 'targets save') }
})

// Turn the annual category x club grid into the monthly plan the Budget page
// tracks against. replace=true clears the year's plan first.
router.post('/targets/spread', async (req, res) => {
  try {
    const year = yearOf(req.body?.year)
    const { data, error } = await supabaseAdmin.from('mkt_budget_targets').select('key, amount').eq('year', year).eq('dimension', 'cell')
    if (error) throw error
    if (!data?.length) return res.status(400).json({ error: 'Fill in the category × club grid first' })
    const cell = Object.fromEntries(data.map(r => [r.key, Number(r.amount)]))
    const lines = L.spreadAnnual(cell, year, await getSetting('seasonality', null))
    if (req.body?.replace) {
      const { error: delErr } = await supabaseAdmin.from('mkt_budget_lines').delete().gte('month', `${year}-01-01`).lte('month', `${year}-12-01`)
      if (delErr) throw delErr
    }
    const rows = lines.map(l => ({ month: l.month + '-01', category: l.category, location_slug: l.location_slug, amount: l.amount, created_by: req.staff.id, updated_at: new Date().toISOString() }))
    for (let i = 0; i < rows.length; i += 500) {
      const { error: upErr } = await supabaseAdmin.from('mkt_budget_lines').upsert(rows.slice(i, i + 500), { onConflict: 'month,category,location_slug' })
      if (upErr) throw upErr
    }
    res.json({ lines: rows.length, ...(await targetsPayload(year)) })
  } catch (e) { fail(res, e, 'targets spread') }
})

// ---------- Leads + web joins ----------

async function leadRows(start, end) {
  return remember(`leads|${start}|${end}`, 10 * 60 * 1000, async () => {
    const out = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabaseAdmin.rpc('mkt_lead_rows', { p_start: start, p_end: end }).range(from, from + 999)
      if (error) throw error
      out.push(...(data || []))
      if (!data || data.length < 1000 || out.length > 100000) break
    }
    return out
  })
}

async function vipRows(start, end) {
  return remember(`vip|${start}|${end}`, 10 * 60 * 1000, async () => {
    const out = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabaseAdmin.rpc('mkt_vip_rows', { p_start: start, p_end: end }).range(from, from + 999)
      if (error) throw error
      out.push(...(data || []))
      if (!data || data.length < 1000 || out.length > 50000) break
    }
    return out
  })
}

// Web joins come from ABC; if that read fails the leads still load.
async function safeWebJoins(start, end, slugs, warnings) {
  try { return await webJoins(start, end, slugs) } catch (e) {
    console.error('[MarketingHub] web joins:', e.message)
    warnings.push('Web joins could not be loaded: ' + e.message)
    return { joins: 0, web: 0, inClub: 0, webShare: null, byClub: {}, daily: {}, unavailable: true }
  }
}

async function webJoins(start, end, slugs) {
  return remember(`webjoins|${start}|${end}|${slugs.join('+')}`, 10 * 60 * 1000, async () => {
    const clubs = CLUBS.filter(c => slugs.includes(c.slug))
    const [rows, skip] = await Promise.all([
      fetchAll(supabaseAdmin.from('abc_members')
        .select('club_number, member_id, since_date, agreement_entry_source, membership_type')
        .in('club_number', clubs.map(c => c.clubNumber))
        .gte('since_date', start).lte('since_date', end)
        .order('member_id', { ascending: true })),
      getSkipList(),
    ])
    const kept = rows.filter(r => !skip.has(String(r.membership_type || '').toLowerCase()))
    const byClub = {}
    const daily = {}
    let web = 0
    for (const r of kept) {
      const c = clubs.find(x => String(x.clubNumber) === String(r.club_number))
      const slug = c?.slug || String(r.club_number)
      byClub[slug] ||= { joins: 0, web: 0 }
      byClub[slug].joins++
      if (isWebSource(r.agreement_entry_source)) {
        web++; byClub[slug].web++
        const d = String(r.since_date).slice(0, 10)
        daily[d] = (daily[d] || 0) + 1
      }
    }
    return { joins: kept.length, web, inClub: kept.length - web, webShare: kept.length ? web / kept.length : null, byClub, daily }
  })
}

function clubFilter(q) {
  const all = CLUBS.map(c => c.slug)
  const asked = String(q.clubs || '').split(',').map(s => s.trim()).filter(s => all.includes(s))
  return asked.length ? asked : all
}

router.get('/leads', async (req, res) => {
  try {
    const { start, end } = range(req.query)
    const slugs = clubFilter(req.query)
    const prior = L.priorWindow(start, end)
    const warnings = []
    const [rows, prevRows, vip, prevVip, joins, prevJoins] = await Promise.all([
      leadRows(start, end), leadRows(prior.start, prior.end),
      vipRows(start, end), vipRows(prior.start, prior.end),
      safeWebJoins(start, end, slugs, warnings), safeWebJoins(prior.start, prior.end, slugs, warnings),
    ])
    const inScope = r => slugs.includes(r.club)
    res.json({
      start, end, prior, clubs: slugs, warnings: [...new Set(warnings)],
      ...L.summarizeLeads(rows.filter(inScope), prevRows.filter(inScope), { start, end }),
      vip: L.summarizeVip(vip.filter(inScope), prevVip.filter(inScope), { start, end }),
      webJoins: { ...joins, prev: { joins: prevJoins.joins, web: prevJoins.web, webShare: prevJoins.webShare } },
    })
  } catch (e) { fail(res, e, 'leads') }
})

// ---------- Meta Ads Manager (read side) ----------

function metaRange(q) {
  const { start, end } = range(q)
  return { start, end, prior: L.priorWindow(start, end) }
}

router.get('/meta-ads/rows', async (req, res) => {
  try {
    const level = ['campaign', 'adset', 'ad'].includes(req.query.level) ? req.query.level : 'campaign'
    const { start, end, prior } = metaRange(req.query)
    const parent = { campaignId: str(req.query.campaign_id, 40), adsetId: str(req.query.adset_id, 40) }
    const scopeId = parent.adsetId || parent.campaignId || null
    const [rows, prev, totals, prevTotals] = await Promise.all([
      metaInsights.levelRows({ level, start, end, ...parent }),
      req.query.compare === '0' ? Promise.resolve({}) : metaInsights.previousMetrics({ level, start: prior.start, end: prior.end, ...parent }),
      metaInsights.accountTotals({ start, end, objectId: scopeId }),
      req.query.compare === '0' ? Promise.resolve(null) : metaInsights.accountTotals({ start: prior.start, end: prior.end, objectId: scopeId }),
    ])
    res.json({
      level, start, end, prior,
      rows: rows.map(r => ({ ...r, club: h.attributeClub(r.campaign_name || r.name, CLUBS), prev: prev[r.id] || null })),
      totals, prevTotals,
      change: prevTotals ? Object.fromEntries(['spend', 'impressions', 'reach', 'link_clicks', 'leads', 'cost_per_lead', 'cpm', 'link_ctr', 'cost_per_link_click', 'purchases'].map(k => [k, pctChange(totals[k], prevTotals[k])])) : null,
      rowTotals: sumMetrics(rows.map(r => r.metrics)),
    })
  } catch (e) { fail(res, e, 'meta rows') }
})

router.get('/meta-ads/daily', async (req, res) => {
  try {
    const { start, end, prior } = metaRange(req.query)
    const objectId = str(req.query.id, 40)
    const [days, prev] = await Promise.all([
      metaInsights.daily({ start, end, objectId }),
      req.query.compare === '1' ? metaInsights.daily({ start: prior.start, end: prior.end, objectId }) : Promise.resolve(null),
    ])
    res.json({ start, end, days, prev })
  } catch (e) { fail(res, e, 'meta daily') }
})

router.get('/meta-ads/breakdown', async (req, res) => {
  try {
    const { start, end } = metaRange(req.query)
    res.json({ by: req.query.by, rows: await metaInsights.breakdown({ start, end, objectId: str(req.query.id, 40), by: String(req.query.by || 'age') }) })
  } catch (e) { fail(res, e, 'meta breakdown') }
})

router.post('/meta-ads/refresh', (req, res) => { metaInsights.clearCache(); res.json({ ok: true }) })

// ---------- Email ----------

const SEND_FIELDS = 'id, name, subject, preheader, from_email, audience, segment_id, status, scheduled_at, error, recipients_count, built_at, started_at, finished_at, stats_synced_at, created_by_name, created_at, updated_at'

function sendBody(b, staff) {
  const out = {}
  if ('name' in b) out.name = str(b.name, 200) || 'Untitled email'
  if ('subject' in b) out.subject = str(b.subject, 300) || ''
  if ('preheader' in b) out.preheader = str(b.preheader, 300)
  if ('html' in b) out.html = typeof b.html === 'string' ? b.html.slice(0, 400000) : ''
  if ('from_email' in b) out.from_email = str(b.from_email, 200)
  if ('audience' in b) {
    const a = b.audience || {}
    out.audience = {
      clubs: (Array.isArray(a.clubs) ? a.clubs : []).filter(s => CLUBS.some(c => c.slug === s)),
      tags_any: (Array.isArray(a.tags_any) ? a.tags_any : []).map(t => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 50),
      tags_none: (Array.isArray(a.tags_none) ? a.tags_none : []).map(t => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 50),
      created_after: DATE_RE.test(a.created_after || '') ? a.created_after : null,
      fields: email.cleanFields(a.fields),
    }
  }
  if ('segment_id' in b) out.segment_id = typeof b.segment_id === 'string' && /^[0-9a-f-]{36}$/i.test(b.segment_id) ? b.segment_id : null
  if (staff) { out.created_by = staff.id; out.created_by_name = staff.display_name || staff.email }
  return out
}

router.get('/email/sends', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('mkt_email_sends').select(SEND_FIELDS).order('created_at', { ascending: false }).limit(100)
    if (error) throw error
    // Funnel numbers for the recent ones that actually went out.
    const withStats = await Promise.all((data || []).map(async (s, i) =>
      (i < 25 && ['sending', 'sent', 'paused', 'cancelled'].includes(s.status)) ? { ...s, stats: await email.statsFor(s.id) } : s))
    res.json({ sends: withStats })
  } catch (e) { fail(res, e, 'email list') }
})

router.get('/email/sends/:id', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('mkt_email_sends').select('*').eq('id', req.params.id).single()
    if (error) throw error
    const [stats, problems] = await Promise.all([
      email.statsFor(data.id),
      supabaseAdmin.from('mkt_email_recipients').select('email, location_slug, status, error').eq('send_id', data.id).in('status', ['failed', 'skipped']).limit(50),
    ])
    res.json({ send: data, stats, problems: problems.data || [] })
  } catch (e) { fail(res, e, 'email get') }
})

router.post('/email/sends', async (req, res) => {
  try {
    const row = { name: 'Untitled email', subject: '', html: '', audience: { clubs: [] }, ...sendBody(req.body || {}, req.staff) }
    const { data, error } = await supabaseAdmin.from('mkt_email_sends').insert(row).select(SEND_FIELDS + ', html').single()
    if (error) throw error
    res.json({ send: data })
  } catch (e) { fail(res, e, 'email create') }
})

router.patch('/email/sends/:id', async (req, res) => {
  try {
    const { data: cur } = await supabaseAdmin.from('mkt_email_sends').select('status').eq('id', req.params.id).single()
    if (!cur) return res.status(404).json({ error: 'Not found' })
    if (!['draft', 'ready', 'failed'].includes(cur.status)) return res.status(409).json({ error: `It's ${cur.status}; duplicate it to make changes` })
    const patch = { ...sendBody(req.body || {}), updated_at: new Date().toISOString() }
    // Changing who it goes to means the saved list is out of date.
    if ('audience' in patch && cur.status === 'ready') patch.status = 'draft'
    const { data, error } = await supabaseAdmin.from('mkt_email_sends').update(patch).eq('id', req.params.id).select(SEND_FIELDS + ', html').single()
    if (error) throw error
    res.json({ send: data })
  } catch (e) { fail(res, e, 'email update') }
})

router.post('/email/sends/:id/duplicate', async (req, res) => {
  try {
    const { data: s, error } = await supabaseAdmin.from('mkt_email_sends').select('*').eq('id', req.params.id).single()
    if (error) throw error
    const { data, error: insErr } = await supabaseAdmin.from('mkt_email_sends').insert({
      name: `${s.name} (copy)`, subject: s.subject, preheader: s.preheader, html: s.html, from_email: s.from_email, audience: s.audience, segment_id: s.segment_id,
      created_by: req.staff.id, created_by_name: req.staff.display_name || req.staff.email,
    }).select(SEND_FIELDS + ', html').single()
    if (insErr) throw insErr
    res.json({ send: data })
  } catch (e) { fail(res, e, 'email duplicate') }
})

router.delete('/email/sends/:id', async (req, res) => {
  try {
    const { data: cur } = await supabaseAdmin.from('mkt_email_sends').select('status').eq('id', req.params.id).single()
    if (cur?.status === 'sending') return res.status(409).json({ error: 'Pause or cancel it first' })
    const { error } = await supabaseAdmin.from('mkt_email_sends').delete().eq('id', req.params.id)
    if (error) throw error
    res.json({ ok: true })
  } catch (e) { fail(res, e, 'email delete') }
})

router.get('/email/tags', async (req, res) => {
  try {
    const slugs = clubFilter(req.query)
    const tags = await remember(`tags|${slugs.join('+')}`, 10 * 60 * 1000, async () => {
      const { data, error } = await supabaseAdmin.rpc('mkt_contact_tags', { p_clubs: slugs })
      if (error) throw error
      return data || []
    })
    res.json({ tags, ready: Object.fromEntries(CLUBS.map(c => [c.slug, !!email.creds(c.slug)])) })
  } catch (e) { fail(res, e, 'email tags') }
})

// Custom fields in use (by name) for the audience filter, plus a few common
// values of one field when ?name= is given.
router.get('/email/fields', async (req, res) => {
  try {
    const fields = await remember('fields', 30 * 60 * 1000, async () => {
      const { data, error } = await supabaseAdmin.rpc('mkt_custom_field_names', { p_clubs: null })
      if (error) throw error
      return data || []
    })
    res.json({ fields, ops: email.FIELD_OPS, mergeFields: L.MERGE_FIELDS })
  } catch (e) { fail(res, e, 'email fields') }
})

// ---------- Saved audiences (Marketing Admin) ----------

router.get('/email/segments', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('mkt_email_segments').select('*').order('name')
    if (error) throw error
    res.json({ segments: data || [] })
  } catch (e) { fail(res, e, 'segments') }
})

router.post('/email/segments', async (req, res) => {
  try {
    const name = str(req.body?.name, 120)
    if (!name) return res.status(400).json({ error: 'Name the audience' })
    const { data, error } = await supabaseAdmin.from('mkt_email_segments').insert({
      name, description: str(req.body?.description, 500), audience: sendBody({ audience: req.body?.audience }).audience, created_by: req.staff.id,
    }).select('*').single()
    if (error) throw error
    res.json({ segment: data })
  } catch (e) { fail(res, e, 'segment create') }
})

router.put('/email/segments/:id', async (req, res) => {
  try {
    const patch = { updated_at: new Date().toISOString() }
    if ('name' in (req.body || {})) { patch.name = str(req.body.name, 120); if (!patch.name) return res.status(400).json({ error: 'Name the audience' }) }
    if ('description' in (req.body || {})) patch.description = str(req.body.description, 500)
    if ('audience' in (req.body || {})) patch.audience = sendBody({ audience: req.body.audience }).audience
    const { data, error } = await supabaseAdmin.from('mkt_email_segments').update(patch).eq('id', req.params.id).select('*').single()
    if (error) throw error
    res.json({ segment: data })
  } catch (e) { fail(res, e, 'segment update') }
})

router.delete('/email/segments/:id', async (req, res) => {
  try {
    const { error } = await supabaseAdmin.from('mkt_email_segments').delete().eq('id', req.params.id)
    if (error) throw error
    res.json({ ok: true })
  } catch (e) { fail(res, e, 'segment delete') }
})

router.post('/email/audience/preview', async (req, res) => {
  try { res.json(await email.previewAudience(sendBody({ audience: req.body?.audience }).audience)) } catch (e) { fail(res, e, 'email preview') }
})

router.post('/email/sends/:id/build', async (req, res) => {
  try { res.json(await email.buildAudience(req.params.id)) } catch (e) { fail(res, e, 'email build') }
})

router.post('/email/sends/:id/test', async (req, res) => {
  try {
    const { data: send, error } = await supabaseAdmin.from('mkt_email_sends').select('*').eq('id', req.params.id).single()
    if (error) throw error
    if (!send.subject || !send.html) return res.status(400).json({ error: 'Add a subject and a body first' })
    const to = str(req.body?.email, 200)
    if (!to) return res.status(400).json({ error: 'Which address should get the test?' })
    res.json(await email.sendTest({ slug: req.body?.club, email: to, send }))
  } catch (e) { fail(res, e, 'email test') }
})

router.post('/email/sends/:id/send', async (req, res) => {
  try {
    const { data: s, error } = await supabaseAdmin.from('mkt_email_sends').select('status, subject, html, recipients_count').eq('id', req.params.id).single()
    if (error) throw error
    if (s.status !== 'ready') return res.status(409).json({ error: 'Build the audience first' })
    if (!s.subject || !s.html) return res.status(400).json({ error: 'Add a subject and a body first' })
    if (!s.recipients_count) return res.status(400).json({ error: 'Nobody is in this audience' })
    const when = req.body?.scheduled_at ? new Date(req.body.scheduled_at) : null
    if (when && (isNaN(when) || when < new Date(Date.now() - 60000))) return res.status(400).json({ error: 'Pick a time in the future' })
    const now = new Date().toISOString()
    const patch = when ? { scheduled_at: when.toISOString(), updated_at: now } : { status: 'sending', started_at: now, scheduled_at: null, updated_at: now }
    const { data, error: upErr } = await supabaseAdmin.from('mkt_email_sends').update(patch).eq('id', req.params.id).eq('status', 'ready').select(SEND_FIELDS).single()
    if (upErr) throw upErr
    if (!when) email.tick().catch(() => {})
    res.json({ send: data })
  } catch (e) { fail(res, e, 'email send') }
})

const transitions = { pause: ['sending', 'paused'], resume: ['paused', 'sending'], cancel: [null, 'cancelled'], unschedule: ['ready', 'ready'] }
router.post('/email/sends/:id/:action(pause|resume|cancel|unschedule)', async (req, res) => {
  try {
    const [from, to] = transitions[req.params.action]
    let q = supabaseAdmin.from('mkt_email_sends').update({ status: to, updated_at: new Date().toISOString(), ...(req.params.action === 'unschedule' ? { scheduled_at: null } : {}) }).eq('id', req.params.id)
    q = from ? q.eq('status', from) : q.in('status', ['ready', 'sending', 'paused'])
    const { data, error } = await q.select(SEND_FIELDS)
    if (error) throw error
    if (!data?.length) return res.status(409).json({ error: `Can't ${req.params.action} it right now` })
    if (req.params.action === 'resume') email.tick().catch(() => {})
    res.json({ send: data[0] })
  } catch (e) { fail(res, e, 'email ' + req.params.action) }
})

router.post('/email/sends/:id/sync-stats', async (req, res) => {
  try {
    const r = await email.syncStats(req.params.id, 400)
    res.json({ ...r, stats: await email.statsFor(req.params.id) })
  } catch (e) { fail(res, e, 'email stats') }
})

// ---------- Overview add-on ----------

router.get('/overview/leads', async (req, res) => {
  try {
    const end = today()
    const start = end.slice(0, 8) + '01'
    const slugs = CLUBS.map(c => c.slug)
    // Same days of last month, so a half-done month compares fairly.
    const d = new Date(start + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1)
    const pStart = d.toISOString().slice(0, 10)
    const pe = new Date(end + 'T12:00:00Z'); pe.setUTCMonth(pe.getUTCMonth() - 1)
    const pEnd = pe.toISOString().slice(0, 10) < pStart ? pStart : pe.toISOString().slice(0, 10)
    const warnings = []
    const [rows, prevRows, vip, prevVip, joins, prevJoins] = await Promise.all([
      leadRows(start, end), leadRows(pStart, pEnd), vipRows(start, end), vipRows(pStart, pEnd),
      safeWebJoins(start, end, slugs, warnings), safeWebJoins(pStart, pEnd, slugs, warnings),
    ])
    const s = L.summarizeLeads(rows, prevRows, { start, end })
    const v = L.summarizeVip(vip, prevVip, { start, end })
    res.json({
      start, end, prior: { start: pStart, end: pEnd }, channels: s.channels, total: s.total, daily: s.daily, warnings,
      vip: { leads: v.leads, redeemed: v.redeemed, won: v.won, prev: v.prev },
      webJoins: { ...joins, prev: { joins: prevJoins.joins, web: prevJoins.web } },
    })
  } catch (e) { fail(res, e, 'overview leads') }
})

// ---------- Budget pace ----------
// Spend per day for the Budget page's pace chart: Meta and Google at account
// level (one call each), plus logged payments by the day they were paid.
router.get('/budget/pace', async (req, res) => {
  try {
    const { start, end } = range(req.query)
    const warnings = []
    const googleAds = require('../services/googleAds')
    const [metaDays, googleDays, payQ, budgetQ] = await Promise.all([
      metaInsights.daily({ start, end }).catch(e => { if (e.status !== 412) warnings.push(e.message); return [] }),
      googleAds.missingConfig().length ? Promise.resolve([])
        : googleAds.daily(start, end).catch(e => { warnings.push(e.message); return [] }),
      supabaseAdmin.from('mkt_expenses').select('spent_on, amount, source').gte('spent_on', start).lte('spent_on', end).limit(5000),
      supabaseAdmin.from('mkt_budget_lines').select('month, amount').gte('month', start.slice(0, 7) + '-01').lte('month', end),
    ])
    if (payQ.error) throw payQ.error
    if (budgetQ.error) throw budgetQ.error
    const days = [
      ...metaDays.map(d => ({ day: d.day, meta: d.spend })),
      ...googleDays.map(d => ({ day: d.date, google: d.spend })),
      // Ad-platform rows in mkt_expenses are auto entries; only count real payments.
      ...(payQ.data || []).filter(e => e.source !== 'meta' && e.source !== 'google').map(e => ({ day: e.spent_on, payments: e.amount })),
    ]
    const budget = (budgetQ.data || []).reduce((t, l) => t + Number(l.amount || 0), 0)
    res.json({ start, end, warnings, ...budgetPace({ start, end, today: today(), budget, days }) })
  } catch (e) { fail(res, e, 'budget pace') }
})

// ---------- Website behavior (Microsoft Clarity) ----------
router.get('/clarity', async (req, res) => {
  try {
    const clarity = require('../services/clarity')
    const C = require('../lib/clarity')
    const { start, end } = range(req.query)
    if (end >= clarity.pacificDate()) await clarity.ensureToday()
    const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1
    const prevEnd = new Date(Date.parse(start) - 86400000).toISOString().slice(0, 10)
    const prevStart = new Date(Date.parse(start) - days * 86400000).toISOString().slice(0, 10)
    const [snaps, prev, first] = await Promise.all([clarity.snapshots(start, end), clarity.snapshots(prevStart, prevEnd), clarity.firstDay()])
    const table = (dim) => C.dimensionTable(C.aggregate(snaps, dim))
    const totalsDays = new Set(snaps.filter(s => !s.dimension).map(s => s.day))
    res.json({
      start, end,
      connected: clarity.ready(),
      last_pull: clarity.lastPull(),
      first_day: first,
      days_with_data: totalsDays.size,
      days_in_range: days,
      last_pulled: snaps.reduce((m, s) => (s.pulled_at > m ? s.pulled_at : m), ''),
      headline: C.headline(C.aggregate(snaps)),
      prev: prev.some(s => !s.dimension) ? C.headline(C.aggregate(prev)) : null,
      daily: C.dailySessions(snaps),
      pages: table('URL'),
      devices: table('Device'),
      channels: table('Channel'),
      sources: table('Source'),
    })
  } catch (e) { fail(res, e, 'clarity') }
})

// Pull today's missing snapshots now (counts against Clarity's 10 a day).
router.post('/clarity/pull', async (req, res) => {
  try { res.json(await require('../services/clarity').pullToday()) } catch (e) { fail(res, e, 'clarity pull') }
})

module.exports = router
module.exports.categories = categories
