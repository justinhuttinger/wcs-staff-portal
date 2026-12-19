'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { TEMPLATES, getTemplate, minimumWageFor } = require('../config/compensationTemplates')
const {
  normalizePackage, buildPackageHTML, formatAmount, tierRows, packageFileName, isEmail, parseCcList, pickWorkerEmail,
} = require('./compensationPackage')

// A template's items as the form sends them, with the minimum wage filled in.
function itemsFor(role, slug = 'salem') {
  const wage = minimumWageFor(slug, '2026-12-18').rate
  return getTemplate(role).items.map(i => ({ ...i, amount: i.minWage ? wage : i.amount, tiers: i.tiers?.map(t => ({ ...t })) }))
}

function baseInput(overrides = {}) {
  return {
    role_type: 'front_desk',
    employee_name: 'Jane Doe',
    worker_id: 'W1',
    location_slug: 'salem',
    effective_date: '2026-12-18',
    items: itemsFor('front_desk'),
    bonuses: [],
    ...overrides,
  }
}

const item = (items, key) => items.find(i => i.key === key)

test('positions: front desk & membership, PT, manager, standard, Group X', () => {
  assert.deepEqual(TEMPLATES.map(t => t.key), ['front_desk', 'personal_trainer', 'manager', 'standard', 'group_x'])
  for (const t of TEMPLATES) {
    assert.ok(t.items.some(i => i.base), `${t.key} has base pay`)
    for (const i of t.items) assert.ok(['hourly', 'salary', 'flat', 'percent', 'tiered', 'text'].includes(i.type), `${t.key}.${i.key}`)
  }
})

test('front desk commissions are the standard rates, switched on', () => {
  const items = getTemplate('front_desk').items
  assert.equal(item(items, 'day_one_commission').amount, 10)
  assert.equal(item(items, 'vip_commission').amount, 5)
  assert.equal(item(items, 'membership_commission').amount, 20)
  assert.deepEqual(['pos_drinks_snacks', 'pos_merchandise', 'pos_supplements'].map(k => item(items, k).amount), [2, 3, 4])
  assert.ok(items.every(i => i.included))
})

test('PT session rates, sliding scale and PT sales start off; manager commissions start off', () => {
  const pt = getTemplate('personal_trainer').items
  assert.equal(item(pt, 'consult_wage').included, true)
  assert.equal(item(pt, 'consult_wage').locked, true)
  for (const k of ['session_rate', 'session_30_rate', 'partner_rate', 'small_group_rate', 'session_scale', 'pt_sales_commission']) {
    assert.equal(item(pt, k).included, false, k)
  }
  assert.equal(item(pt, 'pt_sales_commission').amount, 4)
  const mgr = getTemplate('manager').items
  assert.equal(item(mgr, 'base_salary').included, true)
  assert.ok(mgr.filter(i => i.key !== 'base_salary').every(i => !i.included))
})

test('minimum wage by club region and effective date', () => {
  assert.equal(minimumWageFor('salem', '2026-12-18').rate, 15.55)
  assert.equal(minimumWageFor('milwaukie', '2026-12-18').rate, 16.80)
  assert.equal(minimumWageFor('clackamas', '2026-12-18').region, 'portland')
  assert.equal(minimumWageFor('medford', '2026-03-01').rate, 15.05)
})

test('an hourly wage under the minimum is allowed but recorded', () => {
  const input = baseInput()
  item(input.items, 'hourly_wage').amount = 15
  const { value } = normalizePackage(input)
  assert.equal(item(value.items, 'hourly_wage').below_minimum_wage, 15.55)
  input.items = itemsFor('front_desk')
  assert.equal(item(normalizePackage(input).value.items, 'hourly_wage').below_minimum_wage, undefined)
})

test('rejects an unknown position type and a missing name', () => {
  assert.match(normalizePackage(baseInput({ role_type: 'ceo' })).error, /position type/)
  assert.match(normalizePackage(baseInput({ employee_name: '  ' })).error, /employee_name/)
})

test('a required line cannot be left off; others can', () => {
  const input = baseInput()
  input.items.forEach(i => { i.included = false })
  const { value } = normalizePackage(input)
  assert.equal(item(value.items, 'hourly_wage').included, true)
  assert.equal(item(value.items, 'vip_commission').included, false)
})

test('a package needs base pay switched on (manager: salary or hourly)', () => {
  const items = itemsFor('manager')
  item(items, 'base_salary').included = false
  assert.match(normalizePackage(baseInput({ role_type: 'manager', items })).error, /base pay/)
  item(items, 'hourly_wage').included = true
  assert.ok(normalizePackage(baseInput({ role_type: 'manager', items })).value)
})

test('switched-on money lines need an amount; switched-off ones do not', () => {
  const items = itemsFor('manager')
  assert.match(normalizePackage(baseInput({ role_type: 'manager', items })).error, /amount for "Base salary"/)
  item(items, 'base_salary').amount = '$55,000'
  assert.equal(item(normalizePackage(baseInput({ role_type: 'manager', items })).value.items, 'base_salary').amount, 55000)
})

test('sliding scale: complete, ascending tiers when switched on', () => {
  const items = itemsFor('personal_trainer')
  const scale = item(items, 'session_scale')
  assert.ok(normalizePackage(baseInput({ role_type: 'personal_trainer', items })).value, 'off: blank rates are fine')
  scale.included = true
  assert.match(normalizePackage(baseInput({ role_type: 'personal_trainer', items })).error, /rate for every tier/)
  scale.tiers = [{ from: 1, rate: 25 }, { from: 10, rate: 28 }, { from: 10, rate: 30 }]
  assert.match(normalizePackage(baseInput({ role_type: 'personal_trainer', items })).error, /must go up/)
  scale.tiers = [{ from: 1, rate: 25 }, { from: 10, rate: 28 }, { from: 20, rate: '30' }]
  const saved = item(normalizePackage(baseInput({ role_type: 'personal_trainer', items })).value.items, 'session_scale')
  assert.deepEqual(saved.tiers, [{ from: 1, rate: 25 }, { from: 10, rate: 28 }, { from: 20, rate: 30 }])
  assert.deepEqual(tierRows(saved).map(r => r.range), ['1-9 sessions serviced', '10-19 sessions serviced', '20+ sessions serviced'])
})

test('custom lines are kept and flagged', () => {
  const input = baseInput()
  input.items.push({ label: 'Phone stipend', type: 'flat', amount: 40, unit: 'month', included: true })
  const last = normalizePackage(input).value.items.at(-1)
  assert.equal(last.custom, true)
  assert.equal(last.label, 'Phone stipend')
})

test('bonuses: switched-off ones are dropped; on ones need name, how earned and how often', () => {
  const on = { included: true, title: 'Retention', amount: '$100', frequency: 'Quarterly', how_earned: 'Keep clients' }
  assert.equal(normalizePackage(baseInput({ bonuses: [{ ...on, included: false, how_earned: '' }] })).value.bonuses.length, 0)
  assert.match(normalizePackage(baseInput({ bonuses: [{ ...on, how_earned: '' }] })).error, /how "Retention"/)
  assert.match(normalizePackage(baseInput({ bonuses: [{ ...on, title: '' }] })).error, /needs a name/)
  assert.match(normalizePackage(baseInput({ bonuses: [{ ...on, frequency: '' }] })).error, /how often/)
  assert.equal(normalizePackage(baseInput({ bonuses: [on] })).value.bonuses.length, 1)
})

test('formatAmount reads naturally for each type', () => {
  assert.equal(formatAmount({ type: 'hourly', amount: 16.8 }), '$16.80 / hour')
  assert.equal(formatAmount({ type: 'salary', amount: 52000 }), '$52,000 / year')
  assert.equal(formatAmount({ type: 'flat', amount: 10, unit: 'Day One booked' }), '$10.00 per Day One booked')
  assert.equal(formatAmount({ type: 'percent', amount: 4, unit: 'package value' }), '4% of package value')
  assert.equal(formatAmount({ type: 'tiered', tiers: [] }), 'Sliding scale')
  assert.equal(formatAmount({ type: 'text', amount: null }), '')
})

test('the PDF HTML prints only switched-on lines, the scale, and escapes user text', () => {
  const items = itemsFor('personal_trainer')
  Object.assign(item(items, 'session_scale'), { included: true, tiers: [{ from: 1, rate: 25 }, { from: 10, rate: 28 }] })
  const { value } = normalizePackage(baseInput({
    role_type: 'personal_trainer',
    employee_name: 'Eve <script>alert(1)</script>',
    items,
    bonuses: [{ included: true, title: 'Big <b>bonus</b>', amount: '$1', frequency: 'Monthly', how_earned: 'Be "great"' }],
  }))
  const html = buildPackageHTML({ ...value, manager_name: 'Mo', location_slug: 'salem', created_at: '2026-12-18T10:00:00Z' })
  assert.ok(!html.includes('<script>alert'))
  assert.ok(html.includes('Eve &lt;script&gt;'))
  assert.ok(html.includes('Big &lt;b&gt;bonus'))
  assert.ok(!html.includes('Partner training'))
  assert.ok(html.includes('10+ sessions serviced'))
  assert.ok(html.includes('$28.00 each'))
  assert.ok(html.includes('Salem'))
})

test('file name and email checks', () => {
  assert.equal(packageFileName({ employee_name: 'Jane  Doe', created_at: '2026-12-18T00:00:00Z' }), 'Compensation_Package_Jane_Doe_2026-12-18.pdf')
  assert.ok(isEmail('a@b.co'))
  assert.ok(!isEmail('a@b'))
  assert.ok(!isEmail('a@b.co, c@d.co'))
})

test('CC list: commas or spaces, valid emails only, no repeat of To, at most 5', () => {
  assert.deepEqual(parseCcList('a@b.co, c@d.co; a@b.co', 'x@y.co').list, ['a@b.co', 'c@d.co'])
  assert.deepEqual(parseCcList('x@y.co a@b.co', 'X@y.co').list, ['a@b.co'])
  assert.deepEqual(parseCcList('', 'x@y.co').list, [])
  assert.match(parseCcList('a@b.co, nope', 'x@y.co').error, /nope/)
  assert.match(parseCcList('1@a.co 2@a.co 3@a.co 4@a.co 5@a.co 6@a.co', 'x@y.co').error, /5/)
})

test('picks the personal email from Paychex communications', () => {
  const comms = [
    { type: 'PHONE', usageType: 'PERSONAL', dialNumber: '5551234' },
    { type: 'EMAIL', usageType: 'BUSINESS', uri: 'work@wcs.com' },
    { type: 'EMAIL', usageType: 'PERSONAL', uri: 'me@gmail.com' },
  ]
  assert.equal(pickWorkerEmail(comms), 'me@gmail.com')
  assert.equal(pickWorkerEmail(comms.slice(0, 2)), 'work@wcs.com')
  assert.equal(pickWorkerEmail([]), null)
})
