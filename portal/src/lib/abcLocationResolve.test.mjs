import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveAbc } from './abcLocationResolve.js'

const clubs = [
  { name: 'Salem', abcUrl: 'https://abc/salem' },
  { name: 'Keizer', abcUrl: 'https://abc/keizer' },
  { name: 'Eugene', abcUrl: '' },
]
const staffLocations = [
  { name: 'Salem', is_primary: true, abc_url: 'https://abc/salem-live' },
  { name: 'Keizer', is_primary: false },
]

test('a passed abc_url (the Portal app) always wins', () => {
  assert.deepEqual(
    resolveAbc({ paramUrl: 'https://abc/machine', assigned: { name: 'Keizer' }, staffLocations, clubs }),
    { abcUrl: 'https://abc/machine', location: null },
  )
})

test('browser, nothing assigned: their primary location, preferring its live link', () => {
  assert.deepEqual(resolveAbc({ assigned: null, staffLocations, clubs }), { abcUrl: 'https://abc/salem-live', location: 'Salem' })
})

test('browser, admin-assigned club: that club', () => {
  assert.deepEqual(
    resolveAbc({ assigned: { name: 'Keizer', abc_url: 'https://abc/keizer-live' }, staffLocations, clubs }),
    { abcUrl: 'https://abc/keizer-live', location: 'Keizer' },
  )
})

test('assigned club with no link from the API falls back to the club list', () => {
  assert.deepEqual(resolveAbc({ assigned: { name: 'keizer' }, staffLocations, clubs }), { abcUrl: 'https://abc/keizer', location: 'keizer' })
})

test('assigned club need not be one of their own locations', () => {
  assert.deepEqual(resolveAbc({ assigned: { name: 'Eugene' }, staffLocations, clubs }), { abcUrl: null, location: 'Eugene' })
})

test('nothing to go on resolves to nothing', () => {
  assert.deepEqual(resolveAbc({ staffLocations: [], clubs }), { abcUrl: null, location: null })
})
