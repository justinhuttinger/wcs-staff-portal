const test = require('node:test')
const assert = require('node:assert/strict')
const M = require('./metaMetrics')

test('parseInsight flattens actions and computes ratios', () => {
  const m = M.parseInsight({
    spend: '100', impressions: '10000', reach: '5000', clicks: '200', inline_link_clicks: '150',
    actions: [{ action_type: 'lead', value: '10' }, { action_type: 'landing_page_view', value: '120' }, { action_type: 'video_view', value: '2000' }],
    video_thruplay_watched_actions: [{ action_type: 'video_view', value: '500' }],
  })
  assert.equal(m.leads, 10)
  assert.equal(m.cost_per_lead, 10)
  assert.equal(m.cpm, 10)
  assert.equal(m.frequency, 2)
  assert.equal(m.link_ctr, 0.015)
  assert.equal(m.hook_rate, 0.2)
  assert.equal(m.hold_rate, 0.25)
  assert.equal(m.cost_per_purchase, null)
})

test('sumMetrics recomputes ratios from totals', () => {
  const t = M.sumMetrics([M.parseInsight({ spend: '50', impressions: '1000', actions: [{ action_type: 'lead', value: '5' }] }), M.parseInsight({ spend: '50', impressions: '9000', actions: [{ action_type: 'lead', value: '5' }] })])
  assert.equal(t.spend, 100)
  assert.equal(t.cost_per_lead, 10)
  assert.equal(t.cpm, 10)
})

test('breakdown labels and change', () => {
  assert.equal(M.breakdownLabel('age_gender', { age: '25-34', gender: 'female' }), '25-34 · female')
  assert.equal(M.breakdownLabel('placement', { publisher_platform: 'instagram', platform_position: 'instagram_stories' }), 'instagram · instagram stories')
  assert.equal(M.pctChange(120, 100), 0.2)
  assert.equal(M.pctChange(1, 0), null)
})
