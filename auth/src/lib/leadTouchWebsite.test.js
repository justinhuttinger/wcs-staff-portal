const test = require('node:test')
const assert = require('node:assert')
const { websiteEntryToTouch } = require('./leadTouchWebsite')

const entry = {
  entry_id: 812, form_id: 3, form_title: 'Free Trial', location: 'salem',
  timestamp: '2026-12-08T22:52:18+00:00', source_url: 'https://westcoaststrength.com/salem/?utm_source=google',
  utm: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'salem-search', gclid: 'Cj0K' },
  data: { first_name: 'Test', last_name: 'Person', email: 'test@example.com', phone: '(503) 555-0100' },
}

test('maps a Gravity Forms entry to a website touch', () => {
  const { touch, error } = websiteEntryToTouch(entry)
  assert.equal(error, undefined)
  assert.equal(touch.source_record_id, 'wp_entry:812')
  assert.equal(touch.source_type, 'website_form')
  assert.equal(touch.location_slug, 'salem')
  assert.equal(touch.form_name, 'Free Trial')
  assert.equal(touch.contact_name, 'Test Person')
  assert.equal(touch.utm_campaign, 'salem-search')
  assert.equal(touch.gclid, 'Cj0K')
  assert.equal(touch.session_source, 'Paid Search')
  assert.equal(touch.occurred_at, '2026-12-08T22:52:18.000Z')
})

test('no UTMs reads as plain website traffic', () => {
  const { touch } = websiteEntryToTouch({ ...entry, utm: {} })
  assert.equal(touch.session_source, 'Website')
  assert.equal(touch.utm_source, null)
})

test('fbclid reads as paid social', () => {
  const { touch } = websiteEntryToTouch({ ...entry, utm: { fbclid: 'IwAR' } })
  assert.equal(touch.session_source, 'Paid Social')
})

test('rejects entries it cannot attribute', () => {
  assert.equal(websiteEntryToTouch(null).error, 'invalid body')
  assert.equal(websiteEntryToTouch({ ...entry, entry_id: 'x' }).error, 'entry_id required')
  assert.equal(websiteEntryToTouch({ ...entry, location: '' }).error, 'location required')
  assert.equal(websiteEntryToTouch({ ...entry, location: 'Salem; drop' }).error, 'location required')
  assert.equal(websiteEntryToTouch({ ...entry, data: { name: 'x' } }).error, 'email or phone required')
})

test('location falls back to the form field and is lower-cased', () => {
  const { touch } = websiteEntryToTouch({ ...entry, location: undefined, data: { ...entry.data, location: 'Keizer' } })
  assert.equal(touch.location_slug, 'keizer')
})
