const { test } = require('node:test')
const assert = require('node:assert')
const { centralToISO, personKeys, linkWins } = require('./wins')

test('central time to ISO, both sides of DST', () => {
  assert.strictEqual(centralToISO('2026-12-16 12:49:37.221322'), '2026-12-16T18:49:37.000Z')
  assert.strictEqual(centralToISO('2026-07-01 12:00:00'), '2026-07-01T17:00:00.000Z')
  assert.strictEqual(centralToISO(null), null)
})

test('person keys', () => {
  assert.deepStrictEqual(personKeys({ email: 'A@B.com', phone: '+1 (503) 555-0142', name: 'Jo  Smith' }), ['e:a@b.com', 'p:5035550142', 'n:jo smith'])
  assert.deepStrictEqual(personKeys({ name: 'Jo' }), [])
})

test('links the same person across wins and day ones', () => {
  const wins = [
    { id: 'm1', kind: 'membership', who: 'Kayla', at: 'x', keys: ['e:jo@x.com'] },
    { id: 'v1', kind: 'vip', who: 'Devon', at: 'y', keys: ['n:jo smith', 'e:jo@x.com'] },
    { id: 'm2', kind: 'membership', who: 'Kayla', at: 'z', keys: ['e:other@x.com'] },
  ]
  const out = linkWins(wins, [{ id: 9, keys: ['p:5035550142', 'n:jo smith'], date: '2026-12-18', trainer: 'Ryan', status: 'booked' }])
  assert.deepStrictEqual(out[0].related.map(r => r.kind), ['vip'])
  assert.deepStrictEqual(out[1].related.map(r => r.kind), ['membership', 'dayone_appt'])
  assert.strictEqual(out[2].related.length, 0)
  assert.ok(!('keys' in out[0]))
})
