// Point Of Sale reference data copied from the real register's lists (option
// text and order exactly as ABC shows them). Employees are invented: the repo
// is public, so no real staff names.

// Select Item Discount options after "None". One label in the real list held
// a staff member's first name; it is replaced with an invented one.
export const DISCOUNTS = [
  { name: '10% PIF PT PURCHASE', pct: 10 },
  { name: '100 DOLLARS OFF', amount: 100 },
  { name: '100% FREE', pct: 100 },
  { name: '15% Member Discount', pct: 15 },
  { name: '20% Kendra', pct: 20 },
  { name: '25 DOLLARS OFF', amount: 25 },
  { name: '25%', pct: 25 },
  { name: '30% Discount', pct: 30 },
  { name: '40%', pct: 40 },
  { name: '50 DOLLARS OFF', amount: 50 },
  { name: '50% Discount', pct: 50 },
  { name: 'AHE15', pct: 15 },
  { name: 'CLEARANCE ITEM', pct: 40 },
  { name: 'EMPLOYEE SUPPS', pct: 37 },
  { name: 'Flash Sale', pct: 20 },
  { name: 'Pro - MO', pct: 10 },
  { name: 'WEST COAST ATHLETE', pct: 25 },
]

const two = (n) => Number(n).toFixed(2)
export const discountValue = (d) => (d.pct != null ? `${two(d.pct)}%` : `$${two(d.amount)}`)
export const discountLabel = (d) => `${d.name} (${discountValue(d)})`

export const DEPARTMENTS = ['All', 'Accounting', 'Child Care', 'Front Desk', 'Group Exercise', 'Janitor',
  'Maintenance', 'Management', 'Membership Director', 'Personal Trainers', 'Stretch Therapist', 'Swim Instructor']

const STAFF = {
  'Front Desk': ['Taylor Brooks', 'Avery Lane', 'Brynn Castillo', 'Caden Mercer', 'Dakota Rhodes', 'Ellie Vance',
    'Gianna Holt', 'Harlow Pierce', 'Jonas Whitfield', 'Kiara Dunn', 'Marco Ellis', 'Nora Quill', 'Reese Calder'],
  'Personal Trainers': ['Adrian Cole', 'Bianca Torres', 'Cyrus Webb', 'Dmitri Shaw', 'Elise Navarro', 'Gage Holloway',
    'Imani Price', 'Jett Lowery', 'Kara Stone', 'Leo Marsh', 'Maren Fisk', 'Zeke Harlan'],
  'Group Exercise': ['Ari Bell', 'Celeste Moon', 'Darby Knox', 'Fallon Reid', 'Hazel Ortiz', 'Indie Park',
    'Juno Hale', 'Lyla Grant', 'Mira Shaw', 'Tatum Fox'],
  'Child Care': ['Bree Watts', 'Cora Lund', 'Daisy Hart', 'Etta Cruz', 'Lainey Ross', 'Pia Grove'],
  Management: ['Graham Pike', 'Helena Voss', 'Owen Ashby', 'Rhea Collins', 'Sterling Dade'],
  'Membership Director': ['Blair Sutton', 'Marisol Vega', 'Trent Oakes'],
  'Swim Instructor': ['Coral Banks', 'Kai Rivers', 'Lux Marin', 'Wade Shore'],
  'Stretch Therapist': ['Flora Lind', 'Remy Tate', 'Sage Ward'],
  Accounting: ['Ledger Hayes', 'Penny Cross'],
  Janitor: ['Rudy Kemp', 'Sol Avila', 'Tobin Frye'],
  Maintenance: ['Hank Moreno', 'Wes Pratt'],
}

const byName = (a, b) => a.name.localeCompare(b.name)
export const EMPLOYEES = Object.entries(STAFF).flatMap(([department, names]) => names.map(name => ({ name, department }))).sort(byName)
export const employeesIn = (department) => (department && department !== 'All' ? EMPLOYEES.filter(e => e.department === department) : EMPLOYEES)

// The practice login shown top right (and an obvious pick for commissions).
export const CURRENT_EMPLOYEE = 'Taylor Brooks'

// Categories select, in the register's order. World categories it doesn't
// list (e.g. PROTEIN BARS) go on the end.
export const CATEGORY_ORDER = ['FEATURED ITEMS', 'ABC PAY @ CLUB', 'Snacks', 'Drinks', 'Merchandise', 'MISC. ITEMS',
  'REFUND', 'Guest Fees', 'Supplements', 'Personal Training', 'Fees and Passes', 'Stretch Therapy', 'Swim Lessons',
  'Club Rental', 'Tanning']
export function categoryOptions(products) {
  const extra = [...new Set((products || []).map(p => p.category).filter(c => c && !CATEGORY_ORDER.includes(c)))]
  return [...CATEGORY_ORDER, ...extra]
}

function hash(s) {
  let h = 2166136261
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  return h
}
// Stable made-up details for products and members (the world doesn't carry them).
export const fakeUpc = (id) => `8${String(hash(id)).padStart(10, '0').slice(-10)}${hash(`${id}u`) % 10}`
export const fakeOnHand = (id) => (hash(`${id}q`) % 48) - 8
export const fakePhone = (id) => `(503) 555-01${String(hash(`${id}p`) % 100).padStart(2, '0')}`
export function fakeBirthdate(m) {
  const h = hash(`${m.id}b`)
  const mm = String((h % 12) + 1).padStart(2, '0')
  const dd = String((Math.floor(h / 12) % 28) + 1).padStart(2, '0')
  return `${mm}/${dd}/${String(m.birth_year || 1990).slice(-2)}`
}
