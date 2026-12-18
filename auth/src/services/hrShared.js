'use strict'

// Shared by the HR routes (hrDocuments.js, compensationPackages.js): PDF
// rendering through PDFShift and the club-scoping lookups.

const { supabaseAdmin } = require('./supabase')

/**
 * Generate a PDF via PDFShift. Returns a Buffer, or null if API key is missing.
 */
async function generatePDF(htmlContent) {
  const apiKey = process.env.PDFSHIFT_API_KEY
  if (!apiKey) {
    console.warn('[HR] PDFSHIFT_API_KEY not set — skipping PDF generation')
    return null
  }

  const resp = await fetch('https://api.pdfshift.io/v3/convert/pdf', {
    method: 'POST',
    headers: {
      // PDFShift expects the key as the basic-auth PASSWORD with a literal
      // 'api' username. Sending it as the username 401s with a misleading
      // "The provided API Key was not found." Matches dayOneProgram/pdf.js.
      Authorization: 'Basic ' + Buffer.from('api:' + apiKey).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ source: htmlContent, format: 'Letter' }),
  })

  if (!resp.ok) {
    const text = await resp.text()
    throw new Error(`PDFShift error ${resp.status}: ${text}`)
  }

  return Buffer.from(await resp.arrayBuffer())
}

/**
 * Resolve a staff member's location slug from their primary_location_id.
 * This is the DEFAULT club, not the limit of what they can reach — see
 * myLocationSlugs.
 */
async function resolveLocationSlug(staff) {
  if (!staff.primary_location_id) return null
  const { data } = await supabaseAdmin
    .from('locations')
    .select('name')
    .eq('id', staff.primary_location_id)
    .maybeSingle()
  return data?.name?.toLowerCase() || null
}

/**
 * Every club slug this person is assigned to, as staff_locations records it.
 *
 * HR used to scope on primary_location_id alone, which quietly locked a
 * multi-club manager out of every club but one: assigned to Springfield
 * (primary) and Eugene, they could not list Eugene's documents, could not see
 * a single Eugene employee in the Paychex picker, and anything they did write
 * was stamped springfield. The assignment list is what the admin panel
 * actually sets when it adds a manager to a club, so it is what HR should
 * read.
 *
 * `location_ids` rather than `report_location_ids`: can_view_reports gates the
 * reporting tab, and reading it here could REMOVE access from someone whose
 * primary club has the flag off. Primary is always a member of this list, so
 * nobody can come out of this change with less than they had.
 */
async function myLocationSlugs(staff) {
  const ids = staff.location_ids || []
  if (ids.length === 0) return []
  const { data } = await supabaseAdmin
    .from('locations')
    .select('name')
    .in('id', ids)
  return (data || []).map(l => l.name?.toLowerCase()).filter(Boolean)
}

module.exports = { generatePDF, resolveLocationSlug, myLocationSlugs }
