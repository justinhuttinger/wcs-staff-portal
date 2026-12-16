// /tour/<slug>/staff is the staff copy that the Book Tour pop-up opens. It is
// the same page with the staff flag on; the member link keeps it off.
const { test } = require('node:test')
const assert = require('node:assert')
const path = require('path')
const http = require('http')
const express = require('express')

const LOC = { slug: 'salem', name: 'Salem', id: 'LOC_SALEM', apiKey: 'key' }
function stub(rel, exports) {
  const file = require.resolve(path.join(__dirname, rel))
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stub('../config/ghlLocations', { LOCATIONS: [LOC], getLocationBySlug: s => (s === 'salem' ? LOC : null) })
// The page itself needs neither; these keep the module from connecting out.
stub('../services/supabase', {
  supabaseAdmin: { from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }) },
})
stub('../services/ghlClient', { sleep: async () => {}, ghlFetch: async () => ({}) })

const app = express()
app.use('/tour', require('./tourBooking'))

async function get(urlPath) {
  const server = app.listen(0)
  try {
    return await new Promise((resolve, reject) => {
      http.get({ port: server.address().port, path: urlPath }, r => {
        let b = ''; r.on('data', c => (b += c)); r.on('end', () => resolve({ status: r.statusCode, body: b }))
      }).on('error', reject)
    })
  } finally { server.close() }
}

test('staff tour link turns the staff flag on', async () => {
  const r = await get('/tour/salem/staff')
  assert.equal(r.status, 200)
  assert.match(r.body, /var KIND = 'tour'/)
  assert.match(r.body, /var STAFF = '1' === '1'/)
})

test('member tour link leaves it off', async () => {
  const r = await get('/tour/salem')
  assert.equal(r.status, 200)
  assert.match(r.body, /var STAFF = '' === '1'/)
})

test('unknown club on /tour/.../staff is a 404', async () => {
  const r = await get('/tour/nowhere/staff')
  assert.equal(r.status, 404)
})
