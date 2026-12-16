const test = require('node:test')
const assert = require('node:assert')
const C = require('./clarity')

const day = (d, traffic, extra = []) => ({ day: d, dimension: '', payload: [
  { metricName: 'Traffic', information: [traffic] },
  { metricName: 'ScrollDepth', information: [{ averageScrollDepth: 50 }] },
  ...extra,
] })

test('headline adds sessions across days and weights rates', () => {
  const snaps = [
    day('2026-12-14', { totalSessionCount: '100', totalBotSessionCount: '5', distantUserCount: '80', PagesPerSessionPercentage: 2 },
      [{ metricName: 'RageClickCount', information: [{ sessionsCount: '4', sessionsWithMetricPercentage: 4 }] }]),
    day('2026-12-15', { totalSessionCount: 300, totalBotSessionCount: 0, distinctUserCount: 200, pagesPerSessionPercentage: 4 },
      [{ metricName: 'RageClickCount', information: [{ sessionsCount: 30, sessionsWithMetricPercentage: 10 }] }]),
  ]
  const h = C.headline(C.aggregate(snaps))
  assert.equal(h.sessions, 400)
  assert.equal(h.users, 280)
  assert.equal(h.pages_per_session, 3.5)
  assert.equal(h.scroll_depth, 50)
  const rage = h.frustration.find(f => f.key === 'RageClickCount')
  assert.equal(rage.sessions, 34)
  assert.equal(rage.pct, 8.5)
})

test('dimension rows group by the dimension value', () => {
  const snaps = [{ day: '2026-12-15', dimension: 'Device', payload: [
    { metricName: 'Traffic', information: [{ totalSessionCount: 10, Device: 'Mobile' }, { totalSessionCount: 4, Device: 'PC' }] },
    { metricName: 'DeadClickCount', information: [{ sessionsWithMetricPercentage: 20, Device: 'Mobile' }] },
  ] }, { day: '2026-12-16', dimension: 'Device', payload: [
    { metricName: 'Traffic', information: [{ totalSessionCount: 5, Device: 'Mobile' }] },
  ] }]
  const rows = C.dimensionTable(C.aggregate(snaps, 'Device'))
  assert.deepEqual(rows.map(r => [r.key, r.sessions]), [['Mobile', 15], ['PC', 4]])
  assert.equal(rows[0].dead_pct, 20)
})

test('daily sessions skip dimension snapshots', () => {
  const snaps = [day('2026-12-15', { totalSessionCount: 7 }), { day: '2026-12-15', dimension: 'URL', payload: [] }]
  assert.deepEqual(C.dailySessions(snaps), [{ day: '2026-12-15', sessions: 7 }])
})
