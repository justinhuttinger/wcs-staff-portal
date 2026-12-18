'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { TEMPLATES, getTemplate } = require('../config/compensationTemplates')
const {
  normalizePackage, buildPackageHTML, formatAmount, packageFileName, isEmail,
} = require('./compensationPackage')

function baseInput(overrides = {}) {
  const t = getTemplate('personal_trainer')
  return {
    role_type: 'personal_trainer',
    employee_name: 'Jane Doe',
    worker_id: 'W1',
    items: t.items.map(i => ({ ...i })),
    bonuses: [],
    ...overrides,
  }
}

test('every template has a required base pay line and valid item types', () => {
  for (const t of TEMPLATES) {
    assert.ok(t.items.some(i => i.required), `${t.key} has a required item`)
    for (const i of t.items) {
      assert.ok(['hourly', 'salary', 'flat', 'percent', 'text'].includes(i.type), `${t.key}.${i.key}`)
    }
  }
  assert.deepEqual(TEMPLATES.map(t => t.key), ['front_desk', 'standard', 'personal_trainer', 'manager', 'group_x'])
})

test('rejects an unknown position type and a missing name', () => {
  assert.match(normalizePackage(baseInput({ role_type: 'ceo' })).error, /position type/)
  assert.match(normalizePackage(baseInput({ employee_name: '  ' })).error, /employee_name/)
})

test('a required item cannot be omitted; others can', () => {
  const input = baseInput()
  input.items = input.items.map(i => ({ ...i, included: false }))
  input.items[1].included = true
  const { value } = normalizePackage(input)
  assert.equal(value.items.find(i => i.key === 'base_hourly').included, true)
  assert.equal(value.items.find(i => i.key === 'session_rate').included, true)
  assert.equal(value.items.find(i => i.key === 'pt_commission').included, false)
})

test('included money items need an amount; omitted ones do not', () => {
  const input = baseInput()
  input.items[1].amount = ''
  assert.match(normalizePackage(input).error, /amount for "Session rate"/)
  input.items[1].included = false
  assert.ok(normalizePackage(input).value)
})

test('amounts are parsed from strings with $ and commas', () => {
  const input = baseInput()
  input.items[0].amount = '$1,234.567'
  assert.equal(normalizePackage(input).value.items[0].amount, 1234.57)
})

test('custom items are kept and flagged', () => {
  const input = baseInput()
  input.items.push({ label: 'Phone stipend', type: 'flat', amount: 40, unit: 'month', included: true })
  const item = normalizePackage(input).value.items.at(-1)
  assert.equal(item.custom, true)
  assert.equal(item.label, 'Phone stipend')
})

test('bonuses need a name and a how-it-is-earned blurb; blank rows are dropped', () => {
  assert.match(normalizePackage(baseInput({ bonuses: [{ title: 'Retention', how_earned: '' }] })).error, /how "Retention"/)
  assert.match(normalizePackage(baseInput({ bonuses: [{ title: '', how_earned: 'Do things' }] })).error, /needs a name/)
  const { value } = normalizePackage(baseInput({ bonuses: [{ title: '', how_earned: '' }, { title: 'Retention', amount: '$100', how_earned: 'Keep clients' }] }))
  assert.equal(value.bonuses.length, 1)
})

test('defaults the title and employment type from the template', () => {
  const { value } = normalizePackage(baseInput({ employment_type: 'Nonsense' }))
  assert.equal(value.position_title, 'Personal Trainer')
  assert.equal(value.employment_type, 'Part-time')
})

test('formatAmount reads naturally for each type', () => {
  assert.equal(formatAmount({ type: 'hourly', amount: 18 }), '$18.00 / hour')
  assert.equal(formatAmount({ type: 'salary', amount: 52000 }), '$52,000 / year')
  assert.equal(formatAmount({ type: 'flat', amount: 25, unit: 'session' }), '$25.00 per session')
  assert.equal(formatAmount({ type: 'percent', amount: 10, unit: 'PT sales' }), '10% of PT sales')
  assert.equal(formatAmount({ type: 'text', amount: null }), '')
})

test('the PDF HTML prints only included items and escapes user text', () => {
  const input = baseInput({
    employee_name: 'Eve <script>alert(1)</script>',
    bonuses: [{ title: 'Big <b>bonus</b>', amount: '$1', how_earned: 'Be "great"' }],
  })
  input.items.find(i => i.key === 'day_one_rate').included = false
  const { value } = normalizePackage(input)
  const html = buildPackageHTML({ ...value, manager_name: 'Mo', location_slug: 'salem', created_at: '2026-12-18T10:00:00Z' })
  assert.ok(!html.includes('<script>alert'))
  assert.ok(html.includes('Eve &lt;script&gt;'))
  assert.ok(html.includes('Big &lt;b&gt;bonus'))
  assert.ok(!html.includes('Day One delivered'))
  assert.ok(html.includes('Session rate'))
  assert.ok(html.includes('Salem'))
})

test('file name and email checks', () => {
  assert.equal(packageFileName({ employee_name: 'Jane  Doe', created_at: '2026-12-18T00:00:00Z' }), 'Compensation_Package_Jane_Doe_2026-12-18.pdf')
  assert.ok(isEmail('a@b.co'))
  assert.ok(!isEmail('a@b'))
  assert.ok(!isEmail('a@b.co, c@d.co'))
})
