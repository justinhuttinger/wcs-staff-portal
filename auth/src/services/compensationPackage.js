'use strict'

// Pure helpers for HR compensation packages: clean up what the form sends and
// turn a saved package into the HTML that PDFShift renders. No express or
// supabase here, so it can be unit-tested on its own.

const { TYPES, EMPLOYMENT_TYPES, getTemplate } = require('../config/compensationTemplates')

const MAX_ITEMS = 40
const MAX_BONUSES = 20

function str(v, max = 500) {
  if (v == null) return ''
  return String(v).trim().slice(0, max)
}

function num(v) {
  if (v === '' || v == null) return null
  const n = Number(String(v).replace(/[$,%\s]/g, ''))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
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
      amount: type === 'text' ? null : num(raw.amount),
      unit: str(raw.unit, 80),
      details: str(raw.details, 1000),
      included: required ? true : raw.included !== false,
      // Recorded so the file shows which terms were changed from the standard.
      edited: !!raw.edited,
      custom: !templateItem,
    }
    if (item.included && type !== 'text' && item.amount == null) {
      return { error: `Enter an amount for "${label}" or omit it` }
    }
    items.push(item)
  }
  if (!items.some(i => i.included)) return { error: 'The package needs at least one pay item' }

  const rawBonuses = Array.isArray(input.bonuses) ? input.bonuses.slice(0, MAX_BONUSES) : []
  const bonuses = []
  for (const raw of rawBonuses) {
    if (!raw || typeof raw !== 'object') continue
    const title = str(raw.title, 120)
    const how_earned = str(raw.how_earned, 2000)
    if (!title && !how_earned) continue
    if (!title) return { error: 'Every bonus needs a name' }
    if (!how_earned) return { error: `Describe how "${title}" is earned` }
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
      effective_date: isoDate(input.effective_date),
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
  if (item.type === 'text' || item.amount == null) return ''
  switch (item.type) {
    case 'hourly': return `${usd(item.amount, 2)} / hour`
    case 'salary': return `${usd(item.amount, 0)} / year`
    case 'flat': return item.unit ? `${usd(item.amount, 2)} per ${item.unit}` : usd(item.amount, 2)
    case 'percent': return item.unit ? `${item.amount}% of ${item.unit}` : `${item.amount}%`
    default: return ''
  }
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

/** The printable package. Every user-entered value is escaped. */
function buildPackageHTML(pkg, { logoUrl } = {}) {
  const roleLabel = getTemplate(pkg.role_type)?.label || pkg.role_type
  const included = (pkg.items || []).filter(i => i.included)
  const bonuses = pkg.bonuses || []
  const e = escapeHtml
  const logo = logoUrl || `${process.env.PORTAL_URL || 'https://portal.wcstrength.com'}/wcs-logo.png`

  const itemRows = included.map(i => `
      <tr>
        <td class="lbl">${e(i.label)}</td>
        <td class="amt">${e(formatAmount(i))}</td>
        <td class="det">${e(i.details)}</td>
      </tr>`).join('')

  const bonusBlocks = bonuses.map(b => `
      <div class="bonus">
        <div class="bonus-h">
          <b>${e(b.title)}</b>
          ${b.amount ? `<span class="pill">${e(b.amount)}</span>` : ''}
          ${b.frequency ? `<span class="freq">${e(b.frequency)}</span>` : ''}
        </div>
        <p>${e(b.how_earned)}</p>
      </div>`).join('')

  const sig = pkg.manager_signature && pkg.manager_signature.startsWith('data:image/')
    ? `<img src="${e(pkg.manager_signature)}" class="sig-img" />`
    : '<div class="sig-blank"></div>'

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; margin: 0; color: #1f2937; font-size: 13px; }
  .header { background: #C41E24; color: #fff; padding: 22px 40px; display: flex; align-items: center; gap: 16px; }
  .header img { height: 48px; width: 48px; border-radius: 50%; }
  .header h1 { margin: 0; font-size: 22px; letter-spacing: 1px; }
  .header h2 { margin: 4px 0 0; font-size: 14px; font-weight: 400; opacity: .85; }
  .content { padding: 28px 40px 36px; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin-bottom: 22px; }
  .meta div { font-size: 13px; }
  .meta span { color: #6b7280; display: inline-block; min-width: 110px; }
  h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #6b7280; margin: 24px 0 8px; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 9px 8px 9px 0; vertical-align: top; border-bottom: 1px solid #f1f1f1; }
  td.lbl { font-weight: 700; width: 28%; }
  td.amt { width: 30%; font-weight: 600; color: #111; }
  td.det { color: #4b5563; }
  .bonus { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; page-break-inside: avoid; }
  .bonus-h { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .pill { background: #fdecec; color: #b91c1c; font-weight: 700; padding: 2px 8px; border-radius: 999px; font-size: 12px; }
  .freq { color: #6b7280; font-size: 12px; }
  .bonus p { margin: 6px 0 0; color: #4b5563; line-height: 1.5; white-space: pre-wrap; }
  .notes { white-space: pre-wrap; line-height: 1.6; color: #374151; }
  .terms { margin-top: 22px; font-size: 11px; color: #6b7280; line-height: 1.5; white-space: pre-wrap; }
  .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 36px; page-break-inside: avoid; }
  .sig-img { height: 54px; display: block; }
  .sig-blank { height: 54px; }
  .sig-line { border-top: 1px solid #111; padding-top: 4px; font-size: 11px; color: #6b7280; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="header">
    <img src="${e(logo)}" alt="WCS" />
    <div>
      <h1>West Coast Strength</h1>
      <h2>Compensation Package${pkg.location_slug ? ' &middot; ' + e(clubName(pkg.location_slug)) : ''}</h2>
    </div>
  </div>
  <div class="content">
    <div class="meta">
      <div><span>Employee</span><b>${e(pkg.employee_name)}</b></div>
      <div><span>Position</span>${e(pkg.position_title || roleLabel)}</div>
      <div><span>Position type</span>${e(roleLabel)}</div>
      <div><span>Employment</span>${e(pkg.employment_type || '')}</div>
      <div><span>Effective date</span>${e(longDate(pkg.effective_date) || 'Upon hire')}</div>
      <div><span>Prepared by</span>${e(pkg.manager_name || '')}</div>
    </div>

    <h3>Pay</h3>
    <table>${itemRows}</table>

    ${bonuses.length ? `<h3>Bonuses</h3>${bonusBlocks}` : ''}

    ${pkg.notes ? `<h3>Additional notes</h3><div class="notes">${e(pkg.notes)}</div>` : ''}

    ${pkg.terms ? `<div class="terms">${e(pkg.terms)}</div>` : ''}

    <div class="sigs">
      <div>${sig}<div class="sig-line"><span>Manager &mdash; ${e(pkg.manager_name || '')}</span><span>Date ${e(longDate(pkg.created_at))}</span></div></div>
      <div><div class="sig-blank"></div><div class="sig-line"><span>Employee &mdash; ${e(pkg.employee_name)}</span><span>Date</span></div></div>
    </div>
  </div>
</body>
</html>`
}

function packageFileName(pkg) {
  const who = (pkg.employee_name || 'employee').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')
  const when = String(pkg.created_at || new Date().toISOString()).slice(0, 10)
  return `Compensation_Package_${who}_${when}.pdf`
}

function isEmail(v) {
  return typeof v === 'string' && v.length <= 200 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v.trim())
}

module.exports = {
  normalizePackage, buildPackageHTML, formatAmount, packageFileName, escapeHtml, isEmail,
}
