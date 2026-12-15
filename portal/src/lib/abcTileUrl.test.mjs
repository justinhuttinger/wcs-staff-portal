import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abcTileUrl } from './abcLocationResolve.js'

const link = 'https://prod02.abcfitness.com/SystemLoginCommand.pml?workstationId=x'

test('in a browser the ABC tile opens the ABC link itself (ABC refuses to be framed)', () => {
  assert.equal(abcTileUrl({ abcUrl: link, location: 'Salem', portalApp: false }), link)
})

test('in the Portal app the ABC tile still opens the kiosk shim', () => {
  const url = abcTileUrl({ abcUrl: link, location: 'Salem', portalApp: true })
  assert.ok(url.startsWith('/kiosk.html?'))
  assert.equal(new URLSearchParams(url.split('?')[1]).get('abc_url'), link)
})

test('a browser with no ABC link falls back to the kiosk setup screen', () => {
  assert.equal(abcTileUrl({ location: 'Salem', portalApp: false }), '/kiosk.html?location=Salem')
})
