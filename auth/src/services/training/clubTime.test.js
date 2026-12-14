const { test } = require('node:test')
const assert = require('node:assert/strict')
const { clubTime, clubParts, clubDayDiff } = require('./clubTime')

test('clubTime uses the club date, not the UTC date', () => {
  // 11:30 PM Pacific on Dec 13 is already Dec 14 in UTC.
  const now = '2026-12-14T07:30:00.000Z'
  assert.equal(clubTime(now, 1, '17:30'), '2026-12-15T01:30:00.000Z') // Dec 14, 5:30 PM PST
  assert.deepEqual(clubParts(clubTime(now, 1, '17:30')), { date: '2026-12-14', time: '17:30' })
  assert.equal(clubDayDiff(now, clubTime(now, 1, '17:30')), 1)
})

test('daylight saving: both sides of the spring-forward day', () => {
  assert.equal(clubTime('2026-03-07T20:00:00Z', 1, '10:00'), '2026-03-08T17:00:00.000Z') // PDT
  assert.equal(clubTime('2026-03-07T20:00:00Z', 0, '10:00'), '2026-03-07T18:00:00.000Z') // PST
  assert.equal(clubDayDiff('2026-03-07T20:00:00Z', '2026-03-08T17:00:00.000Z'), 1)
})
