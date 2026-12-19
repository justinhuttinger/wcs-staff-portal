'use strict'

// Pure helpers for HR compensation packages: clean up what the form sends and
// turn a saved package into the HTML that PDFShift renders. No express or
// supabase here, so it can be unit-tested on its own.

const { TYPES, EMPLOYMENT_TYPES, getTemplate, minimumWageFor } = require('../config/compensationTemplates')

const MAX_ITEMS = 40
const MAX_BONUSES = 20
const MAX_TIERS = 10

function str(v, max = 500) {
  if (v == null) return ''
  return String(v).trim().slice(0, max)
}

function num(v) {
  if (v === '' || v == null) return null
  const n = Number(String(v).replace(/[$,%\s]/g, ''))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

// Sliding-scale tiers: whole-number thresholds, ascending, no repeats.
// Returns { tiers } or { error }.
function cleanTiers(raw, label, mustBeComplete) {
  const list = Array.isArray(raw) ? raw.slice(0, MAX_TIERS) : []
  const tiers = list
    .filter(t => t && typeof t === 'object')
    .map(t => ({ from: Number.parseInt(t.from, 10), rate: num(t.rate) }))
  if (!mustBeComplete) return { tiers: tiers.filter(t => Number.isFinite(t.from)) }
  if (tiers.length === 0) return { error: `Add at least one tier to "${label}"` }
  for (const [i, t] of tiers.entries()) {
    if (!Number.isFinite(t.from) || t.from < 1) return { error: `Every tier in "${label}" needs a starting session count` }
    if (t.rate == null) return { error: `Enter a rate for every tier in "${label}"` }
    if (i > 0 && t.from <= tiers[i - 1].from) return { error: `Tiers in "${label}" must go up: each starts above the one before` }
  }
  return { tiers }
}

function isoDate(v) {
  const s = str(v, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null
}

function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Validate and clean a package submission. Returns { value } or { error }.
 * Line items keep their included flag so the saved package is a full record
 * of what was offered and what was left off; only included ones print.
 */
function normalizePackage(input = {}) {
  const template = getTemplate(input.role_type)
  if (!template) return { error: 'Choose a position type' }

  const employee_name = str(input.employee_name, 200)
  if (!employee_name) return { error: 'employee_name is required' }

  const effective_date = isoDate(input.effective_date)
  const minWage = minimumWageFor(input.location_slug, effective_date)

  const rawItems = Array.isArray(input.items) ? input.items.slice(0, MAX_ITEMS) : []
  const items = []
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue
    const label = str(raw.label, 120)
    if (!label) continue
    const type = TYPES.includes(raw.type) ? raw.type : 'text'
    const templateItem = template.items.find(t => t.key === raw.key)
    const required = !!templateItem?.required
    const item = {
      key: str(raw.key, 60) || null,
      label,
      type,
      amount: type === 'text' || type === 'tiered' ? null : num(raw.amount),
      unit: str(raw.unit, 80),
      details: str(raw.details, 1000),
      included: required ? true : raw.included !== false,
      // Recorded so the file shows which terms were changed from the standard.
      edited: !!raw.edited,
      custom: !templateItem,
      base: !!templateItem?.base,
    }
    if (type === 'tiered') {
      const { tiers, error } = cleanTiers(raw.tiers, label, item.included)
      if (error) return { error }
      item.tiers = tiers
      item.period = str(raw.period, 40) || 'pay period'
    } else if (item.included && type !== 'text' && item.amount == null) {
      return { error: `Enter an amount for "${label}" or leave it off` }
    }
    // Allowed, but recorded: the manager was warned it is under the minimum.
    if (type === 'hourly' && item.amount != null && item.amount < minWage.rate) {
      item.below_minimum_wage = minWage.rate
    }
    items.push(item)
  }
  if (template.items.some(t => t.base) && !items.some(i => i.included && i.base)) {
    return { error: 'Switch on base pay (an hourly wage or a salary)' }
  }
  if (!items.some(i => i.included)) return { error: 'The package needs at least one pay item' }

  const rawBonuses = Array.isArray(input.bonuses) ? input.bonuses.slice(0, MAX_BONUSES) : []
  const bonuses = []
  for (const raw of rawBonuses) {
    if (!raw || typeof raw !== 'object' || raw.included === false) continue
    const title = str(raw.title, 120)
    const how_earned = str(raw.how_earned, 2000)
    if (!title && !how_earned) continue
    if (!title) return { error: 'Every bonus needs a name' }
    if (!how_earned) return { error: `Describe how "${title}" is earned` }
    if (!str(raw.frequency)) return { error: `Choose how often "${title}" is paid out` }
    bonuses.push({
      title,
      amount: str(raw.amount, 80),
      frequency: str(raw.frequency, 60),
      how_earned,
    })
  }

  const employment_type = EMPLOYMENT_TYPES.includes(input.employment_type)
    ? input.employment_type
    : template.defaultEmploymentType

  const manager_signature = typeof input.manager_signature === 'string'
    && input.manager_signature.startsWith('data:image/')
    && input.manager_signature.length < 500_000
    ? input.manager_signature
    : null

  return {
    value: {
      role_type: template.key,
      employee_name,
      worker_id: str(input.worker_id, 100) || null,
      employee_email: str(input.employee_email, 200) || null,
      position_title: str(input.position_title, 120) || template.defaultTitle,
      employment_type,
      effective_date,
      items,
      bonuses,
      notes: str(input.notes, 4000) || null,
      terms: str(input.terms, 4000) || null,
      manager_signature,
    },
  }
}

const usd = (n, digits) => '$' + Number(n).toLocaleString('en-US', {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
})

/** How a line item's amount reads on the package. '' for text items. */
function formatAmount(item) {
  if (item.type === 'tiered') return 'Sliding scale'
  if (item.type === 'text' || item.amount == null) return ''
  switch (item.type) {
    case 'hourly': return `${usd(item.amount, 2)} / hour`
    case 'salary': return `${usd(item.amount, 0)} / year`
    case 'flat': return item.unit ? `${usd(item.amount, 2)} per ${item.unit}` : usd(item.amount, 2)
    case 'percent': return item.unit ? `${item.amount}% of ${item.unit}` : `${item.amount}%`
    default: return ''
  }
}

/** Sliding-scale rows for print: [{ range: '10-19 sessions', rate: '$28.00' }]. */
/** "session serviced" -> "sessions serviced"; "class" -> "classes". */
function pluralUnit(unit) {
  const [first, ...rest] = String(unit).split(' ')
  const plural = /(s|x|ch|sh)$/i.test(first) ? `${first}es` : `${first}s`
  return [plural, ...rest].join(' ')
}

function tierRows(item) {
  const tiers = (item.tiers || []).filter(t => t.rate != null)
  const unit = pluralUnit(item.unit || 'session')
  return tiers.map((t, i) => {
    const next = tiers[i + 1]
    const range = next ? (next.from - 1 > t.from ? `${t.from}-${next.from - 1}` : `${t.from}`) : `${t.from}+`
    return { range: `${range} ${unit}`, rate: `${usd(t.rate, 2)} each` }
  })
}

function longDate(d) {
  if (!d) return ''
  // Date-only strings are midnight UTC; print them as the calendar date.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T12:00:00Z') : new Date(d)
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Los_Angeles' })
}

function clubName(slug) {
  if (!slug) return ''
  return slug.charAt(0).toUpperCase() + slug.slice(1)
}

// For a CSS string literal (the page footer). < and > are hex-escaped so a
// typed name can never close the <style> block it sits in.
const cssStr = (v) => String(v ?? '')
  .replace(/[\r\n]+/g, ' ')
  .replace(/[\\"]/g, '\\$&')
  .replace(/</g, '\\3C ').replace(/>/g, '\\3E ')

// Same look as the New Hire Training Packet (portal/src/lib/newHirePacket.js):
// Anton display type over Archivo, the badge header on a heavy black rule,
// red micro-labels, black-ruled section heads and red-ruled callouts.
const PACKAGE_CSS = `
@page { size: letter; margin: 0.45in 0.5in 0.55in;
  @bottom-left { content: "__FOOTER__"; font: 700 6.5pt Archivo, Arial, sans-serif; letter-spacing: .18em; text-transform: uppercase; color: #9A9AA1; }
  @bottom-right { content: counter(page); font: 400 11pt Anton, sans-serif; color: #0D0D0D; }
}
:root { --red: #FF0000; --ink: #0D0D0D; --paper: #fff; --s800: #2A2A2E; --s600: #56565D;
  --s400: #9A9AA1; --s300: #C2C2C7; --s200: #DEDEE2; --s50: #F8F8F9;
  --disp: Anton, "Arial Narrow", sans-serif; --body: Archivo, "Helvetica Neue", Arial, sans-serif; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font: 500 9.4pt/1.42 var(--body); color: var(--ink); background: #fff; }
b { font-weight: 700; }
h1, h2, h3 { font-family: var(--disp); font-weight: 400; text-transform: uppercase; letter-spacing: .01em; line-height: .95; }
header.top { display: flex; align-items: center; gap: 18pt; padding-bottom: 14pt; border-bottom: 4pt solid var(--ink); }
header.top .badge { width: 1.05in; }
header.top h1 { font-size: 34pt; line-height: .92; }
.cgrid { display: grid; grid-template-columns: 1.3fr .9fr 1.4fr 1.1fr; border-bottom: .75pt solid var(--s300); margin: 0 0 20pt; }
.cell { padding: 9pt 8pt 10pt 0; }
.cell + .cell { padding-left: 8pt; border-left: .75pt solid var(--s300); }
.cell span { display: block; font: 700 6pt/1 var(--body); letter-spacing: .2em; text-transform: uppercase; color: var(--red); }
.cell b { display: block; font: 400 14pt/1.05 var(--disp); text-transform: uppercase; margin-top: 4pt; min-height: 15pt; }
.cell b.sm { font-size: 11pt; }
.cell small { display: block; color: var(--s600); font-size: 7.5pt; margin-top: 2pt; }
section.s { margin-bottom: 16pt; }
.sh { border-top: 3pt solid var(--ink); padding-top: 5pt; break-after: avoid; }
.sh h2 { font-size: 19pt; }
.lede { color: var(--s600); margin-top: 3pt; break-after: avoid; }
.grid { width: 100%; border-collapse: collapse; margin-top: 8pt; }
.grid th { text-align: left; font: 700 6pt/1 var(--body); letter-spacing: .18em; text-transform: uppercase; color: var(--s600); padding: 0 8pt 4pt 0; border-bottom: 1.5pt solid var(--ink); }
.grid td { padding: 7pt 8pt 7pt 0; border-bottom: .75pt solid var(--s200); vertical-align: top; }
.grid tr { break-inside: avoid; }
.grid td.what { font: 400 12pt/1.05 var(--disp); text-transform: uppercase; width: 27%; }
.grid td.rate { font-weight: 800; width: 30%; }
.grid td.rate .fig { font: 400 15pt/1 var(--disp); display: block; }
.grid td.rate .per { font-size: 7.8pt; color: var(--s600); font-weight: 600; }
.grid td.det { color: var(--s800); }
.tiers { border-collapse: collapse; margin-bottom: 4pt; }
.tiers td { padding: 2pt 14pt 2pt 0; border-bottom: .75pt solid var(--s200); font-weight: 700; color: var(--ink); }
.tiers td + td { font: 400 11pt/1 var(--disp); }
.terms { display: grid; grid-template-columns: 1fr 1fr; column-gap: 12pt; margin-top: 4pt; }
.term { border: 1.5pt solid var(--red); padding: 8pt 10pt; margin: 6pt 0; break-inside: avoid; }
.term > b { font: 400 14pt/1 var(--disp); text-transform: uppercase; display: block; color: var(--red); }
.term .meta { display: flex; gap: 8pt; align-items: baseline; margin-top: 3pt; }
.term .amt { font: 400 13pt/1 var(--disp); text-transform: uppercase; }
.term .freq { font: 700 6pt/1 var(--body); letter-spacing: .18em; text-transform: uppercase; color: var(--s600); }
.say { margin-top: 5pt; color: var(--s800); }
.say span { display: inline; font: 700 6pt/1 var(--body); letter-spacing: .18em; text-transform: uppercase; color: var(--red); margin-right: 4pt; }
.note { margin-top: 7pt; padding: 6pt 10pt; background: var(--s50); border-left: 3pt solid var(--red); color: var(--s800); white-space: pre-wrap; break-inside: avoid; }
.fine { margin-top: 10pt; font-size: 7.6pt; color: var(--s600); white-space: pre-wrap; }
.sign { display: grid; grid-template-columns: 2fr 1fr; gap: 28pt; margin-top: 30pt; break-inside: avoid; }
.sign .line { border-bottom: 1.25pt solid var(--ink); height: 46pt; display: flex; align-items: flex-end; }
.sign .line img { max-height: 44pt; }
.sign .line.date { font: 400 13pt/1 var(--disp); text-transform: uppercase; padding-bottom: 4pt; }
.sign .lab { margin-top: 4pt; font: 700 6.5pt/1 var(--body); letter-spacing: .18em; text-transform: uppercase; color: var(--s600); }
@media screen { body { background: #DEDEE2; padding: 30px 0; } main { width: 8.5in; margin: 0 auto; background: #fff; padding: .45in .5in; } }
`

// The rate column: the big figure and what it is per, split so the figure
// can sit in the display face.
function rateParts(item) {
  const full = formatAmount(item)
  if (!full) return null
  const m = /^(\S+)\s*(.*)$/.exec(full)
  return { fig: m[1], per: m[2].replace(/^\/\s*/, 'per ') }
}

/** The printable package. Every user-entered value is escaped. */
function buildPackageHTML(pkg, { logoUrl } = {}) {
  const e = escapeHtml
  const roleLabel = getTemplate(pkg.role_type)?.label || pkg.role_type
  const included = (pkg.items || []).filter(i => i.included)
  const bonuses = pkg.bonuses || []
  const badge = logoUrl || `${process.env.PORTAL_URL || 'https://portal.wcstrength.com'}/wcs-badge.png`
  const footer = `WCS Compensation Package${pkg.employee_name ? `  |  ${pkg.employee_name}` : ''}`

  const rows = included.map(i => {
    if (i.type === 'tiered') {
      const scale = tierRows(i).map(t => `<tr><td>${e(t.range)}</td><td>${e(t.rate)}</td></tr>`).join('')
      return `<tr><td class="what">${e(i.label)}</td><td class="rate"><span class="fig">Scale</span><span class="per">per ${e(i.unit || 'session')}, counted each ${e(i.period || 'pay period')}</span></td><td class="det"><table class="tiers"><tbody>${scale}</tbody></table>${i.details ? `<p>${e(i.details)}</p>` : ''}</td></tr>`
    }
    const r = rateParts(i)
    return `<tr><td class="what">${e(i.label)}</td><td class="rate">${
      r ? `<span class="fig">${e(r.fig)}</span><span class="per">${e(r.per)}</span>` : '<span class="per">Included</span>'
    }</td><td class="det">${e(i.details)}</td></tr>`
  }).join('')

  const bonusCards = bonuses.map(b => `<div class="term"><b>${e(b.title)}</b>${
    b.amount || b.frequency
      ? `<div class="meta">${b.amount ? `<span class="amt">${e(b.amount)}</span>` : ''}${b.frequency ? `<span class="freq">${e(b.frequency)}</span>` : ''}</div>`
      : ''
  }<p class="say"><span>How it's earned</span>${e(b.how_earned)}</p></div>`).join('')

  const sig = pkg.manager_signature && pkg.manager_signature.startsWith('data:image/')
    ? `<img src="${e(pkg.manager_signature)}" alt="">` : ''

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Compensation Package${pkg.employee_name ? ' - ' + e(pkg.employee_name) : ''}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wght@500;600;700;800&display=block" rel="stylesheet">
<style>${PACKAGE_CSS.replace('__FOOTER__', cssStr(footer))}</style></head><body><main>
<header class="top"><img class="badge" src="${e(badge)}" alt="West Coast Strength"><h1>Compensation<br>Package</h1></header>
<div class="cgrid">
<div class="cell"><span>Name</span><b>${e(pkg.employee_name)}</b></div>
<div class="cell"><span>Club</span><b>${e(clubName(pkg.location_slug))}</b></div>
<div class="cell"><span>Position</span><b class="sm">${e(pkg.position_title || roleLabel)}</b><small>${e([roleLabel, pkg.employment_type].filter(Boolean).join(' · '))}</small></div>
<div class="cell"><span>Effective</span><b class="sm">${e(longDate(pkg.effective_date) || 'Upon hire')}</b></div>
</div>
<section class="s"><header class="sh"><h2>Pay &amp; commission</h2></header>
<table class="grid"><thead><tr><th>What</th><th>Rate</th><th>Details</th></tr></thead><tbody>${rows}</tbody></table></section>
${bonuses.length ? `<section class="s"><header class="sh"><h2>Bonuses</h2></header><div class="terms">${bonusCards}</div></section>` : ''}
${pkg.notes ? `<section class="s"><header class="sh"><h2>Notes</h2></header><p class="note">${e(pkg.notes)}</p></section>` : ''}
${pkg.terms ? `<p class="fine">${e(pkg.terms)}</p>` : ''}
<div class="sign">
<div><div class="line">${sig}</div><div class="lab">${e(pkg.manager_name || '')}</div></div>
<div><div class="line date">${e(longDate(pkg.created_at))}</div><div class="lab">Date</div></div>
</div>
</main></body></html>`
}

function packageFileName(pkg) {
  const who = (pkg.employee_name || 'employee').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')
  const when = String(pkg.created_at || new Date().toISOString()).slice(0, 10)
  return `Compensation_Package_${who}_${when}.pdf`
}

function isEmail(v) {
  return typeof v === 'string' && v.length <= 200 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v.trim())
}

/**
 * The CC line typed on the Email step: emails separated by commas,
 * semicolons or spaces. Returns { list } or { error }. Drops the To address
 * and repeats; at most 5.
 */
function parseCcList(raw, to) {
  const parts = String(raw || '').split(/[\s,;]+/).map(x => x.trim()).filter(Boolean)
  const bad = parts.find(x => !isEmail(x))
  if (bad) return { error: `"${bad}" is not a valid email address` }
  const seen = new Set([String(to || '').toLowerCase()])
  const list = []
  for (const x of parts) {
    const k = x.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    list.push(x)
  }
  if (list.length > 5) return { error: 'CC up to 5 people' }
  return { list }
}

/** The address to send a package to from a worker's Paychex communications. */
function pickWorkerEmail(comms) {
  const emails = (comms || []).filter(c => (c.type === 'EMAIL' || c.communicationType === 'EMAIL') && isEmail(c.uri || c.emailAddress))
  const pick = emails.find(c => c.usageType === 'PERSONAL') || emails.find(c => c.usageType === 'BUSINESS') || emails[0]
  return pick ? (pick.uri || pick.emailAddress) : null
}

module.exports = {
  pluralUnit, parseCcList, pickWorkerEmail,
  normalizePackage, buildPackageHTML, formatAmount, tierRows, packageFileName, escapeHtml, isEmail,
}
