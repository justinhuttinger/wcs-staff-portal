import { test } from 'node:test'
import assert from 'node:assert/strict'
import { searchMembers, minutesAgo } from './people.js'

const members = [
  { id: '1', first_name: 'Owen', last_name: 'Pruitt', barcode: '211111' },
  { id: '2', first_name: 'Jada', last_name: 'Pruitt', barcode: '222222' },
  { id: '3', first_name: 'Eli', last_name: 'Kim', barcode: '211112' },
]

test('digits search barcodes exactly', () => {
  assert.deepEqual(searchMembers(members, '211111').map(m => m.id), ['1'])
  assert.deepEqual(searchMembers(members, '2111').map(m => m.id), [])
})

test('a word searches last names; two words narrow by first name too', () => {
  assert.deepEqual(searchMembers(members, 'pru').map(m => m.id), ['2', '1'])
  assert.deepEqual(searchMembers(members, 'Pruitt, Owen').map(m => m.id), ['1'])
  assert.deepEqual(searchMembers(members, 'jada pruitt').map(m => m.id), ['2'])
  assert.deepEqual(searchMembers(members, '  ').map(m => m.id), [])
})

test('minutesAgo shows minutes then hours', () => {
  const now = Date.parse('2026-12-10T18:00:00Z')
  assert.equal(minutesAgo('2026-12-10T17:55:00Z', now), '5m')
  assert.equal(minutesAgo('2026-12-10T15:00:00Z', now), '3h')
})
