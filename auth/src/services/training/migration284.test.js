const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')

const sql = readFileSync(path.join(__dirname, '../../../migrations/284_training_simulator.sql'), 'utf8')

test('the Training tile is seeded for every built-in role, marketing included', () => {
  for (const role of ['team_member', 'lead', 'manager', 'marketing', 'director', 'corporate', 'admin']) {
    assert.match(sql, new RegExp(`\\('${role}'\\)`), `missing role ${role}`)
  }
})

test('the migration tells PostgREST to reload its schema', () => {
  assert.match(sql, /notify pgrst, 'reload schema';\s*$/)
})
