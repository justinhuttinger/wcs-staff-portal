const test = require('node:test')
const assert = require('node:assert')
const h = require('./marketingHub')

const clubs = [
  { slug: 'salem', name: 'Salem' },
  { slug: 'west-salem', name: 'West Salem' },
  { slug: 'eugene', name: 'Eugene' },
]

test('attributeClub picks the longest matching club name', () => {
  assert.equal(h.attributeClub('Leads | West Salem | Jan', clubs), 'west-salem')
  assert.equal(h.attributeClub('Salem - Free Week', clubs), 'salem')
  assert.equal(h.attributeClub('Brand awareness statewide', clubs), 'all')
  assert.equal(h.attributeClub(null, clubs), 'all')
})

test('expandEvent returns a plain event only when it overlaps the range', () => {
  const ev = { id: 'a', starts_at: '2026-03-10T00:00:00Z', ends_at: '2026-03-12T00:00:00Z' }
  assert.equal(h.expandEvent(ev, '2026-03-01', '2026-04-01').length, 1)
  assert.equal(h.expandEvent(ev, '2026-03-11', '2026-03-20').length, 1)
  assert.equal(h.expandEvent(ev, '2026-04-01', '2026-05-01').length, 0)
})

test('expandEvent repeats weekly until the until date', () => {
  const ev = { id: 'w', starts_at: '2026-03-02T17:00:00Z', recurrence: { freq: 'weekly', interval: 1, until: '2026-03-23' } }
  const occ = h.expandEvent(ev, '2026-03-01', '2026-05-01')
  assert.deepEqual(occ.map(o => o.starts_at.slice(0, 10)), ['2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23'])
})

test('expandEvent monthly clamps to the end of short months and honours count', () => {
  const ev = { id: 'm', starts_at: '2026-01-31T00:00:00Z', recurrence: { freq: 'monthly', count: 3 } }
  const occ = h.expandEvent(ev, '2026-01-01', '2027-01-01')
  assert.deepEqual(occ.map(o => o.starts_at.slice(0, 10)), ['2026-01-31', '2026-02-28', '2026-03-31'])
})

test('parseExpenseCsv reads common headers, dates and money formats', () => {
  const csv = 'Date,Vendor,For,Amount,Category,Club\n' +
    '1/5/2026,Jane Photo,"Shoot, Salem","$1,250.00",photo,Salem\n' +
    '2026-01-07,Vistaprint,Flyers,(40),print,\n' +
    ',Nobody,,5,,'
  const { rows, errors } = h.parseExpenseCsv(csv, clubs)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0], {
    spent_on: '2026-01-05', payee: 'Jane Photo', amount: 1250, description: 'Shoot, Salem',
    category: 'Photo & Video', location_slug: 'salem', channel: null, payment_method: null, invoice_ref: null, source: 'csv',
  })
  assert.equal(rows[1].amount, -40)
  assert.equal(rows[1].category, 'Print')
  assert.equal(rows[1].location_slug, 'all')
  assert.equal(errors.length, 1)
})

test('parseExpenseCsv names missing required columns', () => {
  const { rows, errors } = h.parseExpenseCsv('Date,Amount\n2026-01-01,5', clubs)
  assert.equal(rows.length, 0)
  assert.match(errors[0], /payee/)
})

test('summarize rolls budget and actual up every way', () => {
  const s = h.summarize(
    [{ month: '2026-01-01', category: 'Print', location_slug: 'salem', amount: 500 }],
    [
      { month: '2026-01', category: 'Print', location_slug: 'salem', amount: 120.5, source: 'manual' },
      { month: '2026-01', category: 'Paid Social (Meta)', location_slug: 'all', amount: 900, source: 'meta' },
    ],
  )
  assert.deepEqual(s.total, { budget: 500, actual: 1020.5 })
  assert.deepEqual(s.byClub.salem, { budget: 500, actual: 120.5 })
  assert.deepEqual(s.grid['Print|salem'], { budget: 500, actual: 120.5 })
  assert.deepEqual(s.bySource.meta, { budget: 0, actual: 900 })
})

test('monthsBetween spans years', () => {
  assert.deepEqual(h.monthsBetween('2025-11-01', '2026-02-15'), ['2025-11', '2025-12', '2026-01', '2026-02'])
})

test('overLimits flags long Google headlines', () => {
  const v = { headlines: ['Short', 'x'.repeat(31)], descriptions: ['ok'] }
  assert.deepEqual(h.overLimits('google_rsa', v), [{ field: 'headlines', index: 1, length: 31, max: 30 }])
})

test('outputSchema requires every field and forbids extras', () => {
  const s = h.outputSchema('email')
  const item = s.properties.variations.items
  assert.deepEqual(item.required.sort(), ['angle', 'body', 'cta', 'preheader', 'subject'])
  assert.equal(item.additionalProperties, false)
})

test('voiceSystemPrompt carries the voice and skips empty sections', () => {
  const p = h.voiceSystemPrompt({ name: 'WCS', personality: ['warm'], dont_list: [] })
  assert.match(p, /# Brand voice: WCS/)
  assert.match(p, /- warm/)
  assert.doesNotMatch(p, /## Never/)
})
