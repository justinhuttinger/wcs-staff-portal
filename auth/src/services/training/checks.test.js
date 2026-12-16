const { test } = require('node:test')
const assert = require('node:assert/strict')
const { gradeAttempt } = require('./checks')

const seedWorld = {
  now: '2026-12-10T18:00:00.000Z',
  contacts: [{ id: 'c1', ref: 'lead', first_name: 'Dana', last_name: 'Reyes', tags: [], notes: [] }],
  conversations: [{ contact_id: 'c1', unread: true, messages: [{ dir: 'in', body: 'How much is a membership?', at: '2026-12-10T17:57:00.000Z' }] }],
}

const mission = {
  checks: [
    { id: 'sent', type: 'reply_sent', ref: 'lead', weight: 30, label: 'Replied', pass: 'You replied.', fail: 'You never replied.' },
    { id: 'name', type: 'reply_uses_first_name', ref: 'lead', weight: 15, label: 'Used their name', fail: 'Use their first name.' },
    { id: 'invite', type: 'reply_matches_any', ref: 'lead', words: ['tour', 'come in', 'stop by'], weight: 20, label: 'Invited in', fail: 'Invite them in.' },
    { id: 'q', type: 'reply_ends_with_question', ref: 'lead', weight: 15, label: 'Ended with a question', fail: 'End with a question.' },
    { id: 'len', type: 'reply_max_length', ref: 'lead', max: 320, weight: 10, label: 'Short', fail: 'Too long.' },
    { id: 'dash', type: 'no_em_dash', ref: 'lead', weight: 5, label: 'No em dash', fail: 'No em dashes.' },
    { id: 'read', type: 'conversation_read', ref: 'lead', weight: 5, label: 'Opened it', fail: 'Open the conversation.' },
  ],
}

const withReply = (body, extra = {}) => ({
  ...seedWorld,
  conversations: [{
    contact_id: 'c1', unread: false,
    messages: [...seedWorld.conversations[0].messages, { dir: 'out', body, at: '2026-12-10T18:01:00.000Z' }],
  }],
  ...extra,
})

test('a perfect reply scores 100 and passes', () => {
  const r = gradeAttempt(mission, seedWorld, withReply('Hi Dana! Great question. Want to stop by for a quick tour today?'), [])
  assert.equal(r.score, 100)
  assert.equal(r.passed, true)
  assert.ok(r.results.every(x => x.ok))
})

test('no reply fails every reply check with the fail message', () => {
  const state = { ...seedWorld, conversations: [{ ...seedWorld.conversations[0], unread: false }] }
  const r = gradeAttempt(mission, seedWorld, state, [])
  const sent = r.results.find(x => x.id === 'sent')
  assert.equal(sent.ok, false)
  assert.equal(sent.message, 'You never replied.')
  assert.equal(r.score, 5)
  assert.equal(r.passed, false)
})

test('a whitespace-only outbound message is not a reply', () => {
  const r = gradeAttempt(mission, seedWorld, withReply('   '), [])
  assert.equal(r.results.find(x => x.id === 'sent').ok, false)
})

test('em dash, missing name and missing question are each caught', () => {
  const r = gradeAttempt(mission, seedWorld, withReply('Memberships start low — come in for a tour.'), [])
  const ok = Object.fromEntries(r.results.map(x => [x.id, x.ok]))
  assert.deepEqual(ok, { sent: true, name: false, invite: true, q: false, len: true, dash: false, read: true })
  assert.equal(r.score, 65)
  assert.equal(r.passed, false)
})

test('name match is a whole word, case-insensitive', () => {
  const r = gradeAttempt(mission, seedWorld, withReply('hey dana, want a tour?'), [])
  assert.equal(r.results.find(x => x.id === 'name').ok, true)
  const r2 = gradeAttempt(mission, seedWorld, withReply('Hey Danielle, want a tour?'), [])
  assert.equal(r2.results.find(x => x.id === 'name').ok, false)
})

test('unknown check type fails that check with a clear message and does not throw', () => {
  const m = { checks: [{ id: 'x', type: 'teleport', ref: 'lead', weight: 10, label: 'X' }, mission.checks[0]] }
  const r = gradeAttempt(m, seedWorld, withReply('Hi Dana, tour?'), [])
  const x = r.results.find(x => x.id === 'x')
  assert.equal(x.ok, false)
  assert.equal(x.message, 'Unknown check type: teleport')
  assert.equal(r.score, 75)
})

test('contacts come from the stored seed world, not the posted state', () => {
  // The posted state renames the lead's contact id; the check still looks for c1.
  const forged = withReply('Hi Dana, tour?')
  forged.contacts = [{ id: 'fake', ref: 'lead', first_name: 'Dana' }]
  forged.conversations[0].contact_id = 'fake'
  const r = gradeAttempt(mission, seedWorld, forged, [])
  assert.equal(r.results.find(x => x.id === 'sent').ok, false)
})

test('tag_added passes only when the tag is new on that contact', () => {
  const m = { checks: [{ id: 't', type: 'tag_added', ref: 'lead', tag: 'contacted', weight: 10, label: 'Tagged' }] }
  const state = { ...seedWorld, contacts: [{ ...seedWorld.contacts[0], tags: ['Contacted'] }] }
  assert.equal(gradeAttempt(m, seedWorld, state, []).score, 100)
  assert.equal(gradeAttempt(m, seedWorld, seedWorld, []).score, 0)
})

test('missing or garbage final state grades as zero without throwing', () => {
  assert.equal(gradeAttempt(mission, seedWorld, null, null).score, 0)
  assert.equal(gradeAttempt(mission, seedWorld, { conversations: 'x' }, []).score, 0)
})

// ---- Front desk (PR 2) ----
const fdWorld = {
  now: '2026-12-10T18:00:00.000Z',
  contacts: [], conversations: [],
  members: [
    { id: 'm1', ref: 'target', first_name: 'Owen', last_name: 'Pruitt', barcode: '211111', status: 'active' },
    { id: 'm2', ref: 'twin', first_name: 'Jada', last_name: 'Pruitt', barcode: '222222', status: 'active' },
    { id: 'm9', ref: null, first_name: 'Eli', last_name: 'Kim', barcode: '299999', status: 'active' },
  ],
  products: [
    { id: 'p1', ref: 'drink1', name: 'Drink', category: 'Drinks', price: 3.5 },
    { id: 'p2', ref: 'snack1', name: 'Bar', category: 'Snacks', price: 2.75 },
  ],
  checkins: [{ member_id: 'm9', at: '2026-12-10T17:50:00.000Z', via: 'barcode' }],
  sales: [],
}
const after = (patch) => ({ ...fdWorld, ...patch })
const ci = (...ids) => [...fdWorld.checkins, ...ids.map(id => ({ member_id: id, at: '2026-12-10T18:01:00.000Z', via: 'search' }))]
const fdCheck = (checks) => ({ checks: checks.map((c, i) => ({ id: 'c' + i, weight: 10, label: 'L' + i, ...c })) })

test('checked_in + no_wrong_checkins: right twin passes, wrong twin fails both', () => {
  const m = fdCheck([{ type: 'checked_in', ref: 'target' }, { type: 'no_wrong_checkins', ref: 'target' }])
  assert.equal(gradeAttempt(m, fdWorld, after({ checkins: ci('m1') }), []).score, 100)
  assert.equal(gradeAttempt(m, fdWorld, after({ checkins: ci('m2') }), []).score, 0)
  assert.equal(gradeAttempt(m, fdWorld, after({ checkins: ci('m2', 'm1') }), []).score, 50)
  // the seed feed's check-in of m9 doesn't count as a wrong one
  assert.equal(gradeAttempt(m, fdWorld, fdWorld, []).results[1].ok, true)
})

const sale = (o) => ({ id: 's1', member_id: null, lines: [{ product_id: 'p2', qty: 1 }], tender: 'card', cash_tendered: null, ...o })

test('sale_items matches exact items and quantities, merging repeated lines', () => {
  const m = fdCheck([{ type: 'sale_items', items: [{ ref: 'drink1', qty: 2 }, { ref: 'snack1', qty: 1 }] }])
  const good = sale({ lines: [{ product_id: 'p1', qty: 1 }, { product_id: 'p2', qty: 1 }, { product_id: 'p1', qty: 1 }] })
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [good] }), []).score, 100)
  const extra = sale({ lines: [{ product_id: 'p1', qty: 2 }, { product_id: 'p2', qty: 2 }] })
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [extra] }), []).score, 0)
  assert.equal(gradeAttempt(m, fdWorld, fdWorld, []).score, 0)
})

test('sale_member: ref must be attached; null means a walk-in guest', () => {
  const m = fdCheck([{ type: 'sale_member', ref: 'target' }])
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({ member_id: 'm1' })] }), []).score, 100)
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({ member_id: 'm2' })] }), []).score, 0)
  const g = fdCheck([{ type: 'sale_member', ref: null }])
  assert.equal(gradeAttempt(g, fdWorld, after({ sales: [sale({ member_id: null })] }), []).score, 100)
})

test('sale_tender accepts any listed tender', () => {
  const m = fdCheck([{ type: 'sale_tender', tender: ['card', 'card_on_file'] }])
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({ tender: 'card_on_file' })] }), []).score, 100)
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({ tender: 'cash' })] }), []).score, 0)
})

test('cash_tendered checks the amount entered and that it covers the seed-priced total', () => {
  const m = fdCheck([{ type: 'cash_tendered', amount: 20 }])
  const lines = [{ product_id: 'p1', qty: 2 }]
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({ tender: 'cash', cash_tendered: 20, lines })] }), []).score, 100)
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({ tender: 'cash', cash_tendered: 10, lines })] }), []).score, 0)
  // posted state can't make the items cheaper: prices come from the seed world
  const cheap = after({ products: [{ id: 'p1', price: 1 }], sales: [sale({ tender: 'cash', cash_tendered: 5, lines })] })
  const r = gradeAttempt(fdCheck([{ type: 'cash_tendered', amount: 5 }]), fdWorld, cheap, [])
  assert.equal(r.score, 0)
})

test('one_sale fails on a duplicate charge', () => {
  const m = fdCheck([{ type: 'one_sale' }])
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({})] }), []).score, 100)
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({}), sale({ id: 's2' })] }), []).score, 0)
  assert.equal(gradeAttempt(m, fdWorld, fdWorld, []).score, 0)
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({ lines: [] })] }), []).score, 0)
})

test('a ref pointing at a product works for sale checks without a contact', () => {
  const m = fdCheck([{ type: 'sale_items', ref: 'drink1', items: [{ ref: 'drink1', qty: 1 }] }])
  assert.equal(gradeAttempt(m, fdWorld, after({ sales: [sale({ lines: [{ product_id: 'p1', qty: 1 }] })] }), []).score, 100)
})

// ---- Register edits (ABC build sheet 5.1) ----
test('cash_tendered uses the register maths: per-line discount rounding and price overrides', () => {
  const w = { ...fdWorld, products: [{ id: 'ff', ref: 'a', price: 59.99 }, { id: 'gm', ref: 'b', price: 3.49 }] }
  const lines = [{ product_id: 'ff', qty: 1, discount: { name: '25%', pct: 25 } }, { product_id: 'gm', qty: 1, extended: 1 }]
  // total is 45.99: $46 covers it, $45.98 would not
  const m = (amount) => fdCheck([{ type: 'cash_tendered', amount }])
  assert.equal(gradeAttempt(m(46), w, { ...w, sales: [sale({ tender: 'cash', cash_tendered: 46, lines })] }, []).score, 100)
  assert.equal(gradeAttempt(m(45.98), w, { ...w, sales: [sale({ tender: 'cash', cash_tendered: 45.98, lines })] }, []).score, 0)
  // without the edits the same lines cost 63.48
  const plain = lines.map(({ product_id, qty }) => ({ product_id, qty }))
  assert.equal(gradeAttempt(m(50), w, { ...w, sales: [sale({ tender: 'cash', cash_tendered: 50, lines: plain })] }, []).score, 0)
})

test('cash_tendered: fixed discounts cap at the line, unit overrides multiply by qty, junk edits are ignored', () => {
  const w = { ...fdWorld, products: [{ id: 'gm', ref: 'b', price: 3.49 }] }
  const m = fdCheck([{ type: 'cash_tendered', amount: 5 }])
  const pass = (lines) => gradeAttempt(m, w, { ...w, sales: [sale({ tender: 'cash', cash_tendered: 5, lines })] }, []).score
  assert.equal(pass([{ product_id: 'gm', qty: 3, discount: { name: '25 DOLLARS OFF', amount: 25 } }]), 100)
  assert.equal(pass([{ product_id: 'gm', qty: 2, unit_price: 2.5 }]), 100)
  assert.equal(pass([{ product_id: 'gm', qty: 2, unit_price: 2.51 }]), 0)
  assert.equal(pass([{ product_id: 'gm', qty: 2, unit_price: 'free', extended: -4, discount: { pct: 'x' } }]), 0)
})

test('call_logged needs the right outcome and closes the seeded call task', () => {
  const seed = {
    now: '2026-12-10T18:00:00.000Z',
    contacts: [{ id: 'c1', ref: 'lead', first_name: 'Dana', last_name: 'Reyes' }],
    manual_actions: [{ id: 'ma1', contact_id: 'c1', status: 'pending' }],
    call_logs: [],
  }
  const m = { checks: [
    { id: 'log', type: 'call_logged', ref: 'lead', outcome: 'No Answer', weight: 50, label: 'Logged' },
    { id: 'once', type: 'one_call_logged', ref: 'lead', weight: 50, label: 'Once' },
  ] }
  const done = { ...seed, call_logs: [{ contact_id: 'c1', outcome: 'No Answer' }], manual_actions: [{ id: 'ma1', contact_id: 'c1', status: 'done' }] }
  assert.equal(gradeAttempt(m, seed, done, []).score, 100)
  const wrong = { ...done, call_logs: [{ contact_id: 'c1', outcome: 'Answer' }] }
  assert.equal(gradeAttempt(m, seed, wrong, []).results[0].ok, false)
  const open = { ...done, manual_actions: seed.manual_actions }
  assert.equal(gradeAttempt(m, seed, open, []).results[0].ok, false)
  const twice = { ...done, call_logs: [{ contact_id: 'c1', outcome: 'Answer' }, { contact_id: 'c1', outcome: 'No Answer' }] }
  const r = gradeAttempt(m, seed, twice, [])
  assert.deepEqual(r.results.map(x => x.ok), [true, false])
})

test('agreement graders: saved to pay for the walk-in on the right plan, paid once on the new member', () => {
  const seed = { contacts: [{ id: 'c1', ref: 'walkin', first_name: 'Owen', last_name: 'Tran' }], members: [], products: [], sales: [] }
  const m = { checks: [
    { id: 'saved', type: 'agreement_saved', ref: 'walkin', plan: 'monthly-12', weight: 50, label: 'Saved' },
    { id: 'paid', type: 'agreement_paid', ref: 'walkin', plan: 'monthly-12', tender: ['card'], weight: 50, label: 'Paid' },
  ] }
  const agr = { status: 'pending_payment', first_name: ' owen', last_name: 'TRAN', plan_id: 'monthly-12', member_id: 'nm1', product_id: 'p-agr' }
  const sale = { member_id: 'nm1', lines: [{ product_id: 'p-agr', qty: 1 }], tender: 'card' }
  const ok = { ...seed, agreements: [agr], sales: [sale] }
  assert.equal(gradeAttempt(m, seed, ok, []).score, 100)
  assert.deepEqual(gradeAttempt(m, seed, { ...ok, sales: [] }, []).results.map(x => x.ok), [true, false])
  assert.deepEqual(gradeAttempt(m, seed, { ...ok, sales: [sale, sale] }, []).results.map(x => x.ok), [true, false])
  assert.deepEqual(gradeAttempt(m, seed, { ...ok, sales: [{ ...sale, tender: 'cash' }] }, []).results.map(x => x.ok), [true, false])
  assert.equal(gradeAttempt(m, seed, { ...ok, agreements: [{ ...agr, status: 'hold' }] }, []).score, 0)
  assert.equal(gradeAttempt(m, seed, { ...ok, agreements: [{ ...agr, plan_id: 'monthly-m2m' }] }, []).score, 0)
  assert.equal(gradeAttempt(m, seed, { ...ok, agreements: [{ ...agr, last_name: 'Nash' }] }, []).score, 0)
})

test('agreement graders: a prospect is converted on their own record, not added as a new member', () => {
  const seed = { contacts: [], members: [{ id: 'pr1', ref: 'prospect', first_name: 'Nina', last_name: 'Vale', status: 'prospect' }], products: [], sales: [] }
  const m = { checks: [
    { id: 'saved', type: 'agreement_saved', ref: 'prospect', plan: 'monthly-m2m', weight: 50, label: 'Saved' },
    { id: 'paid', type: 'agreement_paid', ref: 'prospect', plan: 'monthly-m2m', weight: 50, label: 'Paid' },
  ] }
  const agr = { status: 'pending_payment', first_name: 'Nina', last_name: 'Vale', plan_id: 'monthly-m2m', member_id: 'pr1', product_id: 'p-d' }
  const sale = { member_id: 'pr1', lines: [{ product_id: 'p-d', qty: 1 }, { product_id: 'p-e', qty: 1 }], tender: 'cash' }
  assert.equal(gradeAttempt(m, seed, { ...seed, agreements: [agr], sales: [sale] }, []).score, 100)
  // A New Agreement for the same name makes a second member: not a convert.
  assert.equal(gradeAttempt(m, seed, { ...seed, agreements: [{ ...agr, member_id: 'new-1' }], sales: [{ ...sale, member_id: 'new-1' }] }, []).score, 0)
})
