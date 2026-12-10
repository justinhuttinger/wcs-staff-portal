const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { CHECK_TYPES, gradeAttempt } = require('./checks')
const { buildWorld, renderText } = require('./world')

const sql = readFileSync(path.join(__dirname, '../../../migrations/285_training_front_desk_missions.sql'), 'utf8')
const missions = [...sql.matchAll(/\(\s*'(\w+)',\s*'(\w+)',\s*'([^']+)',\s*(\d+),\s*\$json\$([\s\S]*?)\$json\$/g)]
  .map(m => ({ key: m[1], system: m[2], title: m[3], sort: Number(m[4]), config: JSON.parse(m[5]) }))

test('migration 285 seeds four front desk missions', () => {
  assert.deepEqual(missions.map(m => m.key), ['fd_checkin_barcode', 'fd_checkin_same_name', 'fd_pos_card_on_file', 'fd_pos_cash_change'])
  assert.ok(missions.every(m => m.system === 'abc'))
  assert.match(sql, /on conflict \(key\) do nothing/)
  assert.match(sql, /notify pgrst, 'reload schema';\s*$/)
})

test('every check uses a known type, weights sum to 100, and every ref exists in its seed', () => {
  for (const m of missions) {
    const w = buildWorld(m.config.seed)
    const refs = new Set([...w.members, ...w.products].map(x => x.ref).filter(Boolean))
    const total = m.config.checks.reduce((s, c) => s + c.weight, 0)
    assert.equal(total, 100, `${m.key} weights`)
    for (const c of m.config.checks) {
      assert.ok(CHECK_TYPES.includes(c.type), `${m.key}: unknown type ${c.type}`)
      if (c.ref) assert.ok(refs.has(c.ref), `${m.key}: missing ref ${c.ref}`)
      for (const it of c.items || []) assert.ok(refs.has(it.ref), `${m.key}: missing item ref ${it.ref}`)
    }
    for (const t of [m.config.prompt, ...m.config.hints]) {
      assert.doesNotMatch(renderText(t, w), /\{\{/, `${m.key}: unfilled placeholder in "${t}"`)
      assert.doesNotMatch(t, /[—–]/, `${m.key}: em dash in copy`)
    }
  }
})

test('the same-name mission hints only at what the trainee can see', () => {
  const m = missions.find(x => x.key === 'fd_checkin_same_name')
  assert.ok(m.config.hints.every(h => !/birth year/i.test(h)), 'trainee has no way to learn the birth year')
})

test('the two-drink cash mission always fits inside the $20 bill, even with pricey live drinks', () => {
  const m = missions.find(x => x.key === 'fd_pos_cash_change')
  const catalog = [{ name: 'Big Jug', category: 'Drinks', price: 14 }, { name: 'Can', category: 'Drinks', price: 4 }]
  for (let i = 0; i < 10; i++) {
    const w = buildWorld(m.config.seed, Math.random, new Date(), { catalog })
    assert.ok(w.products.find(p => p.ref === 'drink1').price * 2 <= 20)
  }
  const w = buildWorld(m.config.seed)
  const drink = w.products.find(p => p.ref === 'drink1')
  const state = { ...w, sales: [{ id: 's', member_id: null, lines: [{ product_id: drink.id, qty: 2 }], tender: 'cash', cash_tendered: 20 }] }
  assert.equal(gradeAttempt(m.config, w, state, []).score, 100)
})
