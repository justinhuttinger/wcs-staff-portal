// Membership plans for New Agreement practice. Names follow the club's ABC
// plan list ("<n>. <Type> - <Term> - <CC|ACH>"); prices are samples (the
// walkthrough showed $60 dues + $40 enrollment today and a $40 annual fee
// 90 days out). Change them here only.
//
// parsePlanName / planChoices are copied from the WCS ABC app's plan picker
// (launcher/src/abc-scraper.js), so the practice "Choose a plan" steps walk
// the same Membership -> Term -> Payment questions as the real one.

const PLAN_MAIN_TYPES = ['Single', 'Family', 'Youth', 'PIF Single', 'PIF Youth', 'Active and Fit', 'Insurance', 'Donation']

const S = { dues: 60, enrollment: 40, annual: 40 }
const F = { dues: 100, enrollment: 40, annual: 40 }
const Y = { dues: 35, enrollment: 20, annual: 40 }
const plan = (id, name, price, extra) => ({ id, name, ...price, ...extra })

export const PLANS = [
  // monthly-12 / monthly-m2m keep the ids the graded missions check.
  plan('monthly-12', '1. Single - 1 Year - CC', S),
  plan('single-12-ach', '1. Single - 1 Year - ACH', S),
  plan('monthly-m2m', '1. Single - Month to Month - CC', S),
  plan('single-m2m-ach', '1. Single - Month to Month - ACH', S),
  plan('family-12-cc', '2. Family - 1 Year - CC', F),
  plan('family-12-ach', '2. Family - 1 Year - ACH', F),
  plan('family-m2m-cc', '2. Family - Month to Month - CC', F),
  plan('family-m2m-ach', '2. Family - Month to Month - ACH', F),
  plan('youth-12-cc', '3. Youth - 1 Year - CC', Y),
  plan('youth-12-ach', '3. Youth - 1 Year - ACH', Y),
  plan('youth-m2m-cc', '3. Youth - Month to Month - CC', Y),
  plan('youth-m2m-ach', '3. Youth - Month to Month - ACH', Y),
  plan('aaf-all-cc', '4. Active and Fit - All Access - CC', { dues: 0, enrollment: 0, annual: 0 }),
  plan('aaf-all-ach', '4. Active and Fit - All Access - ACH', { dues: 0, enrollment: 0, annual: 0 }),
  plan('aaf-limited', '4. Active and Fit - Limited', { dues: 0, enrollment: 0, annual: 0 }),
  plan('ins-all-cc', '5. Insurance - All Access - CC', { dues: 0, enrollment: 0, annual: 0 }),
  plan('ins-all-ach', '5. Insurance - All Access - ACH', { dues: 0, enrollment: 0, annual: 0 }),
  plan('ins-limited', '5. Insurance - Limited', { dues: 0, enrollment: 0, annual: 0 }),
  plan('pif-single-1', '7. PIF Single - 1 Month', { dues: 0, enrollment: 0, annual: 0, pif: 70 }),
  plan('pif-single-3', '7. PIF Single - 3 Months', { dues: 0, enrollment: 0, annual: 0, pif: 189 }),
  plan('pif-single-6', '7. PIF Single - 6 Months', { dues: 0, enrollment: 0, annual: 0, pif: 359 }),
  plan('pif-single-12', '7. PIF Single - 12 Months', { dues: 0, enrollment: 0, annual: 0, pif: 659 }),
  plan('pif-youth-3', '7. PIF Youth - 3 Months', { dues: 0, enrollment: 0, annual: 0, pif: 99 }),
  plan('pif-youth-12', '7. PIF Youth - 12 Months', { dues: 0, enrollment: 0, annual: 0, pif: 359 }),
  plan('donation-single', '8. Single - Donation', { dues: 0, enrollment: 0, annual: 0 }),
  plan('donation-family', '8. Family - Donation', { dues: 0, enrollment: 0, annual: 0 }),
].map(p => {
  const parsed = parsePlanName(p.name)
  const months = /^(\d+)\s*(year|month)/i.exec(parsed.term)
  return {
    ...p,
    ...parsed,
    // What the rest of the practice app reads.
    type: parsed.group === 'Family' ? 'FAMILY' : parsed.group === 'Youth' || parsed.group === 'PIF Youth' ? 'YOUTH' : 'SINGLE',
    months: months ? Number(months[1]) * (/year/i.test(months[2]) ? 12 : 1) : 1, // 1 = month to month
    pif: p.pif || 0,
    method: parsed.pay === 'ACH' ? 'checking' : 'card',
  }
})
export const CATEGORIES = ['All', 'Monthly', 'Paid In Full', 'Corporate', 'Other']
export const planCategory = (p) => (p.pif ? 'Paid In Full' : ['Active and Fit', 'Insurance'].includes(p.group) ? 'Corporate' : p.group === 'Donation' ? 'Other' : 'Monthly')

export function parsePlanName(name) {
  const raw = String(name || '').replace(/\s+/g, ' ').trim()
  const parts = raw.replace(/^\d+\.\s*/, '').split(/\s+-\s+/).map(p => p.trim()).filter(Boolean)
  const out = { name: raw, sameDay: false, type: '', term: '', pay: '', group: 'Other' }
  if (!parts.length) return out
  if (/^(SAMEDAYSALE|SAME DAY SALE)$/i.test(parts[0])) { out.sameDay = true; parts.shift() }
  const last = (parts[parts.length - 1] || '').toUpperCase()
  if (parts.length > 1 && (last === 'CC' || last === 'ACH')) { out.pay = last; parts.pop() }
  out.type = parts.shift() || ''
  out.term = parts.join(' - ')
  if (/^donation$/i.test(out.term)) { out.term = out.type; out.type = 'Donation' }
  const main = PLAN_MAIN_TYPES.find(t => t.toLowerCase() === out.type.toLowerCase())
  if (main) out.group = main
  else out.term = raw.replace(/^[.\dZ]+\.?\s*-?\s*/i, '').trim() || raw
  return out
}

function termSortKey(term) {
  const m = /^(\d+)\s*(year|month)/i.exec(String(term || ''))
  if (!m) return 100000
  return Number(m[1]) * (/year/i.test(m[2]) ? 12 : 1)
}

// Distinct values of `key` among `plans`, in the picker's order.
export function planChoices(plans, key) {
  const seen = []
  for (const p of plans) if (!seen.includes(p[key])) seen.push(p[key])
  if (key === 'group') return seen.sort((a, b) => (a === 'Other') - (b === 'Other'))
  if (key === 'term') return seen.map((v, i) => ({ v, i })).sort((a, b) => (termSortKey(a.v) - termSortKey(b.v)) || (a.i - b.i)).map(x => x.v)
  if (key === 'pay') return seen.sort((a, b) => ['CC', 'ACH', ''].indexOf(a) - ['CC', 'ACH', ''].indexOf(b))
  return seen
}

// The picker's steps; Active and Fit / Insurance ask for an access level.
export const PLAN_STEPS = [['group', 'Membership', 'Pick a membership type'], ['term', 'Term', 'How long?'], ['pay', 'Payment', 'How will they pay?']]
export const ACCESS_LEVEL_GROUPS = ['Active and Fit', 'Insurance']

// Walk the steps with the picks so far. Returns the question to ask next,
// or { plan } once only one plan is left. A step with one option is skipped.
export function nextPlanQuestion(plans, picks) {
  let pool = plans.filter(p => !p.sameDay)
  const auto = {}
  for (const [key, name, label] of [...PLAN_STEPS, ['id', 'Plan', 'Pick the plan']]) {
    if (key in picks) { pool = pool.filter(p => p[key] === picks[key]); continue }
    const options = planChoices(pool, key)
    if (options.length <= 1) { auto[key] = options[0]; continue }
    const group = picks.group ?? auto.group
    const [n, l] = key === 'term' && ACCESS_LEVEL_GROUPS.includes(group) ? ['Access', 'Which access level?'] : [name, label]
    return { key, name: n, label: l, options, auto, pool }
  }
  return { plan: pool[0] || null, auto }
}

const r2 = (n) => Math.round(n * 100) / 100

// Payment Amounts: what the member pays today. Dues (or the paid-in-full
// price) and the enrollment fee, each editable on the form.
export function paymentAmounts(plan, edits = {}) {
  if (!plan) return []
  const rows = plan.pif
    ? [{ key: 'pif', name: 'PAID IN FULL', amount: plan.pif }]
    : [{ key: 'dues', name: 'DUES PAYMENT', amount: plan.dues }, { key: 'enrollment', name: 'ENROLLMENT FEE', amount: plan.enrollment }]
  return rows.map(r => ({ ...r, amount: edits[r.key] != null ? edits[r.key] : r.amount }))
}

export function dueToday(plan, edits) {
  const lines = paymentAmounts(plan, edits).filter(l => l.amount > 0)
  return { lines, total: r2(lines.reduce((s, l) => s + l.amount, 0)) }
}

// Fees: the annual fee, 90 days after the sign date.
export function planFees(plan) {
  if (!plan || !plan.annual) return []
  return [{ key: 'annual', name: 'ANNUAL FEE 90 DAYS', amount: plan.annual, apply: true, recurring: true, days: 90 }]
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const digits = (s) => String(s || '').replace(/\D/g, '')
const need = (label) => `${label} is a required field.`

// What is missing in each section, as the form's red "Error" messages.
export function sectionErrors(f) {
  const out = { Plan: [], Personal: [], Agreement: [], 'Payment Amounts': [], Fees: [], 'Billing Info': [] }
  if (!f.plan_id) out.Plan.push('Choose a plan.')
  const P = out.Personal
  if (!f.first.trim()) P.push(need('First Name'))
  if (!f.last.trim()) P.push(need('Last Name'))
  if (!f.street.trim()) P.push(need('Street Address'))
  if (!f.city.trim()) P.push(need('City'))
  if (!digits(f.postal)) P.push(need('Postal Code'))
  if (!f.dob) P.push(need('Date of Birth'))
  if (f.email.trim() && !EMAIL.test(f.email.trim())) P.push('Email Address is not valid.')
  if (f.phone.trim() && digits(f.phone).length !== 10) P.push('Primary Phone is not valid.')
  if (!f.barcode.trim()) out.Agreement.push(need('Barcode'))
  if (!f.sales_person) out.Agreement.push(need('Sales Person'))
  if (!f.plan_id) out['Payment Amounts'].push('Choose a plan first.')
  if (!f.billing) out['Billing Info'].push('Primary ABC Billing info not found.')
  return out
}

export const sectionStatus = (f) => Object.fromEntries(Object.entries(sectionErrors(f)).map(([k, v]) => [k, v.length === 0]))

// The signature pad prompts, in order. `optional` ones can be crossed out.
export const SIGNATURES = [
  { key: 'terms', who: 'Member Initials', text: (p) => `${p.term === 'Month to Month' ? 'MONTH TO MONTH AGREEMENT' : 'TERM AGREEMENT'}: The member agrees to make the Scheduled Payments according to the terms set forth by this agreement. After the first 30 days of membership the agreement may be cancelled with a 30 day written notice delivered to the club. An Annual Facility Fee of the indicated amount will be billed on the indicated date and each year thereafter. Member Initials:` },
  { key: 'renewal', who: 'Member Signature', text: () => 'Member Consent to Automatic Renewal:' },
  { key: 'release', who: 'Member Signature', text: () => 'I HAVE READ ALL PAGES OF THIS DOCUMENT. I ACKNOWLEDGE AND AGREE TO THE AGREEMENT TERMS & CONDITIONS, RELEASE OF LIABILITY & INDEMNITY CLAUSE HEREIN. I FULLY UNDERSTAND THE AFOREMENTIONED AND THAT I HAVE GIVEN UP SUBSTANTIAL RIGHTS BY SIGNING THIS DOCUMENT, AND SIGN IT FREELY AND VOLUNTARILY WITHOUT ANY INDUCEMENT. Member Signature:' },
  { key: 'guardian', who: 'Parent or Guardian', optional: true, text: () => 'Parent or Guardian Signature (members under 18 only):' },
  { key: 'holder', who: 'Billing Account Holder', text: () => 'Billing Account Holder Signature:' },
  { key: 'esign', who: 'Member Initials', text: () => 'E-Sign Consent Member Initials:' },
]

export const blankAgreement = (person) => ({
  category: 'All', plan_id: '',
  first: person?.first_name || '', mi: '', last: person?.last_name || '',
  country: 'United States', street: person?.street || '', city: person?.city || '', state: 'OR', postal: '', dob: '', gender: '',
  email: person?.email || '', phone: person?.phone || '', ec_first: '', ec_last: '', ec_phone: '',
  barcode: '', managed: 'ABC Managed', sales_person: '', referred_by: '', campaign: 'None',
  amounts: {}, fees: null,
  buyer: false, billing: null, card_on_file: true, cof_primary: true, club_account: true, ca_primary: true, bill_via_abc: 'Yes',
})
