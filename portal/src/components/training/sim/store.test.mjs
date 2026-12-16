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

// ---- Pipeline, calendar and member account actions ----
const fdWorld = {
  now: '2026-12-14T19:00:00.000Z',
  contacts: [{ id: 'c1', first_name: 'Dana', last_name: 'Reyes', tags: [] }],
  conversations: [],
  opportunities: [{ id: 'o1', contact_id: 'c1', stage: 'New Lead', status: 'open' }],
  appointments: [{ id: 'a1', contact_id: 'c1', calendar: 'tour', at: '2026-12-15T01:30:00.000Z', status: 'confirmed' }],
  members: [
    { id: 'm1', first_name: 'Owen', last_name: 'Kim', status: 'past_due', past_due: 75, next_due: 39.99, alerts: [{ text: 'PAYMENT OVERDUE 3 DAYS', level: 'danger' }, { text: 'WELCOME', level: 'info' }] },
    { id: 'm2', first_name: 'Iris', last_name: 'Lam', status: 'active', past_due: 0, next_due: 39.99, alerts: [] },
  ],
  payments: [], freezes: [], cancellations: [],
}

test('pipeline and calendar actions update the right record and are logged', () => {
  let sim = dispatchSim(initSim(fdWorld), { type: 'move_opportunity', opportunity_id: 'o1', stage: 'Tour Booked' })
  sim = dispatchSim(sim, { type: 'book_appointment', appointment_id: 'a2', contact_id: 'c1', calendar: 'day_one', start: '2026-12-16T18:00:00.000Z' })
  sim = dispatchSim(sim, { type: 'reschedule_appointment', appointment_id: 'a1', start: '2026-12-16T02:00:00.000Z' })
  sim = dispatchSim(sim, { type: 'set_appointment_status', appointment_id: 'a2', status: 'noshow' })
  sim = dispatchSim(sim, { type: 'set_appointment_status', appointment_id: 'a2', status: 'bogus' })
  assert.equal(sim.state.opportunities[0].stage, 'Tour Booked')
  assert.equal(sim.state.appointments.find(a => a.id === 'a1').at, '2026-12-16T02:00:00.000Z')
  assert.equal(sim.state.appointments.find(a => a.id === 'a2').status, 'noshow')
  assert.equal(sim.log.length, 4)
})

test('a partial payment lowers past due; paying the rest clears the overdue alert and status', () => {
  let sim = dispatchSim(initSim(fdWorld), { type: 'take_payment', member_id: 'm1', amount: 25, tender: 'cash' })
  assert.equal(sim.state.members[0].past_due, 50)
  assert.equal(sim.state.members[0].status, 'past_due')
  sim = dispatchSim(sim, { type: 'take_payment', member_id: 'm1', amount: 50, tender: 'card' })
  const m = sim.state.members[0]
  assert.deepEqual([m.past_due, m.status, m.alerts.map(a => a.text)], [0, 'active', ['WELCOME']])
  assert.equal(sim.state.payments.length, 2)
  assert.equal(dispatchSim(sim, { type: 'take_payment', member_id: 'm1', amount: 0 }).log.length, 2, 'zero payment ignored')
})

test('freeze and cancel set status, swap the status alert and keep a record', () => {
  let sim = dispatchSim(initSim(fdWorld), { type: 'freeze_member', member_id: 'm2', months: 3 })
  assert.equal(sim.state.members[1].status, 'frozen')
  assert.deepEqual(sim.state.members[1].alerts.map(a => a.text), ['MEMBERSHIP FROZEN'])
  sim = dispatchSim(sim, { type: 'cancel_member', member_id: 'm2', fee: 100, final_dues: 39.99 })
  assert.deepEqual(sim.state.members[1].alerts.map(a => a.text), ['MEMBERSHIP CANCELLED'])
  assert.deepEqual(sim.state.cancellations[0].fee, 100)
  assert.equal(sim.state.freezes[0].months, 3)
})

test('a custom alert (e.g. a nickname) keeps its colour, note, time and expiry', () => {
  const sim = dispatchSim(initSim(fdWorld), { type: 'add_member_alert', member_id: 'm2', text: 'Goes by Izzy', color: 'green', note: 'Nickname', at: '2026-12-16T18:00:00Z', expires: '2027-01-31' })
  const [{ at, ...alert }] = sim.state.members[1].alerts
  assert.deepEqual(alert, { text: 'Goes by Izzy', level: 'info', color: 'green', note: 'Nickname', expires: '2027-01-31' })
  assert.ok(!Number.isNaN(Date.parse(at)), 'stamped with when it was made')
  const bad = dispatchSim(initSim(fdWorld), { type: 'add_member_alert', member_id: 'm2', text: 'X', expires: 'soon' })
  assert.equal(bad.state.members[1].alerts[0].expires, undefined)
})

test('alerts, notes and enrollments land on the member; danger alerts cannot be dismissed', () => {
  let sim = dispatchSim(initSim(fdWorld), { type: 'add_member_alert', member_id: 'm2', text: ' Bring waiver ' })
  sim = dispatchSim(sim, { type: 'add_member_note', member_id: 'm2', text: 'Asked about PT' })
  sim = dispatchSim(sim, { type: 'enroll_event', member_id: 'm2', event_id: 'e1', name: 'Zumba' })
  sim = dispatchSim(sim, { type: 'enroll_event', member_id: 'm2', event_id: 'e1', name: 'Zumba' })
  sim = dispatchSim(sim, { type: 'dismiss_member_alert', member_id: 'm1', index: 0 })
  const [m1, m2] = sim.state.members
  assert.deepEqual(m2.alerts.map(({ at, ...a }) => a), [{ text: 'Bring waiver', level: 'info' }])
  assert.equal(m2.notes[0].body, 'Asked about PT')
  assert.equal(m2.enrollments.length, 1)
  assert.equal(m1.alerts.length, 2, 'payment alert stays')
  sim = dispatchSim(sim, { type: 'dismiss_member_alert', member_id: 'm1', index: 1 })
  assert.deepEqual(sim.state.members[0].alerts.map(a => a.text), ['PAYMENT OVERDUE 3 DAYS'])
})

test('new_agreement: Save & Hold stores the agreement only; Save and Pay adds the member and a POS item', () => {
  const base = { members: [], products: [] }
  const a = { plan_id: 'monthly-12', plan_name: 'Monthly 12 Month', membership_type: 'SINGLE', dues: 39.99, first_name: 'Avery', last_name: 'Lane', barcode: '123456', due_today: 88.99 }
  const held = simReducer(base, { type: 'new_agreement', agreement: a, pay: false })
  assert.equal(held.agreements[0].status, 'hold')
  assert.equal(held.members.length, 0)
  const paid = simReducer(base, { type: 'new_agreement', agreement: { ...a, member_id: 'm-new', product_id: 'p-new' }, pay: true })
  assert.equal(paid.agreements[0].status, 'pending_payment')
  assert.equal(paid.members[0].id, 'm-new')
  assert.equal(paid.members[0].next_due, 39.99)
  assert.deepEqual(paid.products[0], { id: 'p-new', name: 'New Agreement: Monthly 12 Month', category: 'Agreements', price: 88.99, agreement_id: 'agr-1' })
  assert.equal(simReducer(base, { type: 'new_agreement', agreement: { ...a, first_name: ' ' }, pay: true }), base)
})

test('new_agreement: one POS item per amount due, and Convert / Rewrite update the same person', () => {
  const prospect = { id: 'pr1', first_name: 'Avery', last_name: 'Lane', status: 'prospect', membership_type: 'Prospect', alerts: [{ text: 'PROSPECT', level: 'danger' }, { text: 'NICKNAME: AJ', level: 'info' }] }
  const base = { members: [prospect], products: [] }
  const a = { plan_id: 'monthly-m2m', plan_name: '1. Single - Month to Month - CC', membership_type: 'SINGLE', dues: 60, first_name: 'Avery', last_name: 'Lane', barcode: '777001',
    member_id: 'pr1', product_id: 'p-d', product_items: [{ id: 'p-d', name: 'DUES PAYMENT', price: 60 }, { id: 'p-e', name: 'ENROLLMENT FEE', price: 40 }] }
  const s = simReducer(base, { type: 'new_agreement', agreement: a, pay: true })
  assert.equal(s.members.length, 1)
  assert.deepEqual([s.members[0].status, s.members[0].membership_type, s.members[0].barcode], ['active', 'SINGLE', '777001'])
  assert.deepEqual(s.members[0].alerts.map(x => x.text), ['NICKNAME: AJ'])
  assert.deepEqual(s.products.map(p => [p.id, p.price]), [['p-d', 60], ['p-e', 40]])
})

test('book_appointment keeps a title and a valid status', () => {
  const sim = dispatchSim(initSim({ contacts: [], conversations: [] }), { type: 'book_appointment', appointment_id: 'b1', contact_id: 'c1', calendar: 'tour', start: '2026-12-16T18:00:00.000Z', status: 'showed', title: 'Tour with Jo' })
  assert.deepEqual([sim.state.appointments[0].status, sim.state.appointments[0].title], ['showed', 'Tour with Jo'])
})

test('manual actions: log a call, complete, skip', () => {
  const w = { contacts: [{ id: 'c1', first_name: 'Jo', last_name: 'Lee' }], conversations: [],
    manual_actions: [{ id: 'm1', contact_id: 'c1', status: 'pending' }, { id: 'm2', contact_id: 'c1', status: 'pending' }, { id: 'm3', contact_id: 'c1', status: 'pending' }] }
  let sim = dispatchSim(initSim(w), { type: 'log_call', contact_id: 'c1', action_id: 'm1', outcome: 'No Answer', note: 'left voicemail' })
  sim = dispatchSim(sim, { type: 'log_call', contact_id: 'c1', outcome: 'Maybe' })
  sim = dispatchSim(sim, { type: 'skip_manual_action', action_id: 'm2' })
  sim = dispatchSim(sim, { type: 'complete_manual_action', action_id: 'm3' })
  sim = dispatchSim(sim, { type: 'skip_manual_action', action_id: 'm1' })
  const st = Object.fromEntries(sim.state.manual_actions.map(a => [a.id, a.status]))
  assert.deepEqual(st, { m1: 'done', m2: 'skipped', m3: 'done' })
  assert.equal(sim.state.manual_actions[0].outcome, 'No Answer')
  assert.equal(sim.state.contacts[0].fields.last_call_outcome, 'No Answer')
  assert.equal(sim.state.contacts[0].notes[0].body, 'Call logged: No Answer - left voicemail')
  assert.equal(sim.state.call_logs.length, 1)
  assert.equal(sim.log.length, 4)
})

test('a freeze keeps the dialog\'s freeze type without clobbering the action type', () => {
  const sim = initSim({ contacts: [], conversations: [], members: [{ id: 'm1', status: 'active', alerts: [] }] })
  const out = dispatchSim(sim, { type: 'freeze_member', member_id: 'm1', months: 2, freeze_type: 'Time', start: '2026-12-14' })
  assert.equal(out.state.freezes.length, 1)
  assert.equal(out.state.freezes[0].freeze_type, 'Time')
  assert.equal(out.state.members[0].status, 'frozen')
})

test('blocked time: saves, edits by id, rejects end before start, removes', () => {
  let sim = initSim({ contacts: [], conversations: [] })
  sim = dispatchSim(sim, { type: 'block_time', block_id: 'b1', calendar: 'tour', start: '2026-12-15T20:00:00Z', end: '2026-12-15T21:00:00Z', title: 'Staff meeting' })
  assert.equal(sim.state.blocked_slots.length, 1)
  assert.equal(sim.state.blocked_slots[0].title, 'Staff meeting')
  sim = dispatchSim(sim, { type: 'block_time', block_id: 'b1', calendar: 'bogus', start: '2026-12-15T20:00:00Z', end: '2026-12-15T22:00:00Z' })
  assert.equal(sim.state.blocked_slots.length, 1)
  assert.equal(sim.state.blocked_slots[0].calendar, 'all')
  const before = sim
  sim = dispatchSim(sim, { type: 'block_time', block_id: 'b2', start: '2026-12-15T20:00:00Z', end: '2026-12-15T19:00:00Z' })
  assert.equal(sim, before, 'end before start is a no-op')
  sim = dispatchSim(sim, { type: 'remove_blocked_time', block_id: 'b1' })
  assert.deepEqual(sim.state.blocked_slots, [])
})

test('snippets and trigger links start with defaults and can be added, edited and deleted', () => {
  let sim = initSim({ contacts: [], conversations: [] })
  const n = sim.state.snippets.length
  assert.ok(n > 0 && sim.state.trigger_links.length > 0)
  sim = dispatchSim(sim, { type: 'save_snippet', snippet_id: 's-new', name: ' Promo ', body: 'Half off this week!' })
  assert.equal(sim.state.snippets.length, n + 1)
  assert.equal(sim.state.snippets.at(-1).name, 'Promo')
  sim = dispatchSim(sim, { type: 'save_snippet', snippet_id: 's-new', name: 'Promo', body: 'Changed' })
  assert.equal(sim.state.snippets.at(-1).body, 'Changed')
  assert.equal(dispatchSim(sim, { type: 'save_snippet', snippet_id: 'x', name: 'No body', body: ' ' }), sim)
  sim = dispatchSim(sim, { type: 'delete_snippet', snippet_id: 's-new' })
  assert.equal(sim.state.snippets.length, n)
  assert.equal(dispatchSim(sim, { type: 'save_trigger_link', link_id: 'l', name: 'Bad', url: 'not a url' }), sim)
  sim = dispatchSim(sim, { type: 'save_trigger_link', link_id: 'l', name: 'Promo', url: 'https://example.com/promo' })
  assert.equal(sim.state.trigger_links.at(-1).clicks, 0)
  sim = dispatchSim(sim, { type: 'delete_trigger_link', link_id: 'l' })
  assert.ok(!sim.state.trigger_links.some(x => x.id === 'l'))
})

test('set_member_udf merges trimmed values onto the member', () => {
  let sim = initSim({ contacts: [], conversations: [], members: [{ id: 'm1', alerts: [] }] })
  sim = dispatchSim(sim, { type: 'set_member_udf', member_id: 'm1', fields: { shirt_size: ' L ' } })
  sim = dispatchSim(sim, { type: 'set_member_udf', member_id: 'm1', fields: { fitness_goal: 'Get Stronger' } })
  assert.deepEqual(sim.state.members[0].udf, { shirt_size: 'L', fitness_goal: 'Get Stronger' })
  assert.equal(dispatchSim(sim, { type: 'set_member_udf', fields: { a: 1 } }), sim, 'no member is a no-op')
})

test('receive_message adds an unread inbound text; an empty one is ignored', () => {
  let sim = dispatchSim(initSim(world), { type: 'open_conversation', contact_id: 'c1' })
  sim = dispatchSim(sim, { type: 'receive_message', contact_id: 'c1', body: ' maybe thursday? ' })
  const conv = sim.state.conversations[0]
  assert.equal(conv.unread, true)
  assert.deepEqual({ dir: conv.messages.at(-1).dir, body: conv.messages.at(-1).body }, { dir: 'in', body: 'maybe thursday?' })
  const same = dispatchSim(sim, { type: 'receive_message', contact_id: 'c1', body: '  ' })
  assert.equal(same, sim)
})

test('new_agreement: Rewrite on a current (frozen) member replaces their agreement in place', () => {
  const m = { id: 'm1', first_name: 'Jo', last_name: 'Park', status: 'frozen', membership_type: 'SINGLE', plan: 'Old plan', next_due: 30, agreement_number: '100',
    freeze: { months: 2 }, alerts: [{ text: 'MEMBERSHIP FROZEN', level: 'danger' }] }
  const a = { plan_id: 'monthly-12', plan_name: 'Single 1 Year', membership_type: 'SINGLE', dues: 45, first_name: 'Jo', last_name: 'Park', agreement_number: '200', member_id: 'm1' }
  const s = simReducer({ members: [m], products: [] }, { type: 'new_agreement', agreement: a, pay: true })
  assert.equal(s.members.length, 1)
  const r = s.members[0]
  assert.deepEqual([r.status, r.plan, r.next_due, r.agreement_number, r.freeze, r.alerts.length], ['active', 'Single 1 Year', 45, '200', null, 0])
})
