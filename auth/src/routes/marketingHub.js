// The Marketing instance of the portal: budgeting, calendar, brand voice +
// Claude copy generator, Google Ads control and the spend roll-up the
// reporting page reads. Meta Ads control stays on /meta-ads-manager.
//
// Owner-only for now (the same gate as the Hub): admin role AND an email on
// FOLLOW_UPS_EMAILS. The portal hides the instance switcher with the same list.
'use strict'
const { Router } = require('express')
const multer = require('multer')
const crypto = require('crypto')
const { ownerOnly } = require('../lib/ownerGate')
const { supabaseAdmin } = require('../services/supabase')
const { CLUBS } = require('../config/clubs')
const googleAds = require('../services/googleAds')
const { generateCopy, aiReady } = require('../services/marketingCopy')
const h = require('../lib/marketingHub')

const router = Router()
router.use(ownerOnly)
router.use(require('../lib/freshClubs').freshClubs)
// Admin settings, budget targets, leads, the Meta Ads Manager read side and
// email sends live in routes/marketingHubMore.js (mounted beside this one);
// only its category list is used here.
const more = require('./marketingHubMore')

const BUCKET = 'marketing-receipts'
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } })
const csvUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } })

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MONTH_RE = /^\d{4}-\d{2}$/
const str = (v, max = 500) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const strArr = (v, max = 50, len = 200) => (Array.isArray(v) ? v.map(s => str(String(s ?? ''), len)).filter(Boolean).slice(0, max) : [])
const clubSlugs = () => new Set(CLUBS.map(c => c.slug))
const slugOrAll = (v) => (v && clubSlugs().has(v) ? v : 'all')
const money = (v) => { const n = Number(v); return Number.isFinite(n) ? h.round2(n) : null }

function fail(res, e, where) {
  const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500
  if (status >= 500) console.error(`[MarketingHub] ${where}:`, e.message)
  res.status(status).json({ error: e.message, code: e.code, missing: e.missing })
}

// ---------- Meta spend (read-only, for budget + reporting) ----------

const META_API = 'https://graph.facebook.com/v21.0'
function metaReady() { return !!(process.env.META_ACCESS_TOKEN && process.env.META_AD_ACCOUNT_ID) }
async function metaMonthlyCampaignSpend(start, end) {
  if (!metaReady()) return null
  const acct = String(process.env.META_AD_ACCOUNT_ID)
  const accountId = acct.startsWith('act_') ? acct : 'act_' + acct
  const url = new URL(`${META_API}/${accountId}/insights`)
  url.searchParams.set('access_token', process.env.META_ACCESS_TOKEN)
  url.searchParams.set('level', 'campaign')
  url.searchParams.set('fields', 'campaign_name,spend,clicks,impressions,actions')
  url.searchParams.set('time_increment', 'monthly')
  url.searchParams.set('time_range', JSON.stringify({ since: start, until: end }))
  url.searchParams.set('limit', '500')
  const rows = []
  let next = url.toString()
  for (let i = 0; i < 20 && next; i++) {
    const r = await fetch(next)
    const data = await r.json()
    if (data.error) throw new Error('Meta: ' + data.error.message)
    rows.push(...(data.data || []))
    next = data.paging?.next
  }
  return rows.map(r => ({
    month: String(r.date_start).slice(0, 7),
    campaign: r.campaign_name || '',
    spend: Number(r.spend || 0),
    clicks: Number(r.clicks || 0),
    leads: Number((r.actions || []).find(a => a.action_type === 'lead')?.value || 0),
  }))
}

// Ad spend from both platforms, attributed to clubs by campaign name.
// Cached briefly: the budget and reporting pages both ask for it.
const spendCache = new Map()
async function adSpend(start, end) {
  const key = `${start}|${end}`
  const hit = spendCache.get(key)
  if (hit && hit.at > Date.now() - 10 * 60 * 1000) return hit.value
  const warnings = []
  const [meta, google] = await Promise.all([
    metaMonthlyCampaignSpend(start, end).catch(e => { warnings.push(e.message); return null }),
    (googleAds.missingConfig().length ? Promise.resolve(null)
      : googleAds.monthlyCampaignSpend(start, end)).catch(e => { warnings.push(e.message); return null }),
  ])
  const rows = []
  for (const r of meta || []) rows.push({ ...r, source: 'meta', category: h.META_CATEGORY, location_slug: h.attributeClub(r.campaign, CLUBS) })
  for (const r of google || []) rows.push({ ...r, source: 'google', category: h.GOOGLE_CATEGORY, location_slug: h.attributeClub(r.campaign, CLUBS) })
  const value = { rows, meta: meta !== null, google: google !== null, warnings }
  spendCache.set(key, { at: Date.now(), value })
  return value
}

function rangeFromQuery(q) {
  const today = new Date().toISOString().slice(0, 10)
  const start = DATE_RE.test(q.start || '') ? q.start : today.slice(0, 8) + '01'
  const end = DATE_RE.test(q.end || '') ? q.end : today
  if (start > end) { const e = new Error('start must be before end'); e.status = 400; throw e }
  return { start, end }
}

// ---------- Meta / config ----------

router.get('/meta', async (req, res) => {
  res.json({
    categories: await more.categories().catch(() => h.CATEGORIES),
    eventKinds: h.EVENT_KINDS,
    eventStatuses: h.EVENT_STATUSES,
    channels: h.CHANNELS,
    copyFormats: Object.fromEntries(Object.entries(h.COPY_FORMATS).map(([k, f]) => [k, { label: f.label, fields: Object.keys(f.fields), limits: f.limits || {} }])),
    clubs: CLUBS.map(c => ({ slug: c.slug, name: c.name })),
    connections: {
      meta: metaReady(),
      google: googleAds.missingConfig().length === 0,
      googleMissing: googleAds.missingConfig(),
      googleApiVersion: googleAds.API_VERSION,
      ai: aiReady(),
    },
  })
})

// ---------- Budget ----------

router.get('/budget', async (req, res) => {
  try {
    const { start, end } = rangeFromQuery(req.query)
    const monthStart = start.slice(0, 7) + '-01'
    const [budgetQ, expQ, spend] = await Promise.all([
      supabaseAdmin.from('mkt_budget_lines').select('*').gte('month', monthStart).lte('month', end).order('month'),
      supabaseAdmin.from('mkt_expenses').select('*').gte('spent_on', start).lte('spent_on', end).order('spent_on', { ascending: false }).limit(5000),
      req.query.ads === '0' ? Promise.resolve({ rows: [], meta: false, google: false, warnings: [] }) : adSpend(start, end),
    ])
    if (budgetQ.error) throw budgetQ.error
    if (expQ.error) throw expQ.error
    const expenses = expQ.data || []
    const actual = [
      ...expenses.map(e => ({ month: e.spent_on.slice(0, 7), category: e.category, location_slug: e.location_slug, amount: e.amount, source: e.source })),
      ...spend.rows.map(r => ({ month: r.month, category: r.category, location_slug: r.location_slug, amount: r.spend, source: r.source })),
    ]
    res.json({
      start, end,
      months: h.monthsBetween(start, end),
      budget: budgetQ.data || [],
      expenses,
      adSpend: spend.rows,
      connections: { meta: spend.meta, google: spend.google },
      warnings: spend.warnings,
      summary: h.summarize(budgetQ.data || [], actual),
    })
  } catch (e) { fail(res, e, 'budget') }
})

// Upsert many plan lines at once: [{ month: 'YYYY-MM', category, location_slug, amount }].
router.put('/budget/lines', async (req, res) => {
  try {
    const lines = Array.isArray(req.body?.lines) ? req.body.lines.slice(0, 2000) : []
    const rows = []
    for (const l of lines) {
      if (!MONTH_RE.test(l.month || '') || !str(l.category, 80)) continue
      const amount = money(l.amount)
      if (amount == null || amount < 0) continue
      rows.push({ month: l.month + '-01', category: str(l.category, 80), location_slug: slugOrAll(l.location_slug), amount, notes: str(l.notes, 1000), created_by: req.staff.id, updated_at: new Date().toISOString() })
    }
    if (!rows.length) return res.status(400).json({ error: 'No valid budget lines' })
    const { data, error } = await supabaseAdmin.from('mkt_budget_lines').upsert(rows, { onConflict: 'month,category,location_slug' }).select('*')
    if (error) throw error
    res.json({ lines: data })
  } catch (e) { fail(res, e, 'budget lines') }
})

// Copy one month's plan into other months.
router.post('/budget/copy', async (req, res) => {
  try {
    const { from, to } = req.body || {}
    const targets = (Array.isArray(to) ? to : [to]).filter(m => MONTH_RE.test(m || '')).slice(0, 24)
    if (!MONTH_RE.test(from || '') || !targets.length) return res.status(400).json({ error: 'from and to months required' })
    const { data: src, error } = await supabaseAdmin.from('mkt_budget_lines').select('category, location_slug, amount, notes').eq('month', from + '-01')
    if (error) throw error
    if (!src?.length) return res.status(400).json({ error: 'That month has no plan to copy' })
    const rows = targets.flatMap(m => src.map(s => ({ ...s, month: m + '-01', created_by: req.staff.id, updated_at: new Date().toISOString() })))
    const { error: upErr } = await supabaseAdmin.from('mkt_budget_lines').upsert(rows, { onConflict: 'month,category,location_slug' })
    if (upErr) throw upErr
    res.json({ copied: rows.length })
  } catch (e) { fail(res, e, 'budget copy') }
})

router.delete('/budget/lines/:id', async (req, res) => {
  const { error } = await supabaseAdmin.from('mkt_budget_lines').delete().eq('id', req.params.id)
  if (error) return fail(res, error, 'budget delete')
  res.json({ ok: true })
})

// ---------- Expenses ----------

function expenseRow(body, staff) {
  const spent_on = DATE_RE.test(body.spent_on || '') ? body.spent_on : null
  const payee = str(body.payee, 200)
  const amount = money(body.amount)
  if (!spent_on || !payee || amount == null) return { error: 'Date, paid to and amount are required' }
  return {
    row: {
      spent_on, payee, amount,
      description: str(body.description, 2000),
      category: str(body.category, 80) || 'Other',
      location_slug: slugOrAll(body.location_slug),
      channel: str(body.channel, 60),
      payment_method: str(body.payment_method, 60),
      invoice_ref: str(body.invoice_ref, 120),
      ...(staff ? { created_by: staff.id, created_by_name: staff.display_name || staff.email } : {}),
    },
  }
}

// Split one payment across clubs: { split: [{ location_slug, amount }] } makes
// one expense per club so the per-club totals stay exact.
router.post('/expenses', async (req, res) => {
  try {
    const base = expenseRow(req.body || {}, req.staff)
    if (base.error) return res.status(400).json({ error: base.error })
    const split = Array.isArray(req.body.split) ? req.body.split.filter(s => money(s.amount)) : []
    const rows = split.length
      ? split.map(s => ({ ...base.row, location_slug: slugOrAll(s.location_slug), amount: money(s.amount), description: [base.row.description, '(split)'].filter(Boolean).join(' ') }))
      : [base.row]
    const { data, error } = await supabaseAdmin.from('mkt_expenses').insert(rows).select('*')
    if (error) throw error
    res.json({ expenses: data })
  } catch (e) { fail(res, e, 'expense create') }
})

router.patch('/expenses/:id', async (req, res) => {
  try {
    const { row, error: vErr } = expenseRow(req.body || {}, null)
    if (vErr) return res.status(400).json({ error: vErr })
    const { data, error } = await supabaseAdmin.from('mkt_expenses').update({ ...row, updated_at: new Date().toISOString() }).eq('id', req.params.id).select('*').single()
    if (error) throw error
    res.json({ expense: data })
  } catch (e) { fail(res, e, 'expense update') }
})

router.delete('/expenses/:id', async (req, res) => {
  try {
    const { data } = await supabaseAdmin.from('mkt_expenses').select('receipt_path').eq('id', req.params.id).maybeSingle()
    if (data?.receipt_path) await supabaseAdmin.storage.from(BUCKET).remove([data.receipt_path])
    const { error } = await supabaseAdmin.from('mkt_expenses').delete().eq('id', req.params.id)
    if (error) throw error
    res.json({ ok: true })
  } catch (e) { fail(res, e, 'expense delete') }
})

// CSV import. ?preview=1 parses without saving.
router.post('/expenses/import', csvUpload.single('file'), async (req, res) => {
  try {
    const text = req.file ? req.file.buffer.toString('utf8') : String(req.body?.csv || '')
    const { rows, errors } = h.parseExpenseCsv(text, CLUBS)
    if (req.query.preview === '1' || !rows.length) return res.json({ rows, errors, saved: 0 })
    const stamped = rows.map(r => ({ ...r, created_by: req.staff.id, created_by_name: req.staff.display_name || req.staff.email }))
    const { error } = await supabaseAdmin.from('mkt_expenses').insert(stamped)
    if (error) throw error
    res.json({ rows, errors, saved: rows.length })
  } catch (e) { fail(res, e, 'expense import') }
})

let bucketReady = false
async function ensureBucket() {
  if (bucketReady) return
  const { error } = await supabaseAdmin.storage.createBucket(BUCKET, { public: false, fileSizeLimit: '15MB' })
  if (error && !/already exists/i.test(error.message)) throw error
  bucketReady = true
}

router.post('/expenses/:id/receipt', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file' })
    if (!/^(image\/|application\/pdf)/.test(req.file.mimetype)) return res.status(400).json({ error: 'Receipts must be an image or PDF' })
    await ensureBucket()
    const { data: exp } = await supabaseAdmin.from('mkt_expenses').select('id, receipt_path').eq('id', req.params.id).maybeSingle()
    if (!exp) return res.status(404).json({ error: 'Expense not found' })
    const ext = (req.file.originalname.match(/\.[a-z0-9]{1,5}$/i) || [''])[0].toLowerCase()
    const path = `${exp.id}/${crypto.randomUUID()}${ext}`
    const { error: upErr } = await supabaseAdmin.storage.from(BUCKET).upload(path, req.file.buffer, { contentType: req.file.mimetype })
    if (upErr) throw upErr
    if (exp.receipt_path) await supabaseAdmin.storage.from(BUCKET).remove([exp.receipt_path])
    const { data, error } = await supabaseAdmin.from('mkt_expenses')
      .update({ receipt_path: path, receipt_name: str(req.file.originalname, 200), updated_at: new Date().toISOString() })
      .eq('id', exp.id).select('*').single()
    if (error) throw error
    res.json({ expense: data })
  } catch (e) { fail(res, e, 'receipt upload') }
})

router.get('/expenses/:id/receipt', async (req, res) => {
  try {
    const { data } = await supabaseAdmin.from('mkt_expenses').select('receipt_path').eq('id', req.params.id).maybeSingle()
    if (!data?.receipt_path) return res.status(404).json({ error: 'No receipt' })
    const { data: signed, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(data.receipt_path, 300)
    if (error) throw error
    res.json({ url: signed.signedUrl })
  } catch (e) { fail(res, e, 'receipt url') }
})

// ---------- Reporting ----------

// One roll-up: ad spend by platform/club/month and campaign, manual spend,
// budget pacing, Google daily trend.
router.get('/reporting', async (req, res) => {
  try {
    const { start, end } = rangeFromQuery(req.query)
    const [spend, expQ, budgetQ, googleDaily, googleCampaigns] = await Promise.all([
      adSpend(start, end),
      supabaseAdmin.from('mkt_expenses').select('spent_on, amount, category, location_slug, payee').gte('spent_on', start).lte('spent_on', end),
      supabaseAdmin.from('mkt_budget_lines').select('*').gte('month', start.slice(0, 7) + '-01').lte('month', end),
      googleAds.missingConfig().length ? null : googleAds.daily(start, end).catch(() => null),
      googleAds.missingConfig().length ? null : googleAds.listCampaigns(start, end).catch(() => null),
    ])
    const expenses = expQ.data || []
    const campaigns = {}
    for (const r of spend.rows) {
      const k = `${r.source}|${r.campaign}`
      if (!campaigns[k]) campaigns[k] = { source: r.source, campaign: r.campaign, location_slug: r.location_slug, spend: 0, clicks: 0, results: 0 }
      campaigns[k].spend = h.round2(campaigns[k].spend + r.spend)
      campaigns[k].clicks += r.clicks || 0
      campaigns[k].results += r.leads || r.conversions || 0
    }
    const actual = [
      ...expenses.map(e => ({ month: e.spent_on.slice(0, 7), category: e.category, location_slug: e.location_slug, amount: e.amount, source: 'manual' })),
      ...spend.rows.map(r => ({ month: r.month, category: r.category, location_slug: r.location_slug, amount: r.spend, source: r.source })),
    ]
    res.json({
      start, end,
      connections: { meta: spend.meta, google: spend.google },
      warnings: spend.warnings,
      summary: h.summarize(budgetQ.data || [], actual),
      campaigns: Object.values(campaigns).sort((a, b) => b.spend - a.spend),
      googleDaily: googleDaily || [],
      googleCampaigns: googleCampaigns || [],
      topPayees: Object.entries(expenses.reduce((m, e) => { m[e.payee] = h.round2((m[e.payee] || 0) + Number(e.amount)); return m }, {}))
        .map(([payee, amount]) => ({ payee, amount })).sort((a, b) => b.amount - a.amount).slice(0, 15),
    })
  } catch (e) { fail(res, e, 'reporting') }
})

// ---------- Google Ads control ----------

router.get('/google-ads/campaigns', async (req, res) => {
  try { const { start, end } = rangeFromQuery(req.query); res.json({ campaigns: await googleAds.listCampaigns(start, end) }) } catch (e) { fail(res, e, 'gads campaigns') }
})
router.get('/google-ads/daily', async (req, res) => {
  try { const { start, end } = rangeFromQuery(req.query); res.json({ daily: await googleAds.daily(start, end) }) } catch (e) { fail(res, e, 'gads daily') }
})
router.get('/google-ads/campaigns/:id/ad-groups', async (req, res) => {
  try { const { start, end } = rangeFromQuery(req.query); res.json({ adGroups: await googleAds.listAdGroups(req.params.id, start, end) }) } catch (e) { fail(res, e, 'gads ad groups') }
})
router.get('/google-ads/campaigns/:id/keywords', async (req, res) => {
  try { const { start, end } = rangeFromQuery(req.query); res.json({ keywords: await googleAds.listKeywords(req.params.id, start, end) }) } catch (e) { fail(res, e, 'gads keywords') }
})
router.post('/google-ads/campaigns/:id/status', async (req, res) => {
  try { await googleAds.setCampaignStatus(req.params.id, req.body?.status); spendCache.clear(); res.json({ ok: true }) } catch (e) { fail(res, e, 'gads campaign status') }
})
router.post('/google-ads/ad-groups/:id/status', async (req, res) => {
  try { await googleAds.setAdGroupStatus(req.params.id, req.body?.status); res.json({ ok: true }) } catch (e) { fail(res, e, 'gads ad group status') }
})
router.post('/google-ads/keywords/:adGroupId/:id/status', async (req, res) => {
  try { await googleAds.setKeywordStatus(req.params.adGroupId, req.params.id, req.body?.status); res.json({ ok: true }) } catch (e) { fail(res, e, 'gads keyword status') }
})
router.post('/google-ads/budget', async (req, res) => {
  try { await googleAds.setDailyBudget(req.body?.budget_resource, req.body?.daily_budget); res.json({ ok: true }) } catch (e) { fail(res, e, 'gads budget') }
})

// ---------- Calendar ----------

function eventRow(body, partial = false) {
  const out = {}
  const set = (k, v) => { if (!partial || k in body) out[k] = v }
  if (!partial || 'title' in body) {
    const title = str(body.title, 300)
    if (!title) return { error: 'Title is required' }
    out.title = title
  }
  if (!partial || 'starts_at' in body) {
    const s = new Date(body.starts_at)
    if (isNaN(s)) return { error: 'Start is required' }
    out.starts_at = s.toISOString()
  }
  if ('ends_at' in body || !partial) {
    const e = body.ends_at ? new Date(body.ends_at) : null
    if (e && isNaN(e)) return { error: 'Bad end date' }
    if (e && out.starts_at && e < new Date(out.starts_at)) return { error: 'End is before start' }
    out.ends_at = e ? e.toISOString() : null
  }
  set('description', str(body.description, 8000))
  set('kind', h.EVENT_KINDS.includes(body.kind) ? body.kind : 'other')
  set('channel', h.CHANNELS.includes(body.channel) ? body.channel : null)
  set('status', h.EVENT_STATUSES.includes(body.status) ? body.status : 'planned')
  set('priority', ['low', 'normal', 'high'].includes(body.priority) ? body.priority : 'normal')
  set('location_slugs', strArr(body.location_slugs, 30, 60).filter(s => clubSlugs().has(s)))
  set('all_day', body.all_day !== false)
  set('color', /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : null)
  set('owner_name', str(body.owner_name, 120))
  set('budget', body.budget === '' || body.budget == null ? null : money(body.budget))
  set('link_url', /^https?:\/\//i.test(body.link_url || '') ? str(body.link_url, 1000) : null)
  set('tags', strArr(body.tags, 20, 40))
  set('checklist', Array.isArray(body.checklist) ? body.checklist.slice(0, 50).map(c => ({ text: String(c.text || '').slice(0, 300), done: !!c.done })).filter(c => c.text) : [])
  if (!partial || 'recurrence' in body) {
    const r = body.recurrence
    out.recurrence = r && ['daily', 'weekly', 'monthly', 'yearly'].includes(r.freq)
      ? { freq: r.freq, interval: Math.max(1, Math.min(365, parseInt(r.interval, 10) || 1)), until: DATE_RE.test(r.until || '') ? r.until : null, count: r.count ? Math.min(1000, Math.max(1, parseInt(r.count, 10))) : null }
      : null
  }
  return { row: out }
}

// Own events expanded over [from, to), plus overlays from the rest of the
// portal so one calendar shows everything.
// Everything the calendar shows between two dates: the portal's own events
// (recurring ones expanded) plus tracker items, needs, project tasks, social
// posts and, when asked, Google Ads flights. The home page's "Next two weeks"
// reads the same list so the two never disagree.
async function calendarItems(from, to, { ads = false } = {}) {
  const toEnd = to + 'T23:59:59Z'
  const [own, efforts, needs, tasks, gcamps, social] = await Promise.all([
    // Recurring events can start before the range, so they are read whole.
    supabaseAdmin.from('mkt_calendar_events').select('*').or(`and(starts_at.lte.${toEnd},recurrence.not.is.null),and(starts_at.lte.${toEnd},starts_at.gte.${from}),and(starts_at.lte.${toEnd},ends_at.gte.${from})`).limit(3000),
    supabaseAdmin.from('marketing_efforts').select('id, title, type, locations, status, start_at, end_at').lte('start_at', toEnd).or(`start_at.gte.${from},end_at.gte.${from}`).limit(2000),
    supabaseAdmin.from('marketing_needs').select('id, title, kind, status, priority, locations, due_date').gte('due_date', from).lte('due_date', to).limit(1000),
    supabaseAdmin.from('project_tasks').select('id, title, status, priority, start_date, due_date').not('due_date', 'is', null).gte('due_date', from).lte('due_date', to).limit(2000),
    ads && !googleAds.missingConfig().length ? googleAds.listCampaigns(from, to).catch(() => []) : Promise.resolve([]),
    supabaseAdmin.from('mkt_social_posts').select('id, title, caption, post_type, platforms, status, location_slug, scheduled_at, published_at')
      .gte('scheduled_at', from).lte('scheduled_at', toEnd).not('status', 'in', '(cancelled)').limit(1000),
  ])
  if (own.error) throw own.error
  const events = (own.data || []).flatMap(ev => h.expandEvent(ev, from, toEnd))
  const overlays = [
    ...(efforts.data || []).map(e => ({ source: 'tracker', id: e.id, title: e.title, kind: e.type, status: e.status, location_slugs: e.locations || [], starts_at: e.start_at, ends_at: e.end_at, all_day: true })),
    ...(needs.data || []).map(n => ({ source: 'needs', id: n.id, title: n.title, kind: n.kind, status: n.status, priority: n.priority, location_slugs: n.locations || [], starts_at: n.due_date + 'T12:00:00Z', all_day: true })),
    ...(tasks.data || []).map(t => ({ source: 'projects', id: t.id, title: t.title, kind: 'task', status: t.status, priority: t.priority, location_slugs: [], starts_at: t.due_date + 'T12:00:00Z', all_day: true })),
    ...(social.data || []).map(p => ({ source: 'social', id: p.id, title: `${(p.platforms || []).map(x => (x === 'instagram' ? 'IG' : 'FB')).join('+')} ${p.post_type === 'feed' ? 'post' : p.post_type}: ${p.title || String(p.caption || '').split('\n')[0].slice(0, 60) || 'no caption'}`, kind: p.post_type, status: p.status, location_slugs: p.location_slug && p.location_slug !== 'all' ? [p.location_slug] : [], starts_at: p.published_at || p.scheduled_at, all_day: false })),
    ...gcamps.filter(c => c.start_date && c.status === 'ENABLED').map(c => ({ source: 'google_ads', id: c.id, title: c.name, kind: 'ad_flight', status: c.status, location_slugs: [h.attributeClub(c.name, CLUBS)].filter(s => s !== 'all'), starts_at: c.start_date + 'T12:00:00Z', ends_at: c.end_date && c.end_date < '2037' ? c.end_date + 'T12:00:00Z' : null, all_day: true })),
  ]
  return { events, overlays }
}

router.get('/calendar', async (req, res) => {
  try {
    const from = DATE_RE.test(req.query.from || '') ? req.query.from : null
    const to = DATE_RE.test(req.query.to || '') ? req.query.to : null
    if (!from || !to) return res.status(400).json({ error: 'from and to required' })
    res.json(await calendarItems(from, to, { ads: req.query.ads === '1' }))
  } catch (e) { fail(res, e, 'calendar') }
})

router.post('/calendar', async (req, res) => {
  try {
    const { row, error: vErr } = eventRow(req.body || {})
    if (vErr) return res.status(400).json({ error: vErr })
    const { data, error } = await supabaseAdmin.from('mkt_calendar_events').insert({ ...row, created_by: req.staff.id }).select('*').single()
    if (error) throw error
    res.json({ event: data })
  } catch (e) { fail(res, e, 'calendar create') }
})

router.patch('/calendar/:id', async (req, res) => {
  try {
    const { row, error: vErr } = eventRow(req.body || {}, true)
    if (vErr) return res.status(400).json({ error: vErr })
    const { data, error } = await supabaseAdmin.from('mkt_calendar_events').update({ ...row, updated_at: new Date().toISOString() }).eq('id', req.params.id).select('*').single()
    if (error) throw error
    res.json({ event: data })
  } catch (e) { fail(res, e, 'calendar update') }
})

router.delete('/calendar/:id', async (req, res) => {
  const { error } = await supabaseAdmin.from('mkt_calendar_events').delete().eq('id', req.params.id)
  if (error) return fail(res, error, 'calendar delete')
  res.json({ ok: true })
})

// ---------- Brand voices ----------

function voiceRow(b) {
  const name = str(b.name, 120)
  if (!name) return { error: 'Name is required' }
  return {
    row: {
      name, is_default: !!b.is_default,
      summary: str(b.summary, 4000), audience: str(b.audience, 4000),
      personality: strArr(b.personality), do_list: strArr(b.do_list), dont_list: strArr(b.dont_list),
      vocabulary: strArr(b.vocabulary, 100), banned_words: strArr(b.banned_words, 100),
      sample_copy: str(b.sample_copy, 12000), notes: str(b.notes, 4000),
      updated_at: new Date().toISOString(),
    },
  }
}
async function clearOtherDefaults(id) {
  await supabaseAdmin.from('mkt_brand_voices').update({ is_default: false }).neq('id', id).eq('is_default', true)
}

router.get('/voices', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('mkt_brand_voices').select('*').order('is_default', { ascending: false }).order('name')
  if (error) return fail(res, error, 'voices')
  res.json({ voices: data || [] })
})
router.post('/voices', async (req, res) => {
  try {
    const { row, error: vErr } = voiceRow(req.body || {})
    if (vErr) return res.status(400).json({ error: vErr })
    const { data, error } = await supabaseAdmin.from('mkt_brand_voices').insert(row).select('*').single()
    if (error) throw error
    if (data.is_default) await clearOtherDefaults(data.id)
    res.json({ voice: data })
  } catch (e) { fail(res, e, 'voice create') }
})
router.patch('/voices/:id', async (req, res) => {
  try {
    const { row, error: vErr } = voiceRow(req.body || {})
    if (vErr) return res.status(400).json({ error: vErr })
    const { data, error } = await supabaseAdmin.from('mkt_brand_voices').update(row).eq('id', req.params.id).select('*').single()
    if (error) throw error
    if (data.is_default) await clearOtherDefaults(data.id)
    res.json({ voice: data })
  } catch (e) { fail(res, e, 'voice update') }
})
router.delete('/voices/:id', async (req, res) => {
  const { error } = await supabaseAdmin.from('mkt_brand_voices').delete().eq('id', req.params.id)
  if (error) return fail(res, error, 'voice delete')
  res.json({ ok: true })
})

// ---------- Copy generator ----------

router.post('/copy/generate', async (req, res) => {
  try {
    const { voice_id, format, brief } = req.body || {}
    if (!h.COPY_FORMATS[format]) return res.status(400).json({ error: 'Pick a format' })
    const variations = Math.max(1, Math.min(6, parseInt(req.body.variations, 10) || 3))
    let q = supabaseAdmin.from('mkt_brand_voices').select('*')
    q = voice_id ? q.eq('id', voice_id) : q.eq('is_default', true)
    const { data: voice } = await q.limit(1).maybeSingle()
    const cleanBrief = Object.fromEntries(Object.entries(brief || {}).map(([k, v]) => [k, str(String(v ?? ''), 4000)]).filter(([, v]) => v))
    const output = await generateCopy({ voice, format, brief: cleanBrief, variations })
    const flagged = output.variations.map(v => h.overLimits(format, v))
    const { data: saved, error } = await supabaseAdmin.from('mkt_copy_generations')
      .insert({ voice_id: voice?.id || null, format, brief: { ...cleanBrief, variations }, output, created_by: req.staff.id })
      .select('*').single()
    if (error) throw error
    res.json({ generation: saved, flagged })
  } catch (e) { fail(res, e, 'copy generate') }
})

router.get('/copy/history', async (req, res) => {
  let q = supabaseAdmin.from('mkt_copy_generations').select('*').order('created_at', { ascending: false }).limit(100)
  if (req.query.favorites === '1') q = q.eq('favorite', true)
  if (h.COPY_FORMATS[req.query.format]) q = q.eq('format', req.query.format)
  const { data, error } = await q
  if (error) return fail(res, error, 'copy history')
  res.json({ generations: data || [] })
})
router.patch('/copy/:id', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('mkt_copy_generations').update({ favorite: !!req.body?.favorite }).eq('id', req.params.id).select('*').single()
  if (error) return fail(res, error, 'copy favorite')
  res.json({ generation: data })
})
router.delete('/copy/:id', async (req, res) => {
  const { error } = await supabaseAdmin.from('mkt_copy_generations').delete().eq('id', req.params.id)
  if (error) return fail(res, error, 'copy delete')
  res.json({ ok: true })
})

// ---------- Overview ----------

router.get('/overview', async (req, res) => {
  try {
    // The clubs' day, not UTC's: after 4pm Pacific UTC is already tomorrow.
    const pacific = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
    const today = pacific(Date.now())
    const monthStart = today.slice(0, 8) + '01'
    const in14 = pacific(Date.now() + 14 * 86400000)
    const [budgetQ, expQ, upcoming, needs, tasks, spend] = await Promise.all([
      supabaseAdmin.from('mkt_budget_lines').select('amount').eq('month', monthStart),
      supabaseAdmin.from('mkt_expenses').select('amount').gte('spent_on', monthStart).lte('spent_on', today),
      calendarItems(today, in14),
      supabaseAdmin.from('marketing_needs').select('id, title, kind, status, priority, due_date').neq('status', 'done').order('due_date', { ascending: true, nullsFirst: false }).limit(8),
      supabaseAdmin.from('project_tasks').select('id, title, status, priority, due_date').in('status', ['not_started', 'in_progress']).not('due_date', 'is', null).order('due_date').limit(8),
      adSpend(monthStart, today).catch(() => ({ rows: [], meta: false, google: false })),
    ])
    const sum = (rows, f = 'amount') => h.round2((rows || []).reduce((t, r) => t + Number(r[f] || 0), 0))
    const metaSpend = sum(spend.rows.filter(r => r.source === 'meta'), 'spend')
    const googleSpend = sum(spend.rows.filter(r => r.source === 'google'), 'spend')
    const otherSpend = sum(expQ.data)
    // Starts today or later, plus anything still running (a camp that began
    // last week). Open items first within a day; done ones still show, ticked.
    const DONE = new Set(['complete', 'completed', 'done', 'posted', 'skipped'])
    const events = [
      ...upcoming.events.map(e => ({ ...e, source: 'calendar' })),
      ...upcoming.overlays.filter(o => o.source !== 'google_ads'),
    ].filter(e => e.starts_at && (e.starts_at.slice(0, 10) >= today || (e.ends_at && e.ends_at.slice(0, 10) >= today)))
      .map(e => ({ ...e, done: DONE.has(e.status), occurrence: e.occurrence || e.source }))
      .sort((a, b) => a.starts_at.slice(0, 10).localeCompare(b.starts_at.slice(0, 10)) || (a.done - b.done) || a.starts_at.localeCompare(b.starts_at))
      .slice(0, 14)
    res.json({
      month: today.slice(0, 7),
      budget: sum(budgetQ.data),
      spend: { meta: metaSpend, google: googleSpend, other: otherSpend, total: h.round2(metaSpend + googleSpend + otherSpend) },
      connections: { meta: spend.meta, google: spend.google, ai: aiReady() },
      upcoming: events,
      needs: needs.data || [],
      tasks: tasks.data || [],
    })
  } catch (e) { fail(res, e, 'overview') }
})

module.exports = router
