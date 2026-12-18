// Who is training: picking a trainee, per-trainee progress, personal links,
// the manager Team view and call scripts (routes/trainingSim.js).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const crypto = require('node:crypto')
const { createTrainingRouter } = require('./trainingSim')
const { callScriptsFrom } = require('./callScript')

const MISSION = {
  key: 'crm_reply_new_lead', system: 'crm', title: 'Reply to a new web lead', sort: 10, is_active: true,
  config: {
    prompt: 'Reply.', hints: [],
    seed: { contacts: [{ ref: 'lead' }], conversations: [{ ref: 'lead', unread: true, messages: [{ dir: 'in', body: 'Price?' }] }] },
    checks: [{ id: 'sent', type: 'reply_sent', ref: 'lead', weight: 100, label: 'Replied', fail: 'Reply.' }],
  },
}
const own = (row, o) => (o.trainee_id ? row.trainee_id === o.trainee_id : row.staff_id === o.staff_id && !row.trainee_id)
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')

function fakeStore() {
  const attempts = new Map()
  const calls = new Map()
  const trainees = new Map()
  const EMPLOYEES = {
    '1001': [{ employee_id: 'e1', full_name: 'Casey Example', position: 'Front Desk' }, { employee_id: 'e2', full_name: 'Robin Sample', position: 'Sales' }],
    '2002': [{ employee_id: 'e9', full_name: 'Drew Other', position: 'Front Desk' }],
  }
  return {
    attempts, calls, trainees,
    clubsFor: async (staff) => (staff.role === 'admin' ? [{ club_number: '1001', name: 'Salem' }, { club_number: '2002', name: 'Keizer' }] : [{ club_number: '1001', name: 'Salem' }]),
    employees: async (club) => EMPLOYEES[club] || [],
    employee: async (club, id) => (EMPLOYEES[club] || []).find(e => e.employee_id === id) || null,
    listTrainees: async (clubs) => [...trainees.values()].filter(t => clubs.includes(t.club_number)),
    getTrainee: async (id) => trainees.get(id) || null,
    traineeByLinkHash: async (h) => [...trainees.values()].find(t => t.link_hash && t.link_hash === h) || null,
    traineeForEmployee: async (club, emp, name) => {
      const found = [...trainees.values()].find(t => t.club_number === club && t.abc_employee_id === emp)
      if (found) return found
      const t = { id: crypto.randomUUID(), club_number: club, abc_employee_id: emp, name }
      trainees.set(t.id, t)
      return t
    },
    setTraineeLink: async (id, hash) => Object.assign(trainees.get(id), { link_hash: hash, link_created_at: hash ? new Date().toISOString() : null }),
    touchTrainee: async () => {},
    teamActivity: async (ids) => ({
      attempts: [...attempts.values()].filter(a => ids.includes(a.trainee_id) && a.status === 'graded'),
      calls: [...calls.values()].filter(c => ids.includes(c.trainee_id)),
    }),
    listMissions: async () => [MISSION],
    getMission: async (key) => (key === MISSION.key ? MISSION : null),
    createAttempt: async (row) => { const a = { id: crypto.randomUUID(), status: 'open', ...row }; attempts.set(a.id, a); return a },
    getAttempt: async (id) => attempts.get(id) || null,
    gradeAttemptIfOpen: async (id, patch) => { const a = attempts.get(id); if (!a || a.status !== 'open') return null; Object.assign(a, patch, { status: 'graded' }); return a },
    listAttempts: async (o) => [...attempts.values()].filter(a => own(a, o) && a.status === 'graded'),
    bestByMission: async (o) => {
      const out = {}
      for (const a of attempts.values()) {
        if (!own(a, o) || a.status !== 'graded') continue
        const b = out[a.mission_key] || { best_score: 0, attempts: 0, passed: false }
        b.attempts++; b.best_score = Math.max(b.best_score, a.score); b.passed = b.passed || a.passed
        out[a.mission_key] = b
      }
      return out
    },
    createCall: async (row) => { const c = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...row }; calls.set(c.id, c); return c },
    listCalls: async (o) => [...calls.values()].filter(c => own(c, o)),
    callsToday: async (o) => [...calls.values()].filter(c => own(c, o)).length,
  }
}

const voice = { client: { agentId: 'a', signedUrl: async () => 'wss://example.test/x' }, grade: async () => ({}) }

async function withServer(store, fn, extra = {}) {
  const app = express()
  app.use(express.json())
  // Stands in for authenticate + requireTile: x-role picks the signed-in role.
  const signIn = (req, res, next) => {
    if (!req.headers['x-role']) return res.status(401).json({ error: 'sign in' })
    req.staff = { id: 'gm1', role: req.headers['x-role'], first_name: 'Pat', display_name: 'Pat Manager' }
    next()
  }
  app.use('/training', createTrainingRouter({ store, guards: [signIn], voice, ...extra }))
  const server = app.listen(0)
  const base = `http://127.0.0.1:${server.address().port}/training`
  const call = async (method, path, { body, role = 'manager', link } = {}) => {
    const headers = { 'content-type': 'application/json' }
    if (role) headers['x-role'] = role
    if (link) headers['x-training-link'] = link
    const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
    return { status: res.status, body: await res.json() }
  }
  try { await fn(call) } finally { server.close() }
}

async function pick(call, employee_id = 'e1', club_number = '1001') {
  const r = await call('POST', '/trainees', { body: { club_number, employee_id } })
  assert.equal(r.status, 200)
  return r.body.trainee
}

test('people lists the club\'s ABC employees; other clubs are refused', async () => {
  await withServer(fakeStore(), async (call) => {
    const me = await call('GET', '/me')
    assert.deepEqual(me.body.clubs, [{ club_number: '1001', name: 'Salem' }])
    assert.equal(me.body.can_manage, true)
    const p = await call('GET', '/people?club=1001')
    assert.deepEqual(p.body.people.map(x => x.name), ['Casey Example', 'Robin Sample'])
    assert.equal((await call('GET', '/people?club=2002')).status, 404)
    assert.equal((await call('POST', '/trainees', { body: { club_number: '2002', employee_id: 'e9' } })).status, 404)
    assert.equal((await call('POST', '/trainees', { body: { club_number: '1001', employee_id: 'nope' } })).status, 404)
  })
})

test('people shows managers who has a personal link, without starting anyone', async () => {
  const store = fakeStore()
  await withServer(store, async (call) => {
    const t = await pick(call, 'e2')
    assert.equal((await call('POST', `/trainees/${t.id}/link`)).status, 200)
    const p = await call('GET', '/people?club=1001')
    assert.equal(p.body.people.find(x => x.employee_id === 'e2').has_link, true)
    assert.equal(p.body.people.find(x => x.employee_id === 'e1').has_link, false)
    assert.equal(store.trainees.get(t.id).last_active_at, undefined)
    // Front-desk staff don't see link status.
    const fd = await call('GET', '/people?club=1001', { role: 'front_desk' })
    assert.equal(fd.body.people.find(x => x.employee_id === 'e2').has_link, undefined)
  })
})

test('picking the same person twice gives the same trainee', async () => {
  await withServer(fakeStore(), async (call) => {
    const a = await pick(call)
    const b = await pick(call)
    assert.equal(a.id, b.id)
    assert.equal(a.name, 'Casey Example')
    const p = await call('GET', '/people?club=1001')
    assert.equal(p.body.people.find(x => x.employee_id === 'e1').trainee_id, a.id)
  })
})

test('progress follows the trainee, whoever is signed in', async () => {
  const store = fakeStore()
  await withServer(store, async (call) => {
    const t = await pick(call)
    const start = await call('POST', `/missions/${MISSION.key}/attempts?trainee=${t.id}`)
    assert.equal(store.attempts.get(start.body.attempt.id).trainee_id, t.id)
    assert.equal(store.attempts.get(start.body.attempt.id).staff_id, 'gm1')
    const sub = await call('POST', `/attempts/${start.body.attempt.id}/submit?trainee=${t.id}`, { body: { final_state: {}, action_log: [] } })
    assert.equal(sub.status, 200)
    // A lead signed in another day sees the same progress for this trainee...
    const asLead = await call('GET', `/missions?trainee=${t.id}`, { role: 'lead' })
    assert.equal(asLead.body.missions[0].attempts, 1)
    // ...and the signed-in person's own list doesn't include it.
    assert.equal((await call('GET', '/missions')).body.missions[0].attempts, 0)
    // Another trainee can't submit this trainee's attempt.
    const other = await pick(call, 'e2')
    const again = await call('POST', `/missions/${MISSION.key}/attempts?trainee=${t.id}`)
    assert.equal((await call('POST', `/attempts/${again.body.attempt.id}/submit?trainee=${other.id}`, { body: {} })).status, 404)
  })
})

test('a trainee from a club you cannot reach is refused', async () => {
  const store = fakeStore()
  await withServer(store, async (call) => {
    const far = await call('POST', '/trainees', { role: 'admin', body: { club_number: '2002', employee_id: 'e9' } })
    assert.equal(far.status, 200)
    const r = await call('GET', `/missions?trainee=${far.body.trainee.id}`, { role: 'manager' })
    assert.equal(r.status, 404)
    assert.equal(r.body.trainee_invalid, true)
    assert.equal((await call('GET', '/missions?trainee=not-a-uuid')).status, 400)
  })
})

test('a personal link opens Training as the trainee with no sign-in', async () => {
  const store = fakeStore()
  await withServer(store, async (call) => {
    const t = await pick(call)
    const made = await call('POST', `/trainees/${t.id}/link`)
    assert.equal(made.status, 200)
    const secret = made.body.link
    assert.ok(secret.length >= 20)
    assert.equal(store.trainees.get(t.id).link_hash, sha(secret)) // only the hash is kept
    const me = await call('GET', '/me', { role: null, link: secret })
    assert.equal(me.status, 200)
    assert.equal(me.body.via_link, true)
    assert.equal(me.body.trainee.name, 'Casey Example')
    const start = await call('POST', `/missions/${MISSION.key}/attempts`, { role: null, link: secret })
    assert.equal(store.attempts.get(start.body.attempt.id).trainee_id, t.id)
    assert.equal(store.attempts.get(start.body.attempt.id).staff_id, null)
    // A link can't see other people or manage links.
    assert.equal((await call('GET', '/people?club=1001', { role: null, link: secret })).status, 404)
    assert.equal((await call('GET', '/team?club=1001', { role: null, link: secret })).status, 403)
    assert.equal((await call('POST', `/trainees/${t.id}/link`, { role: null, link: secret })).status, 403)
    // Without the link (and not signed in) it's refused.
    assert.equal((await call('GET', '/me', { role: null })).status, 401)
  })
})

test('a new link replaces the old one, and links can be turned off', async () => {
  const store = fakeStore()
  await withServer(store, async (call) => {
    const t = await pick(call)
    const first = (await call('POST', `/trainees/${t.id}/link`)).body.link
    const second = (await call('POST', `/trainees/${t.id}/link`)).body.link
    const old = await call('GET', '/me', { role: null, link: first })
    assert.equal(old.status, 401)
    assert.equal(old.body.link_invalid, true)
    assert.equal((await call('GET', '/me', { role: null, link: second })).status, 200)
    const off = await call('POST', `/trainees/${t.id}/link`, { body: { off: true } })
    assert.equal(off.body.trainee.has_link, false)
    assert.equal((await call('GET', '/me', { role: null, link: second })).status, 401)
  })
})

test('only leads and up manage links and see the Team view', async () => {
  await withServer(fakeStore(), async (call) => {
    const t = await pick(call)
    assert.equal((await call('POST', `/trainees/${t.id}/link`, { role: 'team_member' })).status, 403)
    assert.equal((await call('GET', '/team?club=1001', { role: 'team_member' })).status, 403)
    assert.equal((await call('GET', '/me', { role: 'team_member' })).body.can_manage, false)
  })
})

test('the Team view sums missions and call scores per trainee', async () => {
  const store = fakeStore()
  await withServer(store, async (call) => {
    const t = await pick(call)
    const start = await call('POST', `/missions/${MISSION.key}/attempts?trainee=${t.id}`)
    await call('POST', `/attempts/${start.body.attempt.id}/submit?trainee=${t.id}`, { body: { final_state: {}, action_log: [] } })
    store.calls.set('c1', { id: 'c1', trainee_id: t.id, status: 'graded', grade: { overall_score: 80 }, created_at: new Date().toISOString() })
    store.calls.set('c2', { id: 'c2', trainee_id: t.id, status: 'graded', grade: { overall_score: 60 }, created_at: new Date().toISOString() })
    const team = await call('GET', '/team?club=1001')
    const row = team.body.trainees.find(x => x.id === t.id)
    assert.equal(row.attempts, 1)
    assert.equal(row.missions_total, 1)
    assert.equal(row.calls, 2)
    assert.equal(row.avg_call, 70)
    assert.equal(row.best_call, 80)
  })
})

test('a personal link is capped at 20 calls a day', async () => {
  const store = fakeStore()
  await withServer(store, async (call) => {
    const t = await pick(call)
    const secret = (await call('POST', `/trainees/${t.id}/link`)).body.link
    for (let i = 0; i < 20; i++) store.calls.set(`x${i}`, { id: `x${i}`, trainee_id: t.id })
    const r = await call('POST', '/calls/start', { role: null, link: secret, body: { call_type: 'cold_lead' } })
    assert.equal(r.status, 429)
    // A signed-in session isn't capped.
    assert.equal((await call('POST', `/calls/start?trainee=${t.id}`, { body: { call_type: 'cold_lead' } })).status, 200)
  })
})

test('calls started for a trainee use their name and are theirs', async () => {
  const store = fakeStore()
  await withServer(store, async (call) => {
    const t = await pick(call)
    const r = await call('POST', `/calls/start?trainee=${t.id}`, { body: { call_type: 'cold_lead' } })
    assert.equal(r.body.dynamic_variables.trainee_name, 'Casey')
    assert.equal(store.calls.get(r.body.call_id).trainee_id, t.id)
    assert.equal((await call('GET', `/calls?trainee=${t.id}`)).body.calls.length, 1)
    assert.equal((await call('GET', '/calls')).body.calls.length, 0)
  })
})

test('scripts come from the trainee\'s club', async () => {
  const seen = []
  const scripts = { forClub: async (club) => { seen.push(club); return [{ name: 'New Lead Call Script', script: 'Hi {{contact.first_name}}' }] } }
  await withServer(fakeStore(), async (call) => {
    const r = await call('GET', '/scripts')
    assert.equal(r.body.scripts[0].name, 'New Lead Call Script')
    assert.deepEqual(seen, ['1001'])
  }, { scripts })
})

test('callScriptsFrom keeps only filled "... Script" custom values, sorted', () => {
  const out = callScriptsFrom([
    { name: 'Trial Ending Call Script', value: 'Hi there' },
    { name: 'New Lead Call 2 Script', value: '  ' },
    { name: 'New Lead Call Script', value: 'Hey {{contact.first_name}}' },
    { name: 'Drip SMS 1', value: 'Text copy' },
  ])
  assert.deepEqual(out.map(s => s.name), ['New Lead Call Script', 'Trial Ending Call Script'])
})
