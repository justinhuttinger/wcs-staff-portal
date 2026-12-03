// PT recurring service picker helpers, pulled out of the sandboxed preload source.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

const src = fs.readFileSync(path.join(__dirname, 'abc-scraper.js'), 'utf8')
const grab = (re) => re.exec(src)[0]
const code = [
  grab(/const PT_TYPE_ORDER = [^\n]*\n/),
  grab(/function parsePtPlan\([\s\S]*?\r?\n}\r?\n/),
  grab(/function ptChoices\([\s\S]*?\r?\n}\r?\n/),
  grab(/function ptPickerShouldOpen\([\s\S]*?\r?\n}\r?\n/),
  grab(/function filterEmployees\([\s\S]*?\r?\n}\r?\n/),
  grab(/function ptClubAccountOk\([\s\S]*?\r?\n}\r?\n/),
  grab(/function ptSummaryRows\([\s\S]*?\r?\n}\r?\n/),
  grab(/function ptClubAccountPlan\([\s\S]*?\r?\n}\r?\n/),
].join('\n')
const { parsePtPlan, ptChoices, ptPickerShouldOpen, filterEmployees, ptClubAccountOk, ptSummaryRows, ptClubAccountPlan } =
  new Function(code + 'return { parsePtPlan, ptChoices, ptPickerShouldOpen, filterEmployees, ptClubAccountOk, ptSummaryRows, ptClubAccountPlan }')()

// Salem's live recurring service plan list, 2026-12-03.
const SALEM = [
  'GROUP TRAINING 1XWEEK', 'GROUP TRAINING 2XWEEK', 'GROUP TRAINING 3XWEEK', 'ONLINE TRAINING',
  'PAID IN FULL 60',
  'PARTNER 1XWEEK 3MONTH', 'PARTNER 1XWEEK M2M', 'PARTNER 2XWEEK 3MONTH', 'PARTNER 2XWEEK M2M',
  'PARTNER 3XWEEK 3MONTH', 'PARTNER 3XWEEK M2M',
  'SINGLE 1XWEEK 12MONTH', 'SINGLE 1XWEEK 6MONTH', 'SINGLE 1XWEEK M2M',
  'SINGLE 2XWEEK 12MONTH', 'SINGLE 2XWEEK 6MONTH', 'SINGLE 2XWEEK M2M',
  'SINGLE 3XWEEK 12MONTH', 'SINGLE 3XWEEK 6MONTH', 'SINGLE 3XWEEK M2M',
  'STUDIO X 1XWEEK', 'STUDIO X 2XWEEK', 'STUDIO X 3XWEEK',
]
const plans = SALEM.map((n, i) => Object.assign(parsePtPlan(n), { id: 'p' + i }))
const pick = (p) => [p.kind, p.type, p.freq, p.term, p.termMonths]

test('PIF plans', () => {
  assert.deepEqual(pick(parsePtPlan('PAID IN FULL 60')), ['PIF', 'PIF', '', '', null])
})

test('single plans split into frequency and term', () => {
  assert.deepEqual(pick(parsePtPlan('SINGLE 2XWEEK M2M')), ['Recurring', 'Single', '2x a week', 'Month to Month', 0])
  assert.deepEqual(pick(parsePtPlan('SINGLE 3XWEEK 12MONTH')), ['Recurring', 'Single', '3x a week', '12 months', 12])
  assert.deepEqual(pick(parsePtPlan('SINGLE 1XWEEK 6MONTH')), ['Recurring', 'Single', '1x a week', '6 months', 6])
})

test('partner, group, studio x and online', () => {
  assert.deepEqual(pick(parsePtPlan('PARTNER 1XWEEK 3MONTH')), ['Recurring', 'Partner', '1x a week', '3 months', 3])
  assert.deepEqual(pick(parsePtPlan('GROUP TRAINING 3XWEEK')), ['Recurring', 'Group Training', '3x a week', '', null])
  assert.deepEqual(pick(parsePtPlan('STUDIO X 1XWEEK')), ['Recurring', 'Studio X', '1x a week', '', null])
  assert.deepEqual(pick(parsePtPlan('ONLINE TRAINING')), ['Recurring', 'Online Training', '', '', null])
})

test('kind step offers PIF first', () => {
  assert.deepEqual(ptChoices(plans, 'kind'), ['PIF', 'Recurring'])
})

test('type step: Single first, then ABC order', () => {
  const recurring = plans.filter(p => p.kind === 'Recurring')
  assert.deepEqual(ptChoices(recurring, 'type'), ['Single', 'Partner', 'Group Training', 'Studio X', 'Online Training'])
})

test('frequency and term order', () => {
  const single = plans.filter(p => p.type === 'Single')
  assert.deepEqual(ptChoices(single, 'freq'), ['1x a week', '2x a week', '3x a week'])
  assert.deepEqual(ptChoices(single.filter(p => p.freq === '2x a week'), 'term'), ['Month to Month', '6 months', '12 months'])
  assert.deepEqual(ptChoices(plans.filter(p => p.type === 'Partner'), 'term'), ['Month to Month', '3 months'])
})

test('PIF pool at Salem has one plan, so its step is skipped', () => {
  assert.equal(ptChoices(plans.filter(p => p.kind === 'PIF'), 'id').length, 1)
})

test('picker opens for a new service, not for an existing one', () => {
  assert.equal(ptPickerShouldOpen('None', false), true)
  assert.equal(ptPickerShouldOpen('', false), true)
  assert.equal(ptPickerShouldOpen('abc123', false), false)
  assert.equal(ptPickerShouldOpen('abc123', true), true)
})

// The shape ABC really sends: selectable is false on every row, and names
// carry a double space between first and last.
const EMPLOYEES = [
  { id: 'Select One', name: 'Select One', selectable: false },
  { id: 'e1', name: 'Alex  Trainer', selectable: false },
  { id: 'e2', name: 'Alexis  Brown', selectable: false },
  { id: 'e3', name: 'Sam  Trainer', selectable: false },
]

test('employee search keeps everyone but Select One (ABC sends selectable:false on all)', () => {
  assert.deepEqual(filterEmployees(EMPLOYEES, '').map(e => e.id), ['e1', 'e2', 'e3'])
})

test('employee search matches every word, any case', () => {
  assert.deepEqual(filterEmployees(EMPLOYEES, 'al tra').map(e => e.id), ['e1'])
  assert.deepEqual(filterEmployees(EMPLOYEES, 'TRAINER').map(e => e.id), ['e1', 'e3'])
  assert.deepEqual(filterEmployees(EMPLOYEES, 'alex trainer').map(e => e.id), ['e1'])
  assert.deepEqual(filterEmployees(EMPLOYEES, 'nobody'), [])
})

test('employee search caps at 50', () => {
  const many = Array.from({ length: 80 }, (_, i) => ({ id: 'x' + i, name: 'Coach ' + i, selectable: true }))
  assert.equal(filterEmployees(many, 'coach').length, 50)
})

test('club account must allow charges and the member must be filled', () => {
  assert.equal(ptClubAccountOk('m1', ' Yes '), true)
  assert.equal(ptClubAccountOk('m1', 'No'), false)
  assert.equal(ptClubAccountOk('', 'Yes'), false)
  assert.equal(ptClubAccountOk('m1', ''), false)
})

test('summary rows for each kind of plan', () => {
  assert.deepEqual(ptSummaryRows(parsePtPlan('SINGLE 2XWEEK 6MONTH')),
    [['kind', 'Type', 'Recurring'], ['type', 'Who', 'Single'], ['freq', 'How often', '2x a week'], ['term', 'Term', '6 months']])
  assert.deepEqual(ptSummaryRows(parsePtPlan('PAID IN FULL 60')), [['kind', 'Type', 'Paid in Full'], ['id', 'Package', 'PAID IN FULL 60']])
  assert.deepEqual(ptSummaryRows(parsePtPlan('GROUP TRAINING 1XWEEK')).map(r => r[0]), ['kind', 'type', 'freq'])
  assert.deepEqual(ptSummaryRows(parsePtPlan('ONLINE TRAINING')).map(r => r[0]), ['kind', 'type'])
  assert.deepEqual(ptSummaryRows(null), [])
})

test('club account plan: keeps the option on file, else card, else bank', () => {
  const methods = [{ id: 'mCC', name: 'Credit Card', abcCode: 'CREDIT' }, { id: 'mEFT', name: 'EFT', abcCode: 'EFT' }]
  const card = { id: 'oCC', name: 'Visa', abcCode: 'CREDIT' }
  const bank = { id: 'oEFT', name: 'Checking', abcCode: 'EFT' }
  assert.deepEqual(ptClubAccountPlan({ paymentMethods: methods, paymentOptions: [card, bank], paymentOptionId: 'oEFT' }),
    { methodId: 'mEFT', optionId: 'oEFT', label: 'EFT Checking' })
  assert.equal(ptClubAccountPlan({ paymentMethods: methods, paymentOptions: [bank, card] }).optionId, 'oCC')
  assert.equal(ptClubAccountPlan({ paymentMethods: methods, paymentOptions: [bank], paymentOptionId: 'None' }).methodId, 'mEFT')
  assert.equal(ptClubAccountPlan({ paymentMethods: methods, paymentOptions: [{ id: 'None', abcCode: null }] }), null)
  assert.equal(ptClubAccountPlan(null), null)
})
