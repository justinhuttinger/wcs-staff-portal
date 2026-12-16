const { test } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const { createTrainingRouter } = require('./trainingSim')
const { createSmsResponder, objectionFor, threadText } = require('../services/training/sms')

// Fake Anthropic client: records the request, answers with `text`.
function fakeClient(text, stop = 'end_turn') {
  const seen = []
  return {
    seen,
    beta: { messages: { create: async (req) => { seen.push(req); return { stop_reason: stop, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] } } } },
  }
}

async function withServer(sms, fn) {
  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => { req.staff = { id: 'u1', first_name: 'Sam' }; next() })
  app.use('/training', createTrainingRouter({ store: {}, sms }))
  const server = app.listen(0)
  const base = `http://127.0.0.1:${server.address().port}/training`
  const post = async (path, body) => {
    const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }
  try { await fn(post) } finally { server.close() }
}

const CONTACT = { id: 'c-12', first_name: 'Jordan', last_name: 'Reyes', source: 'Facebook ad', tags: ['web lead'] }

test('objection is stable per contact', () => {
  assert.equal(objectionFor('c-12'), objectionFor('c-12'))
})

test('thread text: lead vs gym lines, recent turns only, junk dropped', () => {
  const msgs = [{ dir: 'in', body: 'hi' }, { dir: 'out', body: 'Hey Jordan!' }, { dir: 'x', body: 'nope' }, { dir: 'out', body: '  ' }]
  assert.equal(threadText(msgs, 'Jordan'), 'JORDAN: hi\nGYM: Hey Jordan!')
  const many = Array.from({ length: 50 }, (_, i) => ({ dir: 'out', body: `m${i}` }))
  assert.equal(threadText(many, 'J').split('\n').length, 30)
})

test('responder: in-character request, reply cleaned', async () => {
  const client = fakeClient('"Jordan: maybe, what time?"')
  const r = createSmsResponder({ client })
  const out = await r.reply({ contact: CONTACT, messages: [{ dir: 'out', body: 'Want to come in Thursday?' }], trainee: { first_name: 'Sam' } })
  assert.equal(out.reply, 'maybe, what time?')
  const req = client.seen[0]
  assert.equal(req.model, 'claude-opus-5-5')
  assert.deepEqual(req.betas, ['server-side-fallback-2026-07-01'])
  assert.equal(req.fallbacks, 'default')
  assert.match(req.system, /Jordan Reyes/)
  assert.match(req.messages[0].content, /GYM: Want to come in Thursday\?/)
})

test('responder: the lead can leave you on read, and refusals are silent', async () => {
  assert.equal((await createSmsResponder({ client: fakeClient('[no reply]') }).reply({ contact: CONTACT, messages: [{ dir: 'out', body: 'hello??' }] })).reply, null)
  assert.equal((await createSmsResponder({ client: fakeClient('x', 'refusal') }).reply({ contact: CONTACT, messages: [{ dir: 'out', body: 'hello' }] })).reply, null)
})

test('route: 503 when not set up, 400 unless the last text is the rep\'s, reply otherwise', async () => {
  await withServer(null, async (post) => {
    assert.equal((await post('/sms/reply', { contact: CONTACT, messages: [{ dir: 'out', body: 'hi' }] })).status, 503)
  })
  const client = fakeClient('sure')
  await withServer(createSmsResponder({ client }), async (post) => {
    assert.equal((await post('/sms/reply', { contact: CONTACT, messages: [] })).status, 400)
    assert.equal((await post('/sms/reply', { contact: CONTACT, messages: [{ dir: 'out', body: 'hi' }, { dir: 'in', body: 'yo' }] })).status, 400)
    const ok = await post('/sms/reply', { contact: { ...CONTACT, first_name: 'Jo{{x}}' }, messages: [{ dir: 'out', body: 'hi' }] })
    assert.equal(ok.status, 200)
    assert.equal(ok.body.reply, 'sure')
    assert.doesNotMatch(client.seen[0].system, /\{\{/)
  })
})
