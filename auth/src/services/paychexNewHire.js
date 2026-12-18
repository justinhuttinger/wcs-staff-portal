'use strict'

// Pure helpers for sending a New Hire Form ticket into Paychex as a new
// (in-progress) worker. Just enough to open their Paychex account: name,
// email, the club's Paychex company and, if known, the hire date. Everything
// else (SSN, address, tax, pay) the hire fills in through Paychex onboarding.

const NAME_MAX = 60

function clean(v, max = 200) {
  return String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max)
}

function isEmail(v) {
  return /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v)
}

/** Returns { value } or { error }. club is the club name or slug. */
function validateNewHire(input = {}) {
  const firstName = clean(input.firstName, NAME_MAX)
  const lastName = clean(input.lastName, NAME_MAX)
  const email = clean(input.email, 200).toLowerCase()
  const club = clean(input.club, 60).toLowerCase()
  const hireDate = clean(input.hireDate, 10)

  if (!firstName) return { error: 'First name is required' }
  if (!lastName) return { error: 'Last name is required' }
  if (!email || !isEmail(email)) return { error: 'A valid email is required' }
  if (!club) return { error: 'Choose the club they were hired at' }
  if (hireDate && !(/^\d{4}-\d{2}-\d{2}$/.test(hireDate) && !Number.isNaN(Date.parse(hireDate)))) {
    return { error: 'Hire date must be a date' }
  }
  return { value: { firstName, lastName, email, club, hireDate: hireDate || null } }
}

/**
 * Body for POST /companies/{companyId}/workers. Paychex takes an array and
 * creates the worker IN_PROGRESS. workerCorrelationId is ours (the ticket id)
 * so a worker can be traced back to the ticket that created it.
 */
// The email goes IN the create request: Paychex only sends the hire their
// "finish your onboarding in Flex" invite when the in-progress worker is
// created with an EMAIL (or MOBILE_PHONE) communication. Adding it with a
// second call afterwards stores the email but sends no invite.
// (developer.paychex.com/resources/worker)
function buildWorkerPayload({ firstName, lastName, hireDate, email }, correlationId) {
  const worker = {
    workerCorrelationId: String(correlationId),
    workerType: 'EMPLOYEE',
    name: { givenName: firstName, familyName: lastName },
  }
  if (email) worker.communications = [buildEmailPayload(email)]
  if (hireDate) worker.hireDate = `${hireDate}T00:00:00Z`
  return [worker]
}

/** An email communication: PERSONAL, since it's the hire's own address. */
function buildEmailPayload(email) {
  return { type: 'EMAIL', usageType: 'PERSONAL', uri: email }
}

const norm = s => String(s || '').trim().toLowerCase()

/**
 * Workers already in the company with the same first and last name (or
 * preferred first name), so we can warn before creating a duplicate.
 */
function findNameMatches(workers, firstName, lastName) {
  const f = norm(firstName)
  const l = norm(lastName)
  return (workers || [])
    .filter(w => norm(w?.name?.familyName) === l
      && (norm(w?.name?.givenName) === f || norm(w?.name?.preferredName) === f))
    .map(w => ({
      workerId: w.workerId,
      name: [w.name?.givenName, w.name?.familyName].filter(Boolean).join(' '),
      employeeId: w.employeeId || null,
      status: w.currentStatus?.statusType || null,
    }))
}

/** The new worker's id from Paychex's create response. */
function workerIdFrom(response) {
  const c = response?.content
  const first = Array.isArray(c) ? c[0] : (Array.isArray(response) ? response[0] : c)
  return first?.workerId || null
}

module.exports = {
  validateNewHire, buildWorkerPayload, buildEmailPayload, findNameMatches, workerIdFrom,
}
