import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DISCOUNTS, discountLabel, DEPARTMENTS, EMPLOYEES, employeesIn, CATEGORY_ORDER, categoryOptions, fakeUpc } from './pos.js'
import { money, minutesAgo } from './people.js'

test('Select Item Discount lists the 18 options in ABC order and format', () => {
  const labels = ['None', ...DISCOUNTS.map(discountLabel)]
  assert.equal(labels.length, 18)
  assert.deepEqual(labels.slice(0, 4), ['None', '10% PIF PT PURCHASE (10.00%)', '100 DOLLARS OFF ($100.00)', '100% FREE (100.00%)'])
  assert.equal(labels[7], '25% (25.00%)')
  assert.equal(labels.at(-1), 'WEST COAST ATHLETE (25.00%)')
  assert.ok(labels.includes('EMPLOYEE SUPPS (37.00%)'))
})

test('departments start with All; Front Desk has 13 invented employees; lists are alphabetical', () => {
  assert.deepEqual(DEPARTMENTS, ['All', 'Accounting', 'Child Care', 'Front Desk', 'Group Exercise', 'Janitor', 'Maintenance', 'Management', 'Membership Director', 'Personal Trainers', 'Stretch Therapist', 'Swim Instructor'])
  assert.equal(employeesIn('Front Desk').length, 13)
  const all = employeesIn('All')
  assert.equal(all.length, EMPLOYEES.length)
  assert.deepEqual(all.map(e => e.name), [...all.map(e => e.name)].sort((a, b) => a.localeCompare(b)))
  assert.equal(new Set(EMPLOYEES.map(e => e.name)).size, EMPLOYEES.length)
  for (const d of DEPARTMENTS.slice(1)) assert.ok(employeesIn(d).length > 0, d)
})

test('categories keep ABC order and append world categories ABC does not list', () => {
  assert.equal(CATEGORY_ORDER[0], 'FEATURED ITEMS')
  const opts = categoryOptions([{ category: 'Drinks' }, { category: 'PROTEIN BARS' }])
  assert.equal(opts.indexOf('Drinks'), 3)
  assert.equal(opts.at(-1), 'PROTEIN BARS')
})

test('fake UPCs are 12 digits and stable', () => {
  assert.match(fakeUpc('abc'), /^\d{12}$/)
  assert.equal(fakeUpc('abc'), fakeUpc('abc'))
})

test('money uses $#,##0.00; time since matches the Club Check In feed', () => {
  assert.equal(money(1234.5), '$1,234.50')
  assert.equal(money(0), '$0.00')
  const now = Date.parse('2026-12-10T18:00:00Z')
  assert.equal(minutesAgo('2026-12-10T18:00:00Z', now), '0 m')
  assert.equal(minutesAgo('2026-12-10T16:50:00Z', now), '1h 10m')
})
