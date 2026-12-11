import { test } from 'node:test'
import assert from 'node:assert/strict'
import { avatarBg, initials, fullName, paginate, searchContacts, highlight, relTime, fmtDateTime, associationsFor, contactRows } from './crmData.js'

const now = '2026-12-10T22:00:00.000Z'
const mk = (i, extra = {}) => ({ id: `c${i}`, first_name: `First${i}`, last_name: `Last${i}`, phone: `(503) 555-01${String(i).padStart(2, '0')}`, email: `first${i}@example.com`, tags: [], notes: [], ...extra })

test('avatar: palette by name, gray question mark with no name', () => {
  const pal = ['#d0f8ab', '#a5f0fc', '#b9e6fe', '#fce7f6', '#ffd6ae']
  assert.ok(pal.includes(avatarBg('Dana Reyes')))
  assert.equal(avatarBg('Dana Reyes'), avatarBg('Dana Reyes'))
  assert.equal(avatarBg(''), '#f2f4f7')
  assert.equal(initials({ first_name: 'dana', last_name: 'reyes' }), 'DR')
  assert.equal(initials({ first_name: '', last_name: '' }), '?')
  assert.equal(fullName({ first_name: 'Dana', last_name: '' }), 'Dana')
})

test('paginate: 20 per page, clamps the page', () => {
  const list = Array.from({ length: 45 }, (_, i) => i)
  assert.deepEqual(paginate(list, 1, 20), { rows: list.slice(0, 20), pages: 3, page: 1, start: 0 })
  assert.deepEqual(paginate(list, 3, 20).rows, [40, 41, 42, 43, 44])
  assert.equal(paginate(list, 9, 20).page, 3)
  assert.equal(paginate([], 1, 20).pages, 1)
})

test('search matches name, email or phone digits, case-insensitive', () => {
  const list = [mk(1), mk(2, { first_name: 'Dana', last_name: 'Reyes' })]
  assert.deepEqual(searchContacts(list, 'dana rey').map(c => c.id), ['c2'])
  assert.deepEqual(searchContacts(list, 'first1@').map(c => c.id), ['c1'])
  assert.deepEqual(searchContacts(list, '5550102').map(c => c.id), ['c2'])
  assert.equal(searchContacts(list, '  ').length, 2)
})

test('highlight splits text around the match', () => {
  assert.deepEqual(highlight('Dana Reyes', 'rey'), [{ text: 'Dana ', hit: false }, { text: 'Rey', hit: true }, { text: 'es', hit: false }])
  assert.deepEqual(highlight('Dana', 'zz'), [{ text: 'Dana', hit: false }])
})

test('relative and absolute times', () => {
  assert.equal(relTime('2026-12-10T19:00:00.000Z', now), '3 hours ago')
  assert.equal(relTime('2026-12-09T20:00:00.000Z', now), '1 day ago')
  assert.equal(relTime('2026-12-10T21:59:30.000Z', now), 'just now')
  assert.deepEqual(fmtDateTime('2026-12-10T22:03:00.000Z'), { date: 'Dec 10, 2026', time: '02:03 PM' })
})

test('rows: newest first, last activity from the conversation', () => {
  const contacts = [mk(1), mk(2)]
  const convs = [{ contact_id: 'c2', unread: true, messages: [{ dir: 'in', body: 'hi', at: '2026-12-10T19:00:00.000Z' }] }]
  const rows = contactRows(contacts, convs, now)
  assert.equal(rows[0].contact.id, 'c1')
  assert.ok(rows[0].created < now && rows[1].created < rows[0].created)
  assert.deepEqual(rows[1].activity, { type: 'sms', at: '2026-12-10T19:00:00.000Z' })
})

test('associations: every object listed, records match counts', () => {
  const a = associationsFor(mk(3, { tags: ['member', 'day one'] }), now)
  assert.deepEqual(a.map(s => s.label), ['Companies', 'ABC Agreements', 'ABC Event Attendances', 'ABC Recurring Services',
    'ABC Sales', 'ABC PT Acquisitions', 'ABC Check-Ins', 'Day Ones', 'Lead Touches'])
  for (const s of a) assert.equal(s.records.length, s.count)
  assert.equal(a.find(s => s.key === 'day_ones').count, 1)
  assert.equal(a.find(s => s.key === 'companies').count, 0)
})
