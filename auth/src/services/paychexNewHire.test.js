'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const {
  validateNewHire, buildWorkerPayload, buildEmailPayload, findNameMatches, workerIdFrom,
} = require('./paychexNewHire')

const ok = { firstName: ' Jane ', lastName: 'Doe', email: 'Jane@Example.com', club: 'Salem' }

test('validates and cleans the new hire fields', () => {
  const { value } = validateNewHire(ok)
  assert.deepEqual(value, { firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', club: 'salem', hireDate: null })
  assert.match(validateNewHire({ ...ok, firstName: '' }).error, /First name/)
  assert.match(validateNewHire({ ...ok, lastName: ' ' }).error, /Last name/)
  assert.match(validateNewHire({ ...ok, email: 'nope' }).error, /email/)
  assert.match(validateNewHire({ ...ok, club: '' }).error, /club/)
  assert.match(validateNewHire({ ...ok, hireDate: '12/21/2026' }).error, /Hire date/)
  assert.equal(validateNewHire({ ...ok, hireDate: '2026-12-21' }).value.hireDate, '2026-12-21')
})

test('builds the Paychex worker and email bodies', () => {
  assert.deepEqual(buildWorkerPayload({ firstName: 'Jane', lastName: 'Doe', hireDate: null }, 't-1'), [
    { workerCorrelationId: 't-1', workerType: 'EMPLOYEE', name: { givenName: 'Jane', familyName: 'Doe' } },
  ])
  assert.equal(buildWorkerPayload({ firstName: 'J', lastName: 'D', hireDate: '2026-12-21' }, 1)[0].hireDate, '2026-12-21T00:00:00Z')
  assert.deepEqual(buildEmailPayload('a@b.co'), { type: 'EMAIL', usageType: 'PERSONAL', uri: 'a@b.co' })
  // The email rides in the create request so Paychex sends the onboarding invite.
  assert.deepEqual(buildWorkerPayload({ firstName: 'J', lastName: 'D', email: 'j@d.co' }, 2)[0].communications,
    [{ type: 'EMAIL', usageType: 'PERSONAL', uri: 'j@d.co' }])
})

test('finds workers with the same name, including preferred first name', () => {
  const workers = [
    { workerId: '1', name: { givenName: 'Jane', familyName: 'Doe' }, currentStatus: { statusType: 'ACTIVE' } },
    { workerId: '2', name: { givenName: 'Janet', preferredName: 'jane', familyName: 'DOE' } },
    { workerId: '3', name: { givenName: 'Jane', familyName: 'Smith' } },
  ]
  assert.deepEqual(findNameMatches(workers, 'jane', 'doe').map(m => m.workerId), ['1', '2'])
  assert.equal(findNameMatches(workers, 'Jane', 'Doe')[0].status, 'ACTIVE')
})

test('reads the new worker id from either response shape', () => {
  assert.equal(workerIdFrom({ content: [{ workerId: 'W9' }] }), 'W9')
  assert.equal(workerIdFrom([{ workerId: 'W8' }]), 'W8')
  assert.equal(workerIdFrom({}), null)
})
