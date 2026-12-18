const { test } = require('node:test')
const assert = require('node:assert/strict')
const JSZip = require('jszip')
const { filesForPaychex } = require('./paychexFiles')

async function zipOf(entries) {
  const z = new JSZip()
  for (const [name, body] of Object.entries(entries)) z.file(name, body)
  return z.generateAsync({ type: 'nodebuffer' })
}

test('a plain PDF passes through as one file', async () => {
  const r = await filesForPaychex('W4.pdf', Buffer.from('%PDF'))
  assert.equal(r.files.length, 1)
  assert.equal(r.files[0].contentType, 'application/pdf')
})

test('a file Paychex cannot take is refused', async () => {
  await assert.rejects(filesForPaychex('setup.exe', Buffer.from('x')), /only takes/)
})

test('a zip is unpacked; junk and unsupported files are left out', async () => {
  const buf = await zipOf({
    'paperwork/W4.pdf': '%PDF',
    'paperwork/I9 front.jpg': 'jpg',
    '__MACOSX/paperwork/._W4.pdf': 'x',
    'paperwork/.DS_Store': 'x',
    'paperwork/notes.exe': 'x',
  })
  const r = await filesForPaychex('Paperwork.zip', buf)
  assert.deepEqual(r.files.map(f => f.name).sort(), ['I9 front.jpg', 'W4.pdf'])
  assert.deepEqual(r.skipped, ['notes.exe'])
  assert.equal(r.files.find(f => f.name === 'W4.pdf').buffer.toString(), '%PDF')
})

test('a zip with nothing usable, or a broken zip, is refused', async () => {
  await assert.rejects(filesForPaychex('x.zip', await zipOf({ 'a.exe': 'x' })), /no PDF/)
  await assert.rejects(filesForPaychex('x.zip', Buffer.from('not a zip')), /could not be opened/)
})
