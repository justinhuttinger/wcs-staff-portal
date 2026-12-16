const test = require('node:test')
const assert = require('node:assert')
const { budgetPace } = require('./budgetPace')

test('projects month-end from the run rate', () => {
  const p = budgetPace({
    start: '2026-12-01', end: '2026-12-31', today: '2026-12-10', budget: 3100,
    days: [{ day: '2026-12-01', meta: 50, google: 50 }, { day: '2026-12-05', payments: 900 }, { day: '2026-12-05', meta: 0 }],
  })
  assert.equal(p.days_total, 31)
  assert.equal(p.days_elapsed, 10)
  assert.equal(p.spent, 1000)
  assert.equal(p.per_day, 100)
  assert.equal(p.projected, 3100)
  assert.equal(p.status, 'on_track')
  assert.equal(p.needed_per_day, 100)
  assert.equal(p.series.length, 31)
  assert.equal(p.series[4].cumulative, 1000)
  assert.equal(p.series[20].cumulative, null)
  assert.equal(p.series[30].plan, 3100)
})

test('a past month is fully elapsed and flags overspend', () => {
  const p = budgetPace({ start: '2026-11-01', end: '2026-11-30', today: '2026-12-16', budget: 100, days: [{ day: '2026-11-03', meta: 150 }] })
  assert.equal(p.days_left, 0)
  assert.equal(p.projected, 150)
  assert.equal(p.status, 'over')
  assert.equal(p.needed_per_day, null)
})

test('a future month has nothing elapsed', () => {
  const p = budgetPace({ start: '2027-01-01', end: '2027-01-31', today: '2026-12-16', budget: 0, days: [] })
  assert.equal(p.days_elapsed, 0)
  assert.equal(p.status, 'no_budget')
  assert.equal(p.projected, 0)
})
