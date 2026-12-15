const { test } = require('node:test')
const assert = require('node:assert/strict')
const { shapeEvent } = require('./calendarEvent')

test('shapeEvent picks the Meet link and times', () => {
  const e = shapeEvent({
    id: 'a', summary: 'Manager sync', htmlLink: 'https://cal/x',
    start: { dateTime: '2026-12-15T10:00:00-08:00' }, end: { dateTime: '2026-12-15T10:30:00-08:00' },
    conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:1' }, { entryPointType: 'video', uri: 'https://meet.google.com/abc' }] },
    attendees: [{ self: true, responseStatus: 'accepted' }],
  })
  assert.equal(e.meet_url, 'https://meet.google.com/abc')
  assert.equal(e.all_day, false)
  assert.equal(e.response, 'accepted')
})

test('shapeEvent handles all-day events with no title', () => {
  const e = shapeEvent({ id: 'b', start: { date: '2026-12-15' }, end: { date: '2026-12-16' } })
  assert.equal(e.title, '(No title)')
  assert.equal(e.all_day, true)
  assert.equal(e.meet_url, null)
})
