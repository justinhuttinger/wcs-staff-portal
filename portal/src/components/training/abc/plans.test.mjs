import test from 'node:test'
import assert from 'node:assert/strict'
import { PLANS, blankAgreement, dueToday, planFees, sectionStatus } from './plans.js'

const single = PLANS.find(p => p.id === 'single-m')

test('due today is first month dues plus applied fees due today', () => {
  const fees = planFees(single)
  assert.deepEqual(dueToday(single, fees), { lines: [{ name: 'First Month Dues', amount: 39.99 }, { name: 'Enrollment Fee', amount: 49 }], total: 88.99 })
  const waived = fees.map(f => (f.key === 'enrollment' ? { ...f, apply: false } : f))
  assert.equal(dueToday(single, waived).total, 39.99)
})

test('paid in full plans charge the full price today', () => {
  const pif = PLANS.find(p => p.pif)
  assert.equal(dueToday(pif, planFees(pif)).total, pif.pif)
})

test('sections turn complete as required fields are filled', () => {
  const f = blankAgreement()
  assert.equal(sectionStatus(f).Plan, false)
  const done = { ...f, plan_id: 'single-m', first: 'Avery', last: 'Lane', dob: '1990-02-03', email: 'avery@example.com', phone: '(503) 555-0142',
    barcode: '123456', sales_person: 'Taylor Brooks', card_name: 'Avery Lane', card_number: '4111 1111 1111 1881', card_exp: '08/29' }
  assert.ok(Object.values(sectionStatus(done)).every(Boolean))
  assert.equal(sectionStatus({ ...done, email: 'nope' }).Personal, false)
  assert.equal(sectionStatus({ ...done, email: '', no_email: true }).Personal, true)
  assert.equal(sectionStatus({ ...done, method: 'checking' })['Billing Info'], false)
})
