// Read side of the Marketing instance's Meta Ads Manager: every campaign, ad
// set and ad with full performance for a window (plus the window before it),
// a daily trend and audience breakdowns. Writes (pause, budgets) go through
// the existing /meta-ads-manager routes so there is one place that edits the
// ad account.

const { INSIGHT_FIELDS, parseInsight, sumMetrics, BREAKDOWNS, breakdownLabel } = require('../lib/metaMetrics')

const META_API = 'https://graph.facebook.com/v21.0'
const TTL_MS = 5 * 60 * 1000
const cache = new Map()

function config() {
  const token = process.env.META_ACCESS_TOKEN
  const raw = process.env.META_AD_ACCOUNT_ID
  if (!token || !raw) {
    const e = new Error('Meta Ads is not connected (META_ACCESS_TOKEN / META_AD_ACCOUNT_ID)')
    e.status = 412
    throw e
  }
  return { token, accountId: raw.startsWith('act_') ? raw : `act_${raw}` }
}

async function getJson(url) {
  const res = await fetch(url)
  const body = await res.json()
  if (body.error) {
    const e = new Error('Meta: ' + (body.error.error_user_msg || body.error.message || 'API error'))
    e.status = 502
    throw e
  }
  return body
}

async function fetchAll(path, params, token) {
  const url = new URL(META_API + path)
  url.searchParams.set('access_token', token)
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
  const rows = []
  let next = url.toString()
  for (let i = 0; next && i < 40; i++) {
    const body = await getJson(next)
    rows.push(...(body.data || []))
    next = body.paging?.next
  }
  return rows
}

async function cached(key, fn) {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value
  const value = await fn()
  cache.set(key, { at: Date.now(), value })
  if (cache.size > 300) cache.delete(cache.keys().next().value)
  return value
}
function clearCache() { cache.clear() }

const ENTITY = {
  campaign: {
    edge: 'campaigns',
    fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget,budget_remaining,bid_strategy,start_time,stop_time,created_time',
    idField: 'campaign_id', nameField: 'campaign_name',
    statuses: ['ACTIVE', 'PAUSED', 'IN_PROCESS', 'WITH_ISSUES'],
  },
  adset: {
    edge: 'adsets',
    fields: 'id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,budget_remaining,optimization_goal,billing_event,bid_strategy,bid_amount,start_time,end_time,created_time',
    idField: 'adset_id', nameField: 'adset_name',
    statuses: ['ACTIVE', 'PAUSED', 'CAMPAIGN_PAUSED', 'IN_PROCESS', 'WITH_ISSUES'],
  },
  ad: {
    edge: 'ads',
    fields: 'id,name,campaign_id,adset_id,status,effective_status,created_time,creative{id,title,body,thumbnail_url,image_url,object_type,call_to_action_type,effective_object_story_id}',
    idField: 'ad_id', nameField: 'ad_name',
    statuses: ['ACTIVE', 'PAUSED', 'CAMPAIGN_PAUSED', 'ADSET_PAUSED', 'IN_PROCESS', 'WITH_ISSUES', 'PENDING_REVIEW', 'DISAPPROVED'],
  },
}
const money = v => (v == null || v === '' ? null : Number(v) / 100)

// Rows for one level, filtered to a parent when given. Every object that spent
// in the window appears (even if now paused or archived: it still cost money),
// plus every live object with no spend yet so it can be managed here.
async function levelRows({ level, start, end, campaignId, adsetId }) {
  const { token, accountId } = config()
  const L = ENTITY[level]
  if (!L) throw Object.assign(new Error('level must be campaign, adset or ad'), { status: 400 })
  const key = ['rows', level, start, end, campaignId || '', adsetId || ''].join('|')
  return cached(key, async () => {
    const filtering = []
    if (campaignId) filtering.push({ field: 'campaign.id', operator: 'EQUAL', value: campaignId })
    if (adsetId) filtering.push({ field: 'adset.id', operator: 'EQUAL', value: adsetId })
    const [entities, insights] = await Promise.all([
      fetchAll(`/${accountId}/${L.edge}`, {
        fields: L.fields, limit: 500,
        effective_status: L.statuses,
        ...(filtering.length ? { filtering } : {}),
      }, token),
      fetchAll(`/${accountId}/insights`, {
        // Meta rejects a field named twice, and campaign_id/adset_id are both the
        // level's own id and a parent id, so the list is de-duplicated.
        level, fields: [...new Set([L.idField, L.nameField, 'campaign_id', 'campaign_name', 'adset_id', 'adset_name', ...INSIGHT_FIELDS.split(',')])].join(','),
        time_range: { since: start, until: end }, limit: 500,
        ...(filtering.length ? { filtering } : {}),
      }, token),
    ])
    const byId = new Map(entities.map(e => [e.id, e]))
    const seen = new Set()
    const rows = []
    for (const ins of insights) {
      const id = ins[L.idField]
      seen.add(id)
      rows.push(shape(level, id, byId.get(id), ins))
    }
    for (const e of entities) {
      if (seen.has(e.id)) continue
      // Paused campaigns and ad sets with no spend stay listed so they can be
      // turned back on; paused ads would bury the live ones, so they do not.
      const live = ['ACTIVE', 'IN_PROCESS', 'WITH_ISSUES', 'PENDING_REVIEW'].includes(e.effective_status)
      if (!live && !(level !== 'ad' && e.effective_status === 'PAUSED')) continue
      rows.push(shape(level, e.id, e, null))
    }
    rows.sort((a, b) => b.metrics.spend - a.metrics.spend || String(a.name).localeCompare(String(b.name)))
    return rows
  })
}

function shape(level, id, e, ins) {
  const L = ENTITY[level]
  return {
    id,
    level,
    name: e?.name || ins?.[L.nameField] || id,
    campaign_id: e?.campaign_id || ins?.campaign_id || (level === 'campaign' ? id : null),
    campaign_name: ins?.campaign_name || null,
    adset_id: e?.adset_id || ins?.adset_id || (level === 'adset' ? id : null),
    adset_name: ins?.adset_name || null,
    status: e?.status || null,
    effective_status: e?.effective_status || 'ARCHIVED',
    objective: e?.objective || null,
    optimization_goal: e?.optimization_goal || null,
    bid_strategy: e?.bid_strategy || null,
    daily_budget: money(e?.daily_budget),
    lifetime_budget: money(e?.lifetime_budget),
    budget_remaining: money(e?.budget_remaining),
    start_time: e?.start_time || null,
    stop_time: e?.stop_time || e?.end_time || null,
    created_time: e?.created_time || null,
    creative: e?.creative ? {
      title: e.creative.title || null, body: e.creative.body || null,
      thumbnail_url: e.creative.thumbnail_url || e.creative.image_url || null,
      object_type: e.creative.object_type || null, cta: e.creative.call_to_action_type || null,
      post_id: e.creative.effective_object_story_id || null,
    } : null,
    metrics: parseInsight(ins || {}),
  }
}

// The same level for the window before, keyed by id, metrics only.
async function previousMetrics(args) {
  const rows = await levelRows(args)
  return Object.fromEntries(rows.map(r => [r.id, r.metrics]))
}

async function accountTotals({ start, end, objectId }) {
  const { token, accountId } = config()
  return cached(['totals', start, end, objectId || ''].join('|'), async () => {
    const rows = await fetchAll(`/${objectId || accountId}/insights`, { fields: INSIGHT_FIELDS, time_range: { since: start, until: end } }, token)
    return rows[0] ? parseInsight(rows[0]) : sumMetrics([])
  })
}

async function daily({ start, end, objectId }) {
  const { token, accountId } = config()
  return cached(['daily', start, end, objectId || ''].join('|'), async () => {
    const rows = await fetchAll(`/${objectId || accountId}/insights`, {
      fields: INSIGHT_FIELDS, time_range: { since: start, until: end }, time_increment: 1, limit: 500,
    }, token)
    return rows.map(r => ({ day: r.date_start, ...parseInsight(r) }))
  })
}

async function breakdown({ start, end, objectId, by }) {
  if (!BREAKDOWNS[by]) throw Object.assign(new Error('Unknown breakdown'), { status: 400 })
  const { token, accountId } = config()
  return cached(['bd', start, end, objectId || '', by].join('|'), async () => {
    const rows = await fetchAll(`/${objectId || accountId}/insights`, {
      fields: INSIGHT_FIELDS, time_range: { since: start, until: end }, breakdowns: BREAKDOWNS[by], limit: 500,
    }, token)
    return rows.map(r => ({ label: breakdownLabel(by, r), ...parseInsight(r) })).sort((a, b) => b.spend - a.spend)
  })
}

module.exports = { levelRows, previousMetrics, accountTotals, daily, breakdown, clearCache, config }
