// Sample membership plans for New Agreement practice. Placeholders until the
// club's real plan names, dues and fees are filled in: change them here only.
export const PLANS = [
  { id: 'single-m', category: 'Monthly', name: 'Single Monthly', type: 'SINGLE', dues: 39.99, term: 12, enrollment: 49, annual: 49 },
  { id: 'couple-m', category: 'Monthly', name: 'Couple Monthly', type: 'COUPLE', dues: 69.99, term: 12, enrollment: 49, annual: 49 },
  { id: 'premium-m', category: 'Monthly', name: 'Premium Monthly', type: 'PREMIUM', dues: 59.99, term: 12, enrollment: 49, annual: 49 },
  { id: 'student-m', category: 'Monthly', name: 'Student Monthly', type: 'STUDENT', dues: 29.99, term: 12, enrollment: 0, annual: 49 },
  { id: 'senior-m', category: 'Monthly', name: 'Senior Monthly', type: 'SENIOR', dues: 34.99, term: 12, enrollment: 0, annual: 49 },
  { id: 'single-pif', category: 'Paid In Full', name: '12 Month Paid In Full', type: 'SINGLE', dues: 0, term: 12, enrollment: 0, annual: 0, pif: 399 },
]
export const CATEGORIES = ['All', ...new Set(PLANS.map(p => p.category))]

const r2 = (n) => Math.round(n * 100) / 100

// What the member pays today: the plan's fees that are applied, plus the
// first month's dues (or the paid-in-full price).
export function dueToday(plan, fees) {
  if (!plan) return { lines: [], total: 0 }
  const lines = []
  if (plan.pif) lines.push({ name: 'Paid In Full', amount: plan.pif })
  else lines.push({ name: 'First Month Dues', amount: plan.dues })
  for (const f of fees || []) if (f.apply && f.today && f.amount > 0) lines.push({ name: f.name, amount: f.amount })
  return { lines, total: r2(lines.reduce((s, l) => s + l.amount, 0)) }
}

export function planFees(plan) {
  if (!plan) return []
  return [
    { key: 'enrollment', name: 'Enrollment Fee', amount: plan.enrollment, apply: plan.enrollment > 0, recurring: false, today: true },
    { key: 'annual', name: 'Annual Fee', amount: plan.annual, apply: plan.annual > 0, recurring: true, today: false },
  ]
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const digits = (s) => String(s || '').replace(/\D/g, '')

// Which sections are complete (green check) or not (red "no" icon).
export function sectionStatus(f) {
  return {
    Plan: !!f.plan_id,
    Personal: !!(f.first.trim() && f.last.trim() && f.dob && (f.no_email || EMAIL.test(f.email)) && digits(f.phone).length === 10),
    Agreement: !!(f.barcode.trim() && f.managed && f.sales_person),
    Fees: true,
    'Payment Amounts': !!f.plan_id,
    'Billing Info': !!(f.method && (f.method === 'card'
      ? f.card_name.trim() && digits(f.card_number).length >= 15 && /^\d{2}\/\d{2}$/.test(f.card_exp)
      : f.bank_name.trim() && digits(f.routing).length === 9 && digits(f.account).length >= 4)),
  }
}

export const blankAgreement = () => ({
  category: 'All', plan_id: '',
  first: '', mi: '', last: '', country: 'United States', street: '', city: '', state: 'OR', postal: '', dob: '', gender: '',
  email: '', no_email: false, phone: '', mobile: '', ec_first: '', ec_last: '', ec_phone: '',
  barcode: '', managed: 'ABC Managed', sales_person: '', referred_by: '',
  fees: null, method: 'card', card_name: '', card_number: '', card_exp: '', bank_name: '', routing: '', account: '', card_on_file: true,
})
