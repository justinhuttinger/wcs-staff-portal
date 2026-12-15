const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')

// The module imports the Supabase client; parseAbcLocationId never touches it.
const origLoad = Module._load
Module._load = function (req, ...rest) {
  if (req.endsWith('services/supabase')) return { supabaseAdmin: {} }
  return origLoad.call(this, req, ...rest)
}
const { parseAbcLocationId } = require('./staffAbcLocation')
Module._load = origLoad

test('not sent leaves it alone', () => {
  assert.deepEqual(parseAbcLocationId(undefined), { value: undefined })
})

test('empty or null clears it back to the primary location', () => {
  assert.deepEqual(parseAbcLocationId(''), { value: null })
  assert.deepEqual(parseAbcLocationId(null), { value: null })
})

test('a location id is kept', () => {
  const id = '3F2504E0-4F89-11D3-9A0C-0305E82C3301'
  assert.deepEqual(parseAbcLocationId(id), { value: id.toLowerCase() })
})

test('anything else is refused', () => {
  for (const bad of ['Salem', 42, {}, 'x'.repeat(36)]) assert.ok(parseAbcLocationId(bad).error)
})
