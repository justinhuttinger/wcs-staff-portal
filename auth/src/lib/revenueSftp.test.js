const { test } = require('node:test')
const assert = require('node:assert')
const { recentCsvFiles, isProfitCenterParse, alreadyImported, DAY_MS } = require('./revenueSftp')

const NOW = Date.UTC(2026, 11, 9, 16, 0, 0)

test('recentCsvFiles keeps recent csv files, newest first', () => {
  const list = [
    { name: 'old.csv', type: '-', modifyTime: NOW - 5 * DAY_MS },
    { name: 'a.csv', type: '-', modifyTime: NOW - 2 * DAY_MS },
    { name: 'b.CSV', type: '-', modifyTime: NOW - 1000 },
    { name: 'notes.txt', type: '-', modifyTime: NOW },
    { name: 'sub', type: 'd', modifyTime: NOW },
  ]
  assert.deepStrictEqual(recentCsvFiles(list, { now: NOW, lookbackDays: 3 }).map(f => f.name), ['b.CSV', 'a.csv'])
})

test('recentCsvFiles tolerates an empty listing', () => {
  assert.deepStrictEqual(recentCsvFiles(undefined, { now: NOW }), [])
})

test('isProfitCenterParse accepts a parsed profit-center report', () => {
  assert.strictEqual(isProfitCenterParse({
    period_start: '2026-12-01', period_end: '2026-12-08', rows: [{}], errors: [],
  }), true)
})

test('isProfitCenterParse rejects a DRDR-shaped parse (no period, no rows)', () => {
  assert.strictEqual(isProfitCenterParse({ period_start: null, period_end: null, rows: [], errors: [] }), false)
  assert.strictEqual(isProfitCenterParse({ period_start: '2026-12-01', period_end: '2026-12-08', rows: [], errors: [] }), false)
  assert.strictEqual(isProfitCenterParse({ period_start: null, rows: [], errors: ['csv-parse failed: x'] }), false)
})

test('alreadyImported ignores failed attempts so they are retried', () => {
  const prior = [{ filename: 'x.csv', status: 'failed' }, { filename: 'y.csv', status: 'partial' }]
  assert.strictEqual(alreadyImported('x.csv', prior), false)
  assert.strictEqual(alreadyImported('y.csv', prior), true)
  assert.strictEqual(alreadyImported('z.csv', prior), false)
})
