import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseNum } from './wcsTables.js'

test('parseNum reads report numbers', () => {
  assert.equal(parseNum('$1,234.50'), 1234.5)
  assert.equal(parseNum('12%'), 12)
  assert.equal(parseNum('(45)'), -45)
  assert.equal(parseNum('-$3'), -3)
  assert.equal(parseNum('2.5k'), 2500)
  assert.equal(parseNum('—'), null)
  assert.equal(parseNum('n/a'), null)
  assert.ok(Number.isNaN(parseNum('Salem')))
  assert.ok(Number.isNaN(parseNum('Dec 4')))
})
