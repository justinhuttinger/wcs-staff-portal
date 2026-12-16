import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadDayWorld, saveDayWorld, clearDayWorld } from './dayWorld.js'

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), m } }

test('same day: the world comes back; next day: gone', () => {
  const s = mem()
  saveDayWorld('crm', { contacts: [1] }, s, '2026-12-16')
  assert.deepEqual(loadDayWorld('crm', s, '2026-12-16'), { contacts: [1] })
  assert.equal(loadDayWorld('abc', s, '2026-12-16'), null)
  assert.equal(loadDayWorld('crm', s, '2026-12-17'), null)
  assert.equal(s.m.size, 0, 'yesterday is removed')
})

test('reset clears; bad data starts fresh', () => {
  const s = mem()
  saveDayWorld('crm', { a: 1 }, s, 'd')
  clearDayWorld('crm', s)
  assert.equal(loadDayWorld('crm', s, 'd'), null)
  s.setItem('wcs-training-world-crm', '{nope')
  assert.equal(loadDayWorld('crm', s, 'd'), null)
})
