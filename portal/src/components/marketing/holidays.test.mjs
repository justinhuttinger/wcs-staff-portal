import test from 'node:test'
import assert from 'node:assert'
import { nthWeekday, easter, holidaysFor } from './holidays.js'

test('nth weekday and last weekday', () => {
  assert.equal(nthWeekday(2026, 11, 4, 4), '2026-11-26') // Thanksgiving 2026
  assert.equal(nthWeekday(2026, 5, 1, -1), '2026-05-25') // Memorial Day 2026
  assert.equal(nthWeekday(2027, 1, 1, 3), '2027-01-18') // MLK 2027
})

test('easter', () => {
  assert.equal(easter(2026), '2026-04-05')
  assert.equal(easter(2027), '2027-03-28')
})

test('black friday follows thanksgiving', () => {
  const h = holidaysFor(2026)
  assert.equal(h.find(x => x.title === 'Black Friday').date, '2026-11-27')
  assert.equal(h.find(x => x.title === 'Cyber Monday').date, '2026-11-30')
})
