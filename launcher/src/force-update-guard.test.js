const test = require('node:test')
const assert = require('node:assert/strict')
const { decide, MAX_TRIES, GAP_MS } = require('./force-update-guard')

test('forces once, waits, tries again, then gives up for that version', () => {
  let r = decide(null, '0.0.31', 1000)
  assert.equal(r.force, true)
  // Reopened 1 minute later, still below the pin: no second try yet (the loop).
  r = decide(r.state, '0.0.31', 1000 + 60 * 1000)
  assert.equal(r.force, false)
  r = decide(r.state, '0.0.31', 1000 + GAP_MS)
  assert.equal(r.force, true)
  assert.equal(r.state.tries, MAX_TRIES)
  r = decide(r.state, '0.0.31', 1000 + 10 * GAP_MS)
  assert.equal(r.force, false)
  assert.match(r.reason, /gave up/)
})

test('a new pin version starts fresh', () => {
  const r = decide({ target: '0.0.31', tries: MAX_TRIES, last: 5 }, '0.0.32', 10)
  assert.deepEqual([r.force, r.state.tries], [true, 1])
})
