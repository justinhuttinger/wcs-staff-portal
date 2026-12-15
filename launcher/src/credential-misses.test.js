const test = require('node:test')
const assert = require('node:assert/strict')
const { createMissCache } = require('./credential-misses')

function clock() {
  let t = 0
  return { now: () => t, advance: ms => { t += ms } }
}

test('nothing is known missing before any fetch', () => {
  const c = createMissCache({ now: () => 0 })
  assert.equal(c.isKnownMissing('mail'), false)
})

test('after the full fetch, services not in it are missing until the TTL', () => {
  const k = clock()
  const c = createMissCache({ ttlMs: 1000, now: k.now })
  c.noteFullFetch()
  assert.equal(c.isKnownMissing('mail'), true)
  k.advance(999)
  assert.equal(c.isKnownMissing('ghl'), true)
  k.advance(1)
  assert.equal(c.isKnownMissing('mail'), false)
})

test('an empty per-service fetch is remembered for that service only', () => {
  const k = clock()
  const c = createMissCache({ ttlMs: 1000, now: k.now })
  c.noteMiss('mail')
  assert.equal(c.isKnownMissing('mail'), true)
  assert.equal(c.isKnownMissing('ghl'), false)
  k.advance(1000)
  assert.equal(c.isKnownMissing('mail'), false)
})

test('reset (sign-in / sign-out) forgets everything', () => {
  const c = createMissCache({ now: () => 0 })
  c.noteFullFetch(); c.noteMiss('mail')
  c.reset()
  assert.equal(c.isKnownMissing('mail'), false)
})

test('a saved login clears its per-service miss', () => {
  const c = createMissCache({ now: () => 0 })
  c.noteMiss('mail')
  c.noteFound('mail')
  assert.equal(c.isKnownMissing('mail'), false)
})
