import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fmtTime, fmtDay, rangeFor, groupLabel, fmtMoney } from './receiptsFormat.js'

test('fmtTime renders 12-hour clock', () => {
  assert.equal(fmtTime('00:05'), '12:05 AM')
  assert.equal(fmtTime('13:30'), '1:30 PM')
  assert.equal(fmtTime('12:00'), '12:00 PM')
  assert.equal(fmtTime(null), '')
})

test('fmtDay does not slide a day west of UTC', () => {
  assert.equal(fmtDay('2026-12-01'), 'Dec 1, 2026')
})

test('rangeFor presets', () => {
  const now = new Date(2026, 0, 15) // Jan 15 2026
  assert.deepEqual(rangeFor('this_month', now), { from: '2026-01-01', to: '2026-01-31' })
  assert.deepEqual(rangeFor('last_month', now), { from: '2025-12-01', to: '2025-12-31' })
  assert.deepEqual(rangeFor('all', now), { from: '', to: '' })
})

test('groupLabel follows the sort', () => {
  const r = { purchase_date: '2026-11-03', submitted_by_name: 'Amy', location_name: 'Salem', vendor: 'costco' }
  assert.equal(groupLabel(r, 'purchased_desc'), 'November 2026')
  assert.equal(groupLabel(r, 'person'), 'Amy')
  assert.equal(groupLabel(r, 'location'), 'Salem')
  assert.equal(groupLabel(r, 'vendor'), 'C')
  assert.equal(groupLabel(r, 'total_desc'), null)
  assert.equal(groupLabel({}, 'purchased_desc'), 'No date yet')
})

test('fmtMoney', () => {
  assert.equal(fmtMoney('12.5'), '$12.50')
  assert.equal(fmtMoney(null), '—')
})
