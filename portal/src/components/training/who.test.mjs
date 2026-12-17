import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadRecent, addRecent, forgetRecent, filterPeople, initials, ago, practiceWindowUrl, personalLinkUrl, openPracticeWindow, splitMissions } from './who.js'

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) } }

test('recent trainees: newest first, no repeats, capped at 6', () => {
  const s = mem()
  for (let i = 1; i <= 8; i++) addRecent({ id: `t${i}`, name: `P ${i}`, club_number: '1' }, s)
  addRecent({ id: 't5', name: 'P 5', club_number: '1' }, s)
  const r = loadRecent(s)
  assert.deepEqual(r.map(t => t.id), ['t5', 't8', 't7', 't6', 't4', 't3'])
  assert.deepEqual(forgetRecent('t8', s).map(t => t.id), ['t5', 't7', 't6', 't4', 't3'])
})

test('recent trainees survive bad storage', () => {
  const s = mem()
  s.setItem('wcs-training-recent', '{bad')
  assert.deepEqual(loadRecent(s), [])
  assert.deepEqual(loadRecent(undefined), [])
})

test('filterPeople matches name starts and parts', () => {
  const people = [{ name: 'Casey Example' }, { name: 'Robin Sample' }, { name: 'Casey Other' }]
  assert.deepEqual(filterPeople(people, 'ca ex').map(p => p.name), ['Casey Example'])
  assert.deepEqual(filterPeople(people, 'sam').map(p => p.name), ['Robin Sample'])
  assert.equal(filterPeople(people, '').length, 3)
})

test('initials and ago', () => {
  assert.equal(initials('Casey Example'), 'CE')
  assert.equal(initials(''), '?')
  const now = new Date(2026, 5, 10, 12)
  assert.equal(ago(new Date(2026, 5, 10, 8).toISOString(), now), 'Today')
  assert.equal(ago(new Date(2026, 5, 9, 23).toISOString(), now), 'Yesterday')
  assert.equal(ago(new Date(2026, 5, 6).toISOString(), now), '4 days ago')
  assert.equal(ago(null, now), '')
})

test('practice window and personal link addresses', () => {
  assert.equal(practiceWindowUrl('crm'), '/training.html?system=crm')
  assert.equal(practiceWindowUrl('abc', { traineeId: 'abc-1' }), '/training.html?system=abc&trainee=abc-1')
  assert.equal(practiceWindowUrl('abc', { traineeId: 'x', link: 's3cret' }), '/training.html?system=abc&link=s3cret')
  assert.equal(personalLinkUrl('a_b-c', 'https://portal.example.com'), 'https://portal.example.com/training.html?link=a_b-c')
})

test('opens one named, screen-sized popup per system, carrying the trainee', () => {
  const calls = []
  const fake = (...a) => { calls.push(a); return { focus() {} } }
  openPracticeWindow('crm', { traineeId: 't1' }, fake, { availWidth: 2560, availHeight: 1400 })
  assert.deepEqual(calls[0], ['/training.html?system=crm&trainee=t1', 'wcs-practice-crm', 'popup=yes,left=0,top=0,width=2560,height=1400'])
  assert.equal(openPracticeWindow('abc', {}, () => null, {}), null)
})

test('mission deep link and splitting passed missions off', () => {
  assert.equal(practiceWindowUrl('crm', { traineeId: 't1', mission: 'crm_reply' }), '/training.html?system=crm&trainee=t1&mission=crm_reply')
  const { todo, passed } = splitMissions([{ key: 'a', passed: true }, { key: 'b' }, { key: 'c', passed: false }])
  assert.deepEqual(todo.map(m => m.key), ['b', 'c'])
  assert.deepEqual(passed.map(m => m.key), ['a'])
  assert.deepEqual(splitMissions(null), { todo: [], passed: [] })
})
