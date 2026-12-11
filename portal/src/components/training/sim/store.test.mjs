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

// ---- Register maths (ABC build sheet 5.1) ----
const reg = [{ id: 'ff', name: 'Farm Fed - Cookies & Cream', price: 59.99 }, { id: 'gm', name: 'Gorilla Mind RTD - Root Beer', price: 3.49 }]

test('saleTotals: plain lines sum list prices; nothing discounted', async () => {
  const { saleTotals } = await import('./store.js')
  assert.deepEqual(saleTotals(reg, [{ product_id: 'ff', qty: 1 }, { product_id: 'gm', qty: 1 }]),
    { extended: 63.48, discounts: 0, tax: 0, total: 63.48, grand: 63.48 })
})

test('saleTotals: 25% item discount rounds per line to the cent (14.9975 -> 15.00)', async () => {
  const { saleTotals } = await import('./store.js')
  const lines = [{ product_id: 'ff', qty: 1, discount: { name: '25%', pct: 25 } }, { product_id: 'gm', qty: 1 }]
  assert.deepEqual(saleTotals(reg, lines), { extended: 63.48, discounts: 15, tax: 0, total: 48.48, grand: 48.48 })
})

test('saleTotals: extended price override replaces the line amount', async () => {
  const { saleTotals, lineAmounts } = await import('./store.js')
  const lines = [{ product_id: 'ff', qty: 1, discount: { name: '25%', pct: 25 } }, { product_id: 'gm', qty: 1, extended: 1 }]
  assert.deepEqual(saleTotals(reg, lines), { extended: 60.99, discounts: 15, tax: 0, total: 45.99, grand: 45.99 })
  assert.deepEqual(lineAmounts({ product_id: 'gm', qty: 3, extended: 1 }, 3.49), { unit: 0.33, extended: 1, discount: 0, preTax: 1 })
})

test('saleTotals: unit price override times qty; fixed discounts cap at the line amount', async () => {
  const { saleTotals, lineAmounts } = await import('./store.js')
  assert.deepEqual(lineAmounts({ product_id: 'gm', qty: 2, unit_price: 2.5 }, 3.49), { unit: 2.5, extended: 5, discount: 0, preTax: 5 })
  assert.deepEqual(lineAmounts({ product_id: 'gm', qty: 1, discount: { name: '25 DOLLARS OFF', amount: 25 } }, 3.49),
    { unit: 3.49, extended: 3.49, discount: 3.49, preTax: 0 })
  assert.equal(saleTotals(reg, [{ product_id: 'ff', qty: 2, discount: { name: '100 DOLLARS OFF', amount: 100 } }]).total, 19.98)
})

test('complete_sale keeps register edits on lines but adds no keys to plain lines', () => {
  const lines = [
    { product_id: 'p1', qty: 1, extended: 1, discount: { name: '25%', pct: 25 }, waive_tax: true, commissions: [{ employee: 'Avery Lane', pct: 100 }] },
    { product_id: 'p1', qty: 2, unit_price: null, extended: null, discount: null, waive_tax: false, commissions: [] },
  ]
  const sim = dispatchSim(initSim(fd), { type: 'complete_sale', member_id: null, lines, tender: 'cash', cash_tendered: 20 })
  assert.deepEqual(sim.state.sales[0].lines, [
    { product_id: 'p1', qty: 1, extended: 1, discount: { name: '25%', pct: 25 }, waive_tax: true, commissions: [{ employee: 'Avery Lane', pct: 100 }] },
    { product_id: 'p1', qty: 2 },
  ])
})

// ---- CRM contact screens (GHL exact copy) ----
test('open_contact is logged but leaves the world alone', () => {
  const sim = dispatchSim(initSim(world), { type: 'open_contact', contact_id: 'c1', from: 'list' })
  assert.deepEqual(sim.state, initSim(world).state)
  assert.equal(sim.log.length, 1)
  assert.equal(sim.log[0].type, 'open_contact')
  assert.equal(dispatchSim(initSim(world), { type: 'open_contact' }).log.length, 0)
})

test('update_field sets core fields on the contact and custom ones under fields', () => {
  let sim = dispatchSim(initSim(world), { type: 'update_field', contact_id: 'c1', field: 'email', value: ' dana@example.com ' })
  sim = dispatchSim(sim, { type: 'update_field', contact_id: 'c1', field: 'contact_type', value: 'Customer' })
  const c = sim.state.contacts[0]
  assert.equal(c.email, 'dana@example.com')
  assert.deepEqual(c.fields, { contact_type: 'Customer' })
  assert.equal(c.first_name, 'Dana')
  assert.equal(sim.log.length, 2)
})

test('update_field without a field name is ignored', () => {
  const sim = dispatchSim(initSim(world), { type: 'update_field', contact_id: 'c1', field: ' ', value: 'x' })
  assert.equal(sim.log.length, 0)
})

test('add_note appends a trimmed note with a time; blank notes are ignored', () => {
  let sim = dispatchSim(initSim(world), { type: 'add_note', contact_id: 'c1', body: '  Asked about price  ' })
  sim = dispatchSim(sim, { type: 'add_note', contact_id: 'c1', body: '  ' })
  const notes = sim.state.contacts[0].notes
  assert.equal(notes.length, 1)
  assert.equal(notes[0].body, 'Asked about price')
  assert.ok(notes[0].at)
  assert.equal(sim.log.length, 1)
})

test('set_owner assigns and unassigns', () => {
  let sim = dispatchSim(initSim(world), { type: 'set_owner', contact_id: 'c1', owner: 'Staff One' })
  assert.equal(sim.state.contacts[0].owner, 'Staff One')
  sim = dispatchSim(sim, { type: 'set_owner', contact_id: 'c1', owner: null })
  assert.equal(sim.state.contacts[0].owner, null)
  assert.equal(sim.log.length, 2)
})

test('add_follower dedupes and remove_follower drops', () => {
  let sim = dispatchSim(initSim(world), { type: 'add_follower', contact_id: 'c1', follower: 'Staff One' })
  sim = dispatchSim(sim, { type: 'add_follower', contact_id: 'c1', follower: 'Staff One' })
  sim = dispatchSim(sim, { type: 'add_follower', contact_id: 'c1', follower: 'Staff Two' })
  assert.deepEqual(sim.state.contacts[0].followers, ['Staff One', 'Staff Two'])
  sim = dispatchSim(sim, { type: 'remove_follower', contact_id: 'c1', follower: 'Staff One' })
  assert.deepEqual(sim.state.contacts[0].followers, ['Staff Two'])
})

test('a reply sent from Contact Details is the same send_message action', () => {
  let sim = dispatchSim(initSim(world), { type: 'open_contact', contact_id: 'c1' })
  sim = dispatchSim(sim, { type: 'open_conversation', contact_id: 'c1' })
  sim = dispatchSim(sim, { type: 'send_message', contact_id: 'c1', body: 'Hi Dana!' })
  assert.deepEqual(sim.log.map(a => a.type), ['open_contact', 'open_conversation', 'send_message'])
  assert.equal(sim.state.conversations[0].unread, false)
  assert.equal(sim.state.conversations[0].messages.at(-1).body, 'Hi Dana!')
})
