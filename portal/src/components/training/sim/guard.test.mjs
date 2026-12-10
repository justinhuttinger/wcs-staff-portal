import { test } from 'node:test'
import assert from 'node:assert/strict'
import { singleFlight, latestOnly } from './guard.js'

test('a second call while the first is pending is dropped', async () => {
  let calls = 0
  let release
  const run = singleFlight(() => { calls++; return new Promise(r => { release = r }) })
  const first = run()
  const second = run()
  assert.equal(calls, 1)
  assert.equal(await second, undefined)
  release('done')
  assert.equal(await first, 'done')
})

test('after the first settles (even with an error) it can run again', async () => {
  let calls = 0
  const run = singleFlight(async () => { calls++; if (calls === 1) throw new Error('boom') })
  await assert.rejects(run(), /boom/)
  await run()
  assert.equal(calls, 2)
})

test('latestOnly drops a slower earlier response', async () => {
  const latest = latestOnly()
  let slowDone
  const slow = latest(new Promise(r => { slowDone = r }))
  const fast = latest(Promise.resolve('abc'))
  assert.deepEqual(await fast, { current: true, value: 'abc' })
  slowDone('crm')
  assert.deepEqual(await slow, { current: false, value: 'crm' })
})

test('latestOnly passes errors through only for the latest call', async () => {
  const latest = latestOnly()
  await assert.rejects(latest(Promise.reject(new Error('boom'))), /boom/)
  const old = latest(Promise.reject(new Error('old')))
  latest(Promise.resolve(1))
  assert.deepEqual(await old, { current: false, value: undefined })
})
