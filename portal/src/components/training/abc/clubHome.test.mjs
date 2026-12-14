import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clubHomeStats, hourLabel } from './clubHome.js'

const NOW = '2026-12-14T19:30:00.000Z' // 11:30 AM club time
const members = [
  { id: 'a', first_name: 'Dana', last_name: 'Reyes', status: 'active', past_due: 0, join_months_ago: 0 },
  { id: 'b', first_name: 'Owen', last_name: 'Kim', status: 'past_due', past_due: 39.99, join_months_ago: 5 },
  { id: 'c', first_name: 'Iris', last_name: 'Lam', status: 'past_due', past_due: 75, join_months_ago: 9 },
  { id: 'd', first_name: 'Eli', last_name: 'Nash', status: 'frozen', past_due: 0, join_months_ago: 3 },
  { id: 'e', first_name: 'Uma', last_name: 'Tran', status: 'expired', past_due: 0, join_months_ago: 0 },
]
const products = [{ id: 'p1', name: 'Water', price: 2 }, { id: 'p2', name: 'Bar', price: 3.5 }]

test('counts only today (club time) and buckets check-ins by club hour', () => {
  const state = {
    members, products,
    checkins: [
      { member_id: 'a', at: '2026-12-14T14:10:00.000Z' }, // 6:10 AM
      { member_id: 'a', at: '2026-12-14T14:50:00.000Z' }, // 6:50 AM
      { member_id: 'b', at: '2026-12-14T19:05:00.000Z' }, // 11:05 AM
      { member_id: 'c', at: '2026-12-14T07:30:00.000Z' }, // 11:30 PM yesterday
    ],
    sales: [],
  }
  const s = clubHomeStats(state, NOW)
  assert.equal(s.checkins, 3)
  assert.equal(s.uniqueVisitors, 2)
  assert.equal(s.hours.find(h => h.hour === 6).count, 2)
  assert.equal(s.hours.find(h => h.hour === 11).count, 1)
  assert.equal(s.nowHour, 11)
  assert.deepEqual(s.peak, { hour: 6, count: 2 })
})

test('sales: today only, newest first, register totals, walk-ins have no member', () => {
  const state = {
    members, products, checkins: [],
    sales: [
      { id: 's1', member_id: 'a', lines: [{ product_id: 'p1', qty: 2 }], tender: 'card_on_file', at: '2026-12-14T16:00:00.000Z' },
      { id: 's2', member_id: null, lines: [{ product_id: 'p2', qty: 1, discount: { pct: 10 } }], tender: 'cash', at: '2026-12-14T18:00:00.000Z' },
      { id: 'old', member_id: null, lines: [{ product_id: 'p1', qty: 1 }], tender: 'cash', at: '2026-12-13T18:00:00.000Z' },
    ],
  }
  const s = clubHomeStats(state, NOW)
  assert.deepEqual(s.sales.map(x => x.id), ['s2', 's1'])
  assert.equal(s.sales[0].member, null)
  assert.deepEqual(s.sales[1].items, ['Water x2'])
  assert.equal(s.salesTotal, 7.15)
})

test('membership numbers and the alert list order (past due by amount, then frozen, then expired)', () => {
  const s = clubHomeStats({ members, products, checkins: [], sales: [] }, NOW)
  assert.equal(s.activeMembers, 3)
  assert.equal(s.newMembers, 1)
  assert.equal(s.pastDueCount, 2)
  assert.equal(s.pastDueTotal, 114.99)
  assert.deepEqual(s.alerts.map(m => m.id), ['c', 'b', 'd', 'e'])
})

test('hour labels', () => {
  assert.equal(hourLabel(5), '5 AM')
  assert.equal(hourLabel(12), '12 PM')
  assert.equal(hourLabel(21), '9 PM')
})
