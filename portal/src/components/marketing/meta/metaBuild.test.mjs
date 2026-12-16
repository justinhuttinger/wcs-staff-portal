import test from 'node:test'
import assert from 'node:assert'
import { buildTargeting, buildAdsetBody, buildSchedule, campaignProblems, adsetProblems, adProblems, conversionFor } from './metaBuild.js'

const audience = {
  locations: [{ type: 'city', key: '123', radius: 15 }, { type: 'zip', key: 'US:97301' }],
  locationTypes: 'home', ageMin: 21, ageMax: 55, gender: '2',
  detailed: [{ id: 1, name: 'Fitness', type: 'interests' }, { id: 2, name: 'Gym goers', type: 'behaviors' }],
  excludeDetailed: [{ id: 3, name: 'Yoga', type: 'interests' }],
  languages: [{ key: '6', name: 'English (US)' }],
  customInclude: ['a1'], customExclude: ['m1'], advantage: false,
}

test('targeting from the audience', () => {
  const t = buildTargeting(audience, { auto: true })
  assert.deepStrictEqual(t.geo_locations, { cities: [{ key: '123', radius: 15, distance_unit: 'mile' }], zips: [{ key: 'US:97301' }], location_types: ['home'] })
  assert.deepStrictEqual(t.genders, [2])
  assert.deepStrictEqual(t.flexible_spec, [{ interests: [{ id: '1', name: 'Fitness' }], behaviors: [{ id: '2', name: 'Gym goers' }] }])
  assert.deepStrictEqual(t.exclusions, { interests: [{ id: '3', name: 'Yoga' }] })
  assert.deepStrictEqual(t.locales, [6])
  assert.deepStrictEqual(t.custom_audiences, [{ id: 'a1' }])
  assert.strictEqual(t.targeting_automation.advantage_audience, 0)
  assert.ok(!t.publisher_platforms)
})

test('manual placements', () => {
  const t = buildTargeting(audience, { auto: false, positions: { facebook: ['feed', 'story'], instagram: ['reels'], messenger: [] }, devices: ['mobile'] })
  assert.deepStrictEqual(t.publisher_platforms, ['facebook', 'instagram'])
  assert.deepStrictEqual(t.facebook_positions, ['feed', 'story'])
  assert.deepStrictEqual(t.instagram_positions, ['reels'])
  assert.deepStrictEqual(t.device_platforms, ['mobile'])
})

test('dayparting blocks', () => {
  assert.deepStrictEqual(buildSchedule([{ days: [5, 1], from: 6, to: 21 }, { days: [], from: 1, to: 2 }]), [{ start_minute: 360, end_minute: 1260, days: [1, 5], timezone_type: 'USER' }])
})

const adset = {
  name: 'Salem 21-55', objective: 'OUTCOME_LEADS', conversion: 'FORM', goal: 'LEAD_GENERATION', pageId: 'p1',
  budgetType: 'daily', budget: '$40', bidStrategy: 'LOWEST_COST_WITHOUT_CAP', audience, placements: { auto: true }, schedule: [],
}

test('instant form ad set body', () => {
  const b = buildAdsetBody(adset, { campaignId: 'c1', campaignBudget: false })
  assert.strictEqual(b.destination_type, 'ON_AD')
  assert.deepStrictEqual(b.promoted_object, { page_id: 'p1' })
  assert.strictEqual(b.daily_budget, 40)
  assert.ok(!b.attribution_spec)
})

test('website conversions under a campaign budget', () => {
  const b = buildAdsetBody({ ...adset, conversion: 'WEBSITE', goal: 'OFFSITE_CONVERSIONS', event: 'SCHEDULE', attribution: '7c', minSpend: '10' }, { campaignId: 'c1', campaignBudget: true, pixelId: 'px' })
  assert.strictEqual(b.destination_type, 'WEBSITE')
  assert.deepStrictEqual(b.promoted_object, { pixel_id: 'px', custom_event_type: 'SCHEDULE' })
  assert.ok(!b.daily_budget && !b.bid_strategy)
  assert.strictEqual(b.daily_min_spend_target, 10)
  assert.deepStrictEqual(b.attribution_spec, [{ event_type: 'CLICK_THROUGH', window_days: 7 }])
})

test('problems list', () => {
  assert.deepStrictEqual(campaignProblems({ name: '', cbo: true, budget: '', special: [], specialCountries: [] }), ['Name the campaign.', 'Set the campaign budget.'])
  assert.deepStrictEqual(campaignProblems({ existingId: 'x' }), [])
  assert.ok(adsetProblems({ ...adset, budgetType: 'lifetime', end: '' }, { cbo: false }).includes('A lifetime budget needs an end date.'))
  assert.deepStrictEqual(adsetProblems(adset, { cbo: false }), [])
  const ad = { name: 'A', pageId: 'p', format: 'single', asset: { hash: 'h' }, message: 'Hi', link: 'https://x.com' }
  assert.deepStrictEqual(adProblems(ad, { destination: 'ON_AD' }), ['Pick the Instant form.'])
  assert.deepStrictEqual(adProblems({ ...ad, formId: '1' }, { destination: 'ON_AD' }), [])
  assert.ok(conversionFor('OUTCOME_TRAFFIC', 'nope').value === 'WEBSITE')
})
