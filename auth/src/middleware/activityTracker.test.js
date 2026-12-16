const { test } = require('node:test')
const assert = require('node:assert')
const { EventEmitter } = require('node:events')

const Module = require('node:module')
const origLoad = Module._load
Module._load = function (request, ...rest) {
  if (request === '../services/auditLog') return { record: async () => {} }
  return origLoad.call(this, request, ...rest)
}
const activityTracker = require('./activityTracker')
Module._load = origLoad

function run(mw, { method = 'GET', url = '/', staff = { id: 's1' }, status = 200, body = null } = {}) {
  const req = { method, originalUrl: url, url, body, query: {}, headers: {}, ip: '1.2.3.4' }
  const res = new EventEmitter()
  res.statusCode = status
  mw(req, res, () => {})
  // The router's authenticate runs after the tracker and sets req.staff.
  req.staff = staff
  res.emit('finish')
}

test('records writes and tracked reads, skips untracked and anonymous requests', async () => {
  const rows = []
  const mw = activityTracker({ enabled: true, record: async (id, type, o) => { rows.push({ id, type, ...o }) } })
  run(mw, { method: 'POST', url: '/ticketing/tickets', body: { title: 'x', password: 'p' } })
  run(mw, { method: 'GET', url: '/ticketing/tickets' })
  run(mw, { method: 'GET', url: '/reports/payroll' })
  run(mw, { method: 'GET', url: '/reports/payroll' })
  run(mw, { method: 'POST', url: '/memos', staff: null })
  assert.deepStrictEqual(rows.map(r => [r.type, r.target]), [
    ['api.create', '/ticketing/tickets'],
    ['api.view', '/reports/payroll'],
  ])
  assert.ok(!JSON.stringify(rows).includes('"p"'))
})

test('collapses repeat autosaves of the same record, keeps other records and failures', () => {
  const rows = []
  const mw = activityTracker({ enabled: true, record: async (id, type, o) => { rows.push({ type, target: o.target }) } })
  run(mw, { method: 'PUT', url: '/workflow-maps/11' })
  run(mw, { method: 'PUT', url: '/workflow-maps/11' })
  run(mw, { method: 'PUT', url: '/workflow-maps/12' })
  run(mw, { method: 'PUT', url: '/workflow-maps/11', status: 500 })
  run(mw, { method: 'POST', url: '/memos' })
  run(mw, { method: 'POST', url: '/memos' })
  assert.deepStrictEqual(rows.map(r => r.type + ' ' + r.target), [
    'api.update /workflow-maps/11',
    'api.update /workflow-maps/12',
    'api.update.failed /workflow-maps/11',
    'api.create /memos',
    'api.create /memos',
  ])
})

test('impersonated reads are recorded against the admin', () => {
  const rows = []
  const mw = activityTracker({ enabled: true, record: async (id, type, o) => { rows.push({ id, meta: o.metadata }) } })
  const req = { method: 'GET', originalUrl: '/reports/payroll', headers: {}, query: {} }
  const res = new EventEmitter(); res.statusCode = 200
  mw(req, res, () => {})
  req.staff = { id: 'target' }; req.realStaff = { id: 'admin' }; req.impersonating = true
  res.emit('finish')
  assert.strictEqual(rows[0].id, 'admin')
  assert.strictEqual(rows[0].meta.viewing_as_staff_id, 'target')
})

test('disabled tracker records nothing', () => {
  const rows = []
  const mw = activityTracker({ enabled: false, record: async () => { rows.push(1) } })
  run(mw, { method: 'POST', url: '/memos' })
  assert.strictEqual(rows.length, 0)
})

function runVault(mw, { service, returned, ua = 'Mozilla Electron/33', purpose }) {
  const url = '/vault/credentials' + (service ? '?service=' + service : '')
  const req = { method: 'GET', originalUrl: url, query: service ? { service } : {}, headers: { 'user-agent': ua, ...(purpose ? { 'x-wcs-purpose': purpose } : {}) } }
  const res = new EventEmitter(); res.statusCode = 200; res.locals = { activity: { returned, services: [] } }
  mw(req, res, () => {})
  req.staff = { id: 's1' }
  res.emit('finish')
}

test('empty kiosk auto-fill lookups log once per service, real hand-outs still log', () => {
  const rows = []
  const mw = activityTracker({ enabled: true, record: async (id, type, o) => { rows.push(o.metadata.label + ' ' + o.metadata.returned) } })
  runVault(mw, { returned: 3 })                       // sign-in: all logins
  runVault(mw, { service: 'mail', returned: 0 })      // first empty mail lookup
  runVault(mw, { service: 'mail', returned: 0 })      // page reload: skipped
  runVault(mw, { service: 'mail', returned: 0, purpose: 'autofill' })
  runVault(mw, { service: 'ghl', returned: 0 })       // other service: logged
  assert.deepStrictEqual(rows, [
    'Kiosk auto-fill lookup · all logins 3',
    'Kiosk auto-fill lookup · mail 0',
    'Kiosk auto-fill lookup · ghl 0',
  ])
})

test('requests from the WCS Staff app are tagged as the app', () => {
  const rows = []
  const mw = activityTracker({ enabled: true, record: async (id, type, o) => { rows.push(o.metadata.client) } })
  const req = { method: 'POST', originalUrl: '/memos', query: {}, headers: { 'user-agent': 'Mozilla (iPhone)', 'x-wcs-client': 'app' } }
  const res = new EventEmitter(); res.statusCode = 200
  mw(req, res, () => {})
  req.staff = { id: 's1' }
  res.emit('finish')
  assert.deepStrictEqual(rows, ['app'])
})
