import test from 'node:test'
import assert from 'node:assert/strict'
import { buildBudgetRows, stepAmount, isBigChange, parseAmount, totals, monthProjection } from './budgetPlan.js'

const camp = (id, extra = {}) => ({ id, level: 'campaign', name: id, status: 'ACTIVE', effective_status: 'ACTIVE', metrics: { spend: 10 }, ...extra })
const adset = (id, campaign_id, extra = {}) => ({ id, level: 'adset', name: id, campaign_id, status: 'ACTIVE', effective_status: 'ACTIVE', metrics: { spend: 5 }, ...extra })

test('campaign budget gives one row; ad set budgets give one row each', () => {
  const groups = buildBudgetRows(
    [camp('cbo', { daily_budget: 100 }), camp('abo')],
    [adset('a1', 'cbo'), adset('b1', 'abo', { daily_budget: 20 }), adset('b2', 'abo', { lifetime_budget: 500 })],
  )
  assert.equal(groups.length, 2)
  const cbo = groups.find(g => g.campaign.id === 'cbo')
  assert.deepEqual(cbo.rows.map(r => r.key), ['campaign:cbo'])
  const abo = groups.find(g => g.campaign.id === 'abo')
  assert.deepEqual(abo.rows.map(r => [r.key, r.kind, r.amount]).sort(), [['adset:b1', 'daily', 20], ['adset:b2', 'lifetime', 500]])
})

test('off campaigns and ad sets are hidden unless asked for', () => {
  const c = [camp('on', { daily_budget: 50 }), camp('off', { status: 'PAUSED', effective_status: 'PAUSED', daily_budget: 30 })]
  assert.equal(buildBudgetRows(c, []).length, 1)
  assert.equal(buildBudgetRows(c, [], { includeOff: true }).length, 2)
})

test('steps land on whole dollars and always move', () => {
  assert.equal(stepAmount(37, 0.1), 41)
  assert.equal(stepAmount(50, -0.2), 40)
  assert.equal(stepAmount(3, 0.1), 4)
  assert.equal(stepAmount(1, -0.2), 1)
})

test('big change is more than 20% either way', () => {
  assert.equal(isBigChange(100, 120), false)
  assert.equal(isBigChange(100, 121), true)
  assert.equal(isBigChange(100, 79), true)
})

test('parseAmount accepts $ and commas', () => {
  assert.equal(parseAmount('$1,250.5'), 1250.5)
  assert.equal(parseAmount('0'), null)
  assert.equal(parseAmount('abc'), null)
})

test('totals count pending edits and only on daily budgets', () => {
  const groups = buildBudgetRows([camp('c', { daily_budget: 100 }), camp('d')], [adset('x', 'd', { daily_budget: 20 }), adset('y', 'd', { lifetime_budget: 300 })])
  const t = totals(groups, { 'campaign:c': 120, 'adset:y': 300 })
  assert.equal(t.daily, 120)
  assert.equal(t.dailyNew, 140)
  assert.equal(t.lifetime, 300)
  assert.equal(t.changes, 1)
})

test('month projection counts today', () => {
  const p = monthProjection({ spentToDate: 1000, dailyTotal: 100, today: new Date(2026, 11, 16) })
  assert.equal(p.daysLeft, 16)
  assert.equal(p.projected, 2600)
})
