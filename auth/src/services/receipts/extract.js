// Claude vision read of a receipt photo/PDF. The JSON parser is pure and
// unit-tested; the SDK call is thin and takes an injected client for tests.
//
// The model only TRANSCRIBES. It never decides anything that matters for the
// books on its own: every value it returns lands as an editable suggestion
// the submitter confirms, and it only fills blanks (see model.mergeExtraction).

const { CATEGORIES } = require('./model')

const MODEL = process.env.RECEIPT_EXTRACTION_MODEL || 'claude-sonnet-5-5'

function getClient() {
  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.MASTERMIND_ANTHROPIC_API_KEY
  if (!apiKey) return null
  const sdk = require('@anthropic-ai/sdk')
  const Anthropic = sdk.default || sdk.Anthropic || sdk
  return new Anthropic({ apiKey })
}

const SYSTEM = [
  'You transcribe purchase receipts AND vendor invoices / bills / order confirmations (often PDFs or',
  'screenshots of emails) for a gym company\'s bookkeeping, and return STRICT JSON only.',
  'Schema: {"vendor":string|null,"purchase_date":"YYYY-MM-DD"|null,"purchase_time":"HH:MM" (24h)|null,',
  '"subtotal":number|null,"tax":number|null,"tip":number|null,"total":number|null,',
  '"card_last4":string|null,"payment_type":string|null,"invoice_number":string|null,"category":string|null,',
  '"items":[{"description":string,"amount":number|null}],"legible":boolean,"is_receipt":boolean}',
  'vendor: the store/business name as printed at the top (not the street address).',
  'purchase_date / purchase_time: when the purchase happened, as printed. Use 24-hour time.',
  'For an invoice use the INVOICE or ORDER date, never the due date or ship date; time is usually null.',
  'invoice_number: the invoice / order / confirmation number if printed, else null.',
  'total: the final amount charged (after tax and tip); on an invoice, the invoice total / amount due',
  '(not a running balance of other invoices). Never invent it; null if unreadable.',
  'card_last4: the last 4 digits of the card if printed (e.g. "XXXXXXXXXXXX1234"); else null.',
  'payment_type: e.g. "Visa", "Mastercard", "Amex", "Debit", "Cash" when printed; else null.',
  'items: up to 25 line items with their amounts, in order. Short descriptions.',
  'category: your best single guess from EXACTLY this list, or null if unsure:',
  CATEGORIES.map(c => '  - ' + c).join('\n'),
  'legible: false if the image is too blurry/cut off to read the total.',
  'is_receipt: false if the image is not a receipt or invoice at all.',
  'Use only what is printed. Do not guess digits. Return ONLY the JSON object, no prose.',
].join('\n')

const num = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[$,\s]/g, ''))
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

function parseExtractionText(text) {
  const s = String(text || '')
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fenced ? fenced[1] : s
  const start = body.indexOf('{'); const end = body.lastIndexOf('}')
  if (start === -1 || end === -1 || end < start) throw new Error('No JSON object found in the reply')
  let obj
  try { obj = JSON.parse(body.slice(start, end + 1)) } catch { throw new Error('Receipt JSON was malformed') }

  const str = (v, max) => (v === null || v === undefined ? null : String(v).trim().slice(0, max) || null)
  const date = str(obj.purchase_date, 10)
  const last4 = obj.card_last4 ? String(obj.card_last4).replace(/\D/g, '').slice(-4) : ''
  return {
    vendor: str(obj.vendor, 200),
    purchase_date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    purchase_time: str(obj.purchase_time, 8),
    subtotal: num(obj.subtotal),
    tax: num(obj.tax),
    tip: num(obj.tip),
    total: num(obj.total),
    card_last4: last4.length === 4 ? last4 : null,
    payment_type: str(obj.payment_type, 40),
    invoice_number: str(obj.invoice_number, 80),
    category: obj.category && CATEGORIES.includes(obj.category) ? obj.category : null,
    items: (Array.isArray(obj.items) ? obj.items : []).slice(0, 25).map(i => ({
      description: str(i && i.description, 120) || '',
      amount: num(i && i.amount),
    })).filter(i => i.description || i.amount != null),
    legible: obj.legible !== false,
    is_receipt: obj.is_receipt !== false,
  }
}

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp'])

/**
 * pages: [{ buffer: Buffer, content_type: string }]
 */
async function extractReceipt(pages, { client } = {}) {
  const c = client || getClient()
  if (!c) throw new Error('Receipt reading is not configured (ANTHROPIC_API_KEY missing)')
  const content = []
  for (const p of pages) {
    const data = Buffer.from(p.buffer).toString('base64')
    if (p.content_type === 'application/pdf') {
      content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } })
    } else if (IMAGE_TYPES.has(p.content_type)) {
      content.push({ type: 'image', source: { type: 'base64', media_type: p.content_type, data } })
    }
  }
  if (!content.length) throw new Error('No readable image (HEIC photos can\'t be read — use JPG/PNG or PDF)')
  content.push({ type: 'text', text: 'Transcribe this receipt or invoice as JSON.' })
  const resp = await c.messages.create({
    model: MODEL, max_tokens: 2000, system: SYSTEM,
    messages: [{ role: 'user', content }],
  })
  const text = (resp.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n')
  return parseExtractionText(text)
}

module.exports = { parseExtractionText, extractReceipt, getClient, MODEL, SYSTEM }
