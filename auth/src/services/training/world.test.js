const { test } = require('node:test')
const assert = require('node:assert/strict')
const { buildWorld } = require('./world')

const seed = {
  contacts: [{ ref: 'lead', tags: ['web lead'] }, { ref: 'member' }],
  conversations: [{ ref: 'lead', unread: true, messages: [{ dir: 'in', body: 'Hi! How much is a membership?', minutes_ago: 3 }] }],
}

function seq(...vals) { let i = 0; return () => vals[i++ % vals.length] }

test('every contact gets a fake 555 phone and example.com email, and keeps its ref', () => {
  const w = buildWorld(seed)
  assert.equal(w.contacts.length, 2)
  for (const c of w.contacts) {
    assert.match(c.phone, /^\(503\) 555-01\d\d$/)
    assert.match(c.email, /@example\.com$/)
    assert.ok(c.id && c.first_name && c.last_name)
  }
  assert.deepEqual(w.contacts.map(c => c.ref), ['lead', 'member'])
  assert.deepEqual(w.contacts[0].tags, ['web lead'])
})

test('conversations resolve refs to contact ids and carry timestamps', () => {
  const w = buildWorld(seed)
  const lead = w.contacts.find(c => c.ref === 'lead')
  assert.equal(w.conversations[0].contact_id, lead.id)
  assert.equal(w.conversations[0].unread, true)
  assert.ok(Date.parse(w.conversations[0].messages[0].at) < Date.parse(w.now))
})

test('different randomness gives different names', () => {
  const a = buildWorld(seed, seq(0.01, 0.02, 0.03, 0.04, 0.05))
  const b = buildWorld(seed, seq(0.91, 0.72, 0.63, 0.84, 0.55))
  assert.notEqual(a.contacts[0].first_name + a.contacts[0].last_name, b.contacts[0].first_name + b.contacts[0].last_name)
})

test('two contacts in one world never share a name', () => {
  const w = buildWorld({ contacts: Array.from({ length: 12 }, (_, i) => ({ ref: 'c' + i })) }, seq(0.5))
  const names = new Set(w.contacts.map(c => c.first_name + ' ' + c.last_name))
  assert.equal(names.size, 12)
})

// ---- Front desk (PR 2) ----
const { renderText, FALLBACK_CATALOG } = require('./world')

const fdSeed = {
  members: [
    { ref: 'target', membership_type: 'SINGLE' },
    { ref: 'twin', membership_type: 'PREMIUM', share_last_name_with: 'target' },
    { ref: 'late', membership_type: 'SINGLE', status: 'past_due', past_due: 24.5 },
  ],
  products: [{ ref: 'drink1', category: 'Drinks' }, { ref: 'snack1', category: 'Snacks' }],
  shelf: 6,
  feed: 4,
}
const catalog = [
  { name: 'Test Drink A', category: 'Drinks', price: 3.5 },
  { name: 'Test Drink B', category: 'Drinks', price: 4 },
  { name: 'Test Bar', category: 'Snacks', price: 2.75 },
]

test('members get unique 6-digit barcodes and shared last names when asked', () => {
  const w = buildWorld(fdSeed, Math.random, new Date(), { catalog })
  const byRef = Object.fromEntries(w.members.map(m => [m.ref, m]))
  assert.equal(byRef.twin.last_name, byRef.target.last_name)
  assert.notEqual(byRef.twin.first_name, byRef.target.first_name)
  const codes = w.members.map(m => m.barcode)
  assert.ok(codes.every(c => /^\d{6}$/.test(c)))
  assert.equal(new Set(codes).size, codes.length)
  assert.equal(byRef.late.status, 'past_due')
  assert.equal(byRef.late.past_due, 24.5)
  assert.equal(byRef.target.status, 'active')
})

test('past due members carry an overdue alert; feed members are checked in already', () => {
  const w = buildWorld(fdSeed, Math.random, new Date(), { catalog })
  const late = w.members.find(m => m.ref === 'late')
  assert.ok(late.alerts.some(a => /PAYMENT OVERDUE/.test(a.text) && a.level === 'danger'))
  assert.equal(w.checkins.length, 4)
  const refd = new Set(w.members.filter(m => m.ref).map(m => m.id))
  assert.ok(w.checkins.every(c => !refd.has(c.member_id)), 'mission members are not pre-checked-in')
  assert.deepEqual(w.sales, [])
})

test('products come from the catalog by category, shelf adds extras without duplicates', () => {
  const w = buildWorld(fdSeed, Math.random, new Date(), { catalog })
  const drink = w.products.find(p => p.ref === 'drink1')
  assert.ok(['Test Drink A', 'Test Drink B'].includes(drink.name))
  assert.equal(typeof drink.price, 'number')
  assert.equal(w.products.find(p => p.ref === 'snack1').name, 'Test Bar')
  const names = w.products.map(p => p.name)
  assert.equal(new Set(names).size, names.length)
})

test('an empty catalog falls back to the built-in generic list', () => {
  const w = buildWorld(fdSeed, Math.random, new Date(), { catalog: [] })
  const drink = w.products.find(p => p.ref === 'drink1')
  assert.ok(FALLBACK_CATALOG.some(c => c.name === drink.name && c.category === 'Drinks'))
})

test('max_price keeps an expensive live item out of a product slot', () => {
  const pricey = [{ name: 'Huge Tub', category: 'Drinks', price: 59.99 }, { name: 'Cheap Can', category: 'Drinks', price: 3 }]
  for (let i = 0; i < 20; i++) {
    const w = buildWorld({ products: [{ ref: 'drink1', category: 'Drinks', max_price: 9.99 }] }, Math.random, new Date(), { catalog: pricey })
    assert.equal(w.products[0].name, 'Cheap Can')
  }
  // nothing live under the cap: the fallback list still fills the slot
  const w = buildWorld({ products: [{ ref: 'drink1', category: 'Drinks', max_price: 9.99 }] }, Math.random, new Date(), { catalog: [pricey[0]] })
  assert.ok(w.products[0].price <= 9.99)
})

test('renderText ignores inherited names like {{constructor}}', () => {
  const w = buildWorld({}, Math.random, new Date())
  assert.equal(renderText('{{constructor}} {{toString}}', w), '{{constructor}} {{toString}}')
})

test('renderText fills {{ref.field}} and leaves unknown refs visible', () => {
  const w = buildWorld(fdSeed, Math.random, new Date(), { catalog })
  const t = w.members.find(m => m.ref === 'target')
  const d = w.products.find(p => p.ref === 'drink1')
  assert.equal(renderText('{{target.name}} wants a {{drink1.name}} ({{drink1.price}})', w), `${t.first_name} ${t.last_name} wants a ${d.name} ($${d.price.toFixed(2)})`)
  assert.equal(renderText('Hi {{nobody.name}}', w), 'Hi {{nobody.name}}')
  assert.equal(renderText(null, w), '')
})

test('a big sandbox has hundreds of unique people and every product it was given', () => {
  const catalog = Array.from({ length: 600 }, (_, i) => ({ name: `Drink ${i}`, category: i % 2 ? 'Drinks' : 'Snacks', price: 2 + (i % 5) }))
  const w = buildWorld({ members: [{ ref: 'a' }], extra_members: 400, extra_contacts: 300, contacts: [{ ref: 'lead' }], shelf: 'all' }, Math.random, new Date(), { catalog })
  assert.equal(w.members.length, 401)
  assert.equal(new Set(w.members.map(m => `${m.first_name} ${m.last_name}`)).size, 401)
  assert.equal(w.contacts.length, 301)
  assert.equal(new Set(w.contacts.map(c => c.phone)).size, 301, 'phones unique')
  assert.ok(w.contacts.every(c => /^\(\d{3}\) 555-01\d{2}$/.test(c.phone) && c.email.endsWith('@example.com')))
  assert.equal(w.products.length, 600 + require('./world').FALLBACK_CATALOG.length)
})

// ---- Pipeline, calendar, Club Home (PR 5) ----
const { clubParts, clubDayDiff, PIPELINE } = require('./clubTime')
const { SANDBOXES } = require('./sandbox')

test('opportunities and appointments resolve refs; unknown stage/calendar is safe', () => {
  const now = new Date('2026-12-14T19:00:00Z')
  const w = buildWorld({
    contacts: [{ ref: 'lead' }, { ref: 'other' }],
    opportunities: [{ ref: 'lead', stage: 'Tour Booked' }, { ref: 'other', stage: 'Bogus' }, { ref: 'ghost', stage: 'New Lead' }],
    appointments: [{ ref: 'lead', calendar: 'tour', days: 1, time: '17:30' }, { ref: 'lead', calendar: 'spa', days: 1 }],
  }, Math.random, now)
  const lead = w.contacts.find(c => c.ref === 'lead')
  assert.equal(w.opportunities.length, 2)
  assert.equal(w.opportunities[0].contact_id, lead.id)
  assert.equal(w.opportunities[0].stage, 'Tour Booked')
  assert.equal(w.opportunities[1].stage, PIPELINE.stages[0])
  assert.equal(w.appointments.length, 1)
  assert.equal(clubParts(w.appointments[0].at).time, '17:30')
  assert.equal(clubDayDiff(w.now, w.appointments[0].at), 1)
  assert.deepEqual([w.payments, w.freezes, w.cancellations], [[], [], []])
})

test('free play CRM: tagged leads land on matching stages, members are won, extras fill the board', () => {
  const w = buildWorld(SANDBOXES.crm)
  const stageOf = (ref) => w.opportunities.find(o => o.contact_id === w.contacts.find(c => c.ref === ref).id)
  assert.equal(stageOf('tour').stage, 'Tour Booked')
  assert.equal(stageOf('trial').stage, 'Trial Started')
  assert.equal(stageOf('member1').status, 'won')
  assert.ok(w.opportunities.length >= 45)
  assert.equal(new Set(w.opportunities.map(o => o.contact_id)).size, w.opportunities.length, 'one card per contact')
  assert.ok(w.appointments.length >= 30)
})

test('free play ABC: earlier check-ins today, from background members, after opening', () => {
  const now = new Date('2026-12-14T19:30:00Z') // 11:30 AM club time
  const w = buildWorld(SANDBOXES.abc, Math.random, now)
  const refIds = new Set(w.members.filter(m => m.ref).map(m => m.id))
  assert.equal(w.checkins.length, SANDBOXES.abc.feed + SANDBOXES.abc.day_checkins)
  for (const c of w.checkins) assert.ok(clubParts(c.at).date === '2026-12-14' && clubParts(c.at).time >= '05:00')
  for (let i = 1; i < w.checkins.length; i++) assert.ok(Date.parse(w.checkins[i - 1].at) >= Date.parse(w.checkins[i].at), 'feed stays newest-first')
  for (const c of w.checkins) assert.ok(!refIds.has(c.member_id))
  assert.equal(w.sales.length, 0)
})

test('before opening there is no earlier traffic, and nothing breaks', () => {
  const w = buildWorld(SANDBOXES.abc, Math.random, new Date('2026-12-14T12:00:00Z')) // 4 AM club time
  assert.equal(w.checkins.length, SANDBOXES.abc.feed)
})

test('member vars include past due and next due', () => {
  const w = buildWorld({ members: [{ ref: 'late', status: 'past_due', past_due: 75, next_due: 49.99 }] })
  assert.equal(renderText('{{late.past_due}} / {{late.next_due}}', w), '$75.00 / $49.99')
})

test('manual actions: pinned refs, tagged leads and background calls, oldest first', () => {
  const seed = {
    contacts: [{ ref: 'lead', tags: ['web lead'] }, { ref: 'vip', tags: ['vip pass'] }, { ref: 'pd' }],
    extra_contacts: 20,
    manual_actions: [{ ref: 'pd', workflow: 'H. Past Due Call 1', minutes_ago: 5 }],
    auto_manual_actions: 4,
  }
  const w = buildWorld(seed, Math.random, new Date('2026-12-14T20:00:00Z'))
  const byRef = Object.fromEntries(w.contacts.filter(c => c.ref).map(c => [c.ref, c.id]))
  const wf = (ref) => w.manual_actions.find(a => a.contact_id === byRef[ref])?.workflow
  assert.equal(wf('pd'), 'H. Past Due Call 1')
  assert.equal(wf('lead'), 'A. New Lead-Call 1')
  assert.equal(wf('vip'), 'D. VIP-Call 1')
  assert.equal(w.manual_actions.length, 7)
  assert.ok(w.manual_actions.every(a => a.status === 'pending' && a.type === 'call'))
  const t = w.manual_actions.map(a => Date.parse(a.created_at))
  assert.deepEqual(t, [...t].sort((a, b) => a - b))
  assert.deepEqual(w.call_logs, [])
})

test('prospects and former members for Convert / Rewrite', () => {
  const w = buildWorld({ members: [{ ref: 'p', status: 'prospect' }, { ref: 'f', status: 'cancelled', membership_type: 'SINGLE' }], extra_prospects: 3, extra_former: 2 }, Math.random, new Date('2026-12-16T18:00:00Z'))
  const p = w.members.find(m => m.ref === 'p')
  assert.equal(p.membership_type, 'Prospect')
  assert.match(p.agreement_number, /^\d{5}PROSP$/)
  assert.equal(p.alerts[0].text, 'PROSPECT')
  assert.equal(p.next_due, 0)
  assert.equal(w.members.find(m => m.ref === 'f').alerts[0].text, 'MEMBERSHIP CANCELLED')
  assert.equal(w.members.filter(m => m.status === 'prospect').length, 4)
  assert.equal(w.members.filter(m => m.status === 'cancelled').length, 3)
})
