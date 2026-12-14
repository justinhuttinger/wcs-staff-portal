import { test } from 'node:test'
import assert from 'node:assert/strict'
import { memberActivity, memberDocuments, memberUdf, UDF_FIELDS } from './memberInfo.js'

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

test('documents: the agreement plus signed freeze forms', () => {
  const d = memberDocuments(m, state, '2026-12-14T20:00:00Z')
  assert.deepEqual(d.map(x => x.name), ['Freeze Request', 'Membership Agreement #3001'])
})

test('user defined fields are stable per member and saved values win', () => {
  const a = memberUdf(m)
  assert.deepEqual(memberUdf(m), a)
  assert.deepEqual(Object.keys(a), UDF_FIELDS.map(f => f[0]))
  assert.equal(memberUdf({ ...m, udf: { shirt_size: 'XL' } }).shirt_size, 'XL')
})
