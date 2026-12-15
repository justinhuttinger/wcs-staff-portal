import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveAbc, abcLocationOptions } from './abcLocationResolve.js'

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
    resolveAbc({ paramUrl: 'https://abc/machine', choice: 'Keizer', staffLocations, clubs }),
    { abcUrl: 'https://abc/machine', location: null },
  )
})

test('browser with no choice uses the primary location, preferring its live link', () => {
  assert.deepEqual(resolveAbc({ staffLocations, clubs }), { abcUrl: 'https://abc/salem-live', location: 'Salem' })
})

test('browser with a choice uses that club, falling back to the club list for its link', () => {
  assert.deepEqual(resolveAbc({ choice: 'keizer', staffLocations, clubs }), { abcUrl: 'https://abc/keizer', location: 'Keizer' })
})

test('a choice that is no longer one of their locations falls back to primary', () => {
  assert.deepEqual(resolveAbc({ choice: 'Eugene', staffLocations, clubs }), { abcUrl: 'https://abc/salem-live', location: 'Salem' })
})

test('no assigned locations: any club can be chosen', () => {
  assert.deepEqual(resolveAbc({ choice: 'Keizer', staffLocations: [], clubs }), { abcUrl: 'https://abc/keizer', location: 'Keizer' })
  assert.equal(abcLocationOptions({ staffLocations: [], clubs }).length, 3)
})

test('a club without an ABC link resolves to no URL', () => {
  assert.deepEqual(resolveAbc({ choice: 'Eugene', staffLocations: [], clubs }), { abcUrl: null, location: 'Eugene' })
})

test('nothing to go on resolves to nothing', () => {
  assert.deepEqual(resolveAbc({ staffLocations: [], clubs }), { abcUrl: null, location: null })
})
