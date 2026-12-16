// Pure helpers for the Marketing instance's leads, budget targets and email
// sends. No I/O here so it can be unit tested (marketingLeads.test.js).

// ---------- Leads ----------

// Lead Sources' buckets, folded into the three the marketing team talks about.
// 'Facebook' is every Meta lead (Instant Form and paid website clicks alike).
const LEAD_CHANNELS = [
  { key: 'meta', label: 'Meta', sources: ['Facebook'] },
  { key: 'website', label: 'Website', sources: ['Website'] },
  { key: 'walkin', label: 'Walk-in', sources: ['Walk-in / Manual'] },
  { key: 'other', label: 'Other', sources: [] },
]

function channelOf(source) {
  for (const c of LEAD_CHANNELS) if (c.sources.includes(source)) return c.key
  return 'other'
}

function emptyFunnel() { return { leads: 0, tours: 0, trials: 0, won: 0, lost: 0 } }
function addTo(f, r) {
  f.leads++
  if (r.stage_position >= 1) f.tours++
  if (r.stage_position >= 2) f.trials++
  if (r.status === 'won') f.won++
  if (r.status === 'lost' || r.status === 'abandoned') f.lost++
}
function withRates(f) {
  return {
    ...f,
    tour_rate: f.leads ? f.tours / f.leads : null,
    close_rate: f.leads ? f.won / f.leads : null,
  }
}

// "westcoaststrength.com/salem/membership/" -> page path "/salem/membership/".
function pagePath(page) {
  if (!page) return '(no page recorded)'
  const s = String(page).toLowerCase()
  const slash = s.indexOf('/')
  const host = slash < 0 ? s : s.slice(0, slash)
  const path = slash < 0 ? '/' : s.slice(slash)
  // The main site reads as a bare path; any other host (memberservices.,
  // forms., esac.app) keeps its name so it is not mistaken for a site page.
  if (host === 'westcoaststrength.com') return path
  return path === '/' ? host : host + path
}

// What kind of page a website lead came in on: careers and kids pages are not
// membership leads, and the team wants to see that split.
function pageKind(path) {
  const p = String(path || '').toLowerCase()
  if (p.includes('career')) return 'Careers'
  if (p.includes('kid') || p.includes('swim') || p.includes('childcare')) return 'Kids & swim'
  if (p.includes('membership') || p.includes('join') || p.includes('trial') || p.includes('pass')) return 'Membership & trial'
  if (p.includes('contact')) return 'Contact'
  if (p.includes('memberservices')) return 'Member services'
  if (/(^|[/-])pt([/-]|$)/.test(p) || p.includes('personal-training')) return 'Personal training'
  if (p === '(no page recorded)') return 'No page recorded'
  if (/^\/[a-z-]+\/$/.test(p) || p === '/') return 'Club & home pages'
  return 'Other pages'
}

function tally(map, key, r) {
  if (!map.has(key)) map.set(key, emptyFunnel())
  addTo(map.get(key), r)
}
function sortedEntries(map, keyName) {
  return [...map.entries()].map(([k, f]) => ({ [keyName]: k, ...withRates(f) })).sort((a, b) => b.leads - a.leads)
}

// rows: mkt_lead_rows output. prevRows: the same for the comparison window.
function summarizeLeads(rows, prevRows = [], { start, end } = {}) {
  const byChannel = Object.fromEntries(LEAD_CHANNELS.map(c => [c.key, emptyFunnel()]))
  const prevByChannel = Object.fromEntries(LEAD_CHANNELS.map(c => [c.key, emptyFunnel()]))
  const total = emptyFunnel()
  const prevTotal = emptyFunnel()
  const byClub = new Map()
  const daily = new Map()
  const webPages = new Map(), webKinds = new Map(), webClubs = new Map(), webMediums = new Map(), webUtm = new Map()
  const webDaily = new Map()

  for (const r of rows) {
    const ch = channelOf(r.source)
    addTo(byChannel[ch], r)
    addTo(total, r)
    if (!byClub.has(r.club)) byClub.set(r.club, Object.fromEntries(LEAD_CHANNELS.map(c => [c.key, 0]).concat([['total', 0]])))
    const c = byClub.get(r.club); c[ch]++; c.total++
    const d = String(r.lead_day).slice(0, 10)
    if (!daily.has(d)) daily.set(d, Object.fromEntries(LEAD_CHANNELS.map(x => [x.key, 0])))
    daily.get(d)[ch]++
    if (ch === 'website') {
      const path = pagePath(r.page)
      tally(webPages, path, r)
      tally(webKinds, pageKind(path), r)
      tally(webClubs, r.club, r)
      tally(webMediums, r.medium || 'Unknown', r)
      if (r.utm_source || r.utm_campaign) tally(webUtm, [r.utm_source || '—', r.utm_campaign || '—'].join(' / '), r)
      webDaily.set(d, (webDaily.get(d) || 0) + 1)
    }
  }
  for (const r of prevRows) { addTo(prevByChannel[channelOf(r.source)], r); addTo(prevTotal, r) }

  // Every day of the window, zero-filled, so the chart has no gaps.
  const days = []
  if (start && end) {
    for (let t = Date.parse(start + 'T12:00:00Z'); t <= Date.parse(end + 'T12:00:00Z'); t += 86400000) days.push(new Date(t).toISOString().slice(0, 10))
  } else days.push(...[...daily.keys()].sort())

  return {
    channels: LEAD_CHANNELS.map(c => ({
      key: c.key, label: c.label,
      ...withRates(byChannel[c.key]),
      prev: withRates(prevByChannel[c.key]),
      share: total.leads ? byChannel[c.key].leads / total.leads : 0,
    })),
    total: { ...withRates(total), prev: withRates(prevTotal) },
    byClub: [...byClub.entries()].map(([club, v]) => ({ club, ...v })).sort((a, b) => b.total - a.total),
    daily: days.map(d => ({ day: d, ...(daily.get(d) || Object.fromEntries(LEAD_CHANNELS.map(x => [x.key, 0]))) })),
    website: {
      ...withRates(byChannel.website),
      prev: withRates(prevByChannel.website),
      pages: sortedEntries(webPages, 'page').slice(0, 60),
      kinds: sortedEntries(webKinds, 'kind'),
      clubs: sortedEntries(webClubs, 'club'),
      mediums: sortedEntries(webMediums, 'medium'),
      utm: sortedEntries(webUtm, 'utm').slice(0, 40),
      daily: days.map(d => ({ day: d, leads: webDaily.get(d) || 0 })),
    },
  }
}

// VIP guest passes (GoHighLevel "VIP Pipeline"), kept apart from the lead
// channels so the lead total still matches Lead Sources. Position 1+ is
// "Pass Redeemed"; won means the guest joined.
function summarizeVip(rows, prevRows = [], { start, end } = {}) {
  const f = list => {
    const o = { leads: 0, redeemed: 0, won: 0 }
    for (const r of list) { o.leads++; if (r.stage_position >= 1) o.redeemed++; if (r.status === 'won') o.won++ }
    return { ...o, redeem_rate: o.leads ? o.redeemed / o.leads : null, close_rate: o.leads ? o.won / o.leads : null }
  }
  const byClub = new Map(), daily = new Map()
  for (const r of rows) {
    if (!byClub.has(r.club)) byClub.set(r.club, [])
    byClub.get(r.club).push(r)
    const d = String(r.lead_day).slice(0, 10)
    daily.set(d, (daily.get(d) || 0) + 1)
  }
  const days = []
  if (start && end) for (let t = Date.parse(start + 'T12:00:00Z'); t <= Date.parse(end + 'T12:00:00Z'); t += 86400000) days.push(new Date(t).toISOString().slice(0, 10))
  return {
    ...f(rows), prev: f(prevRows),
    byClub: [...byClub.entries()].map(([club, list]) => ({ club, ...f(list) })).sort((a, b) => b.leads - a.leads),
    daily: days.map(d => ({ day: d, vip: daily.get(d) || 0 })),
  }
}

// The window of the same length right before [start, end].
function priorWindow(start, end) {
  const s = Date.parse(start + 'T00:00:00Z'), e = Date.parse(end + 'T00:00:00Z')
  const len = Math.round((e - s) / 86400000) + 1
  const pe = new Date(s - 86400000), ps = new Date(s - len * 86400000)
  return { start: ps.toISOString().slice(0, 10), end: pe.toISOString().slice(0, 10) }
}

// ---------- Budget targets ----------

// targets: mkt_budget_targets rows for one year. Returns the numbers and every
// place the layers disagree, so Admin can show what still needs balancing.
function reconcileTargets(targets, { categories = [], clubs = [] } = {}) {
  const get = (dim, key) => Number(targets.find(t => t.dimension === dim && t.key === key)?.amount || 0)
  const total = get('total', 'all')
  const clubKeys = ['all', ...clubs]
  const club = Object.fromEntries(clubKeys.map(k => [k, get('club', k)]))
  const category = Object.fromEntries(categories.map(k => [k, get('category', k)]))
  const cell = {}
  for (const t of targets) if (t.dimension === 'cell') cell[t.key] = Number(t.amount || 0)
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0)
  const clubSum = sum(club), categorySum = sum(category), cellSum = sum(cell)
  const cellByClub = Object.fromEntries(clubKeys.map(k => [k, 0]))
  const cellByCategory = Object.fromEntries(categories.map(k => [k, 0]))
  for (const [k, v] of Object.entries(cell)) {
    const [cat, cl] = k.split('|')
    if (cl in cellByClub) cellByClub[cl] += v
    if (cat in cellByCategory) cellByCategory[cat] += v
  }
  const issues = []
  const off = (a, b) => Math.abs(a - b) > 0.5
  if (total && clubSum && off(total, clubSum)) issues.push(`Club budgets add up to ${round2(clubSum)}, the total is ${round2(total)}`)
  if (total && categorySum && off(total, categorySum)) issues.push(`Category budgets add up to ${round2(categorySum)}, the total is ${round2(total)}`)
  if (total && cellSum && off(total, cellSum)) issues.push(`The category × club grid adds up to ${round2(cellSum)}, the total is ${round2(total)}`)
  for (const k of clubKeys) if (club[k] && cellSum && off(club[k], cellByClub[k])) issues.push(`${k === 'all' ? 'Corporate' : k}: grid has ${round2(cellByClub[k])}, its budget is ${round2(club[k])}`)
  for (const k of categories) if (category[k] && cellSum && off(category[k], cellByCategory[k])) issues.push(`${k}: grid has ${round2(cellByCategory[k])}, its budget is ${round2(category[k])}`)
  return {
    total, club, category, cell, clubSum: round2(clubSum), categorySum: round2(categorySum), cellSum: round2(cellSum),
    cellByClub, cellByCategory,
    unallocated: total ? round2(total - (cellSum || Math.max(clubSum, categorySum))) : 0,
    issues,
  }
}

// Spread an annual grid into 12 monthly plan lines. weights: 12 numbers
// (seasonality); even when missing. Cents are kept whole and the rounding
// remainder lands in December so each cell's months add up exactly.
function spreadAnnual(cell, year, weights) {
  const w = Array.isArray(weights) && weights.length === 12 && weights.some(x => Number(x) > 0)
    ? weights.map(x => Math.max(0, Number(x) || 0)) : Array(12).fill(1)
  const wsum = w.reduce((a, b) => a + b, 0)
  const lines = []
  for (const [key, annual] of Object.entries(cell)) {
    const [category, location_slug] = key.split('|')
    const cents = Math.round(Number(annual || 0) * 100)
    let used = 0
    for (let m = 0; m < 12; m++) {
      const part = m === 11 ? cents - used : Math.floor(cents * w[m] / wsum)
      used += part
      lines.push({ month: `${year}-${String(m + 1).padStart(2, '0')}`, category, location_slug, amount: part / 100 })
    }
  }
  return lines
}

// ---------- Email ----------

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

// {{first_name}} / {{ first_name | there }} with an optional fallback.
function personalize(text, vars) {
  return String(text || '').replace(/\{\{\s*([a-z_]+)\s*(?:\|\s*([^}]*?)\s*)?\}\}/gi, (_, k, fb) => {
    const v = vars[k.toLowerCase()]
    return escapeHtml(v != null && String(v).trim() ? v : (fb ?? ''))
  })
}

// Merge fields the editor offers. Subjects take them too (as plain text).
const MERGE_FIELDS = ['first_name', 'email', 'club']
function renderSubject(text, vars) {
  return String(text || '').replace(/\{\{\s*([a-z_]+)\s*(?:\|\s*([^}]*?)\s*)?\}\}/gi, (_, k, fb) => {
    const v = vars[k.toLowerCase()]
    return v != null && String(v).trim() ? String(v).trim() : (fb ?? '')
  }).replace(/\s+/g, ' ').trim()
}

// The finished HTML for one recipient: personalized, a hidden preheader, and
// an unsubscribe footer that every send carries (it cannot be turned off).
function renderEmail({ html, preheader }, vars, unsubscribeUrl) {
  // The portal's builder keeps its blocks in a leading comment; mail never needs it.
  const body = personalize(String(html || '').replace(/^<!--wcs-blocks:[A-Za-z0-9+/=]*-->/, ''), vars)
  const pre = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(personalize(preheader, vars))}</div>`
    : ''
  const footer = `<div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e5e5;font:12px/1.5 Arial,sans-serif;color:#888;text-align:center">`
    + `You are getting this because you're part of the West Coast Strength community.<br>`
    + `<a href="${escapeHtml(unsubscribeUrl)}" style="color:#888">Unsubscribe from these emails</a></div>`
  return pre + body + footer
}

// Is this GHL contact OK to email? Returns null when yes, else why not.
function skipReason(contact) {
  if (!contact) return 'missing'
  const email = String(contact.email || '').trim()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'no email'
  if (contact.dnd === true) return 'do not disturb'
  const st = contact.dndSettings?.Email?.status
  if (st === 'active' || st === 'permanent') return 'unsubscribed from email'
  return null
}

function hasAnyTag(contact, tags) {
  if (!tags?.length) return true
  const have = new Set((contact.tags || []).map(t => String(t).toLowerCase()))
  return tags.some(t => have.has(String(t).toLowerCase()))
}
function hasNoTag(contact, tags) {
  if (!tags?.length) return true
  const have = new Set((contact.tags || []).map(t => String(t).toLowerCase()))
  return !tags.some(t => have.has(String(t).toLowerCase()))
}

// GHL message status -> the funnel step it proves. Opened implies delivered,
// clicked implies opened.
const DELIVERY_RANK = { pending: 0, queued: 0, scheduled: 0, sent: 1, delivered: 2, read: 3, opened: 3, clicked: 4 }
const DELIVERY_FAIL = new Set(['failed', 'undelivered'])
function emailStats(recipients) {
  const s = { recipients: recipients.length, sent: 0, failed: 0, skipped: 0, queued: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0 }
  for (const r of recipients) {
    if (r.status === 'sent') s.sent++
    else if (r.status === 'failed') s.failed++
    else if (r.status === 'skipped') s.skipped++
    else s.queued++
    if (r.unsubscribed_at) s.unsubscribed++
    const d = String(r.delivery_status || '').toLowerCase()
    if (DELIVERY_FAIL.has(d)) s.bounced++
    const rank = DELIVERY_RANK[d] ?? (r.status === 'sent' ? 1 : -1)
    if (rank >= 2) s.delivered++
    if (rank >= 3) s.opened++
    if (rank >= 4) s.clicked++
  }
  const base = s.delivered || s.sent
  return {
    ...s,
    open_rate: base ? s.opened / base : null,
    click_rate: base ? s.clicked / base : null,
    bounce_rate: s.sent ? s.bounced / s.sent : null,
    unsubscribe_rate: s.sent ? s.unsubscribed / s.sent : null,
  }
}

function round2(n) { return Math.round(Number(n || 0) * 100) / 100 }

module.exports = {
  MERGE_FIELDS, renderSubject,
  LEAD_CHANNELS, channelOf, summarizeLeads, summarizeVip, priorWindow, pagePath, pageKind,
  reconcileTargets, spreadAnnual,
  escapeHtml, personalize, renderEmail, skipReason, hasAnyTag, hasNoTag, emailStats,
}
