// The rules behind the Meta campaign builder, kept apart from the screens so
// they can be tested: which goals and destinations each objective allows, how
// the builder's audience and placements become Meta's targeting spec, and what
// each step still needs before it can publish.

export const OBJECTIVES = [
  { value: 'OUTCOME_LEADS', label: 'Leads', hint: 'Instant forms, website sign-ups or calls' },
  { value: 'OUTCOME_TRAFFIC', label: 'Traffic', hint: 'Send people to a page on the website' },
  { value: 'OUTCOME_AWARENESS', label: 'Awareness', hint: 'Reach as many people nearby as possible' },
  { value: 'OUTCOME_ENGAGEMENT', label: 'Engagement', hint: 'Video views, post reactions, messages' },
  { value: 'OUTCOME_SALES', label: 'Sales', hint: 'Purchases and memberships on the website' },
]

// Where the result happens ("conversion location" in Ads Manager), by objective.
// Each carries the goals Meta allows there and the destination_type it needs.
export const CONVERSIONS = {
  OUTCOME_LEADS: [
    { value: 'FORM', label: 'Instant form', hint: 'A form opens inside Facebook or Instagram; no website needed', destination: 'ON_AD', needs: 'page',
      goals: [{ value: 'LEAD_GENERATION', label: 'Maximize number of leads' }, { value: 'QUALITY_LEAD', label: 'Maximize number of conversion leads' }] },
    { value: 'WEBSITE', label: 'Website', hint: 'Sign-ups on the website, counted by the pixel', destination: 'WEBSITE', needs: 'pixel',
      goals: [{ value: 'OFFSITE_CONVERSIONS', label: 'Maximize number of conversions' }, { value: 'LANDING_PAGE_VIEWS', label: 'Maximize landing page views' }, { value: 'LINK_CLICKS', label: 'Maximize link clicks' }] },
    { value: 'CALLS', label: 'Calls', hint: 'People tap to call the club', destination: 'PHONE_CALL', needs: 'page',
      goals: [{ value: 'QUALITY_CALL', label: 'Maximize number of calls' }] },
  ],
  OUTCOME_TRAFFIC: [
    { value: 'WEBSITE', label: 'Website', destination: 'WEBSITE',
      goals: [{ value: 'LANDING_PAGE_VIEWS', label: 'Maximize landing page views' }, { value: 'LINK_CLICKS', label: 'Maximize link clicks' }, { value: 'REACH', label: 'Maximize daily unique reach' }, { value: 'IMPRESSIONS', label: 'Maximize impressions' }] },
  ],
  OUTCOME_AWARENESS: [
    { value: 'NONE', label: 'On the ad', destination: null,
      goals: [{ value: 'REACH', label: 'Maximize reach' }, { value: 'IMPRESSIONS', label: 'Maximize impressions' }, { value: 'AD_RECALL_LIFT', label: 'Maximize ad recall lift' }, { value: 'THRUPLAY', label: 'Maximize ThruPlay views' }] },
  ],
  OUTCOME_ENGAGEMENT: [
    { value: 'VIDEO', label: 'Video views', destination: 'ON_VIDEO',
      goals: [{ value: 'THRUPLAY', label: 'Maximize ThruPlay views' }, { value: 'TWO_SECOND_CONTINUOUS_VIDEO_VIEWS', label: 'Maximize 2-second video views' }] },
    { value: 'POST', label: 'On your ad', destination: 'ON_POST',
      goals: [{ value: 'POST_ENGAGEMENT', label: 'Maximize engagement with a post' }, { value: 'IMPRESSIONS', label: 'Maximize impressions' }, { value: 'REACH', label: 'Maximize reach' }] },
    { value: 'WEBSITE', label: 'Website', destination: 'WEBSITE', needs: 'pixel',
      goals: [{ value: 'OFFSITE_CONVERSIONS', label: 'Maximize conversions' }, { value: 'LANDING_PAGE_VIEWS', label: 'Maximize landing page views' }] },
  ],
  OUTCOME_SALES: [
    { value: 'WEBSITE', label: 'Website', destination: 'WEBSITE', needs: 'pixel',
      goals: [{ value: 'OFFSITE_CONVERSIONS', label: 'Maximize number of conversions' }, { value: 'VALUE', label: 'Maximize value of conversions' }, { value: 'LINK_CLICKS', label: 'Maximize link clicks' }] },
  ],
}

export const PIXEL_EVENTS = [
  { value: 'LEAD', label: 'Lead' },
  { value: 'COMPLETE_REGISTRATION', label: 'Complete registration' },
  { value: 'SCHEDULE', label: 'Schedule' },
  { value: 'CONTACT', label: 'Contact' },
  { value: 'SUBMIT_APPLICATION', label: 'Submit application' },
  { value: 'START_TRIAL', label: 'Start trial' },
  { value: 'SUBSCRIBE', label: 'Subscribe' },
  { value: 'PURCHASE', label: 'Purchase' },
]

export const BID_STRATEGIES = [
  { value: 'LOWEST_COST_WITHOUT_CAP', label: 'Highest volume', hint: 'Spend the budget for the most results' },
  { value: 'COST_CAP', label: 'Cost per result goal', hint: 'Keep the average cost near a target', amount: 'Target cost per result' },
  { value: 'LOWEST_COST_WITH_BID_CAP', label: 'Bid cap', hint: 'Never bid above an amount', amount: 'Maximum bid' },
]

export const SPECIAL_CATEGORIES = [
  { value: 'EMPLOYMENT', label: 'Employment' },
  { value: 'HOUSING', label: 'Housing' },
  { value: 'CREDIT', label: 'Financial products' },
  { value: 'ISSUES_ELECTIONS_POLITICS', label: 'Social issues, elections or politics' },
]

export const ATTRIBUTION = [
  { value: '7c1v', label: '7-day click or 1-day view', spec: [{ event_type: 'CLICK_THROUGH', window_days: 7 }, { event_type: 'VIEW_THROUGH', window_days: 1 }] },
  { value: '7c', label: '7-day click', spec: [{ event_type: 'CLICK_THROUGH', window_days: 7 }] },
  { value: '1c1v', label: '1-day click or 1-day view', spec: [{ event_type: 'CLICK_THROUGH', window_days: 1 }, { event_type: 'VIEW_THROUGH', window_days: 1 }] },
  { value: '1c', label: '1-day click', spec: [{ event_type: 'CLICK_THROUGH', window_days: 1 }] },
]

export const CTAS = [
  'SIGN_UP', 'LEARN_MORE', 'GET_OFFER', 'BOOK_NOW', 'APPLY_NOW', 'CONTACT_US', 'SUBSCRIBE', 'GET_QUOTE',
  'SHOP_NOW', 'CALL_NOW', 'SEND_MESSAGE', 'GET_DIRECTIONS', 'DOWNLOAD', 'WATCH_MORE', 'NO_BUTTON',
].map(v => ({ value: v, label: v === 'NO_BUTTON' ? 'No button' : v.toLowerCase().split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ') }))

export const PLACEMENT_GROUPS = [
  { platform: 'facebook', label: 'Facebook', key: 'facebook_positions', positions: [
    { value: 'feed', label: 'Feed' }, { value: 'profile_feed', label: 'Profile feed' }, { value: 'marketplace', label: 'Marketplace' },
    { value: 'video_feeds', label: 'Video feeds' }, { value: 'right_hand_column', label: 'Right column' }, { value: 'story', label: 'Stories' },
    { value: 'facebook_reels', label: 'Reels' }, { value: 'search', label: 'Search results' }, { value: 'instream_video', label: 'In-stream video' },
  ] },
  { platform: 'instagram', label: 'Instagram', key: 'instagram_positions', positions: [
    { value: 'stream', label: 'Feed' }, { value: 'profile_feed', label: 'Profile feed' }, { value: 'story', label: 'Stories' },
    { value: 'reels', label: 'Reels' }, { value: 'explore', label: 'Explore' }, { value: 'explore_home', label: 'Explore home' }, { value: 'ig_search', label: 'Search results' },
  ] },
  { platform: 'messenger', label: 'Messenger', key: 'messenger_positions', positions: [{ value: 'messenger_home', label: 'Inbox' }, { value: 'story', label: 'Stories' }] },
  { platform: 'audience_network', label: 'Audience Network', key: 'audience_network_positions', positions: [{ value: 'classic', label: 'Native, banner and interstitial' }, { value: 'rewarded_video', label: 'Rewarded videos' }] },
]

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function conversionFor(objective, value) {
  const list = CONVERSIONS[objective] || []
  return list.find(c => c.value === value) || list[0] || null
}

// Detailed targeting rows from /targetingsearch carry a type like "interests"
// or "behaviors"; Meta wants them grouped by that type inside flexible_spec.
export function groupDetailed(items) {
  const out = {}
  for (const it of items || []) {
    const type = it.type || 'interests'
    ;(out[type] = out[type] || []).push({ id: String(it.id), name: it.name })
  }
  return out
}

export function geoLocations(locations, locationTypes) {
  const geo = {}
  for (const g of locations || []) {
    if (g.type === 'city') (geo.cities = geo.cities || []).push({ key: g.key, radius: Number(g.radius) || 10, distance_unit: g.distance_unit || 'mile' })
    else if (g.type === 'region') (geo.regions = geo.regions || []).push({ key: g.key })
    else if (g.type === 'zip') (geo.zips = geo.zips || []).push({ key: g.key })
    else if (g.type === 'country') (geo.countries = geo.countries || []).push(g.key)
    else if (g.type === 'pin') (geo.custom_locations = geo.custom_locations || []).push({ latitude: g.latitude, longitude: g.longitude, radius: Number(g.radius) || 5, distance_unit: g.distance_unit || 'mile' })
  }
  if (locationTypes && locationTypes !== 'all') geo.location_types = locationTypes === 'home' ? ['home'] : ['recent']
  return geo
}

export function buildTargeting(audience = {}, placements = {}) {
  const a = audience
  const t = {
    geo_locations: geoLocations(a.locations, a.locationTypes),
    age_min: Number(a.ageMin) || 18,
    age_max: Number(a.ageMax) || 65,
  }
  if (a.gender === '1' || a.gender === '2') t.genders = [Number(a.gender)]
  const include = groupDetailed(a.detailed)
  if (Object.keys(include).length) t.flexible_spec = [include]
  const narrow = groupDetailed(a.narrow)
  if (Object.keys(narrow).length) t.flexible_spec = [...(t.flexible_spec || []), narrow]
  const exclude = groupDetailed(a.excludeDetailed)
  if (Object.keys(exclude).length) t.exclusions = exclude
  if ((a.languages || []).length) t.locales = a.languages.map(l => Number(l.key))
  if ((a.customInclude || []).length) t.custom_audiences = a.customInclude.map(id => ({ id }))
  if ((a.customExclude || []).length) t.excluded_custom_audiences = a.customExclude.map(id => ({ id }))
  t.targeting_automation = { advantage_audience: a.advantage ? 1 : 0 }

  if (placements && placements.auto === false) {
    const platforms = []
    for (const g of PLACEMENT_GROUPS) {
      const chosen = (placements.positions || {})[g.platform] || []
      if (chosen.length) { platforms.push(g.platform); t[g.key] = chosen }
    }
    t.publisher_platforms = platforms
    if ((placements.devices || []).length && placements.devices.length < 2) t.device_platforms = placements.devices
  }
  return t
}

// "Every Monday to Friday, 6am to 9pm" → Meta's adset_schedule blocks.
export function buildSchedule(rows) {
  return (rows || [])
    .filter(r => (r.days || []).length && r.to > r.from)
    .map(r => ({ start_minute: r.from * 60, end_minute: r.to * 60, days: [...r.days].sort(), timezone_type: 'USER' }))
}

export function promotedObject({ conversion, goal, pageId, pixelId, event }) {
  if (conversion?.needs === 'page' && pageId) return { page_id: pageId }
  if (['OFFSITE_CONVERSIONS', 'VALUE'].includes(goal) && pixelId) return { pixel_id: pixelId, custom_event_type: goal === 'VALUE' ? 'PURCHASE' : (event || 'LEAD') }
  return undefined
}

const money = (v) => Number(String(v ?? '').replace(/[$,]/g, ''))

// The ad set body sent to POST /adsets.
export function buildAdsetBody(s, { campaignId, campaignBudget, pixelId }) {
  const conversion = conversionFor(s.objective, s.conversion)
  const body = {
    name: s.name.trim(),
    campaign_id: campaignId,
    status: 'ACTIVE',
    optimization_goal: s.goal,
    billing_event: 'IMPRESSIONS',
    destination_type: conversion?.destination || undefined,
    promoted_object: promotedObject({ conversion, goal: s.goal, pageId: s.pageId, pixelId, event: s.event }),
    targeting: buildTargeting(s.audience, s.placements),
    start_time: s.start ? new Date(s.start).toISOString() : undefined,
    end_time: s.end ? new Date(s.end).toISOString() : undefined,
    is_dynamic_creative: s.manyVersions ? true : undefined,
  }
  if (!campaignBudget) {
    if (s.budgetType === 'lifetime') body.lifetime_budget = money(s.budget)
    else body.daily_budget = money(s.budget)
    body.bid_strategy = s.bidStrategy || 'LOWEST_COST_WITHOUT_CAP'
    if (body.bid_strategy !== 'LOWEST_COST_WITHOUT_CAP' && s.bidAmount) body.bid_amount = money(s.bidAmount)
  } else {
    if (money(s.minSpend) > 0) body.daily_min_spend_target = money(s.minSpend)
    if (money(s.maxSpend) > 0) body.daily_spend_cap = money(s.maxSpend)
  }
  if (['OFFSITE_CONVERSIONS', 'VALUE'].includes(s.goal)) {
    const a = ATTRIBUTION.find(x => x.value === s.attribution)
    if (a) body.attribution_spec = a.spec
  }
  const sched = s.budgetType === 'lifetime' && !campaignBudget ? buildSchedule(s.schedule) : []
  if (sched.length) body.adset_schedule = sched
  if (['REACH', 'IMPRESSIONS'].includes(s.goal) && Number(s.freqMax) > 0) {
    body.frequency_control_specs = [{ event: 'IMPRESSIONS', interval_days: Number(s.freqDays) || 7, max_frequency: Number(s.freqMax) }]
  }
  return body
}

// Every problem that would stop a step from publishing, as plain sentences.
export function campaignProblems(c) {
  if (c.existingId) return []
  const p = []
  if (!c.name?.trim()) p.push('Name the campaign.')
  if (c.cbo && !(money(c.budget) > 0)) p.push('Set the campaign budget.')
  if (c.cbo && c.bidStrategy && c.bidStrategy !== 'LOWEST_COST_WITHOUT_CAP' && !(money(c.bidAmount) > 0)) p.push('Set the bid amount for the chosen bid strategy.')
  if (c.special.length && !c.specialCountries.length) p.push('Pick the country for the special ad category.')
  return p
}

export function adsetProblems(s, { cbo, pixelId }) {
  if (s.existingId) return []
  const p = []
  const conversion = conversionFor(s.objective, s.conversion)
  if (!s.name?.trim()) p.push('Name the ad set.')
  if (!s.goal) p.push('Pick a performance goal.')
  if (conversion?.needs === 'page' && !s.pageId) p.push('Pick the Facebook Page this ad set runs for.')
  if (['OFFSITE_CONVERSIONS', 'VALUE'].includes(s.goal) && !pixelId) p.push('Website conversions need the Meta pixel (META_PIXEL_ID on the API service).')
  if (!cbo && !(money(s.budget) > 0)) p.push('Set the ad set budget.')
  if (!cbo && s.budgetType === 'lifetime' && !s.end) p.push('A lifetime budget needs an end date.')
  if (s.end && s.start && new Date(s.end) <= new Date(s.start)) p.push('The end date is before the start.')
  if (!(s.audience.locations || []).length) p.push('Add at least one location.')
  if (Number(s.audience.ageMin) > Number(s.audience.ageMax)) p.push('Age "from" is above age "to".')
  if (s.placements.auto === false && !Object.values(s.placements.positions || {}).some(l => l.length)) p.push('Choose at least one placement, or use Advantage+ placements.')
  return p
}

export function adProblems(ad, { destination }) {
  const p = []
  if (!ad.name?.trim()) p.push('Name the ad.')
  if (!ad.pageId) p.push('Pick the Facebook Page the ad runs from.')
  if (ad.format === 'post') { if (!ad.postId) p.push('Pick the post to run.'); return p }
  if (ad.format === 'carousel') {
    const cards = (ad.cards || []).filter(c => c.asset)
    if (cards.length < 2) p.push('A carousel needs at least 2 cards with an image or video.')
  } else if (!ad.asset) p.push('Add an image or video.')
  if (!ad.message?.trim()) p.push('Write the primary text.')
  if (destination === 'ON_AD' && !ad.formId) p.push('Pick the Instant form.')
  if (destination !== 'PHONE_CALL' && !/^https?:\/\//i.test(ad.link || '')) p.push(destination === 'ON_AD' ? 'Add the website link (Meta requires one even on form ads).' : 'Add the website link, starting with https://')
  return p
}
