const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const publicCopy = require('./publicCopy')

test('GET /public/copy serves the copy page with no data in it', async () => {
  const app = express().use('/public/copy', publicCopy)
  const server = app.listen(0)
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/public/copy`)
    assert.strictEqual(res.status, 200)
    assert.match(res.headers.get('content-type'), /text\/html/)
    const body = await res.text()
    assert.match(body, /location\.hash/)
    assert.match(body, /Copied!/)
  } finally { server.close() }
})
