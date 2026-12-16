const { test } = require('node:test')
const assert = require('node:assert')
const {
  normalizePath, describe, shouldTrack, summarizeBody, summarizeQuery, buildEvent, clientOf, createReadDeduper,
} = require('./activityTracking')

const ID = '1b2c3d4e-0000-4000-8000-123456789abc'

test('normalizePath: replaces ids and strips the query', () => {
  assert.deepStrictEqual(normalizePath(`/ticketing/tickets/${ID}/comments?x=1`), {
    path: '/ticketing/tickets/:id/comments', ids: [ID],
  })
  assert.deepStrictEqual(normalizePath('/inventory/items/42'), { path: '/inventory/items/:id', ids: ['42'] })
  assert.strictEqual(normalizePath('/reports/pt-roster').path, '/reports/pt-roster')
})

test('shouldTrack: every write, selected reads, never the noise', () => {
  assert.strictEqual(shouldTrack('POST', '/ticketing/tickets'), true)
  assert.strictEqual(shouldTrack('DELETE', '/inventory/items/:id'), true)
  assert.strictEqual(shouldTrack('PATCH', '/memos/:id'), true)
  assert.strictEqual(shouldTrack('GET', '/reports/payroll'), true)
  assert.strictEqual(shouldTrack('GET', '/vault/credentials'), true)
  assert.strictEqual(shouldTrack('GET', '/ticketing/tickets'), false)
  assert.strictEqual(shouldTrack('POST', '/audit-log'), false)
  assert.strictEqual(shouldTrack('POST', '/auth/login'), false)
  assert.strictEqual(shouldTrack('POST', '/auth/change-password'), true)
  assert.strictEqual(shouldTrack('POST', '/launcher/heartbeat'), false)
  assert.strictEqual(shouldTrack('POST', '/public/forms/x'), false)
  assert.strictEqual(shouldTrack('OPTIONS', '/memos'), false)
  // prefix match is per segment, not per character
  assert.strictEqual(shouldTrack('GET', '/reportsx'), false)
})

test('describe: readable labels', () => {
  assert.strictEqual(describe('POST', '/ticketing/tickets').label, 'Created Tickets › Tickets')
  assert.strictEqual(describe('DELETE', '/inventory/items/:id').label, 'Deleted Inventory › Items')
  assert.strictEqual(describe('PUT', '/admin/save/offers/:id').label, 'Updated Admin › Save › Offers')
  assert.strictEqual(describe('POST', '/ticketing/tickets/:id/assign').label, 'Assign · Tickets › Tickets')
  assert.strictEqual(describe('POST', '/ticketing/tickets/:id/comments').label, 'Created Tickets › Tickets › Comments')
  assert.strictEqual(describe('POST', '/projects/:id/status').label, 'Status · Projects')
  assert.strictEqual(describe('GET', '/reports/payroll').label, 'Viewed Reports › Payroll')
})

test('summarizeBody: never keeps secrets, keeps short descriptive values', () => {
  const out = summarizeBody({
    title: 'Broken treadmill', status: 'open', password: 'hunter2', new_password: 'x', api_key: 'k',
    notes: 'long free text', tags: ['a', 'b'], meta: { nested: true }, pin: '1234',
  })
  assert.ok(!out.fields.includes('password'))
  assert.ok(!out.fields.includes('new_password'))
  assert.ok(!out.fields.includes('api_key'))
  assert.ok(!out.fields.includes('pin'))
  assert.ok(out.fields.includes('notes'))
  assert.deepStrictEqual(out.summary, { title: 'Broken treadmill', status: 'open', tags_count: 2 })
  assert.ok(!JSON.stringify(out).includes('hunter2'))
  assert.strictEqual(summarizeBody(null), null)
  assert.strictEqual(summarizeBody(Buffer.from('x')), null)
  assert.deepStrictEqual(summarizeBody([1, 2, 3]), { fields: [], summary: { items: 3 } })
  // descriptive keys that merely contain a secret-ish substring are kept
  assert.ok(summarizeBody({ shipping: 'x', author_id: 'y' }).fields.includes('shipping'))
})

test('summarizeQuery: drops secrets and blanks', () => {
  assert.deepStrictEqual(summarizeQuery({ start: '2026-01-01', token: 'abc', club: '' }), { start: '2026-01-01' })
  assert.strictEqual(summarizeQuery({}), null)
})

test('buildEvent: write and failure shapes', () => {
  const ok = buildEvent({ method: 'POST', url: `/memos/${ID}/publish`, status: 200, durationMs: 12.4, body: { title: 'Hi' }, userAgent: 'Mozilla Electron/30' })
  assert.strictEqual(ok.event_type, 'api.create')
  assert.strictEqual(ok.metadata.kind, 'change')
  assert.strictEqual(ok.metadata.resource_id, ID)
  assert.strictEqual(ok.metadata.duration_ms, 12)
  assert.strictEqual(ok.metadata.client, 'launcher')
  assert.deepStrictEqual(ok.metadata.summary, { title: 'Hi' })

  const bad = buildEvent({ method: 'DELETE', url: '/inventory/items/9', status: 403 })
  assert.strictEqual(bad.event_type, 'api.delete.failed')
  assert.strictEqual(bad.metadata.ok, false)

  const read = buildEvent({ method: 'GET', url: '/reports/payroll?start=2026-01-01', status: 200, query: { start: '2026-01-01' }, viewingAsStaffId: 'abc' })
  assert.strictEqual(read.event_type, 'api.view')
  assert.strictEqual(read.metadata.kind, 'read')
  assert.deepStrictEqual(read.metadata.query, { start: '2026-01-01' })
  assert.strictEqual(read.metadata.impersonating, true)
  assert.strictEqual(read.target, '/reports/payroll')
})

test('clientOf', () => {
  assert.strictEqual(clientOf('Mozilla (iPad; CPU OS 17)'), 'ipad')
  assert.strictEqual(clientOf('Mozilla (iPhone)'), 'phone')
  assert.strictEqual(clientOf('Mozilla Chrome'), 'browser')
  assert.strictEqual(clientOf(''), null)
})

test('createReadDeduper: one row per person per route per window', () => {
  const dup = createReadDeduper(60_000)
  assert.strictEqual(dup('a', '/reports/x', 0), false)
  assert.strictEqual(dup('a', '/reports/x', 30_000), true)
  assert.strictEqual(dup('b', '/reports/x', 30_000), false)
  assert.strictEqual(dup('a', '/reports/x', 61_000), false)
})

test('buildEvent: kiosk auto-fill lookups are labelled, not "Viewed Vault"', () => {
  const byHeader = buildEvent({ method: 'GET', url: '/vault/credentials?service=mail', status: 200, query: { service: 'mail' }, purpose: 'autofill', extra: { returned: 0, services: [] } })
  assert.strictEqual(byHeader.metadata.kind, 'autofill')
  assert.strictEqual(byHeader.metadata.label, 'Kiosk auto-fill lookup · mail')
  assert.strictEqual(byHeader.metadata.autofill, true)
  assert.strictEqual(byHeader.metadata.returned, 0)
  // Older launchers send no header; the Electron user agent gives them away.
  const byUa = buildEvent({ method: 'GET', url: '/vault/credentials', status: 200, query: {}, userAgent: 'Mozilla Electron/33', extra: { returned: 4, services: ['abc', 'my-coke'] } })
  assert.strictEqual(byUa.metadata.label, 'Kiosk auto-fill lookup · all logins')
  assert.deepStrictEqual(byUa.metadata.services, ['abc', 'my-coke'])
  // A browser reading the vault is still a real view.
  const browser = buildEvent({ method: 'GET', url: '/vault/credentials', status: 200, query: {}, userAgent: 'Mozilla Chrome' })
  assert.strictEqual(browser.metadata.kind, 'read')
  assert.strictEqual(browser.metadata.label, 'Viewed Vault › Credentials')
  // extra never overwrites tracker fields or smuggles objects in
  const odd = buildEvent({ method: 'GET', url: '/vault/credentials', status: 200, purpose: 'autofill', extra: { kind: 'x', nested: { a: 1 } } })
  assert.strictEqual(odd.metadata.kind, 'autofill')
  assert.strictEqual(odd.metadata.nested, undefined)
})

test('the native app is recognised by its header, whatever the phone', () => {
  assert.strictEqual(clientOf('Mozilla (iPhone) AppleWebKit', 'app'), 'app')
  assert.strictEqual(clientOf('Mozilla (Linux; Android 14) Mobile', 'APP'), 'app')
  assert.strictEqual(clientOf('Mozilla (iPhone) AppleWebKit'), 'phone')
  const ev = buildEvent({ method: 'POST', url: '/memos', status: 200, userAgent: 'Mozilla (iPhone)', clientHint: 'app' })
  assert.strictEqual(ev.metadata.client, 'app')
})
