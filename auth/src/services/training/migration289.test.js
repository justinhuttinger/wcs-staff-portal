const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { CHECK_TYPES, gradeAttempt } = require('./checks')
const { buildWorld, renderText } = require('./world')
const { clubTime } = require('./clubTime')

const sql = readFileSync(path.join(__dirname, '../../../migrations/289_training_more_missions.sql'), 'utf8')
const missions = [...sql.matchAll(/\(\s*'(\w+)',\s*'(\w+)',\s*'([^']+)',\s*(\d+),\s*\$json\$([\s\S]*?)\$json\$/g)]
  .map(m => ({ key: m[1], system: m[2], title: m[3], sort: Number(m[4]), config: JSON.parse(m[5]) }))
const byKey = Object.fromEntries(missions.map(m => [m.key, m]))

test('migration 289 seeds four GHL and four ABC missions, idempotently', () => {
  assert.deepEqual(missions.map(m => m.key), ['crm_manual_calls', 'crm_book_tour', 'crm_reschedule_tour', 'crm_no_show',
    'fd_past_due_payment', 'fd_freeze', 'fd_cancel', 'fd_new_agreement'])
  assert.deepEqual(missions.map(m => m.system), ['crm', 'crm', 'crm', 'crm', 'abc', 'abc', 'abc', 'abc'])
  assert.match(sql, /on conflict \(key\) do nothing/)
  assert.match(sql, /notify pgrst, 'reload schema';\s*$/)
})

test('every check uses a known type, weights sum to 100, refs exist, copy renders with no em dash', () => {
  for (const m of missions) {
    const w = buildWorld(m.config.seed)
    const refs = new Set([...w.contacts, ...w.members, ...w.products].map(x => x.ref).filter(Boolean))
    assert.equal(m.config.checks.reduce((s, c) => s + c.weight, 0), 100, `${m.key} weights`)
    for (const c of m.config.checks) {
      assert.ok(CHECK_TYPES.includes(c.type), `${m.key}: unknown type ${c.type}`)
      if (c.ref) assert.ok(refs.has(c.ref), `${m.key}: missing ref ${c.ref}`)
    }
    for (const t of [m.config.summary, m.config.prompt, ...m.config.hints, ...m.config.checks.flatMap(c => [c.label, c.pass, c.fail])]) {
      assert.doesNotMatch(renderText(t, w), /\{\{/, `${m.key}: unfilled placeholder in "${t}"`)
      assert.doesNotMatch(t, /[—–]/, `${m.key}: em dash in copy`)
    }
  }
})

const ref = (w, r) => w.contacts.find(c => c.ref === r) || w.members.find(m => m.ref === r)
const grade = (m, w, patch) => gradeAttempt(m.config, w, { ...w, ...patch }, [])

test('manual calls: perfect run scores 100, untouched scores 0', () => {
  const m = byKey.crm_manual_calls
  const w = buildWorld(m.config.seed)
  const [l1, l2] = [ref(w, 'lead1'), ref(w, 'lead2')]
  const task = (c) => w.manual_actions.find(a => a.contact_id === c.id).id
  assert.equal(grade(m, w, {}).score, 0)
  const done = new Set([task(l1), task(l2)])
  const r = grade(m, w, {
    call_logs: [{ contact_id: l1.id, outcome: 'No Answer' }, { contact_id: l2.id, outcome: 'Answer' }],
    manual_actions: w.manual_actions.map(a => (done.has(a.id) ? { ...a, status: 'done' } : a)),
    appointments: [...w.appointments, { id: 'n1', contact_id: l2.id, calendar: 'tour', at: clubTime(new Date(w.now), 1, '17:30'), status: 'confirmed' }],
  })
  assert.equal(r.score, 100)
})

test('reschedule: moving scores 100, booking a second tour loses the double-book check', () => {
  const m = byKey.crm_reschedule_tour
  const w = buildWorld(m.config.seed)
  const lead = ref(w, 'lead')
  const at = clubTime(new Date(w.now), 1, '07:00')
  const reply = { conversations: w.conversations.map(c => ({ ...c, unread: false, messages: [...c.messages, { dir: 'out', body: 'Done, see you at 7!' }] })) }
  const moved = grade(m, w, { ...reply, appointments: w.appointments.map(a => (a.contact_id === lead.id ? { ...a, at } : a)) })
  assert.equal(moved.score, 100)
  const doubled = grade(m, w, { ...reply, appointments: [...w.appointments, { id: 'x', contact_id: lead.id, calendar: 'tour', at, status: 'confirmed' }] })
  assert.deepEqual(doubled.results.map(x => x.ok), [true, false, true])
})

test('no-show: each tour marked right scores 100; swapped scores 0', () => {
  const m = byKey.crm_no_show
  const w = buildWorld(m.config.seed)
  const [came, missed] = [ref(w, 'came'), ref(w, 'missed')]
  const mark = (map) => ({ appointments: w.appointments.map(a => (map[a.contact_id] ? { ...a, status: map[a.contact_id] } : a)) })
  assert.equal(grade(m, w, mark({ [came.id]: 'showed', [missed.id]: 'noshow' })).score, 100)
  assert.equal(grade(m, w, mark({ [came.id]: 'noshow', [missed.id]: 'showed' })).score, 0)
})

test('ABC account missions grade the full happy path at 100', () => {
  let m = byKey.fd_past_due_payment
  let w = buildWorld(m.config.seed)
  let t = ref(w, 'target')
  assert.equal(t.past_due, 59.99)
  assert.equal(grade(m, w, { payments: [{ member_id: t.id, amount: 59.99, tender: 'card' }], checkins: [...w.checkins, { member_id: t.id }] }).score, 100)
  assert.equal(grade(m, w, { payments: [{ member_id: t.id, amount: 59.99, tender: 'cash' }], checkins: [...w.checkins, { member_id: t.id }] }).score, 50)

  m = byKey.fd_freeze; w = buildWorld(m.config.seed); t = ref(w, 'target')
  assert.equal(grade(m, w, { freezes: [{ member_id: t.id, months: 2 }] }).score, 100)
  assert.equal(grade(m, w, { freezes: [{ member_id: t.id, months: 3 }] }).score, 40)

  m = byKey.fd_cancel; w = buildWorld(m.config.seed); t = ref(w, 'target')
  assert.equal(grade(m, w, { cancellations: [{ member_id: t.id, fee: 100, final_dues: 60 }] }).score, 100)
  assert.equal(grade(m, w, { cancellations: [{ member_id: t.id, fee: 0, final_dues: 0 }] }).score, 60)

  m = byKey.fd_new_agreement; w = buildWorld(m.config.seed); t = ref(w, 'walkin')
  const agr = { status: 'pending_payment', first_name: t.first_name, last_name: t.last_name, plan_id: 'monthly-12', member_id: 'nm', product_id: 'pa' }
  assert.equal(grade(m, w, { agreements: [agr], sales: [{ member_id: 'nm', lines: [{ product_id: 'pa', qty: 1 }], tender: 'card' }] }).score, 100)
})
