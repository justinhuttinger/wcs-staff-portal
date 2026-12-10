import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyCart, cartReducer, lastCommissions, saleLines, needsCommission } from './cart.js'

const run = (actions, start = emptyCart()) => actions.reduce(cartReducer, start)

test('add_item appends a new line (qty 1, no edits) with its own key', () => {
  const c = run([{ type: 'add_item', product_id: 'p1' }, { type: 'add_item', product_id: 'p2' }])
  assert.equal(c.lines.length, 2)
  assert.deepEqual(c.lines.map(l => [l.product_id, l.qty, l.discount, l.extended, l.unit_price, l.waive_tax]),
    [['p1', 1, null, null, null, false], ['p2', 1, null, null, null, false]])
  assert.notEqual(c.lines[0].key, c.lines[1].key)
})

test('the first item needs a commission; later items reuse the last one', () => {
  let c = run([{ type: 'add_item', product_id: 'p1' }])
  assert.equal(needsCommission(emptyCart()), true)
  const key = c.lines[0].key
  c = cartReducer(c, { type: 'set_commissions', key, commissions: [{ employee: 'Avery Lane', pct: 100 }] })
  assert.equal(needsCommission(c), false)
  c = cartReducer(c, { type: 'add_item', product_id: 'p2', commissions: lastCommissions(c) })
  assert.deepEqual(c.lines[1].commissions, [{ employee: 'Avery Lane', pct: 100 }])
})

test('set_qty clamps to 1..200 and drops an extended price override', () => {
  let c = run([{ type: 'add_item', product_id: 'p1' }])
  const key = c.lines[0].key
  c = cartReducer(c, { type: 'set_price', key, kind: 'extended', value: 1 })
  assert.equal(c.lines[0].extended, 1)
  c = cartReducer(c, { type: 'set_qty', key, qty: 3 })
  assert.deepEqual([c.lines[0].qty, c.lines[0].extended], [3, null])
  assert.equal(cartReducer(c, { type: 'set_qty', key, qty: 900 }).lines[0].qty, 200)
  assert.equal(cartReducer(c, { type: 'set_qty', key, qty: 0 }).lines[0].qty, 1)
})

test('set_price unit clears the extended override; set_discount, toggle_waive_tax, remove_line', () => {
  let c = run([{ type: 'add_item', product_id: 'p1' }, { type: 'add_item', product_id: 'p2' }])
  const [a, b] = c.lines.map(l => l.key)
  c = cartReducer(c, { type: 'set_price', key: a, kind: 'extended', value: 5 })
  c = cartReducer(c, { type: 'set_price', key: a, kind: 'unit', value: 2 })
  assert.deepEqual([c.lines[0].unit_price, c.lines[0].extended], [2, null])
  c = cartReducer(c, { type: 'set_discount', key: a, discount: { name: '25%', pct: 25 } })
  assert.deepEqual(c.lines[0].discount, { name: '25%', pct: 25 })
  c = cartReducer(c, { type: 'set_discount', key: a, discount: null })
  assert.equal(c.lines[0].discount, null)
  c = cartReducer(c, { type: 'toggle_waive_tax', key: b })
  assert.equal(c.lines[1].waive_tax, true)
  c = cartReducer(c, { type: 'remove_line', key: a })
  assert.deepEqual(c.lines.map(l => l.product_id), ['p2'])
})

test('set_member and clear', () => {
  let c = run([{ type: 'set_member', member_id: 'm1' }, { type: 'add_item', product_id: 'p1' }])
  assert.equal(c.member_id, 'm1')
  c = cartReducer(c, { type: 'clear' })
  assert.deepEqual([c.member_id, c.lines.length], [null, 0])
  // keys never repeat after a clear
  const again = cartReducer(c, { type: 'add_item', product_id: 'p1' })
  assert.notEqual(again.lines[0].key, 'l1')
})

test('saleLines sends product, qty and only the edits that were made', () => {
  let c = run([{ type: 'add_item', product_id: 'p1' }, { type: 'add_item', product_id: 'p2' }])
  const [a] = c.lines.map(l => l.key)
  c = cartReducer(c, { type: 'set_discount', key: a, discount: { name: '25%', pct: 25 } })
  assert.deepEqual(saleLines(c), [
    { product_id: 'p1', qty: 1, discount: { name: '25%', pct: 25 } },
    { product_id: 'p2', qty: 1 },
  ])
})

test('unknown actions return the same cart', () => {
  const c = emptyCart()
  assert.equal(cartReducer(c, { type: 'nope' }), c)
})
