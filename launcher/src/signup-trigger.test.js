const test = require('node:test')
const assert = require('node:assert/strict')
const { createSignupTrigger, FIRE_TTL_MS, ARM_TTL_MS } = require('./signup-trigger')

function make(store = { state: undefined }, clock = { t: Date.parse('2026-12-03T18:00:00Z') }) {
  const trigger = createSignupTrigger({
    load: () => store.state,
    save: (s) => { store.state = JSON.parse(JSON.stringify(s)) },
    now: () => clock.t,
  })
  return { trigger, store, clock }
}

const m = { firstName: 'Test', lastName: 'Member', email: 'test@example.com', phone: '5035550100', salesperson: 'Staff One', dueToday: 35 }

test('fires on paid for the bound sale', () => {
  const { trigger } = make()
  trigger.arm(m)
  trigger.posPending('S1')
  assert.deepEqual(trigger.paid('S1'), m)
})

test('fires once per key', () => {
  const { trigger } = make()
  trigger.arm(m)
  trigger.posPending('S1')
  trigger.paid('S1')
  assert.equal(trigger.paid('S1'), null)
  trigger.arm(m)
  trigger.posPending('S1')
  assert.equal(trigger.paid('S1'), null)
})

test('wrong sale id does not fire', () => {
  const { trigger } = make()
  trigger.arm(m)
  trigger.posPending('S1')
  assert.equal(trigger.paid('S2'), null)
})

test('nothing armed never fires', () => {
  const { trigger } = make()
  trigger.posPending('S1')
  assert.equal(trigger.paid('S1'), null)
  assert.equal(trigger.nextPage({ isPendingPos: false }), null)
})

test('zero due fires on next non-POS page, once', () => {
  const { trigger } = make()
  const zero = { ...m, dueToday: 0 }
  trigger.arm(zero)
  assert.deepEqual(trigger.nextPage({ isPendingPos: false }), zero)
  assert.equal(trigger.nextPage({ isPendingPos: false }), null)
  trigger.arm(zero)
  assert.equal(trigger.nextPage({ isPendingPos: false }), null)
})

test('zero due waits while a pending POS sale is open', () => {
  const { trigger } = make()
  trigger.arm({ ...m, dueToday: 0 })
  assert.equal(trigger.nextPage({ isPendingPos: true }), null)
})

test('non-zero due never uses fallback', () => {
  const { trigger } = make()
  trigger.arm(m)
  assert.equal(trigger.nextPage({ isPendingPos: false }), null)
  trigger.arm({ ...m, dueToday: null })
  assert.equal(trigger.nextPage({ isPendingPos: false }), null)
})

test('a bound sale is not fired by the fallback', () => {
  const { trigger } = make()
  trigger.arm({ ...m, dueToday: 0 })
  trigger.posPending('S1')
  assert.equal(trigger.nextPage({ isPendingPos: false }), null)
})

test('armed data expires after 2h', () => {
  const { trigger, clock } = make()
  trigger.arm(m)
  clock.t += ARM_TTL_MS + 1
  trigger.posPending('S1')
  assert.equal(trigger.paid('S1'), null)
})

test('fired keys survive reload, expire after 24h', () => {
  const ctx = make()
  ctx.trigger.arm(m)
  ctx.trigger.posPending('S1')
  ctx.trigger.paid('S1')
  const again = make(ctx.store, ctx.clock).trigger
  again.arm(m)
  again.posPending('S1')
  assert.equal(again.paid('S1'), null)
  ctx.clock.t += FIRE_TTL_MS + 1
  const later = make(ctx.store, ctx.clock).trigger
  later.arm(m)
  later.posPending('S1')
  assert.deepEqual(later.paid('S1'), m)
})

test('later PDF for same sale keeps the primary member', () => {
  const { trigger } = make()
  const b = { ...m, firstName: 'Second' }
  trigger.arm(m)
  trigger.posPending('S1')
  trigger.arm(b)
  assert.deepEqual(trigger.paid('S1'), m)
})

test('member key ignores case and is per day', () => {
  const { trigger, clock } = make()
  const k1 = trigger.keyFor(m)
  assert.equal(trigger.keyFor({ ...m, firstName: 'TEST', email: 'TEST@example.com' }), k1)
  clock.t += 24 * 3600e3
  assert.notEqual(trigger.keyFor(m), k1)
})

test('firedRecently + markFired for the Portal app path', () => {
  const { trigger } = make()
  const key = trigger.keyFor(m)
  assert.equal(trigger.firedRecently(key), false)
  trigger.markFired(key)
  assert.equal(trigger.firedRecently(key), true)
})
