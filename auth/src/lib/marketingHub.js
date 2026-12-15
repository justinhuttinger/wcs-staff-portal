// Pure helpers for the Marketing instance (/marketing-hub). No I/O here, so
// everything is unit-tested in marketingHub.test.js.
'use strict'

const CATEGORIES = [
  'Paid Social (Meta)', 'Paid Search (Google)', 'Print', 'Photo & Video', 'Design & Creative',
  'Agency & Freelance', 'Software & Tools', 'Events & Sponsorships', 'Promo & Swag',
  'Radio / TV / Outdoor', 'Influencers', 'Website & SEO', 'Email & SMS', 'Other',
]
const META_CATEGORY = 'Paid Social (Meta)'
const GOOGLE_CATEGORY = 'Paid Search (Google)'

const EVENT_KINDS = ['campaign', 'social_post', 'email', 'sms', 'promo', 'event', 'photo_shoot', 'video_shoot', 'print', 'ad_launch', 'blog', 'deadline', 'meeting', 'holiday', 'other']
const EVENT_STATUSES = ['idea', 'planned', 'in_progress', 'scheduled', 'live', 'done', 'cancelled']
const CHANNELS = ['meta', 'instagram', 'facebook', 'google', 'tiktok', 'youtube', 'email', 'sms', 'web', 'print', 'in_club', 'radio', 'outdoor', 'other']

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100

// Which club an ad campaign belongs to, from its name. Longest club name wins
// so "West Salem" would beat "Salem". No match = 'all' (corporate / shared).
function attributeClub(name, clubs) {
  const n = String(name || '').toLowerCase()
  let best = null
  for (const c of clubs || []) {
    for (const label of [c.name, c.slug].filter(Boolean)) {
      const l = String(label).toLowerCase()
      if (l && n.includes(l) && (!best || l.length > best.len)) best = { slug: c.slug, len: l.length }
    }
  }
  return best ? best.slug : 'all'
}

// ---------- Recurrence ----------

const DAY = 86400000
function addMonths(d, n) {
  const r = new Date(d)
  const day = r.getUTCDate()
  r.setUTCDate(1)
  r.setUTCMonth(r.getUTCMonth() + n)
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate()
  r.setUTCDate(Math.min(day, last))
  return r
}

// Expand one event into the occurrences that overlap [from, to). A plain event
// comes back as itself when it overlaps. Each occurrence keeps the event's
// fields with its own starts_at/ends_at and an occurrence key.
function expandEvent(ev, from, to, maxOccurrences = 500) {
  const start = new Date(ev.starts_at)
  const end = ev.ends_at ? new Date(ev.ends_at) : start
  const dur = Math.max(0, end - start)
  const fromT = new Date(from).getTime()
  const toT = new Date(to).getTime()
  const overlaps = (s) => s.getTime() < toT && s.getTime() + dur >= fromT
  const r = ev.recurrence
  const series = { series_starts_at: ev.starts_at, series_ends_at: ev.ends_at || null }
  if (!r || !r.freq) return overlaps(start) ? [{ ...ev, ...series, occurrence: ev.starts_at }] : []
  const interval = Math.max(1, Math.min(365, parseInt(r.interval, 10) || 1))
  const until = r.until ? new Date(String(r.until).length === 10 ? r.until + 'T23:59:59Z' : r.until).getTime() : Infinity
  const count = r.count ? Math.max(1, parseInt(r.count, 10)) : Infinity
  const out = []
  for (let i = 0, n = 0; n < count && i < 5000; i++, n++) {
    let s
    if (r.freq === 'daily') s = new Date(start.getTime() + i * interval * DAY)
    else if (r.freq === 'weekly') s = new Date(start.getTime() + i * interval * 7 * DAY)
    else if (r.freq === 'monthly') s = addMonths(start, i * interval)
    else if (r.freq === 'yearly') s = addMonths(start, i * interval * 12)
    else break
    if (s.getTime() > until || s.getTime() >= toT) break
    if (overlaps(s)) {
      out.push({ ...ev, ...series, starts_at: s.toISOString(), ends_at: ev.ends_at ? new Date(s.getTime() + dur).toISOString() : null, occurrence: s.toISOString() })
      if (out.length >= maxOccurrences) break
    }
  }
  return out
}

// ---------- CSV import ----------

// Split one CSV line, honouring quotes.
function splitCsvLine(line) {
  const out = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') q = false
      else cur += ch
    } else if (ch === '"') q = true
    else if (ch === ',') { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out.map(s => s.trim())
}

const HEADER_ALIASES = {
  spent_on: ['date', 'spent on', 'spent_on', 'paid on', 'transaction date'],
  payee: ['payee', 'vendor', 'paid to', 'who', 'merchant'],
  description: ['description', 'for', 'what', 'memo', 'details'],
  amount: ['amount', 'cost', 'total', 'paid', 'price'],
  category: ['category', 'type'],
  location: ['club', 'location', 'gym'],
  channel: ['channel'],
  payment_method: ['payment method', 'payment', 'method', 'card'],
  invoice_ref: ['invoice', 'invoice #', 'reference', 'ref'],
}

function normDate(s) {
  const v = String(s || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3]
    return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
  }
  return null
}

function normAmount(s) {
  const v = String(s || '').replace(/[$,\s]/g, '')
  const neg = /^\(.*\)$/.test(v)
  const n = parseFloat(v.replace(/[()]/g, ''))
  if (!Number.isFinite(n)) return null
  return round2(neg ? -n : Math.abs(n))
}

function matchCategory(v) {
  const s = String(v || '').trim().toLowerCase()
  if (!s) return 'Other'
  const exact = CATEGORIES.find(c => c.toLowerCase() === s)
  if (exact) return exact
  if (/meta|facebook|instagram/.test(s)) return META_CATEGORY
  if (/google|search|ppc/.test(s)) return GOOGLE_CATEGORY
  if (/photo|video|film|shoot/.test(s)) return 'Photo & Video'
  if (/design|graphic|creative/.test(s)) return 'Design & Creative'
  if (/print|flyer|banner|sign/.test(s)) return 'Print'
  const partial = CATEGORIES.find(c => c.toLowerCase().split(/[^a-z]+/).some(w => w.length > 3 && s.includes(w)))
  return partial || 'Other'
}

function matchClub(v, clubs) {
  const s = String(v || '').trim().toLowerCase()
  if (!s || s === 'all' || s === 'corporate') return 'all'
  const c = (clubs || []).find(c => c.slug.toLowerCase() === s || c.name.toLowerCase() === s)
  return c ? c.slug : 'all'
}

// CSV text -> { rows, errors }. Needs at least date, payee and amount columns.
function parseExpenseCsv(text, clubs) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim())
  if (lines.length < 2) return { rows: [], errors: ['The file needs a header row and at least one expense'] }
  const header = splitCsvLine(lines[0]).map(h => h.toLowerCase())
  const col = {}
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const i = header.findIndex(h => aliases.includes(h))
    if (i >= 0) col[field] = i
  }
  const need = ['spent_on', 'payee', 'amount'].filter(f => col[f] == null)
  if (need.length) return { rows: [], errors: [`Missing column(s): ${need.map(f => HEADER_ALIASES[f][0]).join(', ')}`] }
  const rows = []
  const errors = []
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i])
    const get = (f) => (col[f] != null ? cells[col[f]] : '')
    const spent_on = normDate(get('spent_on'))
    const amount = normAmount(get('amount'))
    const payee = get('payee')
    if (!spent_on || amount == null || !payee) { errors.push(`Row ${i + 1}: needs a date, payee and amount`); continue }
    rows.push({
      spent_on, payee: payee.slice(0, 200), amount,
      description: (get('description') || '').slice(0, 2000) || null,
      category: matchCategory(get('category')),
      location_slug: matchClub(get('location'), clubs),
      channel: (get('channel') || '').slice(0, 60) || null,
      payment_method: (get('payment_method') || '').slice(0, 60) || null,
      invoice_ref: (get('invoice_ref') || '').slice(0, 120) || null,
      source: 'csv',
    })
  }
  return { rows, errors }
}

// ---------- Budget roll-up ----------

// budget: [{ month: 'YYYY-MM-01', category, location_slug, amount }]
// actual: [{ month: 'YYYY-MM', category, location_slug, amount, source }]
// -> totals by category, by club, by month and by category x club.
function summarize(budget, actual) {
  const blank = () => ({ budget: 0, actual: 0 })
  const add = (map, key, field, amt) => {
    if (!map[key]) map[key] = blank()
    map[key][field] = round2(map[key][field] + Number(amt || 0))
  }
  const byCategory = {}, byClub = {}, byMonth = {}, grid = {}, bySource = {}
  for (const b of budget || []) {
    const m = String(b.month).slice(0, 7)
    add(byCategory, b.category, 'budget', b.amount)
    add(byClub, b.location_slug || 'all', 'budget', b.amount)
    add(byMonth, m, 'budget', b.amount)
    add(grid, `${b.category}|${b.location_slug || 'all'}`, 'budget', b.amount)
  }
  for (const a of actual || []) {
    const m = String(a.month).slice(0, 7)
    add(byCategory, a.category, 'actual', a.amount)
    add(byClub, a.location_slug || 'all', 'actual', a.amount)
    add(byMonth, m, 'actual', a.amount)
    add(grid, `${a.category}|${a.location_slug || 'all'}`, 'actual', a.amount)
    add(bySource, a.source || 'manual', 'actual', a.amount)
  }
  const total = Object.values(byMonth).reduce((t, v) => ({ budget: round2(t.budget + v.budget), actual: round2(t.actual + v.actual) }), blank())
  return { total, byCategory, byClub, byMonth, grid, bySource }
}

// Months (YYYY-MM) from start to end inclusive.
function monthsBetween(start, end) {
  const out = []
  let [y, m] = String(start).slice(0, 7).split('-').map(Number)
  const [ey, em] = String(end).slice(0, 7).split('-').map(Number)
  for (let i = 0; i < 120 && (y < ey || (y === ey && m <= em)); i++) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m++; if (m > 12) { m = 1; y++ }
  }
  return out
}

// ---------- Copy generator ----------

const COPY_FORMATS = {
  meta_ad: { label: 'Meta ad', fields: { primary_text: 'Primary text (125 chars shows before "See more")', headline: 'Headline, 40 characters max', description: 'Description, 30 characters max' }, limits: { headline: 40, description: 30 } },
  google_rsa: { label: 'Google responsive search ad', fields: { headlines: 'Array of 15 headlines, each 30 characters max', descriptions: 'Array of 4 descriptions, each 90 characters max' }, limits: { headlines: 30, descriptions: 90 } },
  instagram_caption: { label: 'Instagram caption', fields: { caption: 'Caption with line breaks', hashtags: 'Array of up to 10 hashtags without #' } },
  facebook_post: { label: 'Facebook post', fields: { post: 'Post text' } },
  tiktok_script: { label: 'TikTok / Reel script', fields: { hook: 'First 2 seconds on-screen hook', script: 'Shot-by-shot script', caption: 'Caption' } },
  email: { label: 'Email', fields: { subject: 'Subject line, 50 characters max', preheader: 'Preheader, 90 characters max', body: 'Email body in plain text with short paragraphs', cta: 'Button text' }, limits: { subject: 50, preheader: 90 } },
  sms: { label: 'SMS', fields: { message: 'Text message, 160 characters max including the opt-out "Reply STOP to opt out"' }, limits: { message: 160 } },
  flyer: { label: 'Flyer / print', fields: { headline: 'Headline', subhead: 'Subhead', body: 'Short body', cta: 'Call to action' } },
  landing_page: { label: 'Landing page', fields: { hero_headline: 'Hero headline', hero_sub: 'Hero subhead', sections: 'Array of {heading, body}', cta: 'Button text' } },
  blog_outline: { label: 'Blog outline', fields: { title: 'Title', meta_description: 'Meta description, 155 characters max', outline: 'Array of section headings with one-line notes' }, limits: { meta_description: 155 } },
  google_business_post: { label: 'Google Business post', fields: { post: 'Post, 1500 characters max', cta: 'Button type, e.g. Learn more' } },
  in_club_signage: { label: 'In-club signage', fields: { headline: 'Headline, 6 words max', body: 'One line' } },
}

// Over-limit strings in one variation, so the UI can flag them.
function overLimits(format, variation) {
  const limits = COPY_FORMATS[format]?.limits || {}
  const out = []
  for (const [field, max] of Object.entries(limits)) {
    const v = variation?.[field]
    const list = Array.isArray(v) ? v : [v]
    list.forEach((s, i) => { if (typeof s === 'string' && s.length > max) out.push({ field, index: Array.isArray(v) ? i : null, length: s.length, max }) })
  }
  return out
}

function listText(arr) { return (arr || []).filter(Boolean).map(s => `- ${s}`).join('\n') }

// The system prompt: the brand voice. Kept stable per voice so it caches.
function voiceSystemPrompt(voice) {
  const v = voice || {}
  return [
    'You write marketing copy for West Coast Strength, a group of gyms in Oregon.',
    'Write in the brand voice below. It matters more than cleverness: copy that sounds off-brand is a failure even if it is catchy.',
    '',
    `# Brand voice: ${v.name || 'West Coast Strength'}`,
    v.summary ? `## Who we are\n${v.summary}` : '',
    v.audience ? `## Who we talk to\n${v.audience}` : '',
    v.personality?.length ? `## Personality\n${listText(v.personality)}` : '',
    v.do_list?.length ? `## Always\n${listText(v.do_list)}` : '',
    v.dont_list?.length ? `## Never\n${listText(v.dont_list)}` : '',
    v.vocabulary?.length ? `## Words and phrases we use\n${listText(v.vocabulary)}` : '',
    v.banned_words?.length ? `## Words we never use\n${listText(v.banned_words)}` : '',
    v.sample_copy ? `## Copy that sounds like us\n${v.sample_copy}` : '',
    v.notes ? `## Other notes\n${v.notes}` : '',
    '',
    'Respect every character limit exactly; count characters before you answer. Do not invent prices, dates or offers that are not in the brief.',
  ].filter(s => s !== '').join('\n\n')
}

function briefPrompt(format, brief, variations) {
  const f = COPY_FORMATS[format]
  const b = brief || {}
  const lines = [
    `Write ${variations} distinct variation(s) of: ${f.label}.`,
    b.goal && `Goal: ${b.goal}`,
    b.offer && `Offer: ${b.offer}`,
    b.club && `Club: ${b.club}`,
    b.audience && `Audience for this piece: ${b.audience}`,
    b.cta && `Call to action: ${b.cta}`,
    b.tone && `Tone adjustment for this piece: ${b.tone}`,
    b.keywords && `Work in: ${b.keywords}`,
    b.details && `Details:\n${b.details}`,
    '',
    'Each variation has these fields:',
    ...Object.entries(f.fields).map(([k, d]) => `- ${k}: ${d}`),
    '- angle: a few words naming the creative angle of this variation',
  ]
  return lines.filter(l => l !== undefined && l !== null && l !== false).join('\n')
}

// JSON schema for structured output: { variations: [ {...fields, angle} ] }.
function outputSchema(format) {
  const f = COPY_FORMATS[format]
  const props = { angle: { type: 'string' } }
  for (const k of Object.keys(f.fields)) {
    if (['headlines', 'descriptions', 'hashtags', 'outline'].includes(k)) props[k] = { type: 'array', items: { type: 'string' } }
    else if (k === 'sections') props[k] = { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, body: { type: 'string' } }, required: ['heading', 'body'], additionalProperties: false } }
    else props[k] = { type: 'string' }
  }
  return {
    type: 'object',
    properties: {
      variations: { type: 'array', items: { type: 'object', properties: props, required: Object.keys(props), additionalProperties: false } },
    },
    required: ['variations'],
    additionalProperties: false,
  }
}

module.exports = {
  CATEGORIES, META_CATEGORY, GOOGLE_CATEGORY, EVENT_KINDS, EVENT_STATUSES, CHANNELS, COPY_FORMATS,
  attributeClub, expandEvent, splitCsvLine, parseExpenseCsv, normDate, normAmount, matchCategory,
  summarize, monthsBetween, overLimits, voiceSystemPrompt, briefPrompt, outputSchema, round2,
}
