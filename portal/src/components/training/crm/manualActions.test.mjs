import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pendingActions, workflowChips, nextInQueue, scriptKeys, callScript } from './manualActions.js'

const A = [
  { id: 'a', workflow: 'A. New Lead-Call 1', status: 'pending', created_at: '2026-12-14T10:00:00Z' },
  { id: 'b', workflow: 'H. Past Due Call 1', status: 'pending', created_at: '2026-12-14T08:00:00Z', assigned_to: 'me' },
  { id: 'c', workflow: 'A. New Lead-Call 1', status: 'done', created_at: '2026-12-14T07:00:00Z' },
  { id: 'd', workflow: 'A. New Lead-Call 10', status: 'pending', created_at: '2026-12-14T09:00:00Z' },
]

test('pending list, filters and chips', () => {
  assert.deepEqual(pendingActions(A).map(a => a.id), ['b', 'd', 'a'])
  assert.deepEqual(pendingActions(A, { workflow: 'A. New Lead-Call 1' }).map(a => a.id), ['a'])
  assert.deepEqual(pendingActions(A, { assignee: 'none' }).map(a => a.id), ['d', 'a'])
  assert.deepEqual(pendingActions(A, { assignee: 'me' }).map(a => a.id), ['b'])
  assert.deepEqual(workflowChips(A), [
    { workflow: 'A. New Lead-Call 1', count: 1 }, { workflow: 'A. New Lead-Call 10', count: 1 }, { workflow: 'H. Past Due Call 1', count: 1 },
  ])
})

test('queue skips actions already done', () => {
  const acts = A.map(a => (a.id === 'b' ? { ...a, status: 'done' } : a))
  assert.equal(nextInQueue(acts, ['b', 'd', 'a'], 0).action.id, 'd')
  assert.equal(nextInQueue(acts, ['b', 'd', 'a'], 2).index, 2)
  assert.equal(nextInQueue(acts, ['b', 'c'], 0), null)
})

test('call scripts match the workflow by name and fill names', () => {
  assert.deepEqual(scriptKeys('I. Check In Worry - Call 1'), ['checkinworrycall1', 'checkinworrycall'])
  const s = callScript('A. New Lead-Call 2', { first_name: 'Jo' }, { name: 'Alex Brooks' })
  assert.match(s, /^Hi Jo, this is Alex from the club!/)
  assert.equal(callScript('Z. Something Else', {}, {}), null)
})
