const test = require('node:test')
const assert = require('node:assert/strict')
const M = require('./model')
const { parseExtractionText, extractReceipt } = require('./extract')

const SLUGS = ['salem', 'eugene']

test('toTime accepts 12h and 24h forms', () => {
  assert.equal(M.toTime('14:05'), '14:05')
  assert.equal(M.toTime('2:05 PM'), '14:05')
  assert.equal(M.toTime('12:10am'), '00:10')
  assert.equal(M.toTime('12:10 pm'), '12:10')
  assert.equal(M.toTime('09:30:15'), '09:30')
  assert.equal(M.toTime(''), null)
  assert.equal(M.toTime('25:00'), undefined)
  assert.equal(M.toTime('13:00 pm'), undefined)
})

test('toDate rejects impossible dates', () => {
  assert.equal(M.toDate('2026-02-28'), '2026-02-28')
  assert.equal(M.toDate('2026-02-30'), undefined)
  assert.equal(M.toDate('12/01/2026'), undefined)
})

test('sanitizePatch normalizes and validates', () => {
  const { patch, errors } = M.sanitizePatch({
    vendor: '  Costco   Wholesale ', total: '$1,234.567', tax: '', purchase_time: '3:15 pm',
    location_slug: 'corporate', category: 'Office Supplies', payment_method: 'personal',
    card_last4: 'xx 1234', status: 'reviewed', submitted_by: 'hacker',
  }, { validSlugs: SLUGS })
  assert.deepEqual(errors, {})
  assert.equal(patch.vendor, 'Costco Wholesale')
  assert.equal(patch.total, 1234.57)
  assert.equal(patch.tax, null)
  assert.equal(patch.purchase_time, '15:15')
  assert.equal(patch.location_slug, null)
  assert.equal(patch.card_last4, '1234')
  assert.ok(!('status' in patch))
  assert.ok(!('submitted_by' in patch))
})

test('sanitizePatch reports bad values', () => {
  const { errors } = M.sanitizePatch({
    total: 'abc', location_slug: 'portland', category: 'Yachts', payment_method: 'crypto', card_last4: '12',
  }, { validSlugs: SLUGS })
  assert.deepEqual(Object.keys(errors).sort(), ['card_last4', 'category', 'location_slug', 'payment_method', 'total'])
})

test('missingForSubmit lists what an auditor needs', () => {
  assert.deepEqual(M.missingForSubmit({}, { fileCount: 0 }),
    ['photo', 'vendor', 'purchase_date', 'total', 'category', 'payment_method', 'business_purpose'])
  const full = { vendor: 'Home Depot', purchase_date: '2026-12-01', total: 0, category: 'Other', payment_method: 'cash', business_purpose: 'Mop' }
  assert.deepEqual(M.missingForSubmit(full, { fileCount: 1 }), [])
})

test('permissions: owner vs accounting vs stranger', () => {
  const acct = ['receipts', 'receipts-accounting']
  const plain = ['receipts']
  const mine = { submitted_by: 'me', status: 'submitted' }
  assert.ok(M.canView('me', plain, mine))
  assert.ok(!M.canView('other', plain, mine))
  assert.ok(M.canView('other', acct, mine))

  assert.ok(M.canEdit('me', plain, mine))
  assert.ok(!M.canEdit('me', plain, { ...mine, status: 'reviewed' }))
  assert.ok(M.canEdit('acct', acct, { ...mine, status: 'reviewed' }))
  assert.ok(!M.canEdit('acct', acct, { ...mine, status: 'void' }))

  assert.ok(!M.canDelete('me', plain, mine), 'submitted receipts are never deleted')
  assert.ok(M.canDelete('me', plain, { ...mine, status: 'draft' }))

  assert.ok(M.canVoid('me', plain, mine))
  assert.ok(!M.canVoid('me', plain, { ...mine, status: 'reviewed' }))
  assert.ok(M.canVoid('acct', acct, { ...mine, status: 'reviewed' }))
  assert.ok(!M.canVoid('me', plain, { ...mine, status: 'draft' }))
})

test('mergeExtraction only fills blanks', () => {
  const receipt = { vendor: 'Typed By Human', total: null, purchase_date: null, category: null }
  const out = M.mergeExtraction(receipt, {
    vendor: 'WALMART', total: 42.1, purchase_date: '2026-12-02', purchase_time: '13:45',
    category: 'Cleaning & Janitorial', card_last4: '9876', tax: null,
  })
  assert.equal(out.vendor, undefined)
  assert.equal(out.total, 42.1)
  assert.equal(out.purchase_date, '2026-12-02')
  assert.equal(out.purchase_time, '13:45')
  assert.equal(out.category, 'Cleaning & Janitorial')
  assert.equal(out.card_last4, '9876')
  assert.ok(!('tax' in out))
  assert.equal(M.mergeExtraction({}, { invoice_number: 'INV-2291' }).notes, 'Invoice # INV-2291')
  assert.ok(!('notes' in M.mergeExtraction({ notes: 'mine' }, { invoice_number: 'INV-2291' })))
})

test('diff ignores unchanged money/time formatting', () => {
  const before = { total: '12.50', purchase_time: '14:05:00', vendor: 'A' }
  assert.deepEqual(M.diff(before, { total: 12.5, purchase_time: '14:05', vendor: 'A' }), {})
  assert.deepEqual(M.diff(before, { vendor: 'B' }), { vendor: ['A', 'B'] })
})

test('looksLikeSameReceipt matches vendor loosely on same day+total', () => {
  const a = { id: 1, vendor: 'Home Depot #4021', purchase_date: '2026-12-01', total: '19.99' }
  assert.ok(M.looksLikeSameReceipt(a, { id: 2, vendor: 'home depot', purchase_date: '2026-12-01', total: 19.99 }))
  assert.ok(!M.looksLikeSameReceipt(a, { id: 2, vendor: 'home depot', purchase_date: '2026-12-02', total: 19.99 }))
  assert.ok(!M.looksLikeSameReceipt(a, { ...a }))
})

test('sortReceipts by person keeps newest first within a person', () => {
  const rows = [
    { id: 'a', submitted_by_name: 'Zed', purchase_date: '2026-01-01', purchase_time: '10:00' },
    { id: 'b', submitted_by_name: 'Amy', purchase_date: '2026-01-01', purchase_time: '09:00' },
    { id: 'c', submitted_by_name: 'Amy', purchase_date: '2026-01-01', purchase_time: '17:00' },
    { id: 'd', submitted_by_name: 'Amy', purchase_date: '2025-06-01' },
  ]
  assert.deepEqual(M.sortReceipts(rows, 'person').map(r => r.id), ['c', 'b', 'd', 'a'])
  assert.deepEqual(M.sortReceipts(rows, 'purchased_desc').map(r => r.id), ['c', 'a', 'b', 'd'])
  const byTotal = M.sortReceipts([{ id: 1, total: '5' }, { id: 2, total: null }, { id: 3, total: '50' }], 'total_desc')
  assert.deepEqual(byTotal.map(r => r.id), [3, 1, 2])
})

test('toCsv escapes and blocks formula injection', () => {
  const csv = M.toCsv([{ id: 'x', vendor: '=HYPERLINK("evil")', notes: 'line1\nline2', total: -5, payment_method: 'personal', status: 'submitted' }])
  const [header, row] = csv.split('\r\n')
  assert.ok(header.startsWith('Receipt ID,Purchase Date,Time,Vendor'))
  assert.ok(row.includes(`"'=HYPERLINK(""evil"")"`))
  assert.ok(csv.includes('"line1\nline2"'))
  assert.ok(row.includes(',-5,'))
  assert.ok(row.includes('Yes'))
})

test('parseExtractionText tolerates fences and junk', () => {
  const out = parseExtractionText('Here you go:\n```json\n{"vendor":"Fred Meyer","purchase_date":"2026-12-03","purchase_time":"18:22","subtotal":"10.00","tax":0,"total":"$10.00","card_last4":"************4242","category":"Not A Category","items":[{"description":"Paper towels","amount":10}],"legible":true,"is_receipt":true}\n```')
  assert.equal(out.vendor, 'Fred Meyer')
  assert.equal(out.total, 10)
  assert.equal(out.card_last4, '4242')
  assert.equal(out.category, null)
  assert.equal(out.items.length, 1)
  assert.throws(() => parseExtractionText('no json here'))
})

test('extractReceipt sends images and parses the reply', async () => {
  let sent
  const client = { messages: { create: async (req) => { sent = req; return { content: [{ type: 'text', text: '{"vendor":"Costco","total":99.5}' }] } } } }
  const out = await extractReceipt([{ buffer: Buffer.from('img'), content_type: 'image/jpeg' }, { buffer: Buffer.from('%PDF'), content_type: 'application/pdf' }], { client })
  assert.equal(out.vendor, 'Costco')
  assert.equal(sent.messages[0].content[0].type, 'image')
  assert.equal(sent.messages[0].content[1].type, 'document')
  await assert.rejects(extractReceipt([{ buffer: Buffer.from('x'), content_type: 'image/heic' }], { client }))
})

test('ACH is a valid way to pay an invoice', () => {
  assert.equal(M.sanitizePatch({ payment_method: 'ach' }).patch.payment_method, 'ach')
})

test('parseExtractionText keeps the invoice number', () => {
  assert.equal(parseExtractionText('{"vendor":"Sysco","invoice_number":" 88123 ","total":410}').invoice_number, '88123')
})
