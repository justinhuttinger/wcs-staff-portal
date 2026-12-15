const { test } = require('node:test')
const assert = require('node:assert')
const { computeStats, kindOf, areaOf, sessionsOf } = require('./activityStats')

test('kindOf', () => {
  assert.strictEqual(kindOf({ event_type: 'session.login' }), 'session')
  assert.strictEqual(kindOf({ event_type: 'session.login_failed' }), 'failed')
  assert.strictEqual(kindOf({ event_type: 'view.hr' }), 'view')
  assert.strictEqual(kindOf({ event_type: 'api.create', metadata: { kind: 'change' } }), 'change')
  assert.strictEqual(kindOf({ event_type: 'api.view', metadata: { kind: 'read' } }), 'read')
  assert.strictEqual(kindOf({ event_type: 'api.delete.failed', metadata: { kind: 'change' } }), 'failed')
  assert.strictEqual(kindOf({ event_type: 'nps_survey_created' }), 'other')
})

test('areaOf', () => {
  assert.strictEqual(areaOf({ event_type: 'api.create', metadata: { area: 'Tickets' } }), 'Tickets')
  assert.strictEqual(areaOf({ event_type: 'view.help_center' }), 'Help Center')
  assert.strictEqual(areaOf({ event_type: 'nps_survey_created' }), 'NPS')
  assert.strictEqual(areaOf({ event_type: 'view.hr' }), 'HR')
})

test('labelOf', () => {
  const { labelOf } = require('./activityStats')
  assert.strictEqual(labelOf({ event_type: 'view.help_center' }), 'Opened Help Center')
  assert.strictEqual(labelOf({ event_type: 'session.login_failed' }), 'Failed sign-in')
  assert.strictEqual(labelOf({ event_type: 'api.create', metadata: { label: 'Created X' } }), 'Created X')
})

test('sessionsOf: 30 minute gap splits sessions, 1 minute floor', () => {
  const m = 60_000
  const s = sessionsOf([0, 5 * m, 10 * m, 100 * m])
  assert.strictEqual(s.count, 2)
  assert.strictEqual(s.activeMinutes, 10 + 1)
  assert.deepStrictEqual(sessionsOf([]), { count: 0, activeMinutes: 0 })
})

test('computeStats: totals, people, days in Pacific time', () => {
  const rows = [
    { staff_id: 'a', event_type: 'session.login', created_at: '2026-07-14T16:00:00Z', ip: '1.1.1.1' },
    { staff_id: 'a', event_type: 'api.create', metadata: { kind: 'change', area: 'Tickets', label: 'Created Tickets', client: 'browser' }, created_at: '2026-07-14T16:10:00Z' },
    { staff_id: 'a', event_type: 'view.hr', created_at: '2026-07-14T16:05:00Z' },
    { staff_id: 'b', event_type: 'api.view', metadata: { kind: 'read', area: 'Reports', label: 'Viewed Reports › Payroll' }, created_at: '2026-07-15T06:30:00Z' },
    { staff_id: null, event_type: 'session.login_failed', created_at: '2026-07-15T06:31:00Z' },
  ]
  const s = computeStats(rows)
  assert.strictEqual(s.totals.events, 5)
  assert.strictEqual(s.totals.changes, 1)
  assert.strictEqual(s.totals.reads, 1)
  assert.strictEqual(s.totals.views, 1)
  assert.strictEqual(s.totals.logins, 1)
  assert.strictEqual(s.totals.failed_logins, 1)
  assert.strictEqual(s.totals.active_staff, 2)
  // 2026-07-15T06:30Z is 23:30 on the 14th in Pacific time
  assert.deepStrictEqual(s.by_day.map(d => d.day), ['2026-07-14'])
  assert.strictEqual(s.by_day[0].staff, 2)
  assert.strictEqual(s.by_hour[9], 3)
  assert.strictEqual(s.by_hour[23], 2)
  const a = s.people.find(p => p.staff_id === 'a')
  assert.strictEqual(a.events, 3)
  assert.strictEqual(a.sessions, 1)
  assert.strictEqual(a.active_minutes, 10)
  assert.strictEqual(a.last_event, 'Created Tickets')
  assert.strictEqual(a.last_client, 'browser')
  assert.deepStrictEqual(s.top_actions, [{ key: 'Created Tickets', count: 1 }, { key: 'Failed sign-in', count: 1 }])
})

test('auto-fill lookups get their own kind and total, not data views', () => {
  const s = computeStats([
    { staff_id: 'a', event_type: 'api.view', metadata: { kind: 'autofill', area: 'Vault', label: 'Kiosk auto-fill lookup · mail' }, created_at: '2026-07-14T16:00:00Z' },
    { staff_id: 'a', event_type: 'api.view', metadata: { kind: 'read', area: 'Reports', label: 'Viewed Reports' }, created_at: '2026-07-14T16:01:00Z' },
  ])
  assert.strictEqual(kindOf({ event_type: 'api.view', metadata: { kind: 'autofill' } }), 'autofill')
  assert.strictEqual(s.totals.autofill, 1)
  assert.strictEqual(s.totals.reads, 1)
})
