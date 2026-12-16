// Turns one Meta Insights row into the flat metrics the Marketing Ads Manager
// shows. Pure, so it is unit tested (metaMetrics.test.js).
//
// Leads are Meta's 'lead' action, the same count Reporting → Meta Ads uses, so
// the two screens never disagree.

const INSIGHT_FIELDS = [
  'spend', 'impressions', 'reach', 'frequency', 'cpm', 'ctr', 'cpc', 'clicks',
  'inline_link_clicks', 'inline_link_click_ctr', 'cost_per_inline_link_click',
  'actions', 'cost_per_action_type', 'video_thruplay_watched_actions',
  'video_p25_watched_actions', 'video_p100_watched_actions', 'purchase_roas',
].join(',')

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
function actionValue(list, ...types) {
  for (const t of types) {
    const hit = (list || []).find(a => a.action_type === t)
    if (hit) return num(hit.value)
  }
  return 0
}
const per = (a, b) => (b ? a / b : null)

function parseInsight(row = {}) {
  const spend = num(row.spend)
  const impressions = num(row.impressions)
  const reach = num(row.reach)
  const linkClicks = num(row.inline_link_clicks) || actionValue(row.actions, 'link_click')
  const leads = actionValue(row.actions, 'lead')
  const purchases = actionValue(row.actions, 'purchase', 'offsite_conversion.fb_pixel_purchase', 'omni_purchase')
  const lpv = actionValue(row.actions, 'landing_page_view')
  const plays = actionValue(row.actions, 'video_view')
  const thruplays = actionValue(row.video_thruplay_watched_actions, 'video_view')
  const registrations = actionValue(row.actions, 'complete_registration', 'offsite_conversion.fb_pixel_complete_registration')
  const checkouts = actionValue(row.actions, 'initiate_checkout', 'offsite_conversion.fb_pixel_initiate_checkout')
  const engagement = actionValue(row.actions, 'post_engagement')
  const roas = actionValue(row.purchase_roas, 'omni_purchase', 'offsite_conversion.fb_pixel_purchase')
  return {
    spend, impressions, reach,
    frequency: reach ? impressions / reach : num(row.frequency) || null,
    cpm: impressions ? (spend / impressions) * 1000 : null,
    clicks: num(row.clicks),
    ctr: impressions ? num(row.clicks) / impressions : null,
    cpc: per(spend, num(row.clicks)),
    link_clicks: linkClicks,
    link_ctr: impressions ? linkClicks / impressions : null,
    cost_per_link_click: per(spend, linkClicks),
    landing_page_views: lpv,
    cost_per_lpv: per(spend, lpv),
    leads,
    cost_per_lead: per(spend, leads),
    lead_rate: linkClicks ? leads / linkClicks : null,
    purchases,
    cost_per_purchase: per(spend, purchases),
    registrations,
    checkouts,
    video_plays: plays,
    thruplays,
    hook_rate: impressions ? plays / impressions : null,
    hold_rate: plays ? thruplays / plays : null,
    cost_per_thruplay: per(spend, thruplays),
    engagement,
    roas: roas || null,
  }
}

// Additive metrics sum; every ratio is recomputed from the sums so a total row
// never averages averages. Reach does NOT add across rows (people overlap), so
// a summed reach is marked approximate by the caller.
const ADDITIVE = ['spend', 'impressions', 'reach', 'clicks', 'link_clicks', 'landing_page_views', 'leads', 'purchases', 'registrations', 'checkouts', 'video_plays', 'thruplays', 'engagement']
function sumMetrics(list) {
  const t = Object.fromEntries(ADDITIVE.map(k => [k, 0]))
  for (const m of list) for (const k of ADDITIVE) t[k] += num(m[k])
  return {
    ...t,
    frequency: t.reach ? t.impressions / t.reach : null,
    cpm: t.impressions ? (t.spend / t.impressions) * 1000 : null,
    ctr: t.impressions ? t.clicks / t.impressions : null,
    cpc: per(t.spend, t.clicks),
    link_ctr: t.impressions ? t.link_clicks / t.impressions : null,
    cost_per_link_click: per(t.spend, t.link_clicks),
    cost_per_lpv: per(t.spend, t.landing_page_views),
    cost_per_lead: per(t.spend, t.leads),
    lead_rate: t.link_clicks ? t.leads / t.link_clicks : null,
    cost_per_purchase: per(t.spend, t.purchases),
    hook_rate: t.impressions ? t.video_plays / t.impressions : null,
    hold_rate: t.video_plays ? t.thruplays / t.video_plays : null,
    cost_per_thruplay: per(t.spend, t.thruplays),
    roas: null,
  }
}

// The breakdowns Meta supports that the screen offers. Each maps to the
// Insights `breakdowns` param.
const BREAKDOWNS = {
  age: 'age',
  gender: 'gender',
  age_gender: 'age,gender',
  platform: 'publisher_platform',
  placement: 'publisher_platform,platform_position',
  device: 'impression_device',
  region: 'region',
  hour: 'hourly_stats_aggregated_by_advertiser_time_zone',
}
function breakdownLabel(key, row) {
  switch (key) {
    case 'age_gender': return `${row.age || '?'} · ${row.gender || '?'}`
    case 'placement': return `${row.publisher_platform || '?'} · ${String(row.platform_position || '?').replace(/_/g, ' ')}`
    case 'platform': return row.publisher_platform || '?'
    case 'device': return String(row.impression_device || '?').replace(/_/g, ' ')
    case 'hour': return String(row.hourly_stats_aggregated_by_advertiser_time_zone || '?').slice(0, 5)
    default: return row[BREAKDOWNS[key]] || '?'
  }
}

function pctChange(cur, prev) {
  if (cur == null || prev == null || prev === 0) return null
  return (cur - prev) / Math.abs(prev)
}

module.exports = { INSIGHT_FIELDS, parseInsight, sumMetrics, BREAKDOWNS, breakdownLabel, pctChange }
