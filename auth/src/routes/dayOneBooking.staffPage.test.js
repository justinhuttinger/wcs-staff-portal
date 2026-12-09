// /dayone/<slug>/staff shows the "Booking Team Member" picker; the member link
// /dayone/<slug> doesn't.
const { test } = require('node:test')
const assert = require('node:assert')
const path = require('path')
const http = require('http')
const express = require('express')

const LOC = { slug: 'salem', name: 'Salem', id: 'LOC_SALEM', apiKey: 'key' }
const file = require.resolve(path.join(__dirname, '../config/ghlLocations'))
require.cache[file] = {
  id: file, filename: file, loaded: true,
  exports: { LOCATIONS: [LOC], getLocationBySlug: s => (s === 'salem' ? LOC : null) },
}

const app = express()
app.use('/dayone', require('./dayOneBooking'))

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

test('classic staff link turns the team member picker on', async () => {
  const r = await get('/dayone/salem/staff?v=classic')
  assert.equal(r.status, 200)
  assert.match(r.body, /var STAFF = '1' === '1'/)
  assert.match(r.body, /WIDGET_LOCATION|var S = \{[\s\S]*location: 'salem'/)
})

test('classic member link leaves it off', async () => {
  const r = await get('/dayone/salem?v=classic')
  assert.equal(r.status, 200)
  assert.match(r.body, /var STAFF = '' === '1'/)
})

test('unknown club on /staff is a 404, not a blank page', async () => {
  const r = await get('/dayone/nowhere/staff')
  assert.equal(r.status, 404)
})

test('?v= redesigned page keeps the staff flag on /staff and off on the member link', async () => {
  const staff = await get('/dayone/salem/staff?v=steps')
  assert.match(staff.body, /var KIND = 'dayone'/)
  assert.match(staff.body, /var STAFF = '1' === '1'/)
  const member = await get('/dayone/salem?v=express')
  assert.match(member.body, /var VARIANT = 'express'/)
  assert.match(member.body, /var STAFF = '' === '1'/)
})

test('without ?v= the staff and member links get the Steps page', async () => {
  const staff = await get('/dayone/salem/staff')
  assert.match(staff.body, /var VARIANT = 'steps'/)
  assert.match(staff.body, /var STAFF = '1' === '1'/)
  const member = await get('/dayone/salem')
  assert.match(member.body, /var VARIANT = 'steps'/)
  assert.match(member.body, /var STAFF = '' === '1'/)
})
