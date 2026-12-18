const { Router } = require('express')
const multer = require('multer')
const crypto = require('crypto')
const { supabaseAdmin } = require('../services/supabase')
const authenticate = require('../middleware/auth')
const { requireRole } = require('../middleware/role')
const {
  validateSchema,
  validateSubmission,
  renderTitle,
  titleTemplateTokens,
  makeSlug,
  canReuseTicket,
} = require('../services/ticketingSchema')
const { notifiableMentionIds } = require('../services/ticketMentions')
const { SHARE_TOKEN_BYTES, apiOrigin, buildShareUrl } = require('../lib/ticketShareLink')
const ticketNotify = require('../services/ticketNotify')
const { resolveRequestForTicket } = require('../services/saveTicketSync')
const { getWorkers, createWorker, getWorker, getWorkerCommunications, deleteWorker } = require('../services/paychex')
const { isZip } = require('../services/paychexFiles')
const { sendAttachmentsToPaychex, filesComment } = require('../services/ticketPaychexFiles')
const { combineZipToPdf, combinedName, combineNote } = require('../services/zipToPdf')
const { getPaychexBySlug } = require('../config/paychexLocations')
const memoryCache = require('../services/memoryCache')
const {
  validateNewHire, buildWorkerPayload, findNameMatches, workerIdFrom,
} = require('../services/paychexNewHire')

const router = Router()
router.use(authenticate)
// NOTE: this module is NOT blanket admin-only. Two personas share it:
//   - Makers  (any authenticated staff): create tickets + view status.
//   - Handlers (assigned per ticket type, + all admins): edit / mark done.
// Type management (the builder) is admin-only, gated per-route below.

const BUCKET = 'ticket-attachments'
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } })

let bucketReady = false
async function ensureBucket() {
  if (bucketReady) return
  const { error } = await supabaseAdmin.storage.createBucket(BUCKET, { public: false, fileSizeLimit: '25MB' })
  if (error && !/exist/i.test(error.message || '')) throw error
  bucketReady = true
}

function uploadSingle(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err) {
      const tooBig = err.code === 'LIMIT_FILE_SIZE'
      return res.status(tooBig ? 413 : 400).json({ error: tooBig ? 'File exceeds the 25 MB limit' : 'Upload failed' })
    }
    next()
  })
}

const isAdmin = (staff) => staff?.role === 'admin'

// A handler for a type is an admin or a staff id listed in the type's handler_ids.
function canHandleType(staff, type) {
  if (isAdmin(staff)) return true
  const ids = Array.isArray(type?.handler_ids) ? type.handler_ids : []
  return ids.includes(staff.id)
}

async function nameMap(ids) {
  const uniq = [...new Set(ids.filter(Boolean))]
  if (!uniq.length) return {}
  const { data } = await supabaseAdmin.from('staff').select('id, display_name, first_name, last_name').in('id', uniq)
  const map = {}
  for (const s of data || []) {
    map[s.id] = s.display_name || [s.first_name, s.last_name].filter(Boolean).join(' ') || 'Unknown'
  }
  return map
}

async function signAttachment(path) {
  const { data } = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(path, 60 * 60)
  return data?.signedUrl || null
}

// --- Public share links -------------------------------------------------
// A signed URL dies in an hour and can only be minted by a logged-in staff
// member, so it is useless for handing a file to a vendor, a landlord, or a
// new hire's phone. A share token gives ONE attachment a permanent,
// login-free URL served by /public/ticket-file/:token. The bucket stays
// private; only the token holder gets the bytes, and clearing the token
// revokes every copy of the link that was ever sent.

// The full URL of the public API this request arrived on, so the link works
// whether we're on Render, a preview, or localhost. PUBLIC_API_BASE_URL wins
// when set (custom domains), otherwise trust proxy gives us the real host.
function shareUrl(req, token) {
  const origin = apiOrigin({
    configured: process.env.PUBLIC_API_BASE_URL,
    protocol: req.protocol,
    host: req.get('host'),
  })
  return buildShareUrl(origin, token)
}

// Shape the attachment rows the portal renders. share_token itself never
// leaves the server bare — it only goes out inside the finished URL.
function publicAttachment(req, a, extra = {}) {
  const { share_token, ...rest } = a || {}
  return { ...rest, share_url: shareUrl(req, share_token), ...extra }
}

// Add someone to a ticket's watcher list (idempotent via the unique index).
// `reason` is kept only for the first insert.
async function addWatcher(ticketId, staffUserId, reason) {
  if (!ticketId || !staffUserId) return
  await supabaseAdmin.from('ticket_watchers')
    .upsert({ ticket_id: ticketId, staff_user_id: staffUserId, reason }, { onConflict: 'ticket_id,staff_user_id', ignoreDuplicates: true })
}

// Which of these staff ids are real, active staff? Guards against a mention
// token carrying a stale/foreign uuid before we notify or watch them.
async function activeStaffIds(ids) {
  const uniq = [...new Set((ids || []).filter(Boolean))]
  if (!uniq.length) return new Set()
  const { data } = await supabaseAdmin.from('staff').select('id').eq('is_active', true).in('id', uniq)
  return new Set((data || []).map(r => r.id))
}

// Load a type by id (cached-per-request would be nice; kept simple).
async function getType(id) {
  const { data } = await supabaseAdmin.from('ticket_types').select('*').eq('id', id).maybeSingle()
  return data || null
}

// Ids of the types the caller can handle (admins → all). Used to scope the
// handler queue and to tell the UI whether to show it.
async function handledTypeIds(staff) {
  const { data } = await supabaseAdmin.from('ticket_types').select('id, handler_ids')
  const rows = data || []
  if (isAdmin(staff)) return rows.map(r => r.id)
  return rows.filter(r => (r.handler_ids || []).includes(staff.id)).map(r => r.id)
}

// ---------------------------------------------------------------------------
// Ticket types (the builder) — admin only
// ---------------------------------------------------------------------------

function normHandlerIds(v) {
  if (!Array.isArray(v)) return undefined
  return [...new Set(v.filter(x => typeof x === 'string' && x))]
}

// A title template is literal text plus {{field_id}} tokens. Every token must
// name a field in this type's own schema, otherwise it would silently render
// blank for every ticket.
function checkTitleTemplate(template, schema) {
  const tpl = template == null ? '' : String(template).trim()
  if (!tpl) return { ok: true, value: null }
  if (tpl.length > 200) return { ok: false, error: 'Title format is too long (200 characters max)' }
  const known = new Set((Array.isArray(schema) ? schema : []).map(f => f.id))
  const unknown = titleTemplateTokens(tpl).filter(id => !known.has(id))
  if (unknown.length > 0) {
    return { ok: false, error: `Title format references unknown field(s): ${unknown.join(', ')}` }
  }
  return { ok: true, value: tpl }
}

// GET /ticketing/types — list types. Any staff (needed to submit); ?active=1
// restricts to active. Non-admins still see the list (names only matter).
router.get('/types', async (req, res) => {
  try {
    let q = supabaseAdmin.from('ticket_types').select('*').order('sort_order').order('created_at')
    if (req.query.active === '1') q = q.eq('active', true)
    const { data, error } = await q
    if (error) throw error
    res.json({ types: data || [] })
  } catch (err) {
    console.error('[Ticketing] list types failed:', err.message)
    res.status(500).json({ error: 'Failed to load ticket types' })
  }
})

// GET /ticketing/assignable-staff — active staff for the handler picker (admin)
router.get('/assignable-staff', requireRole('admin'), async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('staff')
      .select('id, display_name, first_name, last_name, role, is_active')
      .eq('is_active', true).order('display_name')
    if (error) throw error
    res.json({
      staff: (data || []).map(s => ({
        id: s.id,
        name: s.display_name || [s.first_name, s.last_name].filter(Boolean).join(' ') || 'Unknown',
        role: s.role,
      })),
    })
  } catch (err) {
    console.error('[Ticketing] assignable-staff failed:', err.message)
    res.status(500).json({ error: 'Failed to load staff' })
  }
})

// GET /ticketing/staff-directory — active staff for the assignee + @mention
// pickers. Unlike /assignable-staff (admin-only, for the type builder) this is
// open to any authenticated staff, because a handler needs to assign and a
// commenter needs to @mention. Returns name + email + role; email drives the
// Chat DM but is otherwise low-sensitivity within the org.
router.get('/staff-directory', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin.from('staff')
      .select('id, display_name, first_name, last_name, email, role, is_active')
      .eq('is_active', true).order('display_name')
    if (error) throw error
    const term = String(req.query.q || '').trim().toLowerCase()
    let rows = (data || []).map(s => ({
      id: s.id,
      name: s.display_name || [s.first_name, s.last_name].filter(Boolean).join(' ') || 'Unknown',
      email: s.email || null,
      role: s.role,
    }))
    if (term) rows = rows.filter(s => s.name.toLowerCase().includes(term) || (s.email || '').toLowerCase().includes(term))
    res.json({ staff: rows.slice(0, 200) })
  } catch (err) {
    console.error('[Ticketing] staff-directory failed:', err.message)
    res.status(500).json({ error: 'Failed to load staff' })
  }
})

router.post('/types', requireRole('admin'), async (req, res) => {
  try {
    const { name, description, icon, schema = [], active = true, sort_order = 0, handler_ids, title_template, notify_on_create_ids } = req.body || {}
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name is required' })
    const check = validateSchema(schema)
    if (!check.ok) return res.status(400).json({ error: check.error })
    const title = checkTitleTemplate(title_template, schema)
    if (!title.ok) return res.status(400).json({ error: title.error })

    let slug = makeSlug(name)
    const { data: existing } = await supabaseAdmin.from('ticket_types').select('slug').like('slug', `${slug}%`)
    const taken = new Set((existing || []).map(r => r.slug))
    if (taken.has(slug)) { let n = 2; while (taken.has(`${slug}-${n}`)) n++; slug = `${slug}-${n}` }

    const insert = {
      slug,
      name: String(name).trim(),
      description: description ? String(description).trim() : null,
      icon: icon || null,
      schema,
      active: !!active,
      sort_order: Number(sort_order) || 0,
      title_template: title.value,
      created_by: req.staff.id,
    }
    const h = normHandlerIds(handler_ids)
    if (h) insert.handler_ids = h
    const n = normHandlerIds(notify_on_create_ids)
    if (n) insert.notify_on_create_ids = n
    const { data, error } = await supabaseAdmin.from('ticket_types').insert(insert).select().single()
    if (error) throw error
    res.status(201).json({ type: data })
  } catch (err) {
    console.error('[Ticketing] create type failed:', err.message)
    res.status(500).json({ error: 'Failed to create ticket type' })
  }
})

router.patch('/types/:id', requireRole('admin'), async (req, res) => {
  try {
    const patch = {}
    const b = req.body || {}
    if (b.name !== undefined) {
      if (!String(b.name).trim()) return res.status(400).json({ error: 'Name cannot be empty' })
      patch.name = String(b.name).trim()
    }
    if (b.description !== undefined) patch.description = b.description ? String(b.description).trim() : null
    if (b.icon !== undefined) patch.icon = b.icon || null
    if (b.schema !== undefined) {
      const check = validateSchema(b.schema)
      if (!check.ok) return res.status(400).json({ error: check.error })
      patch.schema = b.schema
    }
    if (b.active !== undefined) patch.active = !!b.active
    if (b.sort_order !== undefined) patch.sort_order = Number(b.sort_order) || 0
    if (b.handler_ids !== undefined) { const h = normHandlerIds(b.handler_ids); if (h) patch.handler_ids = h }
    if (b.notify_on_create_ids !== undefined) { const n = normHandlerIds(b.notify_on_create_ids); if (n) patch.notify_on_create_ids = n }
    if (b.title_template !== undefined) {
      // Validate tokens against the schema this update leaves in place.
      const effectiveSchema = b.schema !== undefined ? b.schema : (await getType(req.params.id))?.schema || []
      const title = checkTitleTemplate(b.title_template, effectiveSchema)
      if (!title.ok) return res.status(400).json({ error: title.error })
      patch.title_template = title.value
    }
    if (Object.keys(patch).length === 0) return res.status(400).json({ error: 'Nothing to update' })

    const { data, error } = await supabaseAdmin.from('ticket_types').update(patch).eq('id', req.params.id).select().single()
    if (error) throw error
    if (!data) return res.status(404).json({ error: 'Ticket type not found' })
    res.json({ type: data })
  } catch (err) {
    console.error('[Ticketing] update type failed:', err.message)
    res.status(500).json({ error: 'Failed to update ticket type' })
  }
})

router.delete('/types/:id', requireRole('admin'), async (req, res) => {
  try {
    const { count } = await supabaseAdmin.from('tickets').select('id', { count: 'exact', head: true }).eq('type_id', req.params.id)
    if (count && count > 0) return res.status(409).json({ error: `In use by ${count} ticket(s). Deactivate it instead.` })
    const { error } = await supabaseAdmin.from('ticket_types').delete().eq('id', req.params.id)
    if (error) throw error
    res.json({ ok: true })
  } catch (err) {
    console.error('[Ticketing] delete type failed:', err.message)
    res.status(500).json({ error: 'Failed to delete ticket type' })
  }
})

// ---------------------------------------------------------------------------
// Reads — available to any authenticated staff (maker status views)
// ---------------------------------------------------------------------------

async function decorate(rows) {
  const typeIds = [...new Set(rows.map(t => t.type_id))]
  const [{ data: types }, names] = await Promise.all([
    typeIds.length ? supabaseAdmin.from('ticket_types').select('id, name, icon').in('id', typeIds) : Promise.resolve({ data: [] }),
    nameMap(rows.map(t => t.submitter_id).concat(rows.map(t => t.assigned_to))),
  ])
  const typeMap = Object.fromEntries((types || []).map(t => [t.id, t]))
  return rows.map(t => ({
    ...t,
    type_name: typeMap[t.type_id]?.name || 'Ticket',
    type_icon: typeMap[t.type_id]?.icon || null,
    submitter_name: names[t.submitter_id] || 'Unknown',
    assignee_name: t.assigned_to ? (names[t.assigned_to] || 'Unknown') : null,
  }))
}

// GET /ticketing/board — personal status view, grouped. Scoped to the caller's
// OWN submitted tickets (a regular person only sees what they submitted).
// Handlers work others' tickets via the handler queue (GET /?handling=1), not
// here. ?days=N sets the recently-completed window (default 7).
router.get('/board', async (req, res) => {
  try {
    const days = Math.min(Math.max(parseInt(req.query.days) || 7, 1), 60)
    const since = new Date(Date.now() - days * 86400000).toISOString()
    const { data, error } = await supabaseAdmin.from('tickets').select('*')
      .eq('submitter_id', req.staff.id)
      .order('created_at', { ascending: false }).limit(500)
    if (error) throw error
    const all = await decorate(data || [])
    res.json({
      open: all.filter(t => t.status === 'open'),
      in_progress: all.filter(t => t.status === 'in_progress'),
      recently_completed: all.filter(t => t.status === 'complete' && t.completed_at && t.completed_at >= since),
      counts: {
        open: all.filter(t => t.status === 'open').length,
        in_progress: all.filter(t => t.status === 'in_progress').length,
        complete: all.filter(t => t.status === 'complete').length,
      },
      window_days: days,
    })
  } catch (err) {
    console.error('[Ticketing] board failed:', err.message)
    res.status(500).json({ error: 'Failed to load board' })
  }
})

// GET /ticketing/can-handle — does the caller handle any type? (drives the
// handler queue tab). Returns { any, type_ids }.
router.get('/can-handle', async (req, res) => {
  try {
    const ids = await handledTypeIds(req.staff)
    res.json({ any: isAdmin(req.staff) || ids.length > 0, admin: isAdmin(req.staff), type_ids: ids })
  } catch (err) {
    console.error('[Ticketing] can-handle failed:', err.message)
    res.status(500).json({ error: 'Failed' })
  }
})

// GET /ticketing — inbox list. ?status= &type_id= &q= &handling=1
// handling=1 scopes to the types the caller handles (the handler queue).
router.get('/', async (req, res) => {
  try {
    let q = supabaseAdmin.from('tickets').select('*').order('created_at', { ascending: false }).limit(500)
    if (req.query.status) q = q.eq('status', req.query.status)
    if (req.query.type_id) q = q.eq('type_id', req.query.type_id)
    if (req.query.assigned === 'me') {
      // "Assigned to me": tickets handed to the caller, regardless of who
      // submitted them. Anyone can view their own assignments.
      q = q.eq('assigned_to', req.staff.id)
    } else if (req.query.handling === '1') {
      // Handler queue: tickets of the types the caller handles.
      const ids = await handledTypeIds(req.staff)
      if (ids.length === 0) return res.json({ tickets: [] })
      q = q.in('type_id', ids)
    } else if (!isAdmin(req.staff)) {
      // Personal view: a non-admin only sees tickets they submitted.
      q = q.eq('submitter_id', req.staff.id)
    }
    const { data, error } = await q
    if (error) throw error
    let rows = await decorate(data || [])
    const term = String(req.query.q || '').trim().toLowerCase()
    if (term) rows = rows.filter(t => (t.title || '').toLowerCase().includes(term))
    res.json({ tickets: rows })
  } catch (err) {
    console.error('[Ticketing] list tickets failed:', err.message)
    res.status(500).json({ error: 'Failed to load tickets' })
  }
})

router.get('/summary', async (req, res) => {
  try {
    let q = supabaseAdmin.from('tickets').select('status, type_id, submitter_id')
    const { data, error } = await q
    if (error) throw error
    let rows = data || []
    if (req.query.handling === '1') {
      const ids = new Set(await handledTypeIds(req.staff))
      rows = rows.filter(r => ids.has(r.type_id))
    } else if (!isAdmin(req.staff)) {
      rows = rows.filter(r => r.submitter_id === req.staff.id)
    }
    const counts = { open: 0, in_progress: 0, complete: 0, closed: 0 }
    for (const r of rows) if (counts[r.status] !== undefined) counts[r.status]++
    res.json({ counts, total: rows.length })
  } catch (err) {
    console.error('[Ticketing] summary failed:', err.message)
    res.status(500).json({ error: 'Failed to load summary' })
  }
})

// POST /ticketing — submit a ticket against an active type (any staff)
router.post('/', async (req, res) => {
  try {
    const { type_id, data = {}, priority, location_id, reuse_ticket_id } = req.body || {}
    if (!type_id) return res.status(400).json({ error: 'type_id is required' })
    const type = await getType(type_id)
    if (!type) return res.status(404).json({ error: 'Ticket type not found' })
    if (!type.active) return res.status(400).json({ error: 'This ticket type is inactive' })

    const v = validateSubmission(type.schema || [], data)
    if (!v.ok) return res.status(400).json({ error: 'Validation failed', errors: v.errors })

    const fields = {
      type_id,
      title: renderTitle(type.title_template, type.schema || [], v.cleaned, type.name),
      data: v.cleaned,
      location_id: location_id || null,
    }
    if (['low', 'normal', 'high', 'urgent'].includes(priority)) fields.priority = priority

    // Retry path. The submit form writes the ticket row first and uploads its
    // attachments second, so an upload that fails leaves a real ticket behind.
    // Resubmitting used to insert a *second* row (the 2026-08-24 "New Hire -
    // Rocio Tello" x3). Given the id of that first attempt, refresh it in place
    // instead — the user may have swapped the offending file, so the payload is
    // re-validated and rewritten. Guarded to the submitter's own untouched
    // ticket of the same type; anything else falls through to a normal insert.
    // No creation notice here: the first attempt already sent it.
    if (reuse_ticket_id) {
      const { data: prior } = await supabaseAdmin
        .from('tickets')
        .select('id, submitter_id, type_id, status')
        .eq('id', reuse_ticket_id)
        .maybeSingle()
      if (canReuseTicket(prior, { staffId: req.staff.id, typeId: type_id })) {
        const { data: reused, error: reuseErr } = await supabaseAdmin
          .from('tickets').update(fields).eq('id', prior.id).select().single()
        if (reuseErr) throw reuseErr
        return res.json({ ticket: reused, reused: true })
      }
    }

    const { data: ticket, error } = await supabaseAdmin
      .from('tickets').insert({ ...fields, submitter_id: req.staff.id }).select().single()
    if (error) throw error

    // Creation notice to whoever this type lists, DM'd from the portal's own
    // Google account (noreply@) rather than the submitter. Fire-and-forget:
    // a notification problem must never fail the submission.
    // activeStaffIds returns a SET of the ids that are still active staff, so
    // filter the configured list through it rather than treating it as an array.
    const configured = Array.isArray(type.notify_on_create_ids) ? type.notify_on_create_ids : []
    const stillActive = await activeStaffIds(configured)
    const notifyIds = configured.filter(id => stillActive.has(id))
    if (notifyIds.length) {
      const submitterName = req.staff.display_name
        || [req.staff.first_name, req.staff.last_name].filter(Boolean).join(' ')
        || null
      ticketNotify.notify({
        ticket,
        actorId: req.staff.id,
        fromSystem: true,
        submitterName,
        targets: notifyIds.map(uid => ({ mentionId: null, targetUserId: uid, kind: 'created' })),
      }).catch(() => {})
    }

    res.status(201).json({ ticket })
  } catch (err) {
    console.error('[Ticketing] create ticket failed:', err.message)
    res.status(500).json({ error: 'Failed to submit ticket' })
  }
})

// GET /ticketing/:id — full detail (any staff can view status). Includes
// can_handle so the UI shows edit controls only to handlers of this type.
router.get('/:id', async (req, res) => {
  try {
    const { data: ticket, error } = await supabaseAdmin.from('tickets').select('*').eq('id', req.params.id).maybeSingle()
    if (error) throw error
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' })

    const [type, { data: comments }, { data: attachments }, { data: watchers }] = await Promise.all([
      getType(ticket.type_id),
      supabaseAdmin.from('ticket_comments').select('*').eq('ticket_id', ticket.id).order('created_at'),
      supabaseAdmin.from('ticket_attachments').select('*').eq('ticket_id', ticket.id).order('created_at'),
      supabaseAdmin.from('ticket_watchers').select('staff_user_id, reason').eq('ticket_id', ticket.id),
    ])
    const names = await nameMap(
      [ticket.submitter_id, ticket.assigned_to]
        .concat((comments || []).map(c => c.author_id))
        .concat((attachments || []).map(a => a.uploaded_by))
        .concat((watchers || []).map(w => w.staff_user_id))
    )
    const canHandle = canHandleType(req.staff, type)
    // A regular person can only view tickets they submitted; handlers/admins can
    // view the ones they handle.
    if (!canHandle && ticket.submitter_id !== req.staff.id) {
      return res.status(403).json({ error: 'You can only view tickets you submitted or handle' })
    }
    const signed = await Promise.all((attachments || []).map(a => signAttachment(a.storage_path)))

    res.json({
      ticket: {
        ...ticket,
        type_name: type?.name || 'Ticket',
        submitter_name: names[ticket.submitter_id] || 'Unknown',
        assignee_name: ticket.assigned_to ? (names[ticket.assigned_to] || 'Unknown') : null,
      },
      type: type || null,
      can_handle: canHandle,
      is_submitter: ticket.submitter_id === req.staff.id,
      current_user_id: req.staff.id,
      comments: (comments || []).map(c => ({ ...c, author_name: c.author_id ? (names[c.author_id] || 'Unknown') : 'System' })),
      attachments: (attachments || []).map((a, i) => publicAttachment(req, a, { uploader_name: names[a.uploaded_by] || 'Unknown', url: signed[i] })),
      watchers: (watchers || []).map(w => ({ staff_user_id: w.staff_user_id, reason: w.reason, name: names[w.staff_user_id] || 'Unknown' })),
    })
  } catch (err) {
    console.error('[Ticketing] get ticket failed:', err.message)
    res.status(500).json({ error: 'Failed to load ticket' })
  }
})

// Middleware: load ticket + type and require the caller to be a handler.
async function requireHandler(req, res, next) {
  try {
    const { data: ticket } = await supabaseAdmin.from('tickets').select('*').eq('id', req.params.id).maybeSingle()
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' })
    const type = await getType(ticket.type_id)
    req._ticket = ticket
    req._type = type
    req._canHandle = canHandleType(req.staff, type)
    if (!req._canHandle) return res.status(403).json({ error: 'Only handlers of this ticket type can do that' })
    next()
  } catch (err) {
    console.error('[Ticketing] requireHandler failed:', err.message)
    res.status(500).json({ error: 'Server error' })
  }
}

// POST /ticketing/:id/paychex-worker — New Hire Form tickets (handlers only).
// Creates the hire in their club's Paychex company with just enough to open
// the account: name, email and, if known, hire date. Paychex leaves the
// worker in progress for the hire to finish in onboarding.
//
// Refuses a second push for the same ticket, and stops with 409 + the
// matches if someone with the same name is already in that company; the
// caller re-sends with force: true to create them anyway.
const NEW_HIRE_RE = /new[-\s]?hire/i

router.post('/:id/paychex-worker', requireHandler, async (req, res) => {
  const ticket = req._ticket
  const type = req._type
  if (!NEW_HIRE_RE.test(`${type?.slug || ''} ${type?.name || ''}`)) {
    return res.status(400).json({ error: 'Only New Hire tickets can be sent to Paychex' })
  }
  if (ticket.paychex_worker_id) {
    return res.status(409).json({ error: 'This new hire is already in Paychex', paychex_worker_id: ticket.paychex_worker_id })
  }

  const { value, error: invalid } = validateNewHire(req.body || {})
  if (invalid) return res.status(400).json({ error: invalid })

  const company = getPaychexBySlug(value.club)
  if (!company) return res.status(400).json({ error: `No Paychex company is set up for ${value.club}` })

  try {
    if (!req.body.force) {
      const matches = findNameMatches(await getWorkers(company.companyId), value.firstName, value.lastName)
      if (matches.length) {
        return res.status(409).json({
          error: `${value.firstName} ${value.lastName} may already be in Paychex at ${company.name}`,
          matches,
        })
      }
    }

    const created = await createWorker(company.companyId, buildWorkerPayload(value, ticket.id))
    const workerId = workerIdFrom(created)
    if (!workerId) throw new Error('Paychex did not return a worker id')

    // The email went in with the worker, which is what makes Paychex send
    // the onboarding invite; there is no separate email step any more.
    const emailError = null

    const pushed = {
      paychex_worker_id: workerId,
      paychex_company_id: company.companyId,
      paychex_pushed_at: new Date().toISOString(),
      paychex_pushed_by: req.staff.id,
    }
    const { error } = await supabaseAdmin.from('tickets').update(pushed).eq('id', ticket.id)
    if (error) console.error('[Ticketing] Failed to record Paychex push:', error.message)

    // So the hire shows up in HR documents without waiting out the cache.
    memoryCache.del(`paychex:workers:${company.companyId}`)

    // Then the paperwork they picked goes into the new file. The worker
    // exists either way; any file that fails can be sent again from the card.
    let files = []
    try {
      files = await sendAttachmentsToPaychex(ticket, workerId, company.companyId, req.body.attachment_ids)
    } catch (err) {
      console.error('[Ticketing] Paychex file step failed:', err.message)
      files = [{ ok: false, error: err.message }]
    }

    const note = [
      `Added to Paychex at ${company.name} as ${value.firstName} ${value.lastName} (${value.email}).`,
      emailError, filesComment(files),
    ].filter(Boolean).join(' ')
    await supabaseAdmin.from('ticket_comments').insert({
      ticket_id: ticket.id,
      author_id: req.staff.id,
      system: true,
      body: note,
    }).then(({ error: e }) => { if (e) console.error('[Ticketing] Paychex comment failed:', e.message) })

    res.status(201).json({ ...pushed, club: company.name, email_error: emailError, files })
  } catch (err) {
    console.error('[Ticketing] Paychex worker create failed:', err.message)
    res.status(502).json({ error: 'Paychex did not accept the new hire: ' + err.message })
  }
})

// GET /ticketing/:id/paychex-worker — what Paychex has on file for the hire
// this ticket created: status, name, hire date, emails. Read-only.
router.get('/:id/paychex-worker', requireHandler, async (req, res) => {
  const ticket = req._ticket
  if (!ticket.paychex_worker_id) return res.status(404).json({ error: 'This hire has not been sent to Paychex' })
  try {
    const [worker, comms] = await Promise.all([
      getWorker(ticket.paychex_worker_id),
      getWorkerCommunications(ticket.paychex_worker_id).catch(err => ({ error: err.message })),
    ])
    if (!worker) return res.status(404).json({ error: 'Paychex has no worker with this id' })
    res.json({
      worker_id: ticket.paychex_worker_id,
      status: worker.currentStatus?.statusType || null,
      status_reason: worker.currentStatus?.statusReason || null,
      name: [worker.name?.givenName, worker.name?.familyName].filter(Boolean).join(' '),
      hire_date: worker.hireDate || null,
      employee_id: worker.employeeId || null,
      communications: Array.isArray(comms)
        ? comms.map(c => ({ type: c.type, usage: c.usageType, value: c.uri || c.dialNumber || null }))
        : [],
      communications_error: Array.isArray(comms) ? null : comms.error,
    })
  } catch (err) {
    console.error('[Ticketing] Paychex worker lookup failed:', err.message)
    res.status(502).json({ error: 'Could not read the worker from Paychex: ' + err.message })
  }
})

// DELETE /ticketing/:id/paychex-worker — remove the hire this ticket created
// from Paychex, to fix a typo or resend. Paychex only allows this while the
// worker is still IN_PROGRESS. The ticket can then be sent again.
router.delete('/:id/paychex-worker', requireHandler, async (req, res) => {
  const ticket = req._ticket
  if (!ticket.paychex_worker_id) return res.status(404).json({ error: 'This hire has not been sent to Paychex' })
  try {
    const worker = await getWorker(ticket.paychex_worker_id).catch(() => null)
    const status = worker?.currentStatus?.statusType || null
    if (worker && status !== 'IN_PROGRESS') {
      return res.status(409).json({ error: `They are ${String(status || 'not in progress').toLowerCase()} in Paychex now, so they can only be changed in Paychex Flex.` })
    }
    if (worker) await deleteWorker(ticket.paychex_worker_id)

    const cleared = { paychex_worker_id: null, paychex_company_id: null, paychex_pushed_at: null, paychex_pushed_by: null }
    const { error } = await supabaseAdmin.from('tickets').update(cleared).eq('id', ticket.id)
    if (error) throw error
    // Files waiting on that worker go back to unsent.
    await supabaseAdmin.from('ticket_attachments')
      .update({ paychex_queued_at: null, paychex_last_error: null })
      .eq('ticket_id', ticket.id).is('paychex_document_id', null)
    if (ticket.paychex_company_id) memoryCache.del(`paychex:workers:${ticket.paychex_company_id}`)
    await supabaseAdmin.from('ticket_comments').insert({
      ticket_id: ticket.id, author_id: req.staff.id, system: true,
      body: worker ? 'Removed from Paychex (was still in progress).' : 'Paychex no longer had this worker; cleared the link so the hire can be sent again.',
    })
    res.json({ removed: true })
  } catch (err) {
    console.error('[Ticketing] Paychex worker delete failed:', err.message)
    res.status(502).json({ error: 'Could not remove them from Paychex: ' + err.message })
  }
})

// POST /ticketing/:id/paychex-files — save more of the ticket's attachments
// to the hire's Paychex file after they've been sent to Paychex (or retry one
// that failed). Body: { attachment_ids: [] }.
router.post('/:id/paychex-files', requireHandler, async (req, res) => {
  const ticket = req._ticket
  if (!ticket.paychex_worker_id || !ticket.paychex_company_id) {
    return res.status(400).json({ error: 'Send this hire to Paychex first' })
  }
  if (!Array.isArray(req.body?.attachment_ids) || !req.body.attachment_ids.length) {
    return res.status(400).json({ error: 'Pick at least one file' })
  }
  try {
    const files = await sendAttachmentsToPaychex(ticket, ticket.paychex_worker_id, ticket.paychex_company_id, req.body.attachment_ids)
    const note = filesComment(files)
    if (note) {
      await supabaseAdmin.from('ticket_comments').insert({ ticket_id: ticket.id, author_id: req.staff.id, system: true, body: note })
        .then(({ error: e }) => { if (e) console.error('[Ticketing] Paychex comment failed:', e.message) })
    }
    res.json({ files })
  } catch (err) {
    console.error('[Ticketing] Paychex files failed:', err.message)
    res.status(502).json({ error: 'Could not save files to Paychex: ' + err.message })
  }
})

// PATCH /ticketing/:id — status / priority / assignment (handlers only)
router.patch('/:id', requireHandler, async (req, res) => {
  try {
    const ticket = req._ticket
    const b = req.body || {}
    const patch = {}
    const logs = []
    if (b.status !== undefined) {
      if (!['open', 'in_progress', 'complete', 'closed'].includes(b.status)) return res.status(400).json({ error: 'Invalid status' })
      if (b.status !== ticket.status) {
        patch.status = b.status
        patch.completed_at = b.status === 'complete' ? new Date().toISOString() : (b.status === 'open' || b.status === 'in_progress' ? null : ticket.completed_at)
        logs.push(`Status changed to ${b.status.replace('_', ' ')}`)
      }
    }
    if (b.priority !== undefined && ['low', 'normal', 'high', 'urgent'].includes(b.priority) && b.priority !== ticket.priority) {
      patch.priority = b.priority
      logs.push(`Priority set to ${b.priority}`)
    }
    // Track a *new* assignee so we can watch + DM them after the write.
    let newAssignee = null
    if (b.assigned_to !== undefined && b.assigned_to !== ticket.assigned_to) {
      patch.assigned_to = b.assigned_to || null
      logs.push(b.assigned_to ? 'Ticket assigned' : 'Ticket unassigned')
      if (b.assigned_to) newAssignee = b.assigned_to
    }
    if (Object.keys(patch).length === 0) return res.status(400).json({ error: 'Nothing to update' })
    const { data: updated, error } = await supabaseAdmin.from('tickets').update(patch).eq('id', ticket.id).select().single()
    if (error) throw error
    for (const body of logs) {
      await supabaseAdmin.from('ticket_comments').insert({ ticket_id: ticket.id, author_id: req.staff.id, body, system: true })
    }

    // A cancel-tool ticket finished here resolves its save request too.
    if (patch.status) {
      resolveRequestForTicket(supabaseAdmin, { ticketId: ticket.id, typeSlug: req._type?.slug, status: patch.status, staffId: req.staff.id })
        .catch(err => console.error('[Ticketing] save request sync failed:', err.message))
    }

    // Assignment bridge: the new assignee starts watching, and — unless they
    // assigned it to themselves — gets a Chat DM from the assigner. Fire-and-
    // forget so a Chat hiccup never fails the assignment.
    if (newAssignee) {
      const valid = await activeStaffIds([newAssignee])
      if (valid.has(newAssignee)) {
        await addWatcher(ticket.id, newAssignee, 'assignee')
        if (newAssignee !== req.staff.id) {
          const { data: mention } = await supabaseAdmin.from('ticket_mentions').insert({
            ticket_id: ticket.id, comment_id: null, mentioned_user_id: newAssignee,
            actor_id: req.staff.id, source: 'assignment',
          }).select('id').single()
          ticketNotify.notify({
            ticket: updated, actorId: req.staff.id,
            targets: [{ mentionId: mention?.id || null, targetUserId: newAssignee, kind: 'assigned' }],
          }).catch(() => {})
        }
      }
    }
    res.json({ ticket: updated })
  } catch (err) {
    console.error('[Ticketing] update ticket failed:', err.message)
    res.status(500).json({ error: 'Failed to update ticket' })
  }
})

// POST /ticketing/:id/comments — progress note. Handlers or the submitter.
router.post('/:id/comments', async (req, res) => {
  try {
    const body = String(req.body?.body || '').trim()
    if (!body) return res.status(400).json({ error: 'Comment cannot be empty' })
    if (body.length > 5000) return res.status(400).json({ error: 'Comment is too long' })
    const { data: ticket } = await supabaseAdmin.from('tickets').select('*').eq('id', req.params.id).maybeSingle()
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' })
    const type = await getType(ticket.type_id)
    if (!canHandleType(req.staff, type) && ticket.submitter_id !== req.staff.id) {
      return res.status(403).json({ error: 'Only handlers or the submitter can comment' })
    }
    const { data, error } = await supabaseAdmin.from('ticket_comments')
      .insert({ ticket_id: ticket.id, author_id: req.staff.id, body, system: false }).select().single()
    if (error) throw error
    await supabaseAdmin.from('tickets').update({ updated_at: new Date().toISOString() }).eq('id', ticket.id)

    // The commenter starts watching this ticket, and everyone they @mentioned
    // (except themselves) is recorded, added as a watcher, and DM'd from the
    // commenter's own Google account. Fire-and-forget: a Chat failure never
    // fails the comment.
    await addWatcher(ticket.id, req.staff.id, 'manual')
    const mentionedIds = notifiableMentionIds(body, req.staff.id)
    if (mentionedIds.length) {
      const valid = await activeStaffIds(mentionedIds)
      const targets = []
      for (const uid of mentionedIds) {
        if (!valid.has(uid)) continue
        await addWatcher(ticket.id, uid, 'mentioned')
        const { data: mention } = await supabaseAdmin.from('ticket_mentions').insert({
          ticket_id: ticket.id, comment_id: data.id, mentioned_user_id: uid,
          actor_id: req.staff.id, source: 'comment',
        }).select('id').single()
        targets.push({ mentionId: mention?.id || null, targetUserId: uid, kind: 'mentioned_comment', commentExcerpt: body })
      }
      if (targets.length) {
        ticketNotify.notify({ ticket, actorId: req.staff.id, targets }).catch(() => {})
      }
    }
    res.status(201).json({ comment: { ...data, author_name: req.staff.display_name || 'You' } })
  } catch (err) {
    console.error('[Ticketing] add comment failed:', err.message)
    res.status(500).json({ error: 'Failed to add comment' })
  }
})

// Make the combined PDF for a zip attachment and store it as its own
// attachment beside the zip (same ticket, same comment). Returns the new row,
// or the existing one if this zip was already combined.
async function combineZipAttachment(zipRow, buffer, staffId) {
  const { data: existing } = await supabaseAdmin.from('ticket_attachments')
    .select('*').eq('source_attachment_id', zipRow.id).maybeSingle()
  if (existing) return existing

  if (!buffer) {
    const { data: blob, error } = await supabaseAdmin.storage.from(BUCKET).download(zipRow.storage_path)
    if (error) throw error
    buffer = Buffer.from(await blob.arrayBuffer())
  }
  const result = await combineZipToPdf(buffer)
  const name = combinedName(zipRow.file_name).slice(0, 200)
  const rand = Math.random().toString(36).slice(2, 8)
  const storagePath = `${zipRow.ticket_id}/${Date.now()}-${rand}-${name}`
  const { error: upErr } = await supabaseAdmin.storage.from(BUCKET)
    .upload(storagePath, result.pdf, { contentType: 'application/pdf', upsert: false })
  if (upErr) throw upErr
  const { data, error } = await supabaseAdmin.from('ticket_attachments').insert({
    ticket_id: zipRow.ticket_id,
    comment_id: zipRow.comment_id || null,
    storage_path: storagePath,
    file_name: name,
    content_type: 'application/pdf',
    size_bytes: result.pdf.length,
    uploaded_by: staffId,
    source_attachment_id: zipRow.id,
    combine_note: combineNote(result),
  }).select().single()
  if (error) throw error
  return data
}

// POST /ticketing/:id/attachments — upload a file. The submitter may attach to
// their own ticket (covers file fields on submit); handlers may attach to any
// ticket they handle. Optional field_id / comment_id tag the file.
router.post('/:id/attachments', uploadSingle, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' })
    const { data: ticket } = await supabaseAdmin.from('tickets').select('*').eq('id', req.params.id).maybeSingle()
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' })
    const type = await getType(ticket.type_id)
    if (!canHandleType(req.staff, type) && ticket.submitter_id !== req.staff.id) {
      return res.status(403).json({ error: 'Not allowed to attach to this ticket' })
    }

    await ensureBucket()
    const safeName = (req.file.originalname || 'file').replace(/[\r\n"/\\]/g, '').slice(0, 200)
    const rand = Math.random().toString(36).slice(2, 8)
    const storagePath = `${ticket.id}/${Date.now()}-${rand}-${safeName}`
    const { error: upErr } = await supabaseAdmin.storage.from(BUCKET)
      .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype || 'application/octet-stream', upsert: false })
    if (upErr) throw upErr

    const { data, error } = await supabaseAdmin.from('ticket_attachments').insert({
      ticket_id: ticket.id,
      comment_id: req.body?.comment_id || null,
      storage_path: storagePath,
      file_name: safeName,
      content_type: req.file.mimetype || null,
      size_bytes: req.file.size || null,
      uploaded_by: req.staff.id,
    }).select().single()
    if (error) throw error
    const url = await signAttachment(storagePath)

    // A zip also gets one combined PDF of what's inside, so nobody has to
    // download and unpack it. If that fails the zip is still saved.
    let combined = null
    let combineError = null
    if (isZip(safeName)) {
      try {
        const row = await combineZipAttachment(data, req.file.buffer, req.staff.id)
        combined = publicAttachment(req, row, { url: await signAttachment(row.storage_path), uploader_name: req.staff.display_name || 'You' })
      } catch (err) {
        console.error('[Ticketing] zip combine failed:', err.message)
        combineError = err.message
      }
    }

    res.status(201).json({
      attachment: publicAttachment(req, data, { url, uploader_name: req.staff.display_name || 'You' }),
      combined,
      combine_error: combineError,
    })
  } catch (err) {
    console.error('[Ticketing] upload attachment failed:', err.message)
    res.status(500).json({ error: 'Failed to upload file' })
  }
})

// POST /ticketing/attachments/:id/combine — make the combined PDF for a zip
// uploaded before this existed (or retry one that failed). Same people who
// may attach to the ticket.
router.post('/attachments/:id/combine', async (req, res) => {
  try {
    const { data: att } = await supabaseAdmin.from('ticket_attachments').select('*').eq('id', req.params.id).maybeSingle()
    if (!att) return res.status(404).json({ error: 'Attachment not found' })
    if (!isZip(att.file_name)) return res.status(400).json({ error: 'Only a zip can be combined' })
    const { data: ticket } = await supabaseAdmin.from('tickets').select('*').eq('id', att.ticket_id).maybeSingle()
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' })
    const type = await getType(ticket.type_id)
    if (!canHandleType(req.staff, type) && ticket.submitter_id !== req.staff.id) {
      return res.status(403).json({ error: 'Not allowed on this ticket' })
    }
    const row = await combineZipAttachment(att, null, req.staff.id)
    res.status(201).json({ attachment: publicAttachment(req, row, { url: await signAttachment(row.storage_path) }) })
  } catch (err) {
    console.error('[Ticketing] combine failed:', err.message)
    res.status(422).json({ error: err.message || 'Could not combine the zip' })
  }
})

// GET /ticketing/attachments/:id/url — fresh signed URL for download (any staff)
router.get('/attachments/:id/url', async (req, res) => {
  try {
    const { data: att } = await supabaseAdmin.from('ticket_attachments').select('storage_path').eq('id', req.params.id).maybeSingle()
    if (!att) return res.status(404).json({ error: 'Attachment not found' })
    const url = await signAttachment(att.storage_path)
    if (!url) return res.status(500).json({ error: 'Could not sign URL' })
    res.json({ url })
  } catch (err) {
    console.error('[Ticketing] sign attachment failed:', err.message)
    res.status(500).json({ error: 'Failed to get download link' })
  }
})

// POST /ticketing/attachments/:id/share — mint (or return) the public link.
// DELETE the same path revokes it. Handlers of the ticket's type and admins
// only: publishing a file outside the company is a heavier act than viewing
// it, so the submitter alone can't do it.
async function loadAttachmentForShare(req) {
  const { data: att } = await supabaseAdmin.from('ticket_attachments')
    .select('id, ticket_id, file_name, share_token').eq('id', req.params.id).maybeSingle()
  if (!att) return { error: [404, 'Attachment not found'] }
  const { data: ticket } = await supabaseAdmin.from('tickets').select('id, type_id').eq('id', att.ticket_id).maybeSingle()
  if (!ticket) return { error: [404, 'Ticket not found'] }
  const type = await getType(ticket.type_id)
  if (!canHandleType(req.staff, type)) return { error: [403, 'Only handlers of this ticket type can share a file'] }
  return { att }
}

router.post('/attachments/:id/share', async (req, res) => {
  try {
    const { att, error } = await loadAttachmentForShare(req)
    if (error) return res.status(error[0]).json({ error: error[1] })
    // Already shared: hand back the SAME link rather than rotating it, so a
    // second click doesn't silently break a link already sitting in someone's
    // inbox.
    if (att.share_token) return res.json({ share_url: shareUrl(req, att.share_token) })

    const token = crypto.randomBytes(SHARE_TOKEN_BYTES).toString('hex')
    const { error: upErr } = await supabaseAdmin.from('ticket_attachments')
      .update({ share_token: token, shared_by: req.staff.id, shared_at: new Date().toISOString() })
      .eq('id', att.id)
    if (upErr) throw upErr
    res.json({ share_url: shareUrl(req, token) })
  } catch (err) {
    console.error('[Ticketing] share attachment failed:', err.message)
    res.status(500).json({ error: 'Failed to create share link' })
  }
})

router.delete('/attachments/:id/share', async (req, res) => {
  try {
    const { att, error } = await loadAttachmentForShare(req)
    if (error) return res.status(error[0]).json({ error: error[1] })
    const { error: upErr } = await supabaseAdmin.from('ticket_attachments')
      .update({ share_token: null, shared_by: null, shared_at: null })
      .eq('id', att.id)
    if (upErr) throw upErr
    res.json({ share_url: null })
  } catch (err) {
    console.error('[Ticketing] revoke share failed:', err.message)
    res.status(500).json({ error: 'Failed to revoke share link' })
  }
})

module.exports = router
