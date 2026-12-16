const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { CHECK_TYPES, gradeAttempt } = require('./checks')
const { buildWorld, renderText } = require('./world')

const sql = readFileSync(path.join(__dirname, '../../../migrations/301_training_agreement_missions.sql'), 'utf8')
const missions = [...sql.matchAll(/\(\s*'(\w+)',\s*'(\w+)',\s*'([^']+)',\s*(\d+),\s*\$json\$([\s\S]*?)\$json\$/g)]
  .map(m => ({ key: m[1], system: m[2], title: m[3], sort: Number(m[4]), config: JSON.parse(m[5]) }))
const byKey = Object.fromEntries(missions.map(m => [m.key, m]))

test('migration 301 seeds the convert and rewrite missions and updates the old hints once', () => {
  assert.deepEqual(missions.map(m => m.key), ['fd_convert_prospect', 'fd_rewrite_former'])
  assert.match(sql, /on conflict \(key\) do nothing/)
  assert.match(sql, /where key = 'fd_new_agreement'\s+and config->'hints'->>2 like '%choose Credit Card and Continue%'/)
  assert.match(sql, /notify pgrst, 'reload schema';\s*$/)
  assert.doesNotMatch(sql, /[—–]/)
})

test('every check is known, weights sum to 100, refs exist, copy renders', () => {
  for (const m of missions) {
    const w = buildWorld(m.config.seed)
    const refs = new Set(w.members.map(x => x.ref).filter(Boolean))
    assert.equal(m.config.checks.reduce((s, c) => s + c.weight, 0), 100)
    for (const c of m.config.checks) {
      assert.ok(CHECK_TYPES.includes(c.type))
      assert.ok(refs.has(c.ref), `${m.key}: missing ref ${c.ref}`)
    }
    for (const t of [m.config.summary, m.config.prompt, ...m.config.hints]) assert.doesNotMatch(renderText(t, w), /\{\{/)
  }
})

for (const [key, ref, plan] of [['fd_convert_prospect', 'prospect', 'monthly-m2m'], ['fd_rewrite_former', 'former', 'monthly-12']]) {
  test(`${key}: same record scores 100, a new member with the same name scores 0`, () => {
    const m = byKey[key]
    const w = buildWorld(m.config.seed)
    const p = w.members.find(x => x.ref === ref)
    const run = (memberId) => ({
      agreements: [{ status: 'pending_payment', first_name: p.first_name, last_name: p.last_name, plan_id: plan, member_id: memberId, product_id: 'ag-1' }],
      sales: [...w.sales, { member_id: memberId, lines: [{ product_id: 'ag-1', qty: 1 }], tender: 'card' }],
    })
    assert.equal(gradeAttempt(m.config, w, { ...w, ...run(p.id) }, []).score, 100)
    assert.equal(gradeAttempt(m.config, w, { ...w, ...run('new-member') }, []).score, 0)
    assert.equal(gradeAttempt(m.config, w, w, []).score, 0)
  })
}
