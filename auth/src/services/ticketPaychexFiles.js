// Saving a New Hire ticket's files to the hire's Paychex file.
//
// Paychex won't take documents for a worker who is still IN_PROGRESS (they
// haven't finished Paychex onboarding), which is every hire we just created.
// Those files are queued instead of failed, and the job at the bottom of this
// file uploads them once Paychex shows the worker as active.

const cron = require('node-cron')
const { supabaseAdmin } = require('./supabase')
const { uploadWorkerDocument, hiringDocumentCategory, getWorker, isNotYetActiveError } = require('./paychex')
const { filesForPaychex } = require('./paychexFiles')

const BUCKET = 'ticket-attachments'
const GIVE_UP_AFTER_DAYS = 60

/**
 * Save these attachments (ids) to the worker's Paychex file, visible to the
 * employee (it's paperwork they filled out), under the hiring category. A zip
 * is unpacked and each document inside is sent on its own. Files already
 * sent are skipped, so a retry never makes a duplicate. If Paychex says the
 * worker hasn't finished onboarding, this file and the rest of the batch are
 * queued (result.queued) and sent later by the job.
 */
async function sendAttachmentsToPaychex(ticket, workerId, companyId, attachmentIds) {
  const ids = [...new Set((attachmentIds || []).map(String))].slice(0, 25)
  if (!ids.length) return []
  const { data: rows, error } = await supabaseAdmin
    .from('ticket_attachments')
    .select('id, storage_path, file_name, content_type, size_bytes, paychex_document_id')
    .eq('ticket_id', ticket.id)
    .in('id', ids)
  if (error) throw error

  const category = await hiringDocumentCategory(companyId)
  const results = []
  let notActive = false
  for (const a of rows || []) {
    const out = { id: a.id, file_name: a.file_name }
    if (a.paychex_document_id) { results.push({ ...out, ok: true, already: true }); continue }
    if (notActive) { results.push({ ...out, ...(await queue(a.id)) }); continue }
    try {
      const { data: blob, error: dlErr } = await supabaseAdmin.storage.from(BUCKET).download(a.storage_path)
      if (dlErr) throw dlErr
      const { files, skipped } = await filesForPaychex(a.file_name, Buffer.from(await blob.arrayBuffer()))
      const docIds = []
      for (const f of files) {
        const { docId } = await uploadWorkerDocument(workerId, f.buffer, f.name, f.contentType, { category, workerVisible: true })
        docIds.push(docId || 'uploaded')
      }
      const sent = {
        paychex_document_id: docIds.join(','),
        paychex_uploaded_at: new Date().toISOString(),
        paychex_queued_at: null,
        paychex_last_error: null,
      }
      const { error: upErr } = await supabaseAdmin.from('ticket_attachments').update(sent).eq('id', a.id)
      if (upErr) console.error('[PaychexFiles] Failed to record upload:', upErr.message)
      results.push({ ...out, ok: true, ...sent, count: files.length, skipped })
    } catch (err) {
      if (isNotYetActiveError(err)) {
        notActive = true
        results.push({ ...out, ...(await queue(a.id)) })
        continue
      }
      console.error('[PaychexFiles] upload failed:', err.message)
      await supabaseAdmin.from('ticket_attachments').update({ paychex_last_error: err.message.slice(0, 500) }).eq('id', a.id)
      results.push({ ...out, ok: false, error: err.message })
    }
  }
  return results
}

// Mark a file to be sent once the worker is active. Keeps the first queued time.
async function queue(attachmentId) {
  const now = new Date().toISOString()
  await supabaseAdmin.from('ticket_attachments')
    .update({ paychex_queued_at: now, paychex_last_error: null })
    .eq('id', attachmentId).is('paychex_queued_at', null)
  return { ok: false, queued: true, paychex_queued_at: now }
}

function filesComment(results) {
  const sent = results.filter(r => r.ok && !r.already)
    .map(r => (r.count > 1 ? `${r.file_name} (${r.count} files)` : r.file_name))
  const queued = results.filter(r => r.queued).map(r => r.file_name)
  const failed = results.filter(r => !r.ok && !r.queued).map(r => r.file_name)
  const parts = []
  if (sent.length) parts.push(`Saved to their Paychex file: ${sent.join(', ')}.`)
  if (queued.length) parts.push(`Will save to their Paychex file once they finish Paychex onboarding: ${queued.join(', ')}.`)
  if (failed.length) parts.push(`Not saved to Paychex: ${failed.join(', ')}.`)
  return parts.join(' ')
}

// ---------------------------------------------------------------------------
// The job: send queued files for workers who have finished onboarding.
// ---------------------------------------------------------------------------
async function runQueue() {
  const { data: rows, error } = await supabaseAdmin
    .from('ticket_attachments')
    .select('id, ticket_id, file_name, paychex_queued_at')
    .not('paychex_queued_at', 'is', null)
    .is('paychex_document_id', null)
    .limit(500)
  if (error) throw error
  if (!rows?.length) return []

  const byTicket = new Map()
  for (const r of rows) {
    if (!byTicket.has(r.ticket_id)) byTicket.set(r.ticket_id, [])
    byTicket.get(r.ticket_id).push(r)
  }

  const { data: tickets, error: tErr } = await supabaseAdmin
    .from('tickets')
    .select('id, paychex_worker_id, paychex_company_id, paychex_pushed_by')
    .in('id', [...byTicket.keys()])
  if (tErr) throw tErr

  const outcomes = []
  for (const t of tickets || []) {
    const files = byTicket.get(t.id) || []
    try {
      if (!t.paychex_worker_id) continue
      const worker = await getWorker(t.paychex_worker_id)
      const status = worker?.currentStatus?.statusType || null
      if (status === 'IN_PROGRESS') {
        // Still onboarding. Give up on files that have waited too long.
        const cutoff = Date.now() - GIVE_UP_AFTER_DAYS * 864e5
        const stale = files.filter(f => new Date(f.paychex_queued_at).getTime() < cutoff).map(f => f.id)
        if (stale.length) {
          await supabaseAdmin.from('ticket_attachments')
            .update({ paychex_queued_at: null, paychex_last_error: `Still onboarding in Paychex after ${GIVE_UP_AFTER_DAYS} days` })
            .in('id', stale)
        }
        outcomes.push({ ticket: t.id, waiting: files.length })
        continue
      }
      const results = await sendAttachmentsToPaychex(t, t.paychex_worker_id, t.paychex_company_id, files.map(f => f.id))
      const note = filesComment(results)
      if (note && t.paychex_pushed_by) {
        await supabaseAdmin.from('ticket_comments').insert({
          ticket_id: t.id, author_id: t.paychex_pushed_by, system: true,
          body: `They finished Paychex onboarding. ${note}`,
        })
      }
      outcomes.push({ ticket: t.id, sent: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok && !r.queued).length })
    } catch (err) {
      console.error('[PaychexFiles] queue run failed for ticket', t.id, err.message)
      outcomes.push({ ticket: t.id, error: err.message })
    }
  }
  return outcomes
}

function start() {
  if (!process.env.PAYCHEX_API_KEY || !process.env.PAYCHEX_API_SECRET) return
  // Every 2 hours, 7am-7pm Pacific.
  cron.schedule('17 7-19/2 * * *', () => {
    runQueue().then(
      out => { if (out.some(o => o.sent || o.failed || o.error)) console.log('[PaychexFiles] queue:', JSON.stringify(out)) },
      e => console.error('[PaychexFiles] queue run failed:', e.message),
    )
  }, { timezone: 'America/Los_Angeles' })
  console.log('[PaychexFiles] scheduled: queued new-hire files every 2h, 7am-7pm PT')
}

module.exports = { sendAttachmentsToPaychex, filesComment, runQueue, start }
