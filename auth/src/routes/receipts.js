// Receipt Logbook API — a digital receipt folder.
//
// Two personas:
//   - Anyone with the 'receipts' tile: snap/upload their own receipts, see and
//     fix their own until accounting reviews them.
//   - 'receipts-accounting' (bookkeepers + admin): see every receipt from every
//     person and club, review, mark reimbursed, void/restore, export CSV.
//
// Files live in the PRIVATE 'receipt-files' bucket and are only handed out as
// short-lived signed URLs. Originals are never overwritten; submitted receipts
// are voided, never deleted; every change lands in receipt_events.
// Pure rules live in services/receipts/model.js (unit-tested).

const { Router } = require('express')
const crypto = require('crypto')
const multer = require('multer')
const { supabaseAdmin } = require('../services/supabase')
const authenticate = require('../middleware/auth')
const { getVisibleTools } = require('../services/visibleTools')
const { CLUBS } = require('../config/clubs')
const M = require('../services/receipts/model')
const { extractReceipt } = require('../services/receipts/extract')

const router = Router()
router.use(authenticate)

const BUCKET = 'receipt-files'
const MAX_BYTES = 20 * 1024 * 1024
const MAX_FILES = 6
const SIGN_TTL = 60 * 60 // 1 hour
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ALLOWED_MIME = /^image\/(?!svg)|^application\/pdf$/

const SLUGS = CLUBS.map(c => c.slug)
const SLUG_NAME = Object.fromEntries(CLUBS.map(c => [c.slug, c.name]))
const locationName = (slug) => (slug ? SLUG_NAME[slug] || slug : 'Corporate')

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: MAX_FILES } })
function uploadFiles(req, res, next) {
  upload.array('files', MAX_FILES)(req, res, (err) => {
    if (err) {
      const tooBig = err.code === 'LIMIT_FILE_SIZE'
      const tooMany = err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE'
      return res.status(tooBig ? 413 : 400).json({
        error: tooBig ? 'A file is over the 20 MB limit' : tooMany ? `Up to ${MAX_FILES} photos per receipt` : 'Upload failed',
      })
    }
    next()
  })
}

// Gate: the 'receipts' tile, or the accounting permission on its own (a
// bookkeeper may be granted accounting without the snap tile).
router.use(async (req, res, next) => {
  try {
    const tools = await getVisibleTools(req.staff)
    if (!tools.includes('receipts') && !tools.includes('receipts-accounting')) {
      return res.status(403).json({ error: 'Tile access required: receipts' })
    }
    req.receiptTools = tools
    req.isAccounting = M.isAccounting(tools)
    next()
  } catch (err) {
    console.error('[Receipts] tile check failed:', err.message)
    res.status(500).json({ error: 'tile check failed' })
  }
})

let bucketReady = false
async function ensureBucket() {
  if (bucketReady) return
  const { error } = await supabaseAdmin.storage.createBucket(BUCKET, { public: false, fileSizeLimit: '20MB' })
  if (error && !/exist/i.test(error.message || '')) throw error
  bucketReady = true
}

const actorName = (staff) =>
  staff?.display_name || [staff?.first_name, staff?.last_name].filter(Boolean).join(' ') || staff?.email || 'Unknown'

async function logEvent(receiptId, req, action, changes = null) {
  const actor = req.realStaff || req.staff
  const { error } = await supabaseAdmin.from('receipt_events').insert({
    receipt_id: receiptId, actor_id: actor?.id || null, actor_name: actorName(actor), action, changes,
  })
  if (error) console.error('[Receipts] event log failed:', error.message)
}

async function loadReceipt(id) {
  if (!UUID_RE.test(String(id))) return null
  const { data } = await supabaseAdmin
    .from('receipts').select('*, receipt_files(*)').eq('id', id).maybeSingle()
  return data || null
}

async function signPaths(paths) {
  if (!paths.length) return {}
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUrls(paths, SIGN_TTL)
  if (error) { console.error('[Receipts] sign failed:', error.message); return {} }
  const map = {}
  for (const row of data || []) if (row.signedUrl) map[row.path] = row.signedUrl
  return map
}

function sortedFiles(r) {
  return (r.receipt_files || []).slice().sort((a, b) => (a.page_no || 0) - (b.page_no || 0))
}

function shape(r, extra = {}) {
  const files = sortedFiles(r)
  const { receipt_files: _f, extracted: _e, ...rest } = r
  return {
    ...rest,
    purchase_time: r.purchase_time ? String(r.purchase_time).slice(0, 5) : null,
    location_name: locationName(r.location_slug),
    file_count: files.length,
    needs_reimbursement: r.payment_method === 'personal' && !r.reimbursed_at && r.status !== 'void' && r.status !== 'draft',
    ...extra,
  }
}

async function primarySlug(staff) {
  const id = staff?.primary_location_id || staff?.location_ids?.[0]
  if (!id) return null
  const { data } = await supabaseAdmin.from('locations').select('name').eq('id', id).maybeSingle()
  const slug = String(data?.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  return SLUGS.includes(slug) ? slug : null
}

function extFor(mime, name) {
  if (mime === 'application/pdf') return 'pdf'
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/heic' || mime === 'image/heif') return 'heic'
  const m = String(name || '').match(/\.([a-z0-9]{2,5})$/i)
  return m && mime?.startsWith('image/') ? m[1].toLowerCase() : 'jpg'
}

// Hash every file, refuse exact duplicates, then store them and record rows.
// Returns { error, status, duplicate_of } on refusal.
async function storeFiles(req, receipt, files, startPage) {
  for (const f of files) {
    if (!ALLOWED_MIME.test(f.mimetype || '')) return { status: 400, error: 'Only photos or PDFs can be uploaded' }
  }
  const hashed = files.map(f => ({ f, sha: crypto.createHash('sha256').update(f.buffer).digest('hex') }))
  const shas = hashed.map(h => h.sha)
  if (new Set(shas).size !== shas.length) return { status: 400, error: 'The same photo was attached twice' }
  const { data: dupes } = await supabaseAdmin.from('receipt_files').select('receipt_id, sha256').in('sha256', shas)
  if (dupes && dupes.length) {
    return { status: 409, error: 'This exact receipt photo has already been logged', duplicate_of: dupes[0].receipt_id }
  }

  await ensureBucket()
  const created = receipt.created_at ? new Date(receipt.created_at) : new Date()
  const prefix = `${created.getUTCFullYear()}/${String(created.getUTCMonth() + 1).padStart(2, '0')}/${receipt.id}`
  let page = startPage
  const stored = []
  for (const { f, sha } of hashed) {
    page++
    const path = `${prefix}/${page}-${sha.slice(0, 12)}.${extFor(f.mimetype, f.originalname)}`
    const { error: upErr } = await supabaseAdmin.storage.from(BUCKET)
      .upload(path, f.buffer, { contentType: f.mimetype, upsert: false })
    if (upErr) {
      if (stored.length) await supabaseAdmin.storage.from(BUCKET).remove(stored.map(s => s.storage_path))
      throw upErr
    }
    stored.push({
      receipt_id: receipt.id, storage_path: path,
      file_name: String(f.originalname || 'receipt').replace(/[\r\n"/\\]/g, '').slice(0, 200),
      content_type: f.mimetype, size_bytes: f.size, sha256: sha, page_no: page, uploaded_by: req.staff.id,
    })
  }
  const { error } = await supabaseAdmin.from('receipt_files').insert(stored)
  if (error) {
    await supabaseAdmin.storage.from(BUCKET).remove(stored.map(s => s.storage_path))
    if (/duplicate|unique/i.test(error.message || '')) return { status: 409, error: 'This exact receipt photo has already been logged' }
    throw error
  }
  return { stored }
}

// --- Listing ------------------------------------------------------------------

// Shared by the list and the CSV export. Filters:
//   scope=mine|all (all = accounting only), status=active|draft|submitted|
//   reviewed|void|reimburse|all, location_slug=slug[,slug]|corporate,
//   person=<staff id>, from/to=YYYY-MM-DD (purchase date), category, q.
async function queryReceipts(req) {
  const q = req.query
  const scopeAll = req.isAccounting && q.scope === 'all'
  const makeQuery = () => {
    let query = supabaseAdmin.from('receipts')
      .select('*, receipt_files(id, storage_path, page_no, content_type)')
      .order('purchase_date', { ascending: false, nullsFirst: true })
      .order('created_at', { ascending: false })
    if (!scopeAll) query = query.eq('submitted_by', req.staff.id)
    else if (q.person && UUID_RE.test(q.person)) query = query.eq('submitted_by', q.person)

    const status = q.status || 'active'
    if (status === 'active') query = query.neq('status', 'void')
    else if (status === 'reimburse') query = query.eq('payment_method', 'personal').is('reimbursed_at', null).in('status', ['submitted', 'reviewed'])
    else if (M.STATUSES.includes(status)) query = query.eq('status', status)

    if (q.location_slug && q.location_slug !== 'all') {
      const wanted = String(q.location_slug).toLowerCase().split(',').map(s => s.trim()).filter(Boolean)
      const slugs = wanted.filter(s => SLUGS.includes(s))
      const corp = wanted.includes('corporate')
      if (corp && slugs.length) query = query.or(`location_slug.is.null,location_slug.in.(${slugs.join(',')})`)
      else if (corp) query = query.is('location_slug', null)
      else query = query.in('location_slug', slugs.length ? slugs : ['__none__'])
    }
    if (q.from && M.toDate(q.from)) query = query.gte('purchase_date', M.toDate(q.from))
    if (q.to && M.toDate(q.to)) query = query.lte('purchase_date', M.toDate(q.to))
    if (q.category && M.CATEGORIES.includes(q.category)) query = query.eq('category', q.category)
    if (q.q) {
      const term = String(q.q).replace(/[%,()*\\]/g, ' ').trim().slice(0, 80)
      if (term) query = query.or(`vendor.ilike.%${term}%,business_purpose.ilike.%${term}%,notes.ilike.%${term}%,submitted_by_name.ilike.%${term}%`)
    }
    return query
  }
  // PostgREST caps a response near 1000 rows, so page through.
  const rows = []
  for (let from = 0; from < 10000; from += 1000) {
    const { data, error } = await makeQuery().range(from, from + 999)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return M.sortReceipts(rows, q.sort)
}

function summarize(rows) {
  const money = (n) => Math.round(n * 100) / 100
  const sum = { count: rows.length, total: 0, needs_reimbursement: 0, reimburse_total: 0, drafts: 0, by_location: {}, by_person: {}, by_category: {} }
  for (const r of rows) {
    if (r.status === 'draft') { sum.drafts++; continue }
    if (r.status === 'void') continue
    const t = Number(r.total) || 0
    sum.total += t
    const loc = locationName(r.location_slug)
    sum.by_location[loc] = money((sum.by_location[loc] || 0) + t)
    const who = r.submitted_by_name || 'Unknown'
    sum.by_person[who] = money((sum.by_person[who] || 0) + t)
    const cat = r.category || 'Uncategorized'
    sum.by_category[cat] = money((sum.by_category[cat] || 0) + t)
    if (r.payment_method === 'personal' && !r.reimbursed_at) { sum.needs_reimbursement++; sum.reimburse_total += t }
  }
  sum.total = money(sum.total)
  sum.reimburse_total = money(sum.reimburse_total)
  return sum
}

// GET /receipts/meta — dropdown options + who-am-I flags for the UI.
router.get('/meta', async (req, res) => {
  try {
    let people = []
    if (req.isAccounting) {
      const { data } = await supabaseAdmin.from('receipts').select('submitted_by, submitted_by_name').limit(5000)
      const seen = new Map()
      for (const r of data || []) if (r.submitted_by && !seen.has(r.submitted_by)) seen.set(r.submitted_by, r.submitted_by_name || 'Unknown')
      people = [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
    }
    res.json({
      categories: M.CATEGORIES,
      payment_methods: Object.entries(M.PAYMENT_METHODS).map(([key, label]) => ({ key, label })),
      locations: CLUBS.map(c => ({ slug: c.slug, name: c.name })),
      is_accounting: req.isAccounting,
      can_snap: req.receiptTools.includes('receipts'),
      default_location: await primarySlug(req.staff),
      people,
      me: req.staff.id,
    })
  } catch (err) {
    console.error('[Receipts] meta failed:', err.message)
    res.status(500).json({ error: 'Failed to load receipt settings' })
  }
})

// GET /receipts — filtered + sorted list, one page at a time, with a summary
// over the whole filtered set and a signed thumbnail for each row on the page.
router.get('/', async (req, res) => {
  try {
    const rows = await queryReceipts(req)
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200)
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0)
    const page = rows.slice(offset, offset + limit)
    const thumbs = page.map(r => sortedFiles(r)[0]).filter(f => f && f.content_type !== 'application/pdf')
    const signed = await signPaths(thumbs.map(f => f.storage_path))
    res.json({
      receipts: page.map(r => {
        const first = sortedFiles(r)[0]
        return shape(r, {
          thumb_url: first ? signed[first.storage_path] || null : null,
          first_page_pdf: first?.content_type === 'application/pdf',
        })
      }),
      summary: summarize(rows),
      total_rows: rows.length,
      offset, limit,
    })
  } catch (err) {
    console.error('[Receipts] list failed:', err.message)
    res.status(err.status || 500).json({ error: 'Failed to load receipts' })
  }
})

// GET /receipts/export.csv — same filters as the list, every matching row.
router.get('/export.csv', async (req, res) => {
  try {
    const rows = (await queryReceipts(req)).map(r => shape(r))
    const stamp = new Date().toISOString().slice(0, 10)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="receipts-${stamp}.csv"`)
    res.send('﻿' + M.toCsv(rows))
  } catch (err) {
    console.error('[Receipts] export failed:', err.message)
    res.status(500).json({ error: 'Failed to export receipts' })
  }
})

// --- Create / files -------------------------------------------------------------

// POST /receipts — multipart `files` (1..6 photos/PDF pages). Creates a DRAFT
// owned by the caller. The client then calls /:id/extract to read it.
router.post('/', uploadFiles, async (req, res) => {
  try {
    if (!req.receiptTools.includes('receipts')) return res.status(403).json({ error: 'You can view receipts but not log new ones' })
    const files = req.files || []
    if (!files.length) return res.status(400).json({ error: 'Take a photo or choose a file first' })

    let loc = req.body.location_slug
    if (loc === undefined || loc === '') loc = await primarySlug(req.staff)
    if (loc === 'corporate') loc = null
    if (loc && !SLUGS.includes(String(loc).toLowerCase())) return res.status(400).json({ error: 'Unknown location' })

    const { data: receipt, error } = await supabaseAdmin.from('receipts').insert({
      status: 'draft',
      location_slug: loc ? String(loc).toLowerCase() : null,
      submitted_by: req.staff.id,
      submitted_by_name: actorName(req.staff),
      extract_status: 'pending',
    }).select().single()
    if (error) throw error

    let result
    try {
      result = await storeFiles(req, receipt, files, 0)
    } catch (e) {
      await supabaseAdmin.from('receipts').delete().eq('id', receipt.id)
      throw e
    }
    if (result.error) {
      await supabaseAdmin.from('receipts').delete().eq('id', receipt.id)
      return res.status(result.status).json({ error: result.error, duplicate_of: result.duplicate_of || null })
    }
    await logEvent(receipt.id, req, 'created', { pages: result.stored.length })
    res.status(201).json({ receipt: shape({ ...receipt, receipt_files: result.stored }) })
  } catch (err) {
    console.error('[Receipts] create failed:', err.message)
    res.status(500).json({ error: 'Failed to save the receipt photo' })
  }
})

// POST /receipts/:id/files — add page(s) to a receipt (e.g. a long receipt).
router.post('/:id/files', uploadFiles, async (req, res) => {
  try {
    const r = await loadReceipt(req.params.id)
    if (!r || !M.canView(req.staff.id, req.receiptTools, r)) return res.status(404).json({ error: 'Receipt not found' })
    if (!M.canEdit(req.staff.id, req.receiptTools, r)) return res.status(403).json({ error: 'This receipt is locked' })
    const files = req.files || []
    if (!files.length) return res.status(400).json({ error: 'No file uploaded' })
    const existing = sortedFiles(r)
    if (existing.length + files.length > MAX_FILES) return res.status(400).json({ error: `Up to ${MAX_FILES} photos per receipt` })
    const startPage = existing.reduce((m, f) => Math.max(m, f.page_no || 0), 0)
    const result = await storeFiles(req, r, files, startPage)
    if (result.error) return res.status(result.status).json({ error: result.error, duplicate_of: result.duplicate_of || null })
    await logEvent(r.id, req, 'file_added', { pages: result.stored.map(s => s.page_no) })
    res.status(201).json({ ok: true })
  } catch (err) {
    console.error('[Receipts] add file failed:', err.message)
    res.status(500).json({ error: 'Failed to add the photo' })
  }
})

// DELETE /receipts/:id/files/:fileId — only while the receipt is a draft;
// once submitted, the images are the record and stay.
router.delete('/:id/files/:fileId', async (req, res) => {
  try {
    const r = await loadReceipt(req.params.id)
    if (!r || !M.canView(req.staff.id, req.receiptTools, r)) return res.status(404).json({ error: 'Receipt not found' })
    if (r.status !== 'draft' || !M.canEdit(req.staff.id, req.receiptTools, r)) {
      return res.status(403).json({ error: 'Photos can only be removed before the receipt is submitted' })
    }
    const file = sortedFiles(r).find(f => f.id === req.params.fileId)
    if (!file) return res.status(404).json({ error: 'Photo not found' })
    await supabaseAdmin.from('receipt_files').delete().eq('id', file.id)
    await supabaseAdmin.storage.from(BUCKET).remove([file.storage_path])
    await logEvent(r.id, req, 'file_removed', { page: file.page_no })
    res.json({ ok: true })
  } catch (err) {
    console.error('[Receipts] remove file failed:', err.message)
    res.status(500).json({ error: 'Failed to remove the photo' })
  }
})

// POST /receipts/:id/extract — read the photo(s) with Claude and fill any
// blank fields. Never overwrites what a person typed.
router.post('/:id/extract', async (req, res) => {
  const r = await loadReceipt(req.params.id).catch(() => null)
  if (!r || !M.canView(req.staff.id, req.receiptTools, r)) return res.status(404).json({ error: 'Receipt not found' })
  if (!M.canEdit(req.staff.id, req.receiptTools, r)) return res.status(403).json({ error: 'This receipt is locked' })
  if (process.env.RECEIPTS_OCR_DISABLED === '1') return res.status(503).json({ error: 'Automatic reading is turned off — fill in the details by hand' })
  try {
    const files = sortedFiles(r)
    if (!files.length) return res.status(400).json({ error: 'No photo to read' })
    const pages = []
    for (const f of files) {
      const { data: blob, error } = await supabaseAdmin.storage.from(BUCKET).download(f.storage_path)
      if (error || !blob) continue
      pages.push({ buffer: Buffer.from(await blob.arrayBuffer()), content_type: f.content_type })
    }
    const extracted = await extractReceipt(pages)
    const fill = M.mergeExtraction(r, extracted)
    // A receipt that says it was paid in cash pre-picks "cash" when nothing
    // was chosen yet. Card receipts are left blank on purpose: only the person
    // knows whether that card was the company's or their own.
    if (!r.payment_method && extracted.payment_type && /cash/i.test(extracted.payment_type)) fill.payment_method = 'cash'
    const { data: updated, error } = await supabaseAdmin.from('receipts').update({
      ...fill, extracted, extract_status: 'done', extract_error: null, updated_at: new Date().toISOString(),
    }).eq('id', r.id).select('*, receipt_files(*)').single()
    if (error) throw error
    await logEvent(r.id, req, 'extracted', M.diff(r, fill))
    res.json({
      receipt: shape(updated),
      extracted: { items: extracted.items, payment_type: extracted.payment_type, legible: extracted.legible, is_receipt: extracted.is_receipt },
      filled: Object.keys(fill),
    })
  } catch (err) {
    console.error('[Receipts] extract failed:', err.message)
    await supabaseAdmin.from('receipts').update({ extract_status: 'error', extract_error: String(err.message).slice(0, 500) }).eq('id', r.id)
    res.status(502).json({ error: 'Couldn\'t read the receipt automatically — please fill in the details' })
  }
})

// --- Detail / edit -----------------------------------------------------------

async function possibleDuplicates(r) {
  if (!r.purchase_date || r.total == null) return []
  const { data } = await supabaseAdmin.from('receipts')
    .select('id, vendor, purchase_date, total, submitted_by_name, status, location_slug')
    .eq('purchase_date', r.purchase_date).eq('total', r.total).neq('id', r.id).neq('status', 'void').limit(10)
  return (data || []).filter(o => M.looksLikeSameReceipt(r, o)).map(o => ({ ...o, location_name: locationName(o.location_slug) }))
}

// GET /receipts/:id — detail with signed page URLs, the history, and flags.
router.get('/:id', async (req, res) => {
  try {
    const r = await loadReceipt(req.params.id)
    if (!r || !M.canView(req.staff.id, req.receiptTools, r)) return res.status(404).json({ error: 'Receipt not found' })
    const files = sortedFiles(r)
    const signed = await signPaths(files.map(f => f.storage_path))
    const { data: events } = await supabaseAdmin.from('receipt_events')
      .select('id, actor_name, action, changes, created_at').eq('receipt_id', r.id).order('created_at', { ascending: true })
    const tools = req.receiptTools
    res.json({
      receipt: shape(r),
      files: files.map(f => ({
        id: f.id, page_no: f.page_no, file_name: f.file_name, content_type: f.content_type,
        size_bytes: f.size_bytes, sha256: f.sha256, created_at: f.created_at, url: signed[f.storage_path] || null,
      })),
      extracted_items: r.extracted?.items || [],
      events: events || [],
      duplicates: await possibleDuplicates(r),
      missing: M.missingForSubmit(r, { fileCount: files.length }),
      can: {
        edit: M.canEdit(req.staff.id, tools, r),
        delete: M.canDelete(req.staff.id, tools, r),
        void: M.canVoid(req.staff.id, tools, r),
        review: req.isAccounting && (r.status === 'submitted' || r.status === 'reviewed'),
        reimburse: req.isAccounting && r.payment_method === 'personal' && r.status !== 'void' && r.status !== 'draft',
        restore: req.isAccounting && r.status === 'void',
        remove_files: r.status === 'draft' && M.canEdit(req.staff.id, tools, r),
      },
    })
  } catch (err) {
    console.error('[Receipts] detail failed:', err.message)
    res.status(500).json({ error: 'Failed to load the receipt' })
  }
})

// PATCH /receipts/:id — edit fields. `submit: true` also moves a draft to
// submitted once every required fact is present.
router.patch('/:id', async (req, res) => {
  try {
    const r = await loadReceipt(req.params.id)
    if (!r || !M.canView(req.staff.id, req.receiptTools, r)) return res.status(404).json({ error: 'Receipt not found' })
    if (!M.canEdit(req.staff.id, req.receiptTools, r)) return res.status(403).json({ error: 'This receipt is locked' })
    const { patch, errors } = M.sanitizePatch(req.body, { validSlugs: SLUGS })
    if (Object.keys(errors).length) return res.status(400).json({ error: Object.values(errors)[0], errors })

    const next = { ...r, ...patch }
    const changes = M.diff(r, patch)
    const update = { ...patch, updated_at: new Date().toISOString() }
    let action = 'updated'
    if (req.body.submit && r.status === 'draft') {
      const missing = M.missingForSubmit(next, { fileCount: sortedFiles(r).length })
      if (missing.length) {
        return res.status(400).json({
          error: 'Still needed: ' + missing.map(m => M.FIELD_LABELS[m] || m).join(', '),
          missing,
        })
      }
      update.status = 'submitted'
      update.submitted_at = new Date().toISOString()
      action = 'submitted'
    } else if (r.status !== 'draft') {
      // An already-filed receipt can't be edited into an incomplete one.
      const missing = M.missingForSubmit(next, { fileCount: sortedFiles(r).length })
      if (missing.length) return res.status(400).json({ error: 'Can\'t clear: ' + missing.map(m => M.FIELD_LABELS[m] || m).join(', '), missing })
    }
    if (action === 'updated' && !Object.keys(changes).length) return res.json({ receipt: shape(r), duplicates: [] })

    const { data: updated, error } = await supabaseAdmin.from('receipts')
      .update(update).eq('id', r.id).select('*, receipt_files(*)').single()
    if (error) throw error
    await logEvent(r.id, req, action, Object.keys(changes).length ? changes : null)
    res.json({ receipt: shape(updated), duplicates: await possibleDuplicates(updated) })
  } catch (err) {
    console.error('[Receipts] update failed:', err.message)
    res.status(500).json({ error: 'Failed to save the receipt' })
  }
})

async function setAndLog(req, res, r, update, action, changes) {
  const { data: updated, error } = await supabaseAdmin.from('receipts')
    .update({ ...update, updated_at: new Date().toISOString() }).eq('id', r.id).select('*, receipt_files(*)').single()
  if (error) throw error
  await logEvent(r.id, req, action, changes)
  res.json({ receipt: shape(updated) })
}

// POST /receipts/:id/review { reviewed: bool } — accounting sign-off.
router.post('/:id/review', async (req, res) => {
  try {
    if (!req.isAccounting) return res.status(403).json({ error: 'Accounting access required' })
    const r = await loadReceipt(req.params.id)
    if (!r) return res.status(404).json({ error: 'Receipt not found' })
    const reviewed = req.body?.reviewed !== false
    if (reviewed && r.status !== 'submitted') return res.status(400).json({ error: 'Only submitted receipts can be marked reviewed' })
    if (!reviewed && r.status !== 'reviewed') return res.status(400).json({ error: 'This receipt is not reviewed' })
    const actor = req.realStaff || req.staff
    await setAndLog(req, res, r, reviewed
      ? { status: 'reviewed', reviewed_at: new Date().toISOString(), reviewed_by: actor.id, reviewed_by_name: actorName(actor) }
      : { status: 'submitted', reviewed_at: null, reviewed_by: null, reviewed_by_name: null },
    reviewed ? 'reviewed' : 'unreviewed')
  } catch (err) {
    console.error('[Receipts] review failed:', err.message)
    res.status(500).json({ error: 'Failed to update the receipt' })
  }
})

// POST /receipts/:id/reimburse { reimbursed: bool } — paid the person back.
router.post('/:id/reimburse', async (req, res) => {
  try {
    if (!req.isAccounting) return res.status(403).json({ error: 'Accounting access required' })
    const r = await loadReceipt(req.params.id)
    if (!r) return res.status(404).json({ error: 'Receipt not found' })
    if (r.payment_method !== 'personal' || r.status === 'void' || r.status === 'draft') {
      return res.status(400).json({ error: 'Only submitted, personally-paid receipts are reimbursed' })
    }
    const done = req.body?.reimbursed !== false
    const actor = req.realStaff || req.staff
    await setAndLog(req, res, r, done
      ? { reimbursed_at: new Date().toISOString(), reimbursed_by: actor.id }
      : { reimbursed_at: null, reimbursed_by: null },
    done ? 'reimbursed' : 'unreimbursed')
  } catch (err) {
    console.error('[Receipts] reimburse failed:', err.message)
    res.status(500).json({ error: 'Failed to update the receipt' })
  }
})

// POST /receipts/:id/void { reason } — the only way a filed receipt goes away.
router.post('/:id/void', async (req, res) => {
  try {
    const r = await loadReceipt(req.params.id)
    if (!r || !M.canView(req.staff.id, req.receiptTools, r)) return res.status(404).json({ error: 'Receipt not found' })
    if (!M.canVoid(req.staff.id, req.receiptTools, r)) return res.status(403).json({ error: 'You can\'t void this receipt' })
    const reason = String(req.body?.reason || '').trim().slice(0, 500)
    if (reason.length < 3) return res.status(400).json({ error: 'Say why it\'s being voided' })
    const actor = req.realStaff || req.staff
    await setAndLog(req, res, r,
      { status: 'void', void_reason: reason, voided_at: new Date().toISOString(), voided_by: actor.id },
      'voided', { reason, previous_status: r.status })
  } catch (err) {
    console.error('[Receipts] void failed:', err.message)
    res.status(500).json({ error: 'Failed to void the receipt' })
  }
})

// POST /receipts/:id/restore — accounting un-voids (back to submitted).
router.post('/:id/restore', async (req, res) => {
  try {
    if (!req.isAccounting) return res.status(403).json({ error: 'Accounting access required' })
    const r = await loadReceipt(req.params.id)
    if (!r) return res.status(404).json({ error: 'Receipt not found' })
    if (r.status !== 'void') return res.status(400).json({ error: 'This receipt is not voided' })
    await setAndLog(req, res, r,
      { status: 'submitted', void_reason: null, voided_at: null, voided_by: null, reviewed_at: null, reviewed_by: null, reviewed_by_name: null },
      'restored', { previous_reason: r.void_reason })
  } catch (err) {
    console.error('[Receipts] restore failed:', err.message)
    res.status(500).json({ error: 'Failed to restore the receipt' })
  }
})

// DELETE /receipts/:id — a never-submitted draft only (e.g. a wrong photo).
router.delete('/:id', async (req, res) => {
  try {
    const r = await loadReceipt(req.params.id)
    if (!r || !M.canView(req.staff.id, req.receiptTools, r)) return res.status(404).json({ error: 'Receipt not found' })
    if (!M.canDelete(req.staff.id, req.receiptTools, r)) return res.status(403).json({ error: 'Submitted receipts can\'t be deleted — void it instead' })
    const paths = sortedFiles(r).map(f => f.storage_path)
    const { error } = await supabaseAdmin.from('receipts').delete().eq('id', r.id)
    if (error) throw error
    if (paths.length) await supabaseAdmin.storage.from(BUCKET).remove(paths)
    res.json({ ok: true })
  } catch (err) {
    console.error('[Receipts] delete failed:', err.message)
    res.status(500).json({ error: 'Failed to delete the draft' })
  }
})

module.exports = router
