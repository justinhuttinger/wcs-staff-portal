// auth/src/services/training/checks.js
// Grades a training attempt. Pure: (mission, seedWorld, finalState, actionLog)
// -> { score, passed, results }. No I/O, so it runs the same in tests.
//
// Contacts are always resolved by ref from the SEED world the server stored,
// never from the posted state, so a client can't invent a contact to satisfy
// a check. The posted state is only read for what the trainee changed.
const { clubParts, clubDayDiff } = require('./clubTime')

const PASS_MARK = 80

const arr = (v) => (Array.isArray(v) ? v : [])
const lower = (s) => String(s || '').toLowerCase()
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function conversationFor(state, contactId) {
  return arr(state && state.conversations).find(c => c && c.contact_id === contactId) || null
}

// The trainee's reply: the last non-blank outbound message that wasn't in the seed.
function replyFor(seedWorld, state, contactId) {
  const before = arr(conversationFor(seedWorld, contactId)?.messages).length
  const after = arr(conversationFor(state, contactId)?.messages).slice(before)
  const outs = after.filter(m => m && m.dir === 'out' && String(m.body || '').trim())
  return outs.length ? String(outs[outs.length - 1].body).trim() : null
}

function contactIn(state, id) {
  return arr(state && state.contacts).find(c => c && c.id === id) || null
}

// Each evaluator returns true/false. ctx = { contact, reply, seedWorld, state }.
const EVALUATORS = {
  reply_sent: ({ reply }) => !!reply,
  reply_uses_first_name: ({ reply, contact }) =>
    !!reply && new RegExp(`\\b${escapeRe(contact.first_name)}\\b`, 'i').test(reply),
  reply_matches_any: ({ reply }, check) =>
    !!reply && arr(check.words).some(w => lower(reply).includes(lower(w))),
  reply_ends_with_question: ({ reply }) => !!reply && /\?\s*\W{0,3}$/u.test(reply),
  reply_max_length: ({ reply }, check) => !!reply && reply.length <= Number(check.max || 320),
  no_em_dash: ({ reply }) => !!reply && !/[—–]/.test(reply),
  conversation_read: ({ state, contact }) => {
    const cv = conversationFor(state, contact.id)
    return !!cv && cv.unread === false
  },
  tag_added: ({ state, seedWorld, contact }, check) => {
    const tag = lower(check.tag)
    const had = arr(contactIn(seedWorld, contact.id)?.tags).some(t => lower(t) === tag)
    const has = arr(contactIn(state, contact.id)?.tags).some(t => lower(t) === tag)
    return !had && has
  },

  // ---- Manual Actions ----
  // A call logged for the contact with this outcome, and, when the seed gave
  // them a pending call task, that task is done.
  call_logged: ({ state, seedWorld, contact }, check) => {
    const logs = added(seedWorld, state, 'call_logs').filter(l => l && l.contact_id === contact.id)
    if (!logs.length || (check.outcome && lower(logs.at(-1).outcome) !== lower(check.outcome))) return false
    const tasks = new Set(arr(seedWorld.manual_actions).filter(a => a && a.contact_id === contact.id && a.status === 'pending').map(a => a.id))
    return [...tasks].every(id => arr(state.manual_actions).some(a => a && a.id === id && a.status === 'done'))
  },
  // Exactly one call logged for the contact (no double logging).
  one_call_logged: ({ state, seedWorld, contact }) =>
    added(seedWorld, state, 'call_logs').filter(l => l && l.contact_id === contact.id).length === 1,

  // ---- Calendar ----
  // days = club days after the seed world's "now" (tomorrow = 1); time "HH:MM".
  appointment_booked: ({ state, seedWorld, contact }, check) => {
    const seeded = new Set(arr(seedWorld.appointments).map(a => a && a.id))
    return activeAppointments(state, contact.id, check.calendar)
      .some(a => !seeded.has(a.id) && appointmentAt(a, seedWorld, check))
  },
  appointment_at: ({ state, seedWorld, contact }, check) =>
    activeAppointments(state, contact.id, check.calendar).some(a => appointmentAt(a, seedWorld, check)),
  one_appointment: ({ state, contact }, check) =>
    activeAppointments(state, contact.id, check.calendar).length === 1,
  appointment_status: ({ state, seedWorld, contact }, check) => {
    const ids = new Set(arr(seedWorld.appointments).filter(a => a && a.contact_id === contact.id && a.calendar === check.calendar).map(a => a.id))
    const list = arr(state.appointments).filter(a => a && ids.has(a.id))
    return list.length > 0 && list.every(a => a.status === check.status)
  },
}

const activeAppointments = (state, contactId, calendar) => arr(state.appointments)
  .filter(a => a && a.contact_id === contactId && a.calendar === calendar && a.status !== 'cancelled' && !Number.isNaN(Date.parse(a.at)))

function appointmentAt(a, seedWorld, check) {
  if (check.days != null && clubDayDiff(seedWorld.now, a.at) !== Number(check.days)) return false
  if (check.time != null && clubParts(a.at).time !== check.time) return false
  return true
}

// ---- Front desk ----
// "New" = beyond what the seed world held. Members and product prices always
// come from the seed world; the posted state only says what the trainee did.
const memberByRef = (seedWorld, ref) => arr(seedWorld && seedWorld.members).find(m => m.ref === ref) || null
const productByRef = (seedWorld, ref) => arr(seedWorld && seedWorld.products).find(p => p.ref === ref) || null
const newCheckins = (seedWorld, state) => arr(state.checkins).slice(arr(seedWorld && seedWorld.checkins).length)
const newSales = (seedWorld, state) => arr(state.sales).slice(arr(seedWorld && seedWorld.sales).length)
  .filter(s => s && arr(s.lines).length)
const lastSale = (seedWorld, state) => newSales(seedWorld, state).at(-1) || null
const cents = (n) => Math.round(Number(n) * 100)

const isAmount = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0

// Same maths as the practice register (portal .../training/sim/store.js):
// list price from the SEED world, then the trainee's line edits: unit or
// extended price override, item discount (percent rounded per line to the
// cent, fixed amounts capped at the line). No sales tax.
function lineCents(line, listCents) {
  const qty = Math.max(0, Number(line && line.qty) || 0)
  const unit = isAmount(line && line.unit_price) ? cents(line.unit_price) : listCents
  const extended = isAmount(line && line.extended) ? cents(line.extended) : unit * qty
  const d = line && line.discount
  let discount = 0
  if (d && typeof d === 'object') {
    if (isAmount(d.pct)) discount = Math.round(extended * Math.min(d.pct, 100) / 100)
    else if (isAmount(d.amount)) discount = Math.min(cents(d.amount), extended)
  }
  return extended - discount
}

function saleTotalCents(seedWorld, sale) {
  const price = Object.fromEntries(arr(seedWorld && seedWorld.products).map(p => [p.id, cents(p.price)]))
  return arr(sale && sale.lines).reduce((sum, l) => sum + (l && Object.hasOwn(price, l.product_id) ? lineCents(l, price[l.product_id]) : Infinity), 0)
}

const FRONT_DESK = {
  checked_in: ({ seedWorld, state }, check) => {
    const m = memberByRef(seedWorld, check.ref)
    return !!m && newCheckins(seedWorld, state).some(c => c && c.member_id === m.id)
  },
  no_wrong_checkins: ({ seedWorld, state }, check) => {
    const m = memberByRef(seedWorld, check.ref)
    return !!m && newCheckins(seedWorld, state).every(c => c && c.member_id === m.id)
  },
  sale_items: ({ seedWorld, state }, check) => {
    const sale = lastSale(seedWorld, state)
    if (!sale) return false
    const want = {}
    for (const it of arr(check.items)) {
      const p = productByRef(seedWorld, it.ref)
      if (!p) return false
      want[p.id] = (want[p.id] || 0) + Number(it.qty || 1)
    }
    const got = {}
    for (const l of arr(sale.lines)) got[l.product_id] = (got[l.product_id] || 0) + (Number(l.qty) || 0)
    const keys = new Set([...Object.keys(want), ...Object.keys(got)])
    return [...keys].every(k => (want[k] || 0) === (got[k] || 0))
  },
  sale_member: ({ seedWorld, state }, check) => {
    const sale = lastSale(seedWorld, state)
    if (!sale) return false
    if (check.ref == null) return !sale.member_id
    const m = memberByRef(seedWorld, check.ref)
    return !!m && sale.member_id === m.id
  },
  sale_tender: ({ seedWorld, state }, check) => {
    const sale = lastSale(seedWorld, state)
    const ok = arr(check.tender).length ? arr(check.tender) : [check.tender]
    return !!sale && ok.includes(sale.tender)
  },
  cash_tendered: ({ seedWorld, state }, check) => {
    const sale = lastSale(seedWorld, state)
    if (!sale || sale.tender !== 'cash') return false
    const given = cents(sale.cash_tendered)
    return given === cents(check.amount) && given >= saleTotalCents(seedWorld, sale)
  },
  one_sale: ({ seedWorld, state }) => newSales(seedWorld, state).length === 1,

  // ---- Member account (payments, freezes, cancellations) ----
  // Amounts owed always come from the SEED member, never the posted one.
  payment_taken: ({ seedWorld, state }, check) => {
    const m = memberByRef(seedWorld, check.ref)
    if (!m) return false
    const paid = added(seedWorld, state, 'payments').filter(p => p && p.member_id === m.id)
    const sum = paid.reduce((s, p) => s + (isAmount(p.amount) ? cents(p.amount) : 0), 0)
    const tenders = arr(check.tender)
    return paid.length > 0 && sum === cents(m.past_due) && (!tenders.length || paid.every(p => tenders.includes(p.tender)))
  },
  member_frozen: ({ seedWorld, state }, check) => {
    const f = lastFor(seedWorld, state, 'freezes', check.ref)
    return !!f && (check.months == null || Number(f.months) === Number(check.months))
  },
  member_not_frozen: ({ seedWorld, state }, check) => !lastFor(seedWorld, state, 'freezes', check.ref),
  member_cancelled: ({ seedWorld, state }, check) => !!lastFor(seedWorld, state, 'cancellations', check.ref),
  member_not_cancelled: ({ seedWorld, state }, check) => !lastFor(seedWorld, state, 'cancellations', check.ref),
  // fee: the club's cancellation fee; final dues: the member's next payment.
  cancel_fees: ({ seedWorld, state }, check) => {
    const m = memberByRef(seedWorld, check.ref)
    const c = lastFor(seedWorld, state, 'cancellations', check.ref)
    return !!m && !!c && isAmount(c.fee) && isAmount(c.final_dues) &&
      cents(c.fee) === cents(check.fee ?? 100) && cents(c.final_dues) === cents(m.next_due)
  },
  // ---- New Agreement ----
  // `ref` is a walk-in CONTACT in the seed world (not yet a member). The
  // agreement must be saved to pay (not held) for that name, on check.plan.
  agreement_saved: ({ seedWorld, state }, check) => !!agreementFor(seedWorld, state, check),
  // ...and Point Of Sale rang up that agreement's item once, on the new member.
  agreement_paid: ({ seedWorld, state }, check) => {
    const a = agreementFor(seedWorld, state, check)
    if (!a || !a.product_id) return false
    const sales = newSales(seedWorld, state).filter(s => arr(s.lines).some(l => l && l.product_id === a.product_id))
    const tenders = arr(check.tender)
    return sales.length === 1 && (!a.member_id || sales[0].member_id === a.member_id) &&
      (!tenders.length || tenders.includes(sales[0].tender))
  },
  // Nobody but `ref` had a payment, freeze or cancellation added.
  no_other_accounts: ({ seedWorld, state }, check) => {
    const m = memberByRef(seedWorld, check.ref)
    return !!m && ['payments', 'freezes', 'cancellations']
      .every(k => added(seedWorld, state, k).every(r => r && r.member_id === m.id))
  },
}

// `ref` is a walk-in contact (a new member) or a prospect / former member
// already in ABC; for those the agreement must be written on their own record
// (Convert to Primary Member / Rewrite), not as a second, new member.
function agreementFor(seedWorld, state, check) {
  const c = arr(seedWorld && seedWorld.contacts).find(x => x.ref === check.ref)
  const m = c ? null : memberByRef(seedWorld, check.ref)
  const who = c || m
  if (!who) return null
  const same = (x, y) => lower(String(x || '').trim()) === lower(y)
  return added(seedWorld, state, 'agreements').filter(a => a && a.status === 'pending_payment' &&
    same(a.first_name, who.first_name) && same(a.last_name, who.last_name) &&
    (!m || a.member_id === m.id) &&
    (!check.plan || a.plan_id === check.plan)).at(-1) || null
}

const added = (seedWorld, state, key) => arr(state[key]).slice(arr(seedWorld && seedWorld[key]).length)
function lastFor(seedWorld, state, key, ref) {
  const m = memberByRef(seedWorld, ref)
  return m ? added(seedWorld, state, key).filter(r => r && r.member_id === m.id).at(-1) || null : null
}

function gradeAttempt(mission, seedWorld, finalState, actionLog) { // eslint-disable-line no-unused-vars
  const checks = arr(mission && mission.checks)
  const state = finalState && typeof finalState === 'object' ? finalState : {}
  let total = 0
  let earned = 0
  const results = checks.map(check => {
    const weight = Math.max(0, Number(check.weight) || 0)
    total += weight
    const crm = EVALUATORS[check.type]
    const fd = FRONT_DESK[check.type]
    const contact = crm ? arr(seedWorld && seedWorld.contacts).find(c => c.ref === check.ref) : null
    let ok = false
    let message
    if (!crm && !fd) {
      message = `Unknown check type: ${check.type}`
    } else if (crm && !contact) {
      message = `Mission setup error: no contact "${check.ref}"`
    } else {
      try {
        ok = crm
          ? !!crm({ contact, reply: replyFor(seedWorld, state, contact.id), seedWorld, state }, check)
          : !!fd({ seedWorld, state }, check)
      } catch {
        ok = false
      }
      message = ok ? (check.pass || check.label) : (check.fail || check.label)
    }
    if (ok) earned += weight
    return { id: check.id, label: check.label, ok, message, weight }
  })
  const score = total ? Math.round((earned / total) * 100) : 0
  return { score, passed: score >= PASS_MARK, results }
}

const CHECK_TYPES = [...Object.keys(EVALUATORS), ...Object.keys(FRONT_DESK)]

module.exports = { gradeAttempt, PASS_MARK, CHECK_TYPES }
