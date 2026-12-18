const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

// Stand-ins for Supabase and Paychex, wired in through the require cache.
const updates = []
const rows = [
  { id: 'a1', storage_path: 'p/a1', file_name: 'W4.pdf', paychex_document_id: null },
  { id: 'a2', storage_path: 'p/a2', file_name: 'I9.jpg', paychex_document_id: null },
]
function query() {
  const q = {
    _update: null,
    select() { return q }, eq() { return q }, is() { return q }, in() { return q },
    update(v) { q._update = v; updates.push(v); return q },
    then(res) { return Promise.resolve(q._update ? { error: null } : { data: rows, error: null }).then(res) },
  }
  return q
}
const supabaseAdmin = {
  from: () => query(),
  storage: { from: () => ({ download: async () => ({ data: new Blob([Buffer.from('%PDF')]), error: null }) }) },
}
let uploadError = null
const uploads = []
const paychex = {
  hiringDocumentCategory: async () => '15',
  getWorker: async () => null,
  isNotYetActiveError: err => /API-19|IN_PROGRESS/.test(String(err?.message || err)),
  uploadWorkerDocument: async (workerId, buf, name) => {
    if (uploadError) throw uploadError
    uploads.push(name)
    return { docId: 'D-' + name }
  },
}
const stub = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, rel))
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stub('./supabase', { supabaseAdmin })
stub('./paychex', paychex)

const { sendAttachmentsToPaychex, filesComment } = require('./ticketPaychexFiles')

test('a worker still onboarding: files are queued, not failed', async () => {
  uploads.length = 0; updates.length = 0
  uploadError = new Error('Paychex upload error 400: {"errors":[{"code":"API-19","description":"Worker\'s status is IN_PROGRESS."}]}')
  const r = await sendAttachmentsToPaychex({ id: 't1' }, 'W1', 'C1', ['a1', 'a2'])
  assert.deepEqual(r.map(x => [x.id, x.ok, !!x.queued]), [['a1', false, true], ['a2', false, true]])
  assert.equal(uploads.length, 0)
  assert.ok(updates.every(u => u.paychex_queued_at))
  assert.match(filesComment(r), /once they finish Paychex onboarding: W4\.pdf, I9\.jpg/)
})

test('an active worker: files are uploaded and the queue cleared', async () => {
  uploads.length = 0; updates.length = 0
  uploadError = null
  const r = await sendAttachmentsToPaychex({ id: 't1' }, 'W1', 'C1', ['a1', 'a2'])
  assert.deepEqual(uploads, ['W4.pdf', 'I9.jpg'])
  assert.ok(r.every(x => x.ok))
  assert.ok(updates.every(u => u.paychex_queued_at === null && u.paychex_document_id))
  assert.equal(filesComment(r), 'Saved to their Paychex file: W4.pdf, I9.jpg.')
})

test('any other Paychex error is a real failure', async () => {
  uploadError = new Error('Paychex upload error 500: boom')
  const r = await sendAttachmentsToPaychex({ id: 't1' }, 'W1', 'C1', ['a1'])
  assert.equal(r[0].ok, false)
  assert.equal(!!r[0].queued, false)
  assert.match(filesComment(r), /Not saved to Paychex: W4\.pdf/)
})
