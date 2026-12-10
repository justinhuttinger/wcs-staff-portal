// auth/src/services/training/world.js
// Builds the fake world one training attempt (or a free-play sandbox) runs in.
// Every person is invented (the repo is public): phones are (503) 555-01xx,
// emails are @example.com, barcodes are random 6-digit numbers.
//
// A seed names things by `ref` ("lead", "target", "drink1"); checks and prompt
// text address them by that ref, so generated ids never need to be known.
//
// CRM: contacts + conversations.
// Front desk: members (+ a recent check-in feed), products drawn from a
// catalog the server reads from inventory_items (never committed here).
const crypto = require('node:crypto')

const FIRST = ['Dana', 'Marcus', 'Priya', 'Tyler', 'Megan', 'Luis', 'Hannah', 'Jordan', 'Kayla', 'Devin',
  'Rosa', 'Caleb', 'Nina', 'Owen', 'Brianna', 'Eli', 'Sofia', 'Trevor', 'Alyssa', 'Mateo', 'Grace', 'Isaac',
  'Chloe', 'Andre', 'Lena', 'Ruben', 'Tessa', 'Wyatt', 'Jada', 'Felix', 'Amara', 'Blake', 'Camila', 'Dominic',
  'Elena', 'Gavin', 'Harper', 'Ivan', 'Jasmine', 'Kai', 'Lauren', 'Miles', 'Natalie', 'Omar', 'Paige', 'Quinn',
  'Riley', 'Sienna', 'Tobias', 'Uma', 'Victor', 'Willa', 'Xavier', 'Yara', 'Zane', 'Abby', 'Brandon', 'Cora',
  'Derek', 'Emma', 'Finn', 'Gemma', 'Hector', 'Iris', 'Jace', 'Kendra', 'Logan', 'Maya', 'Nolan', 'Olivia',
  'Preston', 'Rachel', 'Sam', 'Tara', 'Vince', 'Whitney', 'Aaron', 'Bella', 'Colin', 'Daisy', 'Ethan', 'Fiona',
  'Garrett', 'Hailey', 'Jonah', 'Keira', 'Landon', 'Mia', 'Nathan', 'Piper']
const LAST = ['Reyes', 'Nguyen', 'Carter', 'Brooks', 'Patel', 'Hughes', 'Foster', 'Ramirez', 'Kim', 'Sullivan',
  'Ortiz', 'Bennett', 'Walsh', 'Coleman', 'Price', 'Jenkins', 'Morales', 'Hayes', 'Fischer', 'Lam',
  'Doyle', 'Vargas', 'Pruitt', 'Lindqvist', 'Abbott', 'Barrett', 'Castillo', 'Dalton', 'Ellison', 'Fuentes',
  'Garner', 'Holloway', 'Ingram', 'Jacobs', 'Keller', 'Lowery', 'Mercer', 'Nash', 'Osborne', 'Parsons', 'Quintero',
  'Rhodes', 'Sandoval', 'Tran', 'Underwood', 'Vance', 'Whitaker', 'Yates', 'Zamora', 'Alvarez', 'Bishop', 'Crane',
  'Delgado', 'Emerson', 'Fleming', 'Gibbs', 'Hensley', 'Iverson', 'Jensen', 'Kerr', 'Lucero', 'Maddox', 'Norris',
  'Ochoa', 'Pittman', 'Rowe', 'Shepard', 'Tucker', 'Valdez', 'Weber', 'Young', 'Zimmer']

const MEMBERSHIP_TYPES = ['SINGLE', 'SINGLE', 'SINGLE', 'PREMIUM', 'STUDENT', 'COUPLE', 'SENIOR']

// Used when the live catalog has nothing for a category (or the DB is down).
const FALLBACK_CATALOG = [
  { name: 'Sparkling Energy Drink', category: 'Drinks', price: 3.5 },
  { name: 'Bottled Water', category: 'Drinks', price: 2 },
  { name: 'Sports Drink', category: 'Drinks', price: 3 },
  { name: 'Protein Shake RTD', category: 'Drinks', price: 5 },
  { name: 'Cold Brew Coffee', category: 'Drinks', price: 4 },
  { name: 'Chocolate Protein Bar', category: 'Snacks', price: 3 },
  { name: 'Peanut Butter Protein Bar', category: 'Snacks', price: 3 },
  { name: 'Trail Mix', category: 'Snacks', price: 2.5 },
  { name: 'Beef Jerky', category: 'Snacks', price: 4 },
  { name: 'Rice Crispy Protein Treat', category: 'Snacks', price: 2.75 },
  { name: 'Cookies & Cream Bar', category: 'PROTEIN BARS', price: 3.5 },
  { name: 'Birthday Cake Bar', category: 'PROTEIN BARS', price: 3.5 },
]

function pickIndex(n, rand) {
  return Math.min(n - 1, Math.floor(rand() * n))
}
function pick(list, rand) { return list[pickIndex(list.length, rand)] }

// Unique first+last per world: walk forward from the random pick on a clash.
// `last` pins the surname (members sharing a last name).
function uniqueName(rand, used, last) {
  let f = pickIndex(FIRST.length, rand)
  let l = last ? LAST.indexOf(last) : pickIndex(LAST.length, rand)
  const lastList = last && l === -1 ? [last] : LAST
  if (l === -1) l = 0
  for (let i = 0; i < FIRST.length * lastList.length; i++) {
    const name = `${FIRST[f]} ${lastList[l]}`
    if (!used.has(name)) { used.add(name); return [FIRST[f], lastList[l]] }
    f = (f + 1) % FIRST.length
    if (f === 0 && !last) l = (l + 1) % lastList.length
  }
  throw new Error('ran out of fake names')
}

const money = (n) => `$${Number(n).toFixed(2)}`
const ago = (now, minutes) => new Date(now.getTime() - minutes * 60000).toISOString()

// Fictional numbers only: 555-0100..0199 in a few Oregon/Washington area codes.
const AREA_CODES = ['503', '971', '541', '458', '360']
const fakePhone = (i) => `(${AREA_CODES[Math.floor(i / 100) % AREA_CODES.length]}) 555-01${String(i % 100).padStart(2, '0')}`

function buildContacts(seed, rand, used) {
  const specs = [...(seed.contacts || []), ...Array.from({ length: Number(seed.extra_contacts || 0) }, () => ({}))]
  return specs.map((c, i) => {
    const [first, last] = c.first_name && c.last_name ? [c.first_name, c.last_name] : uniqueName(rand, used)
    return {
      id: crypto.randomUUID(),
      ref: c.ref || null,
      first_name: first,
      last_name: last,
      phone: fakePhone(i),
      email: `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '') + '@example.com',
      tags: [...(c.tags || [])],
      notes: [...(c.notes || [])],
    }
  })
}

function buildMember(spec, rand, used, codes, lastName) {
  const [first, last] = spec.first_name && spec.last_name ? [spec.first_name, spec.last_name] : uniqueName(rand, used, lastName)
  let code
  do { code = String(100000 + pickIndex(900000, rand)) } while (codes.has(code))
  codes.add(code)
  const status = spec.status || 'active'
  const pastDue = status === 'past_due' ? Number(spec.past_due || 39.99) : 0
  const alerts = [...(spec.alerts || []).map(text => ({ text, level: 'info' }))]
  if (status === 'past_due') alerts.unshift({ text: `PAYMENT OVERDUE ${spec.days_overdue || 3} DAYS`, level: 'danger' })
  if (status === 'frozen') alerts.unshift({ text: 'MEMBERSHIP FROZEN', level: 'danger' })
  if (status === 'expired') alerts.unshift({ text: 'MEMBERSHIP EXPIRED', level: 'danger' })
  return {
    id: crypto.randomUUID(),
    ref: spec.ref || null,
    first_name: first,
    last_name: last,
    barcode: code,
    agreement_number: String(3000000000 + pickIndex(99999999, rand)),
    membership_type: spec.membership_type || pick(MEMBERSHIP_TYPES, rand),
    status,
    birth_year: 1960 + pickIndex(45, rand),
    past_due: pastDue,
    next_due: Number(spec.next_due || 39.99),
    alerts,
  }
}

function buildMembers(seed, rand, used) {
  const codes = new Set()
  const specs = seed.members || []
  const members = []
  const byRef = {}
  // Members without share_last_name_with first, so the shared surname exists.
  const ordered = [...specs.filter(s => !s.share_last_name_with), ...specs.filter(s => s.share_last_name_with)]
  for (const spec of ordered) {
    const last = spec.share_last_name_with ? byRef[spec.share_last_name_with]?.last_name : undefined
    const m = buildMember(spec, rand, used, codes, last)
    members.push(m)
    if (m.ref) byRef[m.ref] = m
  }
  // Keep the seed's order for refs (stable for tests and screens).
  members.sort((a, b) => specs.findIndex(s => s.ref === a.ref) - specs.findIndex(s => s.ref === b.ref))
  const extra = Number(seed.feed || 0) + Number(seed.extra_members || 0)
  for (let i = 0; i < extra; i++) members.push(buildMember({}, rand, used, codes))
  return members
}

function buildProducts(seed, rand, catalog) {
  const live = Array.isArray(catalog) ? catalog.filter(c => c && c.name && Number(c.price) > 0) : []
  const usedNames = new Set()
  // max_price keeps a slot affordable (e.g. two drinks must fit a $20 bill).
  const fromCategory = (category, maxPrice) => {
    const cap = Number(maxPrice) > 0 ? Number(maxPrice) : Infinity
    for (const pool of [live, FALLBACK_CATALOG]) {
      const options = pool.filter(c => c.category === category && !usedNames.has(c.name) && Number(c.price) <= cap)
      if (options.length) return pick(options, rand)
    }
    return null
  }
  const toProduct = (c, ref) => {
    usedNames.add(c.name)
    return { id: crypto.randomUUID(), ref: ref || null, name: c.name, category: c.category, price: Math.round(Number(c.price) * 100) / 100 }
  }
  const products = []
  for (const p of seed.products || []) {
    const c = fromCategory(p.category, p.max_price)
    if (c) products.push(toProduct(c, p.ref))
  }
  const pool = [...live, ...FALLBACK_CATALOG].filter(c => !usedNames.has(c.name))
  // shelf: N random extras, or 'all' for the whole catalog (free play).
  const shelf = seed.shelf === 'all' ? pool.length : Number(seed.shelf || 0)
  for (let i = 0; i < shelf && pool.length; i++) {
    const c = pool.splice(pickIndex(pool.length, rand), 1)[0]
    if (!usedNames.has(c.name)) products.push(toProduct(c))
  }
  return products
}

function buildVars(world) {
  const vars = {}
  for (const p of [...world.contacts, ...world.members]) {
    if (!p.ref) continue
    vars[`${p.ref}.first_name`] = p.first_name
    vars[`${p.ref}.last_name`] = p.last_name
    vars[`${p.ref}.name`] = `${p.first_name} ${p.last_name}`
    if (p.barcode) vars[`${p.ref}.barcode`] = p.barcode
  }
  for (const p of world.products) {
    if (!p.ref) continue
    vars[`${p.ref}.name`] = p.name
    vars[`${p.ref}.price`] = money(p.price)
  }
  return vars
}

function buildWorld(seedTemplate, rand = Math.random, now = new Date(), opts = {}) {
  const seed = seedTemplate || {}
  const used = new Set()
  const contacts = buildContacts(seed, rand, used)
  const idByRef = Object.fromEntries(contacts.map(c => [c.ref, c.id]))
  const conversations = (seed.conversations || [])
    .filter(cv => idByRef[cv.ref])
    .map(cv => ({
      contact_id: idByRef[cv.ref],
      unread: !!cv.unread,
      messages: (cv.messages || []).map(m => ({
        dir: m.dir === 'out' ? 'out' : 'in',
        body: String(m.body || ''),
        at: ago(now, Number(m.minutes_ago) || 0),
      })),
    }))

  const members = buildMembers(seed, rand, used)
  // The recent check-in feed: background members only, newest first.
  const background = members.filter(m => !m.ref).slice(0, Number(seed.feed || 0))
  const checkins = background.map((m, i) => ({ member_id: m.id, at: ago(now, 2 + i * 4 + pickIndex(3, rand)), via: 'barcode' }))

  const world = {
    now: now.toISOString(),
    club: { number: '00000', name: 'Practice Club' },
    contacts,
    conversations,
    members,
    products: buildProducts(seed, rand, opts.catalog),
    checkins,
    sales: [],
  }
  world.vars = buildVars(world)
  return world
}

// Fill {{ref.field}} from world.vars. Unknown placeholders stay visible so a
// bad mission config is obvious instead of crashing.
function renderText(text, world) {
  if (text == null) return ''
  const vars = (world && world.vars) || {}
  return String(text).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, key) => (Object.hasOwn(vars, key) ? String(vars[key]) : m))
}

module.exports = { buildWorld, renderText, FALLBACK_CATALOG }
