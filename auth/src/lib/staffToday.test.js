const { test } = require('node:test')
const assert = require('node:assert')
const { shapeShifts, shapeSessions, isWorkspaceEmail } = require('./staffToday')

const at = h => new Date(Date.UTC(2026, 11, 16, h)).toISOString()

test('shifts: on now first, then later, then done; unassigned dropped', () => {
  const now = Date.parse(at(18))
  const out = shapeShifts([
    { id: 'a', startsAt: at(10), endsAt: at(14), user: { firstName: 'Ann', lastName: 'Done' }, group: { name: 'Front Desk' } },
    { id: 'b', startsAt: at(20), endsAt: at(23), user: { firstName: 'Ben', lastName: 'Later' } },
    { id: 'c', startsAt: at(16), endsAt: at(22), user: { firstName: 'Cat', lastName: 'On' }, group: { name: 'Childcare' } },
    { id: 'd', startsAt: at(16), endsAt: at(22), user: null },
  ], { now })
  assert.deepStrictEqual(out.map(s => [s.name, s.state]), [['Cat On', 'on'], ['Ben Later', 'later'], ['Ann Done', 'done']])
  assert.strictEqual(out[0].area, 'Childcare')
})

test('sessions: timed only, no cancelled/declined/free, private shows Busy', () => {
  const now = Date.parse(at(18))
  const out = shapeSessions([
    { id: '1', summary: 'PT - Jo', start: { dateTime: at(19) }, end: { dateTime: at(20) } },
    { id: '2', summary: 'Holiday', start: { date: '2026-12-16' }, end: { date: '2026-12-17' } },
    { id: '3', summary: 'Cancelled', status: 'cancelled', start: { dateTime: at(15) }, end: { dateTime: at(16) } },
    { id: '4', summary: 'Declined', attendees: [{ self: true, responseStatus: 'declined' }], start: { dateTime: at(15) }, end: { dateTime: at(16) } },
    { id: '5', summary: 'Dentist', visibility: 'private', start: { dateTime: at(17) }, end: { dateTime: at(19) } },
    { id: '6', summary: 'Reminder', transparency: 'transparent', start: { dateTime: at(15) }, end: { dateTime: at(16) } },
  ], now)
  assert.deepStrictEqual(out.map(s => [s.title, s.state]), [['Busy', 'on'], ['PT - Jo', 'later']])
})

test('workspace email check', () => {
  assert.ok(isWorkspaceEmail('A.B@WCStrength.com '))
  assert.ok(!isWorkspaceEmail('ab@gmail.com'))
  assert.ok(!isWorkspaceEmail(null))
})
