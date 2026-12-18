const { Router } = require('express')
const sgMail = require('@sendgrid/mail')
const { supabaseAdmin } = require('../services/supabase')
const authenticate = require('../middleware/auth')
const { requireRole, canSeeAllLocations } = require('../middleware/role')
const { generatePDF, resolveLocationSlug, myLocationSlugs } = require('../services/hrShared')
const { uploadWorkerDocument, hiringDocumentCategory, isNotYetActiveError, getWorkerCommunications } = require('../services/paychex')
const { getPaychexBySlug } = require('../config/paychexLocations')
const {
  TEMPLATES, EMPLOYMENT_TYPES, BONUS_FREQUENCIES, DEFAULT_TERMS, MINIMUM_WAGE_SCHEDULE, CLUB_WAGE_REGIONS,
} = require('../config/compensationTemplates')
const {
  normalizePackage, buildPackageHTML, packageFileName, escapeHtml, isEmail, parseCcList, pickWorkerEmail,
} = require('../services/compensationPackage')

if (process.env.SENDGRID_API_KEY) sgMail.setApiKey(process.env.SENDGRID_API_KEY)
const FROM_EMAIL = process.env.FROM_EMAIL || 'programs@westcoaststrength.com'

// HR > (pick a person) > Compensation package. Managers build a package from
// a position template, it is saved here, rendered to a PDF, and can then be
// downloaded, printed or emailed.

const router = Router()
router.use(authenticate)

function managerName(staff) {
  return staff.display_name || [staff.first_name, staff.last_name].filter(Boolean).join(' ')
}

// The same club check HR documents apply: corporate+ reach every club,
// everyone else the clubs they are assigned to.
async function canReachClub(staff, slug) {
  if (canSeeAllLocations(staff.role)) return true
  if (!slug) return false
  const mine = await myLocationSlugs(staff)
  return mine.includes(slug)
}

async function loadPackage(req, res) {
  const { data, error } = await supabaseAdmin
    .from('compensation_packages')
    .select('*')
    .eq('id', req.params.id)
    .maybeSingle()
  if (error) throw error
  if (!data || !(await canReachClub(req.staff, data.location_slug))) {
    res.status(404).json({ error: 'Compensation package not found' })
    return null
  }
  return data
}

// Returns the stored PDF, rendering and storing it first if it is missing.
async function pdfFor(pkg) {
  if (pkg.pdf_url && pkg.pdf_url.startsWith('data:application/pdf;base64,')) {
    return Buffer.from(pkg.pdf_url.slice('data:application/pdf;base64,'.length), 'base64')
  }
  const buf = await generatePDF(buildPackageHTML(pkg))
  if (!buf) return null
  const { error } = await supabaseAdmin
    .from('compensation_packages')
    .update({ pdf_url: 'data:application/pdf;base64,' + buf.toString('base64') })
    .eq('id', pkg.id)
  if (error) console.error('[CompPackages] Failed to store PDF:', error.message)
  return buf
}

// What the list and create responses return: everything but the PDF bytes.
function summary(row) {
  const { pdf_url, ...rest } = row
  return { ...rest, has_pdf: !!pdf_url }
}

// ---------------------------------------------------------------------------
// GET /compensation-packages/templates  (manager+)
// ---------------------------------------------------------------------------
router.get('/templates', requireRole('manager'), (req, res) => {
  res.json({
    templates: TEMPLATES,
    employmentTypes: EMPLOYMENT_TYPES,
    bonusFrequencies: BONUS_FREQUENCIES,
    defaultTerms: DEFAULT_TERMS,
    // The form picks the rate for the club and effective date itself, so it
    // can follow the date as the manager changes it.
    minimumWage: { schedule: MINIMUM_WAGE_SCHEDULE, clubRegions: CLUB_WAGE_REGIONS },
  })
})

// ---------------------------------------------------------------------------
// POST /compensation-packages/preview  (manager+)
// The package as it will print, from an unsaved form, for the review step.
// ---------------------------------------------------------------------------
router.post('/preview', requireRole('manager'), async (req, res) => {
  const { value, error: invalid } = normalizePackage(req.body || {})
  if (invalid) return res.status(400).json({ error: invalid })
  res.json({
    html: buildPackageHTML({
      ...value,
      location_slug: req.body.location_slug || null,
      manager_name: managerName(req.staff),
      created_at: new Date().toISOString(),
    }),
  })
})

// ---------------------------------------------------------------------------
// GET /compensation-packages?worker_id=&employee_name=&location_slug=  (manager+)
// ---------------------------------------------------------------------------
router.get('/', requireRole('manager'), async (req, res) => {
  const { worker_id, employee_name, location_slug } = req.query
  try {
    let query = supabaseAdmin
      .from('compensation_packages')
      .select('id, worker_id, employee_name, employee_email, location_slug, role_type, position_title, employment_type, effective_date, items, bonuses, notes, terms, manager_name, emailed_to, emailed_at, paychex_document_id, paychex_uploaded_at, created_at')
      .order('created_at', { ascending: false })
      .limit(500)

    if (canSeeAllLocations(req.staff.role)) {
      if (location_slug) query = query.eq('location_slug', location_slug)
    } else {
      const mine = await myLocationSlugs(req.staff)
      if (mine.length === 0) return res.json([])
      if (location_slug) {
        if (!mine.includes(location_slug)) return res.status(403).json({ error: 'You do not have access to that location' })
        query = query.eq('location_slug', location_slug)
      } else {
        query = query.in('location_slug', mine)
      }
    }

    if (worker_id) query = query.or(`worker_id.eq.${String(worker_id).replace(/[^A-Za-z0-9_-]/g, '')},worker_id.is.null`)

    const { data, error } = await query
    if (error) throw error

    // Match on worker id, or on name for anything filed without one.
    const name = String(employee_name || '').trim().toLowerCase()
    const rows = (data || []).filter(r => {
      if (worker_id && r.worker_id) return r.worker_id === worker_id
      if (!name) return !worker_id
      return (r.employee_name || '').trim().toLowerCase() === name
    })
    res.json(rows)
  } catch (err) {
    console.error('[CompPackages] List failed:', err.message)
    res.status(500).json({ error: 'Failed to load compensation packages' })
  }
})

// ---------------------------------------------------------------------------
// POST /compensation-packages  (manager+)
// Saves the package and renders its PDF. A PDF failure does not lose the
// package: GET /:id/pdf renders it again on demand.
// ---------------------------------------------------------------------------
router.post('/', requireRole('manager'), async (req, res) => {
  const { value, error: invalid } = normalizePackage(req.body || {})
  if (invalid) return res.status(400).json({ error: invalid })

  try {
    let locationSlug = req.body.location_slug || null
    if (locationSlug && !(await canReachClub(req.staff, locationSlug))) {
      return res.status(403).json({ error: 'You do not have access to that location' })
    }
    if (!locationSlug) locationSlug = await resolveLocationSlug(req.staff)

    const { data, error } = await supabaseAdmin
      .from('compensation_packages')
      .insert({
        ...value,
        location_slug: locationSlug,
        manager_name: managerName(req.staff),
        submitted_by: req.staff.id,
      })
      .select()
      .single()
    if (error) throw error

    let pdfError = null
    try {
      const buf = await pdfFor(data)
      if (buf) data.pdf_url = 'stored'
      else pdfError = 'PDF generation is not configured'
    } catch (err) {
      console.error('[CompPackages] PDF render failed:', err.message)
      pdfError = 'The PDF could not be rendered yet; try Download again in a moment.'
    }

    res.status(201).json({ ...summary(data), pdf_error: pdfError })
  } catch (err) {
    console.error('[CompPackages] Create failed:', err.message)
    res.status(500).json({ error: 'Failed to save compensation package: ' + err.message })
  }
})

// ---------------------------------------------------------------------------
// GET /compensation-packages/:id/html  (manager+) — the saved package as it prints.
// ---------------------------------------------------------------------------
router.get('/:id/html', requireRole('manager'), async (req, res) => {
  try {
    const pkg = await loadPackage(req, res)
    if (!pkg) return
    res.json({ html: buildPackageHTML(pkg) })
  } catch (err) {
    console.error('[CompPackages] HTML failed:', err.message)
    res.status(500).json({ error: 'Failed to load package' })
  }
})

// ---------------------------------------------------------------------------
// GET /compensation-packages/:id/pdf  (manager+)
// ?inline=1 serves it for viewing/printing in the browser instead of saving.
// ---------------------------------------------------------------------------
router.get('/:id/pdf', requireRole('manager'), async (req, res) => {
  try {
    const pkg = await loadPackage(req, res)
    if (!pkg) return
    const buf = await pdfFor(pkg)
    if (!buf) return res.status(501).json({ error: 'PDF generation is not configured (PDFSHIFT_API_KEY missing)' })
    const disposition = req.query.inline ? 'inline' : 'attachment'
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `${disposition}; filename="${packageFileName(pkg)}"`)
    res.setHeader('Content-Length', buf.length)
    res.send(buf)
  } catch (err) {
    console.error('[CompPackages] PDF failed:', err.message)
    res.status(500).json({ error: 'Failed to build PDF: ' + err.message })
  }
})

// ---------------------------------------------------------------------------
// POST /compensation-packages/:id/paychex  (manager+)
// Saves the package PDF to the person's Paychex file, where they can see it. Needs a
// package made for someone already in Paychex. Never uploads twice.
// ---------------------------------------------------------------------------
router.post('/:id/paychex', requireRole('manager'), async (req, res) => {
  if (!process.env.PAYCHEX_API_KEY || !process.env.PAYCHEX_API_SECRET) {
    return res.status(501).json({ error: 'Paychex is not configured' })
  }
  try {
    const pkg = await loadPackage(req, res)
    if (!pkg) return
    if (pkg.paychex_document_id) {
      return res.json({ paychex_document_id: pkg.paychex_document_id, paychex_uploaded_at: pkg.paychex_uploaded_at, already: true })
    }
    if (!pkg.worker_id) {
      return res.status(400).json({ error: 'This package is not linked to anyone in Paychex. Make it from their name in HR once they are in Paychex.' })
    }
    const buf = await pdfFor(pkg)
    if (!buf) return res.status(501).json({ error: 'PDF generation is not configured (PDFSHIFT_API_KEY missing)' })

    const company = getPaychexBySlug(pkg.location_slug)
    const category = company ? await hiringDocumentCategory(company.companyId) : undefined
    const { docId } = await uploadWorkerDocument(pkg.worker_id, buf, packageFileName(pkg), 'application/pdf', { category, workerVisible: true })
    const sent = { paychex_document_id: docId || 'uploaded', paychex_uploaded_at: new Date().toISOString() }
    const { error } = await supabaseAdmin.from('compensation_packages').update(sent).eq('id', pkg.id)
    if (error) console.error('[CompPackages] Failed to record Paychex upload:', error.message)
    res.json(sent)
  } catch (err) {
    console.error('[CompPackages] Paychex upload failed:', err.message)
    if (isNotYetActiveError(err)) {
      return res.status(409).json({ error: 'Paychex only takes files once they finish Paychex onboarding. Try Save to Paychex again after that.' })
    }
    res.status(502).json({ error: 'Paychex did not take the file: ' + err.message })
  }
})

// ---------------------------------------------------------------------------
// GET /compensation-packages/:id/recipient  (manager+)
// What the Email step starts with: the person's email from Paychex (or the
// one saved on the package), and the sender's own email for CC. Both editable.
// ---------------------------------------------------------------------------
router.get('/:id/recipient', requireRole('manager'), async (req, res) => {
  try {
    const pkg = await loadPackage(req, res)
    if (!pkg) return
    let email = null
    let source = null
    if (pkg.worker_id && process.env.PAYCHEX_API_KEY) {
      try {
        email = pickWorkerEmail(await getWorkerCommunications(pkg.worker_id))
        if (email) source = 'paychex'
      } catch (err) {
        console.error('[CompPackages] Paychex email lookup failed:', err.message)
      }
    }
    if (!email && pkg.employee_email) { email = pkg.employee_email; source = 'package' }
    res.json({ to: email || '', source, cc: isEmail(req.staff.email) ? req.staff.email : '' })
  } catch (err) {
    console.error('[CompPackages] recipient failed:', err.message)
    res.status(500).json({ error: 'Could not look up the email' })
  }
})

// ---------------------------------------------------------------------------
// POST /compensation-packages/:id/email  (manager+)
// Body: { to, cc?, message? }. Sends the PDF as an attachment. cc is the list
// typed on the Email step; left out entirely (older clients), it's the sender.
// ---------------------------------------------------------------------------
router.post('/:id/email', requireRole('manager'), async (req, res) => {
  const to = String(req.body?.to || '').trim()
  const message = String(req.body?.message || '').trim().slice(0, 4000)
  if (!isEmail(to)) return res.status(400).json({ error: 'Enter a valid email address' })
  const ccInput = req.body?.cc === undefined ? (isEmail(req.staff.email) ? req.staff.email : '') : req.body.cc
  const { list: ccList, error: ccError } = parseCcList(Array.isArray(ccInput) ? ccInput.join(',') : ccInput, to)
  if (ccError) return res.status(400).json({ error: ccError })
  if (!process.env.SENDGRID_API_KEY) return res.status(501).json({ error: 'Email is not configured (SENDGRID_API_KEY missing)' })

  try {
    const pkg = await loadPackage(req, res)
    if (!pkg) return
    const buf = await pdfFor(pkg)
    if (!buf) return res.status(501).json({ error: 'PDF generation is not configured (PDFSHIFT_API_KEY missing)' })

    const first = (pkg.employee_name || '').split(' ')[0] || 'there'
    const sender = managerName(req.staff) || 'West Coast Strength'
    const intro = message || `Attached is your compensation package with West Coast Strength. Please review it and let me know if you have any questions.`
    const cc = ccList.length ? ccList : undefined

    await sgMail.send({
      to,
      cc,
      from: { email: FROM_EMAIL, name: 'West Coast Strength' },
      replyTo: isEmail(req.staff.email) ? req.staff.email : undefined,
      subject: `Your compensation package - ${pkg.position_title || 'West Coast Strength'}`,
      text: `Hi ${first},\n\n${intro}\n\n${sender}\nWest Coast Strength`,
      html: `<p>Hi ${escapeHtml(first)},</p><p style="white-space:pre-wrap">${escapeHtml(intro)}</p><p>${escapeHtml(sender)}<br>West Coast Strength</p>`,
      attachments: [{
        content: buf.toString('base64'),
        filename: packageFileName(pkg),
        type: 'application/pdf',
        disposition: 'attachment',
      }],
    })

    const emailed_at = new Date().toISOString()
    const { error } = await supabaseAdmin
      .from('compensation_packages')
      .update({ emailed_to: to, emailed_at })
      .eq('id', pkg.id)
    if (error) console.error('[CompPackages] Failed to record email:', error.message)

    res.json({ ok: true, emailed_to: to, emailed_at, cc: ccList })
  } catch (err) {
    console.error('[CompPackages] Email failed:', err.response?.body || err.message)
    res.status(502).json({ error: 'The email could not be sent' })
  }
})

module.exports = router
