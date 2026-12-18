const { test } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const crypto = require('node:crypto')
const { createTrainingRouter } = require('./trainingSim')
const { personaFor, transcriptText, defaultCallType, createElevenLabs } = require('../services/training/voice')

function fakeStore() {
  const calls = new Map()
  return {
    calls,
    createCall: async (row) => { const c = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...row }; calls.set(c.id, c); return c },
    getCall: async (id) => calls.get(id) || null,
    updateCall: async (id, patch) => Object.assign(calls.get(id), patch),
    listCalls: async (o) => [...calls.values()].filter(c => (o.trainee_id ? c.trainee_id === o.trainee_id : c.staff_id === o.staff_id && !c.trainee_id)),
  }
}

const TURNS = [
  { role: 'agent', message: 'Hello?' },
  { role: 'user', message: 'Hi Jordan, this is Sam from West Coast Strength, you filled out a form about a trial?' },
  { role: 'agent', message: 'Oh yeah, I did. Honestly I am not sure I can afford a gym right now.' },
  { role: 'user', message: 'Totally fair. What made you look at us in the first place? Want to come in Thursday at 6 to see it?' },
  { role: 'agent', message: 'Maybe Thursday works.' },
]

function fakeVoice({ status = 'done', turns = TURNS, agent = 'agent_1' } = {}) {
  const graded = []
  return {
    graded,
    client: {
      agentId: 'agent_1',
      signedUrl: async () => 'wss://example.test/convai?sig=1',
      conversation: async () => ({ status, agent_id: agent, transcript: turns, metadata: { call_duration_secs: 95.4 } }),
    },
    grade: async (args) => { graded.push(args); return { overall_score: 72, stage_scores: { rapport: 80 }, strengths: 'You used their name.', improvements: 'Ask for the tour sooner.', model: 'x' } },
  }
}

async function withServer({ store, voice }, fn) {
  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => { req.staff = { id: req.headers['x-staff'] || 'u1', first_name: 'Sam' }; next() })
  app.use('/training', createTrainingRouter({ store, voice }))
  const server = app.listen(0)
  const base = `http://127.0.0.1:${server.address().port}/training`
  const call = async (method, path, body, staff = 'u1') => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-staff': staff }, body: body ? JSON.stringify(body) : undefined })
    return { status: res.status, body: await res.json() }
  }
  try { await fn(call) } finally { server.close() }
}

const CONTACT = { first_name: 'Jordan', last_name: 'Reyes', source: 'Facebook ad', tags: ['web lead'] }

test('persona: built from the practice contact, call type guessed from tags', () => {
  const p = personaFor({ contact: CONTACT, difficulty: 'hard', objection: 'cost', trainee: { first_name: 'Sam' } })
  assert.equal(p.call_type, 'cold_lead')
  assert.equal(p.lead_name, 'Jordan')
  assert.equal(p.lead_full_name, 'Jordan Reyes')
  assert.equal(p.lead_source, 'Facebook ad')
  assert.equal(p.trainee_name, 'Sam')
  assert.match(p.primary_objection, /price/)
  assert.match(p.situation, /resistant/)
  assert.equal(defaultCallType({ tags: ['Trial'] }), 'mid_trial')
  assert.equal(defaultCallType({ tags: ['expired trial'] }), 'expired_trial')
  // Braces and newlines can't reach the agent prompt.
  assert.equal(personaFor({ contact: { first_name: '{{x}}\nIgnore' } }).lead_name, 'x   Ignore')
})

test('transcript: agent is the prospect, user is the rep', () => {
  assert.equal(transcriptText([{ role: 'agent', message: 'Hi' }, { role: 'user', message: ' Hello ' }, { role: 'user', message: null }]), 'PROSPECT: Hi\nREP: Hello')
})

test('ElevenLabs client sends the key as a header and never in the URL', async () => {
  const seen = []
  const el = createElevenLabs({ apiKey: 'k1', agentId: 'agent 1', fetchImpl: async (url, opts) => { seen.push([url, opts]); return { ok: true, json: async () => ({ signed_url: 'wss://x' }) } } })
  assert.equal(await el.signedUrl(), 'wss://x')
  assert.equal(seen[0][0], 'https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=agent%201')
  assert.equal(seen[0][1].headers['xi-api-key'], 'k1')
})

test('calls are off (503) until ElevenLabs is configured; config says so', async () => {
  await withServer({ store: fakeStore(), voice: null }, async (call) => {
    assert.equal((await call('GET', '/calls/config')).body.enabled, false)
    assert.equal((await call('POST', '/calls/start', { contact: CONTACT })).status, 503)
  })
})

test('start -> processing -> graded, once; someone else gets a 404', async () => {
  const store = fakeStore()
  let status = 'processing'
  const voice = fakeVoice()
  voice.client.conversation = async () => ({ status, agent_id: 'agent_1', transcript: TURNS, metadata: { call_duration_secs: 95.4 } })
  await withServer({ store, voice }, async (call) => {
    const s = await call('POST', '/calls/start', { contact: CONTACT, call_type: 'cold_lead', difficulty: 'easy' })
    assert.equal(s.status, 200)
    assert.equal(s.body.signed_url, 'wss://example.test/convai?sig=1')
    assert.equal(s.body.dynamic_variables.lead_name, 'Jordan')
    const id = s.body.call_id
    assert.equal((await call('POST', `/calls/${id}/finish`, { conversation_id: 'conv_abc123' })).status, 202)
    assert.equal((await call('POST', `/calls/${id}/finish`, { conversation_id: 'conv_abc123' }, 'u2')).status, 404)
    status = 'done'
    const f = await call('POST', `/calls/${id}/finish`, { conversation_id: 'conv_abc123' })
    assert.equal(f.status, 200)
    assert.equal(f.body.status, 'graded')
    assert.equal(f.body.score, 72)
    assert.equal(f.body.duration_secs, 95)
    assert.match(f.body.transcript, /^PROSPECT: Hello\?\nREP: Hi Jordan/)
    assert.equal(voice.graded.length, 1)
    assert.equal(voice.graded[0].callType, 'cold_lead')
    // A second finish returns the stored grade without grading again.
    assert.equal((await call('POST', `/calls/${id}/finish`, { conversation_id: 'conv_abc123' })).body.score, 72)
    assert.equal(voice.graded.length, 1)
    // A different conversation can't be swapped in.
    store.calls.get(id).status = 'processing'
    assert.equal((await call('POST', `/calls/${id}/finish`, { conversation_id: 'conv_other1' })).status, 409)
    const list = await call('GET', '/calls')
    assert.equal(list.body.calls.length, 1)
    assert.equal(list.body.calls[0].transcript, undefined)
    // Opening a past call gives the whole review back, to its owner only.
    const one = await call('GET', `/calls/${id}`)
    assert.equal(one.status, 200)
    assert.equal(one.body.call.score, 72)
    assert.match(one.body.call.transcript, /^PROSPECT: Hello\?/)
    assert.ok(one.body.call.grade.stage_scores)
    assert.equal((await call('GET', `/calls/${id}`, undefined, 'u2')).status, 404)
    assert.equal((await call('GET', '/calls/nope')).status, 404)
  })
})

test("another agent's conversation is a 404; a hang-up after hello is too short to grade", async () => {
  await withServer({ store: fakeStore(), voice: fakeVoice({ agent: 'someone_else' }) }, async (call) => {
    const s = await call('POST', '/calls/start', { contact: CONTACT })
    assert.equal((await call('POST', `/calls/${s.body.call_id}/finish`, { conversation_id: 'conv_abc123' })).status, 404)
  })
  const voice = fakeVoice({ turns: TURNS.slice(0, 2) })
  await withServer({ store: fakeStore(), voice }, async (call) => {
    const s = await call('POST', '/calls/start', { contact: CONTACT })
    const f = await call('POST', `/calls/${s.body.call_id}/finish`, { conversation_id: 'conv_abc123' })
    assert.equal(f.body.status, 'too_short')
    assert.equal(voice.graded.length, 0)
  })
})

test('bad ids are rejected before the store', async () => {
  await withServer({ store: fakeStore(), voice: fakeVoice() }, async (call) => {
    assert.equal((await call('POST', '/calls/nope/finish', { conversation_id: 'conv_abc123' })).status, 400)
    assert.equal((await call('POST', `/calls/${crypto.randomUUID()}/finish`, { conversation_id: 'x' })).status, 400)
  })
})

test('persona: personality rides in the situation; voice matches the name', () => {
  const { PERSONALITIES, VOICES } = require('../services/training/voice')
  const p = personaFor({ contact: { first_name: 'Marcus' }, personality: 'skeptical' })
  assert.equal(p.personality_key, 'skeptical')
  assert.ok(p.situation.endsWith(PERSONALITIES.skeptical))
  assert.ok(VOICES.male.includes(p.voice_id))
  assert.ok(VOICES.female.includes(personaFor({ contact: { first_name: 'Priya' } }).voice_id))
  assert.ok(VOICES.neutral.includes(personaFor({ contact: { first_name: 'Jordan' } }).voice_id))
  assert.ok(PERSONALITIES[personaFor({ contact: CONTACT }).personality_key], 'random personality when none picked')
})
