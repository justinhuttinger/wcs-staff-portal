const test = require('node:test')
const assert = require('node:assert')

const { pacificToday } = require('../lib/pacificDay')

test('pacificToday: winter day runs midnight to midnight Pacific (UTC-8)', () => {
  const b = pacificToday(new Date('2026-12-12T20:00:00Z'))
  assert.strictEqual(b.date, '2026-12-12')
  assert.strictEqual(b.startISO, '2026-12-12T08:00:00.000Z')
  assert.strictEqual(b.endISO, '2026-12-13T07:59:59.999Z')
})

test('pacificToday: summer uses UTC-7 and the Pacific date, not the UTC one', () => {
  const b = pacificToday(new Date('2026-07-04T05:30:00Z')) // 10:30pm Jul 3 PDT
  assert.strictEqual(b.date, '2026-07-03')
  assert.strictEqual(b.startISO, '2026-07-03T07:00:00.000Z')
})
