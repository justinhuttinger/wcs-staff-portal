import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, weekDays, monthDays, rangeLabel, step, tiles, lanes, listView, slots, toIso } from './calendarData.js'
import { clubParts } from '../sim/clubTime.js'

test('week, month and labels on the club calendar', () => {
  assert.deepEqual(weekDays('2026-12-16').slice(0, 2), ['2026-12-13', '2026-12-14'])
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(monthDays('2026-12-14')[0], '2026-11-29')
  assert.equal(monthDays('2026-12-14').length, 42)
  assert.equal(rangeLabel('week', '2026-12-14'), 'Dec 13 – 19, 2026')
  assert.equal(rangeLabel('week', '2026-12-30'), 'Dec 27, 2026 – Jan 2, 2027')
  assert.equal(rangeLabel('month', '2026-12-14'), 'December 2026')
  assert.equal(step('month', '2026-12-14', 1), '2027-01-01')
})

test('tiles, lanes and the list view', () => {
  const at = toIso('2026-12-15', '17:30')
  assert.deepEqual(clubParts(at), { date: '2026-12-15', time: '17:30' })
  const appts = [
    { id: 'a', contact_id: 'c1', calendar: 'tour', at, status: 'confirmed' },
    { id: 'b', contact_id: 'c1', calendar: 'day_one', at: toIso('2026-12-15', '17:00'), status: 'cancelled' },
    { id: 'c', contact_id: 'c1', calendar: 'tour', at: toIso('2026-12-10', '09:00'), status: 'showed' },
  ]
  const byId = { c1: { first_name: 'Jo', last_name: 'Lee' } }
  const t = tiles(appts, byId)
  assert.equal(t[0].title, 'Gym Tour - Jo Lee')
  assert.equal(t[0].time, '5:30 PM - 6:00 PM')
  const l = lanes(t.filter(x => x.date === '2026-12-15'))
  assert.deepEqual([l.get('a').lanes, l.get('b').lane, l.get('a').lane], [2, 0, 1])
  const now = toIso('2026-12-14', '12:00')
  assert.deepEqual(listView(appts, byId, now, 'upcoming').map(a => a.id), ['a'])
  assert.deepEqual(listView(appts, byId, now, 'cancelled').map(a => a.id), ['b'])
  assert.equal(listView(appts, byId, now, 'all', 'nobody').length, 0)
  assert.equal(slots('day_one')[0], '06:00')
  assert.equal(slots('tour').at(-1), '20:30')
})

test('blockTiles: shape, calendar filter and all-calendar blocks', async () => {
  const { blockTiles } = await import('./calendarData.js')
  const blocks = [
    { id: 'b1', calendar: 'tour', start: '2026-12-15T20:00:00Z', end: '2026-12-15T21:30:00Z', title: 'Staff meeting' },
    { id: 'b2', calendar: 'all', start: '2026-12-16T17:00:00Z', end: '2026-12-16T18:00:00Z', title: '' },
  ]
  const t = blockTiles(blocks)
  assert.equal(t.length, 2)
  assert.equal(t[0].date, '2026-12-15')
  assert.equal(t[0].start, 12 * 60)
  assert.equal(t[0].end, 13 * 60 + 30)
  assert.equal(t[0].a.status, 'blocked')
  assert.equal(t[1].title, 'Blocked off time')
  assert.deepEqual(blockTiles(blocks, 'day_one').map(x => x.id), ['b2'])
})
