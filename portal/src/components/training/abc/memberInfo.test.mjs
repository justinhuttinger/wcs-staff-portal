import { test } from 'node:test'
import assert from 'node:assert/strict'
import { documentsAt, memberActivity, memberDocuments, memberUdf, UDF_FIELDS } from './memberInfo.js'

const m = { id: 'm1', agreement_number: '3001', join_months_ago: 2, notes: [{ body: 'Likes mornings', at: '2026-12-10T10:00:00Z' }] }
const state = {
  checkins: [{ member_id: 'm1', at: '2026-12-12T15:00:00Z', via: 'barcode' }, { member_id: 'm2', at: '2026-12-12T16:00:00Z' }],
  payments: [{ member_id: 'm1', amount: 59.99, tender: 'card', at: '2026-12-13T15:00:00Z' }],
  freezes: [{ member_id: 'm1', months: 2, at: '2026-12-14T15:00:00Z' }],
  cancellations: [], sales: [],
}

test('activity lists only this member, newest first', () => {
  const a = memberActivity(m, state)
  assert.deepEqual(a.map(x => x.kind), ['Freeze', 'Payment', 'Check In', 'Note'])
  assert.equal(a[1].detail, '$59.99 by Credit Card')
  assert.equal(a[0].detail, '2 months')
})

test('documents: the agreement, contract and welcome email plus signed freeze forms', () => {
  const d = memberDocuments(m, state, '2026-12-14T20:00:00Z')
  assert.deepEqual(d.map(x => x.name), ['Freeze Request', 'Membership Agreement #3001', 'Membership Contract', 'Welcome Email'])
  assert.deepEqual(d.map(x => x.location), ['Member Document', 'Image System', 'Member Document', 'EMail'])
})

test('documents search: Club (where it starts) finds nothing, All finds everything', () => {
  const d = memberDocuments(m, state, '2026-12-14T20:00:00Z')
  assert.deepEqual(documentsAt(d, 'Club'), [])
  assert.equal(documentsAt(d, 'All').length, 4)
  assert.deepEqual(documentsAt(d, 'EMail').map(x => x.type), ['EMAIL'])
})

test('user defined fields are stable per member and saved values win', () => {
  const a = memberUdf(m)
  assert.deepEqual(memberUdf(m), a)
  assert.deepEqual(Object.keys(a), UDF_FIELDS.map(f => f[0]))
  assert.equal(memberUdf({ ...m, udf: { shirt_size: 'XL' } }).shirt_size, 'XL')
})

test('alerts: colour picks the pill; expired ones drop off the feed', async () => {
  const { alertKind, liveAlerts } = await import('./memberInfo.js')
  assert.equal(alertKind({ text: 'PAYMENT OVERDUE', level: 'danger' }), 'danger')
  assert.equal(alertKind({ text: 'NEED PHOTO', level: 'info' }), 'info')
  assert.equal(alertKind({ text: 'Goes by Izzy', level: 'info', color: 'green' }), 'ok')
  assert.equal(alertKind({ text: 'Talk to manager', level: 'danger', color: 'red' }), 'danger')
  const list = [{ text: 'A' }, { text: 'B', expires: '2026-12-15' }, { text: 'C', expires: '2026-12-16' }]
  assert.deepEqual(liveAlerts(list, '2026-12-16T20:00:00Z').map(a => [a.text, a.i]), [['A', 0], ['C', 2]])
})
