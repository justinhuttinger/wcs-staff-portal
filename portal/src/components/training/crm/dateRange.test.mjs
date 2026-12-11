import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, presetRange, monthGrid, pickDay, cellState, shiftMonth, todayIn } from './dateRange.js'

const today = '2026-12-10' // a Thursday

test('presets follow the recorded order, then the guessed tail', () => {
  assert.deepEqual(PRESETS.slice(0, 10).map(p => p.label), ['Last 30 days', 'Yesterday', 'Today', 'Tomorrow', 'This week',
    'Next week', 'Last week', 'Last 7 days', 'This month', 'Last month'])
})

test('preset ranges from a fixed today (weeks start Sunday)', () => {
  assert.deepEqual(presetRange('last_month', today), { from: '2026-11-01', to: '2026-11-30' })
  assert.deepEqual(presetRange('this_month', today), { from: '2026-12-01', to: '2026-12-31' })
  assert.deepEqual(presetRange('yesterday', today), { from: '2026-12-09', to: '2026-12-09' })
  assert.deepEqual(presetRange('tomorrow', today), { from: '2026-12-11', to: '2026-12-11' })
  assert.deepEqual(presetRange('this_week', today), { from: '2026-12-06', to: '2026-12-12' })
  assert.deepEqual(presetRange('last_week', today), { from: '2026-11-29', to: '2026-12-05' })
  assert.deepEqual(presetRange('next_week', today), { from: '2026-12-13', to: '2026-12-19' })
  assert.deepEqual(presetRange('last_7_days', today), { from: '2026-12-04', to: '2026-12-10' })
  assert.deepEqual(presetRange('last_30_days', today), { from: '2026-11-11', to: '2026-12-10' })
  assert.deepEqual(presetRange('last_year', today), { from: '2025-01-01', to: '2025-12-31' })
})

test('month grid is 6 weeks from the Sunday before the 1st (a full week when the 1st is Sunday)', () => {
  const g = monthGrid(2026, 10) // November (0-based month)
  assert.equal(g.length, 42)
  assert.deepEqual(g[0], { date: '2026-10-25', day: 25, outside: true })
  assert.deepEqual(g[6], { date: '2026-10-31', day: 31, outside: true })
  assert.deepEqual(g[7], { date: '2026-11-01', day: 1, outside: false })
  assert.equal(g[41].date, '2026-12-05')
  assert.deepEqual(monthGrid(2026, 11).slice(0, 3).map(c => c.date), ['2026-11-29', '2026-11-30', '2026-12-01'])
})

test('shiftMonth wraps years', () => {
  assert.deepEqual(shiftMonth(2026, 11, 1), [2027, 0])
  assert.deepEqual(shiftMonth(2026, 0, -1), [2025, 11])
  assert.deepEqual(shiftMonth(2026, 5, -12), [2025, 5])
})

test('clicking days: first click starts, second click ends (swapping if earlier)', () => {
  let r = pickDay({ from: '2026-11-01', to: '2026-11-30' }, '2026-12-03')
  assert.deepEqual(r, { from: '2026-12-03', to: null })
  r = pickDay(r, '2026-12-01')
  assert.deepEqual(r, { from: '2026-12-01', to: '2026-12-03' })
})

test('cell states for a range', () => {
  const r = { from: '2026-11-01', to: '2026-11-30' }
  assert.equal(cellState('2026-11-01', r), 'start')
  assert.equal(cellState('2026-11-15', r), 'in')
  assert.equal(cellState('2026-11-30', r), 'end')
  assert.equal(cellState('2026-12-01', r), null)
  assert.equal(cellState('2026-12-03', { from: '2026-12-03', to: null }), 'single')
  assert.equal(cellState('2026-12-03', { from: '2026-12-03', to: '2026-12-03' }), 'single')
})

test('todayIn gives the Pacific calendar date', () => {
  assert.equal(todayIn('2026-12-11T05:00:00.000Z'), '2026-12-10')
})
