import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abcHistory, abcInvoices, cardLabel, clubHistory, inRange, saleReceipt, tenderLabel } from './history.js'

const NOW = '2026-12-16T20:00:00Z'
const member = { id: 'm1', first_name: 'Owen', last_name: 'Kim', barcode: '208123', next_due: 39.99, past_due: 0, join_months_ago: 6 }
const state = {
  club: { number: '00000', name: 'Practice Club' },
  products: [{ id: 'p1', name: 'Energy Drink', price: 3.5 }, { id: 'p2', name: 'Protein Bar', price: 3 }],
  sales: [
    { id: 's1', member_id: 'm2', lines: [{ product_id: 'p1', qty: 1 }], tender: 'card', at: '2026-12-16T18:00:00Z' },
    { id: 's2', member_id: 'm1', lines: [{ product_id: 'p1', qty: 2, commissions: [{ employee: 'Avery Lane', pct: 100 }] }], tender: 'cash', cash_tendered: 10, at: '2026-12-16T19:00:00Z' },
  ],
  payments: [],
}

test('card on file and tender labels', () => {
  assert.equal(cardLabel(member), 'Visa **** 8123')
  assert.equal(tenderLabel('card_on_file', member), 'Visa **** 8123')
  assert.equal(tenderLabel('cash'), 'Cash')
  assert.equal(tenderLabel('card'), 'Credit Card')
})

test('club history: the practice sale on top with its receipt, amounts and employee', () => {
  const h = clubHistory(member, state, NOW)
  const top = h[0]
  assert.equal(top.receipt, saleReceipt(state.club, 1))
  assert.equal(top.receipt, '00000-36-41401')
  assert.equal(top.total, 7)
  assert.equal(top.change, 3)
  assert.equal(top.employee, 'Avery Lane')
  assert.equal(top.tenderLabel, 'Cash')
  assert.ok(h.length > 1, 'invented older purchases too')
  assert.ok(h.every((x, i) => i === 0 || Date.parse(h[i - 1].at) >= Date.parse(x.at)), 'newest first')
  assert.deepEqual(clubHistory(member, state, NOW), h, 'stable')
  for (let i = 0; i < 40; i++) {
    const rows = clubHistory({ ...member, id: `member-${i}-${'x'.repeat(i)}` }, state, NOW)
    assert.ok(rows.every(r => r.tenderLabel && r.employee && r.items[0].qty > 0), 'every invented row has a tender, an employee and an item')
  }
  assert.ok(!h.some(x => x.practice && x.id === 's1'), 'other members\' sales stay off')
})

test('ABC invoices: 12 dues and one annual fee, in date order, all in the future', () => {
  const inv = abcInvoices(member, NOW)
  assert.equal(inv.filter(x => x.profit === 'DUES').length, 12)
  assert.ok(inv.filter(x => x.profit === 'ANNUALFEE').length <= 1)
  assert.ok(inv.every(x => Date.parse(x.at) > Date.parse(NOW)))
  assert.ok(inv.every((x, i) => i === 0 || Date.parse(inv[i - 1].at) <= Date.parse(x.at)))
})

test('ABC history: each dues invoice with its payment stacked above it; past due leaves the last unpaid', () => {
  const h = abcHistory(member, state, NOW)
  assert.equal(h.length, 12)
  assert.deepEqual(h.slice(0, 2).map(x => x.description), ['PAYMENT', 'Dues'])
  assert.equal(h[0].at, h[1].at)
  assert.equal(h[0].payment, -39.99)
  const owing = abcHistory({ ...member, past_due: 39.99 }, state, NOW)
  assert.equal(owing[0].description, 'Dues')
  assert.equal(owing.length, 11)
})

test('transaction date range is inclusive', () => {
  const list = [{ at: '2026-12-01T10:00:00Z' }, { at: '2026-12-10T10:00:00Z' }]
  assert.equal(inRange(list, '2026-12-01', '2026-12-05').length, 1)
  assert.equal(inRange(list, '', '').length, 2)
})
