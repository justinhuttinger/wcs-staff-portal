// Google Ads API (REST) for the Marketing instance's Ads Manager.
//
// Configuration, all from the environment:
//   GOOGLE_ADS_DEVELOPER_TOKEN   developer token from the Google Ads API Center
//   GOOGLE_ADS_CLIENT_ID         OAuth client (falls back to GOOGLE_BUSINESS_CLIENT_ID)
//   GOOGLE_ADS_CLIENT_SECRET     OAuth secret (falls back to GOOGLE_BUSINESS_CLIENT_SECRET)
//   GOOGLE_ADS_REFRESH_TOKEN     refresh token with the https://www.googleapis.com/auth/adwords scope
//   GOOGLE_ADS_CUSTOMER_ID       the ad account to manage (digits, dashes allowed)
//   GOOGLE_ADS_LOGIN_CUSTOMER_ID manager (MCC) account id, when access is through one
//   GOOGLE_ADS_API_VERSION       e.g. v22; Google retires a version about a year after release
'use strict'

const API_VERSION = process.env.GOOGLE_ADS_API_VERSION || 'v22'
const BASE = `https://googleads.googleapis.com/${API_VERSION}`

const digits = (s) => String(s || '').replace(/\D/g, '')

function config() {
  return {
    developerToken: process.env.GOOGLE_ADS_DEVELOPER_TOKEN,
    clientId: process.env.GOOGLE_ADS_CLIENT_ID || process.env.GOOGLE_BUSINESS_CLIENT_ID,
    clientSecret: process.env.GOOGLE_ADS_CLIENT_SECRET || process.env.GOOGLE_BUSINESS_CLIENT_SECRET,
    refreshToken: process.env.GOOGLE_ADS_REFRESH_TOKEN,
    customerId: digits(process.env.GOOGLE_ADS_CUSTOMER_ID),
    loginCustomerId: digits(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID),
  }
}

function missingConfig() {
  const c = config()
  const missing = []
  if (!c.developerToken) missing.push('GOOGLE_ADS_DEVELOPER_TOKEN')
  if (!c.clientId) missing.push('GOOGLE_ADS_CLIENT_ID')
  if (!c.clientSecret) missing.push('GOOGLE_ADS_CLIENT_SECRET')
  if (!c.refreshToken) missing.push('GOOGLE_ADS_REFRESH_TOKEN')
  if (!c.customerId) missing.push('GOOGLE_ADS_CUSTOMER_ID')
  return missing
}

function notConfigured() {
  const e = new Error('Google Ads is not connected yet')
  e.status = 412
  e.code = 'google_ads_not_configured'
  e.missing = missingConfig()
  return e
}

let tokenCache = { token: null, expires: 0 }
async function accessToken() {
  if (tokenCache.token && tokenCache.expires > Date.now() + 60_000) return tokenCache.token
  const c = config()
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: c.clientId, client_secret: c.clientSecret,
      refresh_token: c.refreshToken, grant_type: 'refresh_token',
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    const e = new Error('Google sign-in for Ads failed: ' + (data.error_description || data.error || res.status))
    e.status = 502
    throw e
  }
  tokenCache = { token: data.access_token, expires: Date.now() + (data.expires_in || 3600) * 1000 }
  return tokenCache.token
}

async function call(path, body) {
  if (missingConfig().length) throw notConfigured()
  const c = config()
  const headers = {
    Authorization: 'Bearer ' + await accessToken(),
    'developer-token': c.developerToken,
    'Content-Type': 'application/json',
  }
  if (c.loginCustomerId) headers['login-customer-id'] = c.loginCustomerId
  const res = await fetch(`${BASE}/customers/${c.customerId}/${path}`, { method: 'POST', headers, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const detail = data?.error?.details?.[0]?.errors?.[0]?.message || data?.error?.message || `HTTP ${res.status}`
    const e = new Error('Google Ads: ' + detail)
    e.status = res.status >= 400 && res.status < 500 ? 400 : 502
    throw e
  }
  return data
}

// Run a GAQL query, following page tokens.
async function search(query) {
  const rows = []
  let pageToken
  for (let i = 0; i < 50; i++) {
    const data = await call('googleAds:search', pageToken ? { query, pageToken } : { query })
    rows.push(...(data.results || []))
    pageToken = data.nextPageToken
    if (!pageToken) break
  }
  return rows
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
function dateClause(start, end) {
  if (!DATE_RE.test(start || '') || !DATE_RE.test(end || '')) {
    const e = new Error('start and end must be YYYY-MM-DD'); e.status = 400; throw e
  }
  return `segments.date BETWEEN '${start}' AND '${end}'`
}

const micros = (v) => Number(v || 0) / 1e6

function metricsOf(m = {}) {
  const cost = micros(m.costMicros)
  const clicks = Number(m.clicks || 0)
  const conversions = Number(m.conversions || 0)
  return {
    spend: cost,
    impressions: Number(m.impressions || 0),
    clicks,
    conversions,
    ctr: Number(m.ctr || 0),
    cpc: clicks ? cost / clicks : null,
    cost_per_conversion: conversions ? cost / conversions : null,
  }
}

async function listCampaigns(start, end) {
  const rows = await search(`
    SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type,
           campaign.bidding_strategy_type, campaign.start_date, campaign.end_date,
           campaign_budget.resource_name, campaign_budget.amount_micros, campaign_budget.explicitly_shared,
           metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.ctr
    FROM campaign
    WHERE ${dateClause(start, end)} AND campaign.status != 'REMOVED'
    ORDER BY metrics.cost_micros DESC`)
  // Campaigns with no traffic in the range are not returned by a segmented
  // query, so list every live campaign too and merge.
  const all = await search(`
    SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type,
           campaign.bidding_strategy_type, campaign.start_date, campaign.end_date,
           campaign_budget.resource_name, campaign_budget.amount_micros, campaign_budget.explicitly_shared
    FROM campaign WHERE campaign.status != 'REMOVED'`)
  const byId = new Map()
  for (const r of [...all, ...rows]) {
    const id = String(r.campaign?.id)
    const prev = byId.get(id)
    byId.set(id, {
      id,
      name: r.campaign?.name,
      status: r.campaign?.status,
      channel_type: r.campaign?.advertisingChannelType,
      bidding: r.campaign?.biddingStrategyType,
      start_date: r.campaign?.startDate || null,
      end_date: r.campaign?.endDate || null,
      budget_resource: r.campaignBudget?.resourceName || null,
      daily_budget: r.campaignBudget?.amountMicros != null ? micros(r.campaignBudget.amountMicros) : null,
      budget_shared: !!r.campaignBudget?.explicitlyShared,
      ...(r.metrics ? metricsOf(r.metrics) : (prev ? {} : metricsOf())),
    })
  }
  return [...byId.values()].sort((a, b) => b.spend - a.spend)
}

async function listAdGroups(campaignId, start, end) {
  const id = digits(campaignId)
  if (!id) { const e = new Error('campaign id required'); e.status = 400; throw e }
  const rows = await search(`
    SELECT ad_group.id, ad_group.name, ad_group.status, ad_group.cpc_bid_micros,
           metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.ctr
    FROM ad_group
    WHERE campaign.id = ${id} AND ${dateClause(start, end)} AND ad_group.status != 'REMOVED'`)
  return rows.map(r => ({
    id: String(r.adGroup?.id), name: r.adGroup?.name, status: r.adGroup?.status,
    cpc_bid: r.adGroup?.cpcBidMicros != null ? micros(r.adGroup.cpcBidMicros) : null,
    ...metricsOf(r.metrics),
  }))
}

async function listKeywords(campaignId, start, end) {
  const id = digits(campaignId)
  const rows = await search(`
    SELECT ad_group.id, ad_group_criterion.criterion_id, ad_group_criterion.keyword.text,
           ad_group_criterion.keyword.match_type, ad_group_criterion.status,
           metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.ctr
    FROM keyword_view
    WHERE campaign.id = ${id} AND ${dateClause(start, end)} AND ad_group_criterion.status != 'REMOVED'
    ORDER BY metrics.cost_micros DESC`)
  return rows.map(r => ({
    ad_group_id: String(r.adGroup?.id),
    id: String(r.adGroupCriterion?.criterionId),
    text: r.adGroupCriterion?.keyword?.text,
    match_type: r.adGroupCriterion?.keyword?.matchType,
    status: r.adGroupCriterion?.status,
    ...metricsOf(r.metrics),
  }))
}

async function daily(start, end) {
  const rows = await search(`
    SELECT segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions
    FROM customer WHERE ${dateClause(start, end)} ORDER BY segments.date`)
  return rows.map(r => ({ date: r.segments?.date, ...metricsOf(r.metrics) }))
}

// Spend per campaign per month, for budgeting and reporting.
async function monthlyCampaignSpend(start, end) {
  const rows = await search(`
    SELECT segments.month, campaign.name, metrics.cost_micros, metrics.clicks, metrics.conversions
    FROM campaign WHERE ${dateClause(start, end)} AND metrics.cost_micros > 0`)
  return rows.map(r => ({
    month: String(r.segments?.month || '').slice(0, 7),
    campaign: r.campaign?.name || '',
    spend: micros(r.metrics?.costMicros),
    clicks: Number(r.metrics?.clicks || 0),
    conversions: Number(r.metrics?.conversions || 0),
  }))
}

const STATUSES = new Set(['ENABLED', 'PAUSED'])
function checkStatus(status) {
  if (!STATUSES.has(status)) { const e = new Error('status must be ENABLED or PAUSED'); e.status = 400; throw e }
}

async function setCampaignStatus(campaignId, status) {
  checkStatus(status)
  const c = config()
  return call('campaigns:mutate', {
    operations: [{ update: { resourceName: `customers/${c.customerId}/campaigns/${digits(campaignId)}`, status }, updateMask: 'status' }],
  })
}

async function setAdGroupStatus(adGroupId, status) {
  checkStatus(status)
  const c = config()
  return call('adGroups:mutate', {
    operations: [{ update: { resourceName: `customers/${c.customerId}/adGroups/${digits(adGroupId)}`, status }, updateMask: 'status' }],
  })
}

async function setKeywordStatus(adGroupId, criterionId, status) {
  checkStatus(status)
  const c = config()
  return call('adGroupCriteria:mutate', {
    operations: [{ update: { resourceName: `customers/${c.customerId}/adGroupCriteria/${digits(adGroupId)}~${digits(criterionId)}`, status }, updateMask: 'status' }],
  })
}

// Daily budget in dollars. Only the campaign's own budget resource is accepted
// (the caller passes the resource name list_campaigns returned).
async function setDailyBudget(budgetResource, dollars) {
  const c = config()
  const amount = Number(dollars)
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
    const e = new Error('Daily budget must be between $1 and $100,000'); e.status = 400; throw e
  }
  if (!new RegExp(`^customers/${c.customerId}/campaignBudgets/\\d+$`).test(String(budgetResource || ''))) {
    const e = new Error('Unknown budget'); e.status = 400; throw e
  }
  return call('campaignBudgets:mutate', {
    operations: [{ update: { resourceName: budgetResource, amountMicros: String(Math.round(amount * 100) * 10000) }, updateMask: 'amount_micros' }],
  })
}

module.exports = {
  API_VERSION, missingConfig, listCampaigns, listAdGroups, listKeywords, daily, monthlyCampaignSpend,
  setCampaignStatus, setAdGroupStatus, setKeywordStatus, setDailyBudget, metricsOf,
}
