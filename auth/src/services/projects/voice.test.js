const test = require('node:test')
const assert = require('node:assert')
const voice = require('./voice')

const KEY = 'a'.repeat(30)
const MIKE = '11111111-1111-4111-8111-111111111111'
const JUSTIN = '22222222-2222-4222-8222-222222222222'
const OPS = '33333333-3333-4333-8333-333333333333'
const members = [
  { id: JUSTIN, name: 'Justin Huttinger', email: 'j@x.com' },
  { id: MIKE, name: 'Mike Smith', email: 'm@x.com' },
]
const categories = [{ id: OPS, name: 'Operations' }]
const ctx = { members, categories }

test('parseVoiceKeys reads email=key pairs and drops short or malformed ones', () => {
  const keys = voice.parseVoiceKeys(` J@X.com=${KEY} , bad, short@x.com=abc, =${KEY}`)
  assert.equal(keys.length, 1)
  assert.equal(keys[0].email, 'j@x.com')
})

test('emailForKey matches only the exact key', () => {
  const keys = voice.parseVoiceKeys(`j@x.com=${KEY},m@x.com=${'b'.repeat(30)}`)
  assert.equal(voice.emailForKey(KEY, keys), 'j@x.com')
  assert.equal(voice.emailForKey('b'.repeat(30), keys), 'm@x.com')
  assert.equal(voice.emailForKey(KEY + 'x', keys), null)
  assert.equal(voice.emailForKey('', keys), null)
  assert.equal(voice.emailForKey(KEY, []), null)
})

test('bearer reads the Authorization header', () => {
  const req = h => ({ get: () => h })
  assert.equal(voice.bearer(req(`Bearer ${KEY}`)), KEY)
  assert.equal(voice.bearer(req(KEY)), null)
  assert.equal(voice.bearer(req(undefined)), null)
})

test('todayParts gives the Pacific date and weekday', () => {
  // 2026-12-18 06:00 UTC is still Thursday the 17th in Pacific time.
  assert.deepEqual(voice.todayParts(new Date('2026-12-18T06:00:00Z')), { date: '2026-12-17', weekday: 'Thursday' })
})

test('toTaskBodies keeps only known ids, valid dates and priorities', () => {
  const out = voice.toTaskBodies({
    tasks: [
      { title: ' Fix printer ', description: '', priority: 'high', due_date: '2026-12-18', category_id: OPS, assignee_ids: [MIKE, MIKE, 'nope'] },
      { title: 'Order bands', description: 'blue ones', priority: 'whenever', due_date: 'Friday', category_id: 'made-up', assignee_ids: [] },
      { title: '   ', description: '', priority: 'low', due_date: '', category_id: '', assignee_ids: [] },
    ],
  }, ctx)
  assert.equal(out.length, 2)
  assert.deepEqual(out[0], { title: 'Fix printer', description: null, priority: 'high', due_date: '2026-12-18', category_id: OPS, assignee_ids: [MIKE] })
  assert.deepEqual(out[1], { title: 'Order bands', description: 'blue ones', priority: 'medium', due_date: null, category_id: null, assignee_ids: [] })
})

test('toTaskBodies caps the number of tasks and tolerates junk', () => {
  const many = Array.from({ length: 25 }, (_, i) => ({ title: `T${i}` }))
  assert.equal(voice.toTaskBodies({ tasks: many }, ctx).length, 10)
  assert.deepEqual(voice.toTaskBodies(null, ctx), [])
  assert.deepEqual(voice.toTaskBodies({ tasks: 'x' }, ctx), [])
})

test('summarize names tasks and first names of assignees', () => {
  const msg = voice.summarize([
    { title: 'Fix printer', assignees: [{ staff_id: MIKE }] },
    { title: 'Order bands', assignees: [] },
  ], ctx)
  assert.equal(msg, 'Added 2 tasks: Fix printer (Mike); Order bands.')
  assert.equal(voice.summarize([{ title: 'One', assignees: [] }], ctx), 'Added 1 task: One.')
})

test('systemPrompt lists people, categories and today', () => {
  const p = voice.systemPrompt({ ...ctx, actor: members[0], today: { date: '2026-12-16', weekday: 'Wednesday' } })
  assert.match(p, /Wednesday, 2026-12-16/)
  assert.match(p, new RegExp(`Mike Smith \\(m@x.com\\) id=${MIKE}`))
  assert.match(p, new RegExp(`Operations id=${OPS}`))
  assert.match(p, /speaker is Justin Huttinger/)
})

test('extractTasks sends Haiku a JSON-schema request and parses the answer', async () => {
  let sent
  const client = { messages: { create: async body => {
    sent = body
    return { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"tasks":[],"note":"no task"}' }] }
  } } }
  const out = await voice.extractTasks('hello', { ...ctx, actor: members[0], today: { date: '2026-12-16', weekday: 'Wednesday' } }, client)
  assert.deepEqual(out, { tasks: [], note: 'no task' })
  assert.equal(sent.model, 'claude-haiku-5-5')
  assert.equal(sent.output_config.format.type, 'json_schema')
  assert.equal(sent.messages[0].content, 'hello')
})

test('extractTasks handles a refusal and a missing client', async () => {
  const client = { messages: { create: async () => ({ stop_reason: 'refusal', content: [] }) } }
  const out = await voice.extractTasks('x', { ...ctx, actor: members[0], today: { date: 'd', weekday: 'w' } }, client)
  assert.equal(out.tasks.length, 0)
  await assert.rejects(voice.extractTasks('x', { ...ctx, actor: members[0], today: { date: 'd', weekday: 'w' } }, null), /ANTHROPIC_API_KEY/)
})

test('keyProblem says which side is wrong', () => {
  const req = h => ({ get: () => h })
  const good = `j@x.com=${KEY}`
  assert.match(voice.keyProblem(req(`Bearer ${KEY}`), ''), /not set up on the server/)
  assert.match(voice.keyProblem(req(`Bearer ${KEY}`), KEY), /not in the right form/)
  assert.match(voice.keyProblem(req(`Bearer ${KEY}`), 'j@x.com=short'), /not in the right form/)
  assert.match(voice.keyProblem(req(undefined), good), /No key was sent/)
  assert.match(voice.keyProblem(req(KEY), good), /must start with the word Bearer/)
  assert.match(voice.keyProblem(req('Bearer nope'), good), /does not match.*4 characters/)
  assert.equal(voice.keyProblem(req(`Bearer ${KEY}`), good), null)
})
