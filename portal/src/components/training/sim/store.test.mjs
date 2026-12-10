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
