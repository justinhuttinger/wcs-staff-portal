import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initSim, dispatchSim, simReducer } from './store.js'

const world = {
  now: '2026-12-10T18:00:00.000Z',
  contacts: [{ id: 'c1', ref: 'lead', first_name: 'Dana', last_name: 'Reyes', tags: ['web lead'], notes: [] }],
  conversations: [{ contact_id: 'c1', unread: true, messages: [{ dir: 'in', body: 'Price?', at: '2026-12-10T17:57:00.000Z' }] }],
}

test('initSim copies the world so the seed is never mutated', () => {
  const sim = initSim(world)
  const next = dispatchSim(sim, { type: 'open_conversation', contact_id: 'c1' })
  assert.equal(world.conversations[0].unread, true)
  assert.equal(next.state.conversations[0].unread, false)
})

test('send_message appends an outbound message and logs the action with a timestamp', () => {
  const sim = dispatchSim(initSim(world), { type: 'send_message', contact_id: 'c1', body: '  Hi Dana!  ' })
  const msgs = sim.state.conversations[0].messages
  assert.equal(msgs.length, 2)
  assert.deepEqual({ dir: msgs[1].dir, body: msgs[1].body }, { dir: 'out', body: 'Hi Dana!' })
  assert.equal(sim.log.length, 1)
  assert.equal(sim.log[0].type, 'send_message')
  assert.ok(sim.log[0].at)
})

test('an empty or whitespace message is ignored and not logged', () => {
  const sim = dispatchSim(initSim(world), { type: 'send_message', contact_id: 'c1', body: '   ' })
  assert.equal(sim.state.conversations[0].messages.length, 1)
  assert.equal(sim.log.length, 0)
})

test('tags: add trims and dedupes case-insensitively, remove drops it', () => {
  let sim = dispatchSim(initSim(world), { type: 'add_tag', contact_id: 'c1', tag: ' Contacted ' })
  sim = dispatchSim(sim, { type: 'add_tag', contact_id: 'c1', tag: 'contacted' })
  assert.deepEqual(sim.state.contacts[0].tags, ['web lead', 'Contacted'])
  sim = dispatchSim(sim, { type: 'remove_tag', contact_id: 'c1', tag: 'web lead' })
  assert.deepEqual(sim.state.contacts[0].tags, ['Contacted'])
  assert.equal(sim.log.length, 3)
})

test('unknown actions leave state alone', () => {
  const s = initSim(world).state
  assert.equal(simReducer(s, { type: 'nope' }), s)
})

// ---- Front desk (PR 2) ----
const fd = {
  contacts: [], conversations: [],
  members: [{ id: 'm1', first_name: 'Owen', last_name: 'Pruitt', barcode: '211111', status: 'active' }],
  products: [{ id: 'p1', name: 'Drink', price: 3.5 }],
  checkins: [{ member_id: 'x', at: '2026-12-10T17:50:00.000Z', via: 'barcode' }],
  sales: [],
}

test('check_in appends to checkins (newest last) and is logged', () => {
  const sim = dispatchSim(initSim(fd), { type: 'check_in', member_id: 'm1', via: 'search' })
  assert.equal(sim.state.checkins.length, 2)
  assert.deepEqual({ member_id: sim.state.checkins[1].member_id, via: sim.state.checkins[1].via }, { member_id: 'm1', via: 'search' })
  assert.equal(sim.log[0].type, 'check_in')
})

test('check_in without a member id is ignored', () => {
  const sim = dispatchSim(initSim(fd), { type: 'check_in', member_id: '' })
  assert.equal(sim.state.checkins.length, 1)
  assert.equal(sim.log.length, 0)
})

test('complete_sale records lines, member, tender and cash; empty carts are ignored', () => {
  let sim = dispatchSim(initSim(fd), { type: 'complete_sale', member_id: null, lines: [], tender: 'cash', cash_tendered: 20 })
  assert.equal(sim.state.sales.length, 0)
  sim = dispatchSim(sim, { type: 'complete_sale', member_id: 'm1', lines: [{ product_id: 'p1', qty: 2 }], tender: 'cash', cash_tendered: 20 })
  const s = sim.state.sales[0]
  assert.equal(sim.state.sales.length, 1)
  assert.ok(s.id)
  assert.deepEqual({ member_id: s.member_id, lines: s.lines, tender: s.tender, cash_tendered: s.cash_tendered },
    { member_id: 'm1', lines: [{ product_id: 'p1', qty: 2 }], tender: 'cash', cash_tendered: 20 })
})

test('cartTotal and changeDue work in cents from world prices', async () => {
  const { cartTotal, changeDue } = await import('./store.js')
  assert.equal(cartTotal(fd.products, [{ product_id: 'p1', qty: 3 }]), 10.5)
  assert.equal(changeDue(10.5, 20), 9.5)
  assert.equal(changeDue(10.5, 5), null)
  assert.equal(cartTotal(fd.products, [{ product_id: 'gone', qty: 1 }]), 0)
})
