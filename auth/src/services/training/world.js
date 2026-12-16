// auth/src/services/training/world.js
// Builds the fake world one training attempt (or a free-play sandbox) runs in.
// Every person is invented (the repo is public): phones are (503) 555-01xx,
// emails are @example.com, barcodes are random 6-digit numbers.
//
// A seed names things by `ref` ("lead", "target", "drink1"); checks and prompt
// text address them by that ref, so generated ids never need to be known.
//
// CRM: contacts + conversations, the membership pipeline (opportunities) and
// the Gym Tour / Day One calendars (appointments).
// Front desk: members (+ a recent check-in feed), products drawn from a
// catalog the server reads from inventory_items (never committed here), and
// the account records the trainee adds (payments, freezes, cancellations).
const crypto = require('node:crypto')
const { PIPELINE, CALENDARS, clubTime } = require('./clubTime')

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
  if (status === 'cancelled') alerts.unshift({ text: 'MEMBERSHIP CANCELLED', level: 'danger' })
  // A prospect: in ABC from a tour or guest pass, never signed an agreement.
  if (status === 'prospect') alerts.unshift({ text: 'PROSPECT', level: 'danger' })
  const prospect = status === 'prospect'
  return {
    id: crypto.randomUUID(),
    ref: spec.ref || null,
    first_name: first,
    last_name: last,
    barcode: code,
    agreement_number: prospect ? `${10000 + pickIndex(89999, rand)}PROSP` : String(3000000000 + pickIndex(99999999, rand)),
    membership_type: prospect ? 'Prospect' : spec.membership_type || pick(MEMBERSHIP_TYPES, rand),
    status,
    birth_year: 1960 + pickIndex(45, rand),
    past_due: pastDue,
    next_due: prospect || status === 'cancelled' ? 0 : Number(spec.next_due || 39.99),
    join_months_ago: spec.join_months_ago != null ? Number(spec.join_months_ago) : pickIndex(48, rand),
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
  // Prospects and former members, for Convert to Primary Member / Rewrite.
  for (let i = 0; i < Number(seed.extra_prospects || 0); i++) members.push(buildMember({ status: 'prospect' }, rand, used, codes))
  for (let i = 0; i < Number(seed.extra_former || 0); i++) members.push(buildMember({ status: 'cancelled' }, rand, used, codes))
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

// Membership pipeline cards. seed.opportunities pins a stage per ref;
// seed.auto_opportunities adds cards for tagged leads (free play) plus N more
// for background contacts at random open stages.
const TAG_STAGE = [['vip pass', 'Trial Started'], ['tour booked', 'Tour Booked'], ['facebook', 'Contacted'], ['web lead', 'New Lead']]
function buildOpportunities(seed, contacts, rand, now) {
  const byRef = Object.fromEntries(contacts.filter(c => c.ref).map(c => [c.ref, c]))
  const out = []
  const add = (c, stage, status, value, minutes) => out.push({
    id: crypto.randomUUID(),
    contact_id: c.id,
    name: `${c.first_name} ${c.last_name}`,
    pipeline: PIPELINE.name,
    stage: PIPELINE.stages.includes(stage) ? stage : PIPELINE.stages[0],
    status: ['open', 'won', 'lost', 'abandoned'].includes(status) ? status : 'open',
    value: value == null ? 60 : Number(value) || 0, // default: the sample $60 monthly dues
    created_at: ago(now, minutes),
  })
  for (const o of seed.opportunities || []) {
    const c = byRef[o.ref]
    if (c) add(c, o.stage, o.status, o.value, Number(o.minutes_ago) || 60 + pickIndex(2000, rand))
  }
  if (seed.auto_opportunities) {
    const has = new Set(out.map(o => o.contact_id))
    for (const c of contacts) {
      if (has.has(c.id)) continue
      const tags = (c.tags || []).map(t => String(t).toLowerCase())
      const hit = TAG_STAGE.find(([t]) => tags.includes(t))
      if (hit) { add(c, hit[1], 'open', null, 30 + pickIndex(4000, rand)); has.add(c.id) } else if (tags.includes('member')) { add(c, 'Joined', 'won', null, 5000 + pickIndex(40000, rand)); has.add(c.id) }
    }
    const extra = contacts.filter(c => !c.ref && !has.has(c.id))
    const n = Math.min(extra.length, Number(seed.auto_opportunities) || 0)
    const open = PIPELINE.stages.filter(st => st !== 'Joined')
    for (let i = 0; i < n; i++) {
      const c = extra.splice(pickIndex(extra.length, rand), 1)[0]
      add(c, pick(open, rand), 'open', null, 30 + pickIndex(20000, rand))
    }
  }
  return out
}

// Gym Tour / Day One bookings: `days` from today (club time) at "HH:MM".
// seed.auto_appointments sprinkles N more over the week for the calendar.
function buildAppointments(seed, contacts, rand, now) {
  const byRef = Object.fromEntries(contacts.filter(c => c.ref).map(c => [c.ref, c]))
  const out = []
  const add = (c, calendar, days, time, status) => {
    if (!CALENDARS[calendar]) return
    out.push({
      id: crypto.randomUUID(),
      contact_id: c.id,
      calendar,
      at: clubTime(now, Number(days) || 0, time || '17:30'),
      status: ['confirmed', 'showed', 'noshow', 'cancelled'].includes(status) ? status : 'confirmed',
    })
  }
  for (const a of seed.appointments || []) if (byRef[a.ref]) add(byRef[a.ref], a.calendar, a.days, a.time, a.status)
  const n = Number(seed.auto_appointments || 0)
  const pool = contacts.filter(c => !c.ref)
  const slots = ['06:30', '07:00', '09:30', '11:00', '12:00', '15:30', '16:00', '17:00', '18:00', '18:30']
  for (let i = 0; i < n && pool.length; i++) {
    const c = pool.splice(pickIndex(pool.length, rand), 1)[0]
    const days = pickIndex(9, rand) - 3
    add(c, rand() < 0.6 ? 'tour' : 'day_one', days, pick(slots, rand), days < 0 ? (rand() < 0.75 ? 'showed' : 'noshow') : 'confirmed')
  }
  return out
}

// Manual Actions: pending call tasks the club's workflows create for staff.
// Names follow the club's lettered workflows. seed.manual_actions pins one per
// ref; seed.auto_manual_actions adds N more for background contacts.
const MANUAL_WORKFLOWS = [
  'A. New Lead-Call 1', 'A. New Lead-Call 2', 'B. Trial-Ending Call', 'D. VIP-Call 1',
  'F. Abandoned Cart Call 1', 'F. Abandoned Cart Call 2', 'H. Past Due Call 1', 'I. Check In Worry - Call 1',
]
const TAG_WORKFLOW = [['vip pass', 'D. VIP-Call 1'], ['web lead', 'A. New Lead-Call 1'], ['facebook', 'A. New Lead-Call 1']]
function buildManualActions(seed, contacts, rand, now) {
  const byRef = Object.fromEntries(contacts.filter(c => c.ref).map(c => [c.ref, c]))
  const out = []
  const add = (c, workflow, minutes) => out.push({
    id: crypto.randomUUID(), contact_id: c.id, workflow: String(workflow), type: 'call',
    created_at: ago(now, minutes), status: 'pending',
    assigned_to: rand() < 0.35 ? 'me' : null, // 'me' = the trainee's own user
  })
  for (const a of seed.manual_actions || []) {
    const c = byRef[a.ref]
    if (c) add(c, a.workflow || MANUAL_WORKFLOWS[0], Number(a.minutes_ago) || 30 + pickIndex(600, rand))
  }
  const n = Number(seed.auto_manual_actions || 0)
  if (n) {
    const has = new Set(out.map(a => a.contact_id))
    for (const c of contacts) {
      if (!c.ref || has.has(c.id)) continue
      const tags = (c.tags || []).map(t => String(t).toLowerCase())
      const hit = TAG_WORKFLOW.find(([t]) => tags.includes(t))
      if (hit) { add(c, hit[1], 20 + pickIndex(900, rand)); has.add(c.id) }
    }
    const pool = contacts.filter(c => !c.ref && !has.has(c.id))
    for (let i = 0; i < n && pool.length; i++) {
      const c = pool.splice(pickIndex(pool.length, rand), 1)[0]
      add(c, pick(MANUAL_WORKFLOWS, rand), 20 + pickIndex(3000, rand))
    }
  }
  return out.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
}

function buildVars(world) {
  const vars = {}
  for (const p of [...world.contacts, ...world.members]) {
    if (!p.ref) continue
    vars[`${p.ref}.first_name`] = p.first_name
    vars[`${p.ref}.last_name`] = p.last_name
    vars[`${p.ref}.name`] = `${p.first_name} ${p.last_name}`
    if (p.barcode) vars[`${p.ref}.barcode`] = p.barcode
    if (p.barcode) {
      vars[`${p.ref}.past_due`] = money(p.past_due)
      vars[`${p.ref}.next_due`] = money(p.next_due)
    }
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
    opportunities: buildOpportunities(seed, contacts, rand, now),
    appointments: buildAppointments(seed, contacts, rand, now),
    manual_actions: buildManualActions(seed, contacts, rand, now),
    call_logs: [],
    members,
    products: buildProducts(seed, rand, opts.catalog),
    checkins,
    sales: [],
    payments: [],
    freezes: [],
    cancellations: [],
  }
  addEarlierCheckins(world, seed, rand, now)
  world.vars = buildVars(world)
  return world
}

// Free play's "today so far": day_checkins more check-ins between opening
// (5:00 AM club time) and the feed, from background members only. Kept in the
// seed world, so graders (which only look past the seed) never count them.
function addEarlierCheckins(world, seed, rand, now) {
  const nCheckins = Number(seed.day_checkins || 0)
  if (!nCheckins) return
  const open = Date.parse(clubTime(now, 0, '05:00'))
  const oldestFeed = Math.min(now.getTime(), ...world.checkins.map(c => Date.parse(c.at)))
  const span = oldestFeed - open
  if (span <= 0) return
  const when = () => new Date(open + Math.floor(rand() * span)).toISOString()
  const pool = world.members.filter(m => !m.ref && m.status === 'active')
  if (!pool.length) return
  const earlier = Array.from({ length: nCheckins }, () => ({ member_id: pick(pool, rand).id, at: when(), via: rand() < 0.85 ? 'barcode' : 'search' }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  world.checkins.push(...earlier) // feed stays newest-first
}

// Fill {{ref.field}} from world.vars. Unknown placeholders stay visible so a
// bad mission config is obvious instead of crashing.
function renderText(text, world) {
  if (text == null) return ''
  const vars = (world && world.vars) || {}
  return String(text).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, key) => (Object.hasOwn(vars, key) ? String(vars[key]) : m))
}

module.exports = { buildWorld, renderText, FALLBACK_CATALOG, MANUAL_WORKFLOWS }
