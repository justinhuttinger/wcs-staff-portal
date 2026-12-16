import test from 'node:test'
import assert from 'node:assert/strict'
import { PLANS, blankAgreement, dueToday, nextPlanQuestion, parsePlanName, planChoices, planFees, sectionErrors, sectionStatus } from './plans.js'

const single = PLANS.find(p => p.id === 'monthly-12')

test('mission plan ids keep their plans', () => {
  assert.equal(single.name, '1. Single - 1 Year - CC')
  assert.equal(single.months, 12)
  assert.equal(PLANS.find(p => p.id === 'monthly-m2m').name, '1. Single - Month to Month - CC')
  assert.equal(new Set(PLANS.map(p => p.id)).size, PLANS.length)
})

test('plan names split into type, term and pay like the club picker', () => {
  assert.deepEqual(['group', 'term', 'pay'].map(k => parsePlanName('2. Family - Month to Month - ACH')[k]), ['Family', 'Month to Month', 'ACH'])
  assert.deepEqual(['group', 'term'].map(k => parsePlanName('8. Single - Donation')[k]), ['Donation', 'Single'])
  assert.equal(parsePlanName('7. PIF Single - 3 Months').pay, '')
})

test('picker walks membership, term, payment and lands on one plan', () => {
  assert.deepEqual(planChoices(PLANS, 'group'), ['Single', 'Family', 'Youth', 'Active and Fit', 'Insurance', 'PIF Single', 'PIF Youth', 'Donation'])
  let q = nextPlanQuestion(PLANS, {})
  assert.equal(q.key, 'group')
  q = nextPlanQuestion(PLANS, { group: 'Single' })
  assert.deepEqual([q.key, q.options], ['term', ['1 Year', 'Month to Month']])
  q = nextPlanQuestion(PLANS, { group: 'Single', term: 'Month to Month' })
  assert.deepEqual([q.key, q.options], ['pay', ['CC', 'ACH']])
  assert.equal(nextPlanQuestion(PLANS, { group: 'Single', term: 'Month to Month', pay: 'CC' }).plan.id, 'monthly-m2m')
  assert.equal(nextPlanQuestion(PLANS, { group: 'Active and Fit' }).name, 'Access')
})

test('due today is dues plus enrollment, and edits change it', () => {
  assert.deepEqual(dueToday(single, {}), { lines: [{ key: 'dues', name: 'DUES PAYMENT', amount: 60 }, { key: 'enrollment', name: 'ENROLLMENT FEE', amount: 40 }], total: 100 })
  assert.equal(dueToday(single, { enrollment: 0 }).total, 60)
  assert.equal(dueToday(PLANS.find(p => p.id === 'pif-single-3'), {}).total, 189)
  assert.deepEqual(planFees(single).map(f => [f.name, f.amount, f.days]), [['ANNUAL FEE 90 DAYS', 40, 90]])
})

test('sections list the required fields the walkthrough shows', () => {
  const f = blankAgreement({ first_name: 'Avery', last_name: 'Lane' })
  const e = sectionErrors({ ...f, plan_id: 'monthly-m2m', street: '1 Main St', city: 'Salem' })
  assert.deepEqual(e.Personal, ['Postal Code is a required field.', 'Date of Birth is a required field.'])
  assert.deepEqual(e['Billing Info'], ['Primary ABC Billing info not found.'])
  const done = { ...f, plan_id: 'monthly-12', street: '1 Main St', city: 'Salem', postal: '97301', dob: '1990-02-03',
    barcode: '123456', sales_person: 'Taylor Brooks', billing: { method: 'card', last4: '1881' } }
  assert.ok(Object.values(sectionStatus(done)).every(Boolean))
  assert.equal(sectionStatus({ ...done, email: 'nope' }).Personal, false)
  assert.equal(sectionStatus({ ...done, sales_person: '' }).Agreement, false)
})
