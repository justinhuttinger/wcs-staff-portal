import test from 'node:test'
import assert from 'node:assert/strict'
import { pushRecent } from './recents.js'

test('newest first, no duplicates, capped', () => {
  let l = []
  for (const k of ['a', 'b', 'c', 'a', 'd', 'e', 'f', 'g']) l = pushRecent(l, k)
  assert.deepEqual(l, ['g', 'f', 'e', 'd', 'a', 'c'])
})

test('ignores empty keys', () => {
  assert.deepEqual(pushRecent(['a'], null), ['a'])
})
