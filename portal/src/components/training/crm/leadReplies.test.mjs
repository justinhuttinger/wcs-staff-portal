import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readDelayMs, typingMs, replyRequest } from './leadReplies.js'

const state = {
  contacts: [{ id: 'c1', first_name: 'Dana', last_name: 'Lee', tags: ['web lead'], fields: {} }],
  conversations: [{ contact_id: 'c1', messages: [{ dir: 'in', body: 'hi' }, { dir: 'out', body: 'Hey Dana!' }] }],
}

test('delays stay human: 3-8s before typing, typing capped at 6s', () => {
  assert.equal(readDelayMs(() => 0), 3000)
  assert.equal(readDelayMs(() => 1), 8000)
  assert.equal(typingMs('x'.repeat(1000)), 6000)
  assert.ok(typingMs('ok') >= 1200)
})

test('reply request: only when your text is the last one', () => {
  const r = replyRequest(state, 'c1', 'hard')
  assert.equal(r.contact.first_name, 'Dana')
  assert.equal(r.difficulty, 'hard')
  assert.deepEqual(r.messages.at(-1), { dir: 'out', body: 'Hey Dana!' })
  const answered = { ...state, conversations: [{ contact_id: 'c1', messages: [...state.conversations[0].messages, { dir: 'in', body: 'yo' }] }] }
  assert.equal(replyRequest(answered, 'c1'), null)
  assert.equal(replyRequest(state, 'nope'), null)
})
