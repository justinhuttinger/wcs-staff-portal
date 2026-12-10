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
