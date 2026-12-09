// westcoaststrength.com Gravity Forms entry (relayed by the wcs-custom theme)
// -> a lead_touches row. Pure, so it can be tested on its own.
//
// Payload is the theme's wcs_build_webhook_payload() plus form_title:
//   { entry_id, form_id, form_title, location, timestamp, source_url,
//     utm: { utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, fbclid },
//     data: { first_name, last_name, name, email, phone, ... } }

const SLUG = /^[a-z][a-z0-9-]{1,40}$/

const clean = v => {
  if (v === undefined || v === null) return null
  const s = String(v).trim()
  return s === '' ? null : s.slice(0, 500)
}

// Where the visit came from, in the same words GHL uses for its own channel.
function channel(utm) {
  if (utm.gclid) return 'Paid Search'
  if (utm.fbclid) return 'Paid Social'
  const medium = (utm.utm_medium || '').toLowerCase()
  if (/cpc|ppc|paid/.test(medium)) return /facebook|instagram|meta|social/.test(medium + (utm.utm_source || '').toLowerCase()) ? 'Paid Social' : 'Paid Search'
  if (utm.utm_source) return 'Campaign'
  return 'Website'
}

/** Returns { touch } or { error } (a 400 reason). */
function websiteEntryToTouch(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid body' }
  const entryId = clean(body.entry_id)
  if (!entryId || !/^\d+$/.test(entryId)) return { error: 'entry_id required' }
  const slug = clean(body.location || body.data?.location)?.toLowerCase()
  if (!slug || !SLUG.test(slug)) return { error: 'location required' }

  const d = body.data && typeof body.data === 'object' ? body.data : {}
  const email = clean(d.email)
  const phone = clean(d.phone)
  if (!email && !phone) return { error: 'email or phone required' }

  const utmIn = body.utm && typeof body.utm === 'object' ? body.utm : {}
  const utm = {}
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid']) utm[k] = clean(utmIn[k])

  const at = new Date(body.timestamp || Date.now())
  const occurredAt = isNaN(at) ? new Date() : at

  return {
    touch: {
      source_record_id: `wp_entry:${entryId}`,
      source_system: 'wp_gravity_forms',
      source_type: 'website_form',
      occurred_at: occurredAt.toISOString(),
      location_slug: slug,
      contact_name: clean(d.name) || clean([d.first_name, d.last_name].filter(Boolean).join(' ')),
      email,
      phone,
      form_name: clean(body.form_title) || (clean(body.form_id) ? `Website form ${clean(body.form_id)}` : null),
      form_id: clean(body.form_id),
      page_url: clean(body.source_url),
      session_source: channel(utm),
      ...utm,
      raw: { entry_id: entryId, form_id: clean(body.form_id), location: slug },
    },
  }
}

module.exports = { websiteEntryToTouch }
