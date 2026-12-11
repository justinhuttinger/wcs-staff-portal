const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { buildWorld, renderText } = require('./world')

const dir = path.join(__dirname, '../../../migrations')
const sql = readFileSync(path.join(dir, '286_training_front_desk_hints.sql'), 'utf8')
const sql285 = readFileSync(path.join(dir, '285_training_front_desk_missions.sql'), 'utf8')
const seeds = Object.fromEntries([...sql285.matchAll(/\(\s*'(\w+)',\s*'abc',[\s\S]*?\$json\$([\s\S]*?)\$json\$/g)]
  .map(m => [m[1], JSON.parse(m[2])]))
const updates = [...sql.matchAll(/jsonb_set\(\s*config,\s*'\{hints\}',\s*\$json\$([\s\S]*?)\$json\$::jsonb\s*\)\s*where key = '(\w+)'/g)]
  .map(m => ({ key: m[2], hints: JSON.parse(m[1]) }))

test('migration 286 only rewrites hints on existing front desk missions and reloads the schema', () => {
  assert.ok(updates.length >= 2)
  for (const u of updates) assert.ok(seeds[u.key], `unknown mission ${u.key}`)
  assert.doesNotMatch(sql, /\binsert\b|\bdelete\b|\balter\b|\bdrop\b/i)
  assert.equal((sql.match(/\bupdate public\.training_missions\b/g) || []).length, updates.length)
  assert.match(sql, /notify pgrst, 'reload schema';\s*$/)
})

test('the POS hints describe the real register (Check Out, not Pay)', () => {
  const byKey = Object.fromEntries(updates.map(u => [u.key, u.hints]))
  for (const key of ['fd_pos_card_on_file', 'fd_pos_cash_change']) {
    const text = byKey[key].join(' ')
    assert.match(text, /Check Out/, key)
    assert.doesNotMatch(text, /\bPay\b/, key)
  }
  assert.match(byKey.fd_pos_card_on_file.join(' '), /Card on File/)
  assert.match(byKey.fd_pos_cash_change.join(' '), /not Quick Cash/)
})

test('every new hint renders against its mission seed, with no em dashes or birth years', () => {
  for (const u of updates) {
    const w = buildWorld(seeds[u.key].seed)
    for (const h of u.hints) {
      assert.equal(typeof h, 'string')
      assert.doesNotMatch(renderText(h, w), /\{\{/, `${u.key}: unfilled placeholder`)
      assert.doesNotMatch(h, /[—–]/, `${u.key}: em dash`)
      assert.doesNotMatch(h, /birth year/i, `${u.key}: trainee cannot see birth year`)
    }
  }
})
