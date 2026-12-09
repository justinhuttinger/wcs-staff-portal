// The redesigned booking page (book.westcoaststrength.com/tour/<slug>?v=… and
// /dayone/<slug>?v=…). One HTML file serves both the Gym Tour and the Day One
// routers; the server tells it which one it is, which layout to use and whether
// this is the staff link.
//
// Three layouts, picked with ?v=. Steps is the default (chosen 2026-12-09):
//   steps   - guided: day, then time, then details, one screen each
//   quick   - one page: day strip + times, details slide up in a sheet
//   express - soonest times first, full picker one tap away
// ?v=classic serves the original pre-redesign page, kept as a fallback.
const path = require('path')
const fs = require('fs')

const VARIANTS = ['steps', 'quick', 'express']
const PAGE_PATH = path.join(__dirname, '..', 'public', 'bookingFlow.html')
let template = null

// The layout for a ?v= value, or null for the original page (?v=classic).
// No value, or one we don't know, gets Steps.
function flowVariant(raw) {
  const v = String(raw || '').toLowerCase()
  if (v === 'classic') return null
  if (VARIANTS.includes(v)) return v
  // Short aliases so a hand-typed test link still works.
  return { a: 'steps', b: 'quick', c: 'express', 1: 'steps', 2: 'quick', 3: 'express' }[v] || 'steps'
}

function renderFlowPage(req, res, { kind, slug, staff = false, variant }) {
  try {
    if (!template || process.env.NODE_ENV !== 'production') {
      template = fs.readFileSync(PAGE_PATH, 'utf8')
    }
    res.set('Cache-Control', 'no-cache')
    res.type('html').send(template
      .split('{{FLOW_BASE}}').join(req.baseUrl || (kind === 'tour' ? '/tour' : '/dayone'))
      .split('{{FLOW_LOCATION}}').join(slug || '')
      .split('{{FLOW_KIND}}').join(kind)
      .split('{{FLOW_STAFF}}').join(staff ? '1' : '')
      .split('{{FLOW_VARIANT}}').join(variant))
  } catch (e) {
    console.error('[BookingFlow] page render failed:', e.message)
    res.status(500).send('Booking page unavailable')
  }
}

// Club street address for "Get directions" and the calendar invite. Lives in
// club_geo (the Member Map pins). Cached for an hour; a failure just means the
// confirmation has no directions link.
const ADDRESS_TTL = 60 * 60 * 1000
let addressCache = { at: 0, byClub: null, pending: null }

async function clubAddress(loc) {
  if (!loc?.clubCode) return null
  const fresh = addressCache.byClub && Date.now() - addressCache.at < ADDRESS_TTL
  if (!fresh) {
    if (!addressCache.pending) {
      // Required here, not at the top: the Day One router loads this file and
      // its tests do not stub Supabase.
      // Inside the chain so a failure here is a missing address, never a
      // failed config call.
      addressCache.pending = Promise.resolve().then(() =>
        require('../services/supabase').supabaseAdmin.from('club_geo').select('club_number, address'),
      ).then(({ data, error } = {}) => {
        if (error) throw error
        addressCache = {
          at: Date.now(),
          byClub: Object.fromEntries((data || []).map(r => [String(r.club_number), r.address])),
          pending: null,
        }
      }).catch(e => {
        addressCache.pending = null
        console.warn('[BookingFlow] club address lookup failed:', e.message)
      })
    }
    await addressCache.pending
  }
  return addressCache.byClub?.[String(loc.clubCode)] || null
}

module.exports = { VARIANTS, flowVariant, renderFlowPage, clubAddress }
