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
