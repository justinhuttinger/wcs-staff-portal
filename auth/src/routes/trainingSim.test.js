const { test } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const crypto = require('node:crypto')
const { createTrainingRouter } = require('./trainingSim')

const MISSION = {
  key: 'crm_reply_new_lead', system: 'crm', title: 'Reply to a new web lead', sort: 10, is_active: true,
  config: {
    prompt: 'Reply.', hints: ['Use their name.'],
    seed: { contacts: [{ ref: 'lead' }], conversations: [{ ref: 'lead', unread: true, messages: [{ dir: 'in', body: 'Price?' }] }] },
    checks: [{ id: 'sent', type: 'reply_sent', ref: 'lead', weight: 100, label: 'Replied', fail: 'Reply.' }],
  },
}

const own = (row, o) => (o.trainee_id ? row.trainee_id === o.trainee_id : row.staff_id === o.staff_id && !row.trainee_id)

function fakeStore() {
  const attempts = new Map()
  return {
    attempts,
    listMissions: async () => [MISSION],
    getMission: async (key) => (key === MISSION.key ? MISSION : null),
    createAttempt: async (row) => { const a = { id: crypto.randomUUID(), status: 'open', ...row }; attempts.set(a.id, a); return a },
    getAttempt: async (id) => attempts.get(id) || null,
    gradeAttemptIfOpen: async (id, patch) => {
      const a = attempts.get(id)
      if (!a || a.status !== 'open') return null
      Object.assign(a, patch, { status: 'graded' })
      return a
    },
    listAttempts: async (o, key) => [...attempts.values()].filter(a => own(a, o) && (!key || a.mission_key === key)),
    bestByMission: async (o) => {
      const out = {}
      for (const a of attempts.values()) {
        if (!own(a, o) || a.status !== 'graded') continue
        const b = out[a.mission_key] || { best_score: 0, attempts: 0, passed: false }
        b.attempts++
        b.best_score = Math.max(b.best_score, a.score)
        b.passed = b.passed || a.passed
        out[a.mission_key] = b
      }
      return out
    },
  }
}

async function withServer(store, fn) {
  const app = express()
  app.use(express.json())
  const asStaff = (req, _res, next) => { req.staff = { id: req.headers['x-staff'] || 'u1' }; next() }
  app.use('/training', createTrainingRouter({ store, guards: [asStaff] }))
  const server = app.listen(0)
  const base = `http://127.0.0.1:${server.address().port}/training`
  const call = async (method, path, body, staff = 'u1') => {
    const res = await fetch(base + path, {
      method, headers: { 'content-type': 'application/json', 'x-staff': staff }, body: body ? JSON.stringify(body) : undefined,
    })
    return { status: res.status, body: await res.json() }
  }
  try { await fn(call) } finally { server.close() }
}

const reply = (world) => ({
  ...world,
  conversations: [{ ...world.conversations[0], unread: false, messages: [...world.conversations[0].messages, { dir: 'out', body: 'Hi!' }] }],
})

test('start an attempt: gets a fresh world, never the checks', async () => {
  await withServer(fakeStore(), async (call) => {
    const r = await call('POST', '/missions/crm_reply_new_lead/attempts')
    assert.equal(r.status, 200)
    assert.equal(r.body.attempt.mission.title, 'Reply to a new web lead')
    assert.equal(r.body.attempt.world.contacts.length, 1)
    assert.equal(r.body.attempt.mission.checks, undefined)
    assert.equal(JSON.stringify(r.body).includes('reply_sent'), false)
  })
})

test('unknown mission is a 404', async () => {
  await withServer(fakeStore(), async (call) => {
    assert.equal((await call('POST', '/missions/nope/attempts')).status, 404)
  })
})

test('submit grades against the stored world, then a second submit is a 409', async () => {
  await withServer(fakeStore(), async (call) => {
    const { body } = await call('POST', '/missions/crm_reply_new_lead/attempts')
    const id = body.attempt.id
    const first = await call('POST', `/attempts/${id}/submit`, { final_state: reply(body.attempt.world), action_log: [{ type: 'send_message' }] })
    assert.equal(first.status, 200)
    assert.equal(first.body.score, 100)
    assert.equal(first.body.passed, true)
    const again = await call('POST', `/attempts/${id}/submit`, { final_state: reply(body.attempt.world), action_log: [] })
    assert.equal(again.status, 409)
  })
})

test("someone else's attempt is a 404", async () => {
  await withServer(fakeStore(), async (call) => {
    const { body } = await call('POST', '/missions/crm_reply_new_lead/attempts', null, 'u1')
    const r = await call('POST', `/attempts/${body.attempt.id}/submit`, { final_state: {}, action_log: [] }, 'u2')
    assert.equal(r.status, 404)
  })
})

test('mission list carries my best score and attempt count', async () => {
  await withServer(fakeStore(), async (call) => {
    const { body } = await call('POST', '/missions/crm_reply_new_lead/attempts')
    await call('POST', `/attempts/${body.attempt.id}/submit`, { final_state: reply(body.attempt.world), action_log: [] })
    const r = await call('GET', '/missions')
    assert.deepEqual(
      { key: r.body.missions[0].key, best: r.body.missions[0].best_score, n: r.body.missions[0].attempts, passed: r.body.missions[0].passed, prompt: r.body.missions[0].prompt },
      { key: 'crm_reply_new_lead', best: 100, n: 1, passed: true, prompt: 'Reply.' },
    )
    const other = await call('GET', '/missions', null, 'u2')
    assert.equal(other.body.missions[0].attempts, 0)
  })
})

test('history lists only my graded attempts with their results', async () => {
  await withServer(fakeStore(), async (call) => {
    const { body } = await call('POST', '/missions/crm_reply_new_lead/attempts')
    await call('POST', `/attempts/${body.attempt.id}/submit`, { final_state: {}, action_log: [] })
    const r = await call('GET', '/attempts?mission=crm_reply_new_lead')
    assert.equal(r.body.attempts.length, 1)
    assert.equal(r.body.attempts[0].score, 0)
    assert.equal(r.body.attempts[0].world, undefined)
    assert.equal((await call('GET', '/attempts', null, 'u2')).body.attempts.length, 0)
  })
})

test('a malformed attempt id is a 404 and never reaches the store', async () => {
  const store = fakeStore()
  store.getAttempt = async () => { throw new Error('invalid input syntax for type uuid') }
  await withServer(store, async (call) => {
    assert.equal((await call('POST', '/attempts/abc/submit', { final_state: {}, action_log: [] })).status, 404)
  })
})

// ---- Front desk + environments (PR 2) ----
const FD_MISSION = {
  key: 'fd_pos_card', system: 'abc', title: 'Card sale', sort: 20, is_active: true,
  config: {
    summary: 'Ring up a drink on a member card.',
    prompt: '{{target.name}} wants a {{drink1.name}}.', hints: ['It costs {{drink1.price}}.'],
    seed: { members: [{ ref: 'target' }], products: [{ ref: 'drink1', category: 'Drinks' }] },
    checks: [{ id: 'one', type: 'one_sale', weight: 100, label: 'One sale' }],
  },
}

function fdStore(catalogImpl) {
  const s = fakeStore()
  s.listMissions = async () => [MISSION, FD_MISSION]
  s.getMission = async (key) => ({ [MISSION.key]: MISSION, [FD_MISSION.key]: FD_MISSION })[key] || null
  s.productCatalog = catalogImpl || (async () => [{ name: 'Live Drink', category: 'Drinks', price: 4.25 }])
  return s
}

test('starting a front desk mission fills the prompt and hints from its world, using the live catalog', async () => {
  await withServer(fdStore(), async (call) => {
    const { body } = await call('POST', '/missions/fd_pos_card/attempts')
    const t = body.attempt.world.members.find(m => m.ref === 'target')
    assert.equal(body.attempt.mission.prompt, `${t.first_name} ${t.last_name} wants a Live Drink.`)
    assert.deepEqual(body.attempt.mission.hints, ['It costs $4.25.'])
  })
})

test('a failing catalog lookup still starts the mission on the fallback catalog', async () => {
  await withServer(fdStore(async () => { throw new Error('db down') }), async (call) => {
    const r = await call('POST', '/missions/fd_pos_card/attempts')
    assert.equal(r.status, 200)
    assert.equal(r.body.attempt.world.products.length, 1)
  })
})

test('the mission list shows the summary, not unfilled {{placeholders}}', async () => {
  await withServer(fdStore(), async (call) => {
    const r = await call('GET', '/missions')
    const fd = r.body.missions.find(m => m.key === 'fd_pos_card')
    assert.equal(fd.prompt, 'Ring up a drink on a member card.')
    assert.equal(fd.system, 'abc')
  })
})

test('sandbox worlds exist for crm and abc only, and are not stored as attempts', async () => {
  const store = fdStore()
  await withServer(store, async (call) => {
    const crm = await call('GET', '/sandbox/crm')
    assert.equal(crm.status, 200)
    assert.ok(crm.body.world.contacts.length >= 5)
    assert.ok(crm.body.world.conversations.some(c => c.unread))
    const abc = await call('GET', '/sandbox/abc')
    assert.ok(abc.body.world.members.length >= 20)
    assert.ok(abc.body.world.products.length >= 10)
    assert.ok(abc.body.world.checkins.length >= 5)
    assert.equal((await call('GET', '/sandbox/nope')).status, 404)
    assert.equal(store.attempts.size, 0)
  })
})
