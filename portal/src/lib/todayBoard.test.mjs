import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeToday, withState, ordinal, localDateStr } from './todayBoard.js'

const day = new Date(2026, 11, 11)
const at = (h, m = 0) => new Date(2026, 11, 11, h, m).toISOString()
const today = localDateStr(day)

test('mergeToday merges tours and Day Ones in time order', () => {
  const rows = mergeToday(
    [{ id: 1, start_time: at(12), contact_name: 'alex reyes', assigned_user_name: 'Kayla' }],
    [{ id: 2, appointment_time: at(9, 30), contact_name: 'mike torres' }],
    today,
  )
  assert.deepEqual(rows.map(r => [r.type, r.name]), [['dayone', 'Mike Torres'], ['tour', 'Alex Reyes']])
  assert.equal(rows[1].who, 'Kayla')
})

test('mergeToday drops other days and rows without a time', () => {
  const rows = mergeToday(
    [{ id: 1, start_time: new Date(2026, 11, 12, 9).toISOString() }, { id: 2 }],
    null,
    today,
  )
  assert.equal(rows.length, 0)
})

test('withState marks past, next and later; in-progress stays next for an hour', () => {
  const rows = [{ time: at(8) }, { time: at(10) }, { time: at(13) }]
  const now = new Date(2026, 11, 11, 10, 40).getTime()
  assert.deepEqual(withState(rows, now).map(r => r.state), ['past', 'next', 'later'])
  const later = new Date(2026, 11, 11, 11, 5).getTime()
  assert.deepEqual(withState(rows, later).map(r => r.state), ['past', 'past', 'next'])
})

test('ordinal', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st'])
})
