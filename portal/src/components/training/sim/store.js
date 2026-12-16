// The practice world a trainee works in, held in the browser for one attempt.
// Pure: simReducer(state, action) -> state. dispatchSim also appends each
// action to the log the server stores with the attempt.
//
// Actions: open_conversation, send_message, receive_message (the lead texts
// back; free play only), add_tag, remove_tag, open_contact,
// update_field, add_note, set_owner, add_follower, remove_follower,
// move_opportunity, set_opportunity_status, book_appointment,
// reschedule_appointment, set_appointment_status, log_call, complete_manual_action,
// skip_manual_action (CRM). log_call is the Manual Actions "Log call": it sets
// Last Call Outcome, adds a contact note and, with action_id, completes that action;
// check_in, complete_sale, take_payment, freeze_member, cancel_member,
// add_member_alert (custom text, colour, note, when made and an optional
// yyyy-mm-dd expiry), dismiss_member_alert, add_member_note, enroll_event, unenroll_event, set_member_udf,
// block_time, remove_blocked_time, save_snippet, delete_snippet, save_trigger_link,
// delete_trigger_link (CRM tools; snippets and links start from sim/defaults.js);
// new_agreement (front desk). new_agreement saves an agreement; with Save and Pay
// it also creates the member and a pending POS item for what is due today.
// Member actions write to the one member record, so Club Home, Check In,
// Members and the Club Check In feed all show the same thing.
// A send with a blank body, a blank tag, a blank note, a field update with no
// field name, an open_contact with no contact, a check-in with no member or a
// sale with an empty cart is ignored and not logged.
import { DEFAULT_SNIPPETS, DEFAULT_TRIGGER_LINKS } from './defaults.js'

const clone = (v) => JSON.parse(JSON.stringify(v))
const APPT_STATUS = ['confirmed', 'showed', 'noshow', 'cancelled']
export const CALL_OUTCOMES = ['Answer', 'No Answer', 'Not Interested']
const MEMBER_ACTIONS = ['take_payment', 'freeze_member', 'cancel_member', 'add_member_alert', 'dismiss_member_alert', 'add_member_note', 'enroll_event', 'unenroll_event', 'set_member_udf']
const money2 = (n) => Math.round(Number(n) * 100) / 100

function updateMember(state, id, fn) {
  return { ...state, members: (state.members || []).map(m => (m.id === id ? fn(m) : m)) }
}
const STATUS_ALERTS = /^(PAYMENT OVERDUE|MEMBERSHIP FROZEN|MEMBERSHIP EXPIRED|MEMBERSHIP CANCELLED)/
const withStatusAlert = (m, text) => ({ ...m, alerts: [{ text, level: 'danger' }, ...(m.alerts || []).filter(a => !STATUS_ALERTS.test(a.text))] })

function setManualAction(state, id, status, at, outcome) {
  return { ...state, manual_actions: (state.manual_actions || []).map(a => (a.id === id && a.status === 'pending' ? { ...a, status, done_at: at, ...(outcome ? { outcome } : {}) } : a)) }
}

const CALENDAR_KEYS = ['tour', 'day_one']
const upsert = (list, rec) => ((list || []).some(x => x.id === rec.id) ? list.map(x => (x.id === rec.id ? { ...x, ...rec } : x)) : [...(list || []), rec])

export function initSim(world) {
  const state = clone(world || { contacts: [], conversations: [] })
  if (!Array.isArray(state.snippets)) state.snippets = clone(DEFAULT_SNIPPETS)
  if (!Array.isArray(state.trigger_links)) state.trigger_links = clone(DEFAULT_TRIGGER_LINKS)
  return { state, log: [] }
}

function updateConversation(state, contactId, fn) {
  const exists = state.conversations.some(c => c.contact_id === contactId)
  const list = exists ? state.conversations : [...state.conversations, { contact_id: contactId, unread: false, messages: [] }]
  return { ...state, conversations: list.map(c => (c.contact_id === contactId ? fn(c) : c)) }
}

function updateContact(state, contactId, fn) {
  return { ...state, contacts: state.contacts.map(c => (c.id === contactId ? fn(c) : c)) }
}

// Fields stored on the contact itself; anything else lives in contact.fields.
const CORE_FIELDS = ['first_name', 'last_name', 'email', 'phone']

function isNoop(action) {
  if (action.type === 'send_message' || action.type === 'add_note') return !String(action.body || '').trim()
  if (action.type === 'receive_message') return !action.contact_id || !String(action.body || '').trim()
  if (action.type === 'open_contact') return !action.contact_id
  if (action.type === 'update_field') return !String(action.field || '').trim()
  if (action.type === 'add_follower' || action.type === 'remove_follower') return !String(action.follower || '').trim()
  if (action.type === 'add_tag' || action.type === 'remove_tag') return !String(action.tag || '').trim()
  if (action.type === 'check_in') return !action.member_id
  if (action.type === 'complete_sale') return !(action.lines || []).some(l => l && l.product_id && Number(l.qty) > 0)
  if (['move_opportunity', 'set_opportunity_status'].includes(action.type)) return !action.opportunity_id
  if (action.type === 'book_appointment') return !action.contact_id || !action.calendar || Number.isNaN(Date.parse(action.start))
  if (action.type === 'reschedule_appointment') return !action.appointment_id || Number.isNaN(Date.parse(action.start))
  if (action.type === 'set_appointment_status') return !action.appointment_id || !APPT_STATUS.includes(action.status)
  if (action.type === 'log_call') return !action.contact_id || !CALL_OUTCOMES.includes(action.outcome)
  if (action.type === 'complete_manual_action' || action.type === 'skip_manual_action') return !action.action_id
  if (action.type === 'block_time') return !action.block_id || Number.isNaN(Date.parse(action.start)) || !(Date.parse(action.end) > Date.parse(action.start))
  if (action.type === 'remove_blocked_time') return !action.block_id
  if (action.type === 'save_snippet') return !action.snippet_id || !String(action.name || '').trim() || !String(action.body || '').trim()
  if (action.type === 'delete_snippet') return !action.snippet_id
  if (action.type === 'save_trigger_link') return !action.link_id || !String(action.name || '').trim() || !/^https?:\/\/\S+$/i.test(String(action.url || '').trim())
  if (action.type === 'delete_trigger_link') return !action.link_id
  if (MEMBER_ACTIONS.includes(action.type) && !action.member_id) return true
  if (action.type === 'take_payment') return !(Number(action.amount) > 0)
  if (action.type === 'freeze_member') return !(Number(action.months) > 0)
  if (action.type === 'add_member_alert' || action.type === 'add_member_note') return !String(action.text || '').trim()
  if (action.type === 'enroll_event' || action.type === 'unenroll_event') return !action.event_id
  if (action.type === 'new_agreement') return !action.agreement || !action.agreement.plan_id || !String(action.agreement.first_name || '').trim() || !String(action.agreement.last_name || '').trim()
  return false
}

export function simReducer(state, action) {
  if (isNoop(action)) return state
  switch (action.type) {
    case 'open_conversation':
      return updateConversation(state, action.contact_id, c => ({ ...c, unread: false }))
    case 'send_message':
      return updateConversation(state, action.contact_id, c => ({
        ...c,
        unread: false,
        messages: [...c.messages, { dir: 'out', body: String(action.body).trim(), at: action.at || new Date().toISOString() }],
      }))
    case 'receive_message':
      return updateConversation(state, action.contact_id, c => ({
        ...c,
        unread: true,
        messages: [...c.messages, { dir: 'in', body: String(action.body).trim(), at: action.at || new Date().toISOString() }],
      }))
    case 'add_tag': {
      const tag = String(action.tag).trim()
      return updateContact(state, action.contact_id, c =>
        (c.tags || []).some(t => t.toLowerCase() === tag.toLowerCase()) ? c : { ...c, tags: [...(c.tags || []), tag] })
    }
    case 'remove_tag': {
      const tag = String(action.tag).trim().toLowerCase()
      return updateContact(state, action.contact_id, c => ({ ...c, tags: (c.tags || []).filter(t => t.toLowerCase() !== tag) }))
    }
    case 'open_contact':
      return state
    case 'update_field': {
      const field = String(action.field).trim()
      const value = typeof action.value === 'string' ? action.value.trim() : action.value ?? null
      return updateContact(state, action.contact_id, c => (CORE_FIELDS.includes(field)
        ? { ...c, [field]: value ?? '' }
        : { ...c, fields: { ...(c.fields || {}), [field]: value } }))
    }
    case 'add_note':
      return updateContact(state, action.contact_id, c => ({
        ...c,
        notes: [...(c.notes || []), { body: String(action.body).trim(), at: action.at || new Date().toISOString() }],
      }))
    case 'set_owner':
      return updateContact(state, action.contact_id, c => ({ ...c, owner: action.owner ? String(action.owner) : null }))
    case 'add_follower': {
      const f = String(action.follower).trim()
      return updateContact(state, action.contact_id, c =>
        (c.followers || []).includes(f) ? c : { ...c, followers: [...(c.followers || []), f] })
    }
    case 'remove_follower': {
      const f = String(action.follower).trim()
      return updateContact(state, action.contact_id, c => ({ ...c, followers: (c.followers || []).filter(x => x !== f) }))
    }
    case 'check_in':
      return { ...state, checkins: [...(state.checkins || []), { member_id: action.member_id, via: action.via || 'search', at: action.at || new Date().toISOString() }] }
    case 'complete_sale':
      return {
        ...state,
        sales: [...(state.sales || []), {
          id: action.sale_id || `sale-${(state.sales || []).length + 1}`,
          member_id: action.member_id || null,
          lines: (action.lines || []).filter(l => l && l.product_id && Number(l.qty) > 0).map(saleLine),
          tender: action.tender,
          cash_tendered: action.cash_tendered ?? null,
          at: action.at || new Date().toISOString(),
        }],
      }
    case 'move_opportunity':
      return { ...state, opportunities: (state.opportunities || []).map(o => (o.id === action.opportunity_id ? { ...o, stage: String(action.stage || o.stage) } : o)) }
    case 'set_opportunity_status':
      return { ...state, opportunities: (state.opportunities || []).map(o => (o.id === action.opportunity_id ? { ...o, status: String(action.status || o.status) } : o)) }
    case 'book_appointment':
      return { ...state, appointments: [...(state.appointments || []), {
        id: action.appointment_id || `appt-${(state.appointments || []).length + 1}`,
        contact_id: action.contact_id, calendar: action.calendar, at: new Date(action.start).toISOString(),
        status: APPT_STATUS.includes(action.status) ? action.status : 'confirmed',
        ...(String(action.title || '').trim() ? { title: String(action.title).trim() } : {}),
      }] }
    case 'reschedule_appointment':
      return { ...state, appointments: (state.appointments || []).map(a => (a.id === action.appointment_id ? { ...a, at: new Date(action.start).toISOString(), status: 'confirmed' } : a)) }
    case 'set_appointment_status':
      return { ...state, appointments: (state.appointments || []).map(a => (a.id === action.appointment_id ? { ...a, status: action.status } : a)) }

    // ---- manual actions ----
    case 'log_call': {
      const at = action.at || new Date().toISOString()
      const note = String(action.note || '').trim()
      let s1 = { ...state, call_logs: [...(state.call_logs || []), { contact_id: action.contact_id, outcome: action.outcome, action_id: action.action_id || null, note, at }] }
      s1 = updateContact(s1, action.contact_id, c => ({
        ...c,
        fields: { ...(c.fields || {}), last_call_outcome: action.outcome },
        notes: [...(c.notes || []), { body: `Call logged: ${action.outcome}${note ? ` - ${note}` : ''}`, at }],
      }))
      return action.action_id ? setManualAction(s1, action.action_id, 'done', at, action.outcome) : s1
    }
    case 'complete_manual_action':
      return setManualAction(state, action.action_id, 'done', action.at || new Date().toISOString())
    case 'skip_manual_action':
      return setManualAction(state, action.action_id, 'skipped', action.at || new Date().toISOString())

    // ---- calendar blocked time ----
    case 'block_time': {
      const rec = { id: action.block_id, calendar: CALENDAR_KEYS.includes(action.calendar) ? action.calendar : 'all',
        start: new Date(action.start).toISOString(), end: new Date(action.end).toISOString(), title: String(action.title || '').trim() }
      const list = state.blocked_slots || []
      return { ...state, blocked_slots: list.some(x => x.id === rec.id) ? list.map(x => (x.id === rec.id ? rec : x)) : [...list, rec] }
    }
    case 'remove_blocked_time':
      return { ...state, blocked_slots: (state.blocked_slots || []).filter(x => x.id !== action.block_id) }

    // ---- conversations: snippets and trigger links (add or edit by id) ----
    case 'save_snippet':
      return { ...state, snippets: upsert(state.snippets, { id: action.snippet_id, name: String(action.name).trim(), body: String(action.body).trim(), kind: action.kind === 'email' ? 'email' : 'text', updated_at: action.at || new Date().toISOString() }) }
    case 'delete_snippet':
      return { ...state, snippets: (state.snippets || []).filter(x => x.id !== action.snippet_id) }
    case 'save_trigger_link':
      return { ...state, trigger_links: upsert(state.trigger_links, { id: action.link_id, name: String(action.name).trim(), url: String(action.url).trim(), clicks: (state.trigger_links || []).find(x => x.id === action.link_id)?.clicks || 0 }) }
    case 'delete_trigger_link':
      return { ...state, trigger_links: (state.trigger_links || []).filter(x => x.id !== action.link_id) }

    // ---- member account ----
    case 'take_payment': {
      const amount = money2(action.amount)
      const s1 = { ...state, payments: [...(state.payments || []), { member_id: action.member_id, amount, tender: action.tender || 'card', at: action.at || new Date().toISOString() }] }
      return updateMember(s1, action.member_id, m => {
        const left = Math.max(0, money2((m.past_due || 0) - amount))
        if (left > 0) return { ...m, past_due: left }
        const alerts = (m.alerts || []).filter(a => !/^PAYMENT OVERDUE/.test(a.text))
        return { ...m, past_due: 0, alerts, status: m.status === 'past_due' ? 'active' : m.status }
      })
    }
    case 'freeze_member': {
      const months = Math.floor(Number(action.months))
      const s1 = { ...state, freezes: [...(state.freezes || []), { member_id: action.member_id, months, start: action.start || null, freeze_type: action.freeze_type || null, reason: action.reason || '', at: action.at || new Date().toISOString() }] }
      return updateMember(s1, action.member_id, m => ({ ...withStatusAlert(m, 'MEMBERSHIP FROZEN'), status: 'frozen', freeze: { months, start: action.start || null } }))
    }
    case 'cancel_member': {
      const rec = { member_id: action.member_id, reason: action.reason || '', fee: action.fee ?? null, final_dues: action.final_dues ?? null, at: action.at || new Date().toISOString() }
      const s1 = { ...state, cancellations: [...(state.cancellations || []), rec] }
      return updateMember(s1, action.member_id, m => ({ ...withStatusAlert(m, 'MEMBERSHIP CANCELLED'), status: 'cancelled' }))
    }
    case 'add_member_alert':
      return updateMember(state, action.member_id, m => ({ ...m, alerts: [...(m.alerts || []), {
        text: String(action.text).trim(), level: action.level === 'danger' ? 'danger' : 'info',
        ...(action.color ? { color: String(action.color) } : null), ...(action.note ? { note: String(action.note) } : null),
        ...(action.at ? { at: String(action.at) } : null), ...(/^\d{4}-\d{2}-\d{2}$/.test(action.expires || '') ? { expires: action.expires } : null),
      }] }))
    case 'dismiss_member_alert':
      return updateMember(state, action.member_id, m => ({ ...m, alerts: (m.alerts || []).filter((a, i) => !(i === Number(action.index) && a.level !== 'danger')) }))
    case 'set_member_udf':
      return updateMember(state, action.member_id, m => ({ ...m, udf: { ...(m.udf || {}), ...Object.fromEntries(Object.entries(action.fields || {}).map(([k, v]) => [k, String(v ?? '').trim()])) } }))
    case 'add_member_note':
      return updateMember(state, action.member_id, m => ({ ...m, notes: [...(m.notes || []), { body: String(action.text).trim(), at: action.at || new Date().toISOString() }] }))
    case 'enroll_event':
      return updateMember(state, action.member_id, m => ((m.enrollments || []).some(e => e.event_id === action.event_id) ? m
        : { ...m, enrollments: [...(m.enrollments || []), { event_id: action.event_id, name: String(action.name || ''), start: action.start || null }] }))
    case 'unenroll_event':
      return updateMember(state, action.member_id, m => ({ ...m, enrollments: (m.enrollments || []).filter(e => e.event_id !== action.event_id) }))
    case 'new_agreement': {
      const a = action.agreement
      const n = (state.agreements || []).length + 1
      const rec = { id: a.id || `agr-${n}`, ...a, status: action.pay ? 'pending_payment' : 'hold', at: action.at || new Date().toISOString() }
      let s1 = { ...state, agreements: [...(state.agreements || []), rec] }
      if (!action.pay) return s1
      const memberId = a.member_id || `new-member-${n}`
      const fields = {
        first_name: a.first_name.trim(), last_name: a.last_name.trim(), barcode: String(a.barcode || ''),
        agreement_number: String(a.agreement_number || ''), membership_type: a.membership_type || 'SINGLE', status: 'active',
        birth_year: Number(String(a.dob || '').slice(0, 4)) || null, past_due: 0, next_due: Number(a.dues) || 0, join_months_ago: 0,
        email: a.email || null, phone: a.phone || null, plan: a.plan_name || null,
      }
      // Convert (a prospect) and Rewrite (a current or former member) update
      // that person, replacing their old agreement (and any freeze); a walk-in
      // becomes a new member.
      s1 = (s1.members || []).some(m => m.id === memberId)
        ? updateMember(s1, memberId, m => ({ ...m, ...fields, freeze: null, alerts: (m.alerts || []).filter(al => !/PROSPECT|EXPIRED|CANCELLED|FROZEN/i.test(al.text || '')) }))
        : { ...s1, members: [...(s1.members || []), { id: memberId, ...fields, alerts: [] }] }
      const items = Array.isArray(a.product_items) && a.product_items.length
        ? a.product_items.map(it => ({ id: it.id, name: it.name, category: 'Agreements', price: Number(it.price) || 0, agreement_id: rec.id }))
        : a.product_id ? [{ id: a.product_id, name: `New Agreement: ${a.plan_name}`, category: 'Agreements', price: Number(a.due_today) || 0, agreement_id: rec.id }] : []
      if (items.length) s1 = { ...s1, products: [...(s1.products || []), ...items] }
      return s1
    }
    default:
      return state
  }
}

export function dispatchSim(sim, action) {
  if (isNoop(action)) return sim
  const stamped = { ...action, at: new Date().toISOString() }
  return { state: simReducer(sim.state, stamped), log: [...sim.log, stamped] }
}

// Money helpers for the POS, in cents so $3.50 x 3 is exactly $10.50.
// Same maths as the real register (and as auth/.../training/checks.js):
//   extended = unit x qty (an extended price override replaces it)
//   discount = percent: round(extended x pct / 100) per line; fixed: min(amount, extended)
//   pre-tax  = extended - discount;  total = sum(pre-tax) + tax (no sales tax here)
const cents = (n) => Math.round(Number(n) * 100)
const isAmount = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0

function discountCents(d, extendedCents) {
  if (!d || typeof d !== 'object') return 0
  if (isAmount(d.pct)) return Math.round(extendedCents * Math.min(d.pct, 100) / 100)
  if (isAmount(d.amount)) return Math.min(cents(d.amount), extendedCents)
  return 0
}

function lineCents(line, listPrice) {
  const qty = Math.max(0, Number(line && line.qty) || 0)
  const unit = isAmount(line && line.unit_price) ? cents(line.unit_price) : cents(listPrice)
  const extended = isAmount(line && line.extended) ? cents(line.extended) : unit * qty
  const shownUnit = isAmount(line && line.extended) && qty ? Math.round(extended / qty) : unit
  const discount = discountCents(line && line.discount, extended)
  return { unit: shownUnit, extended, discount, preTax: extended - discount }
}

export function lineAmounts(line, listPrice) {
  const c = lineCents(line, listPrice)
  return { unit: c.unit / 100, extended: c.extended / 100, discount: c.discount / 100, preTax: c.preTax / 100 }
}

// Footer totals for a cart. Lines for products not in the world count as 0.
export function saleTotals(products, lines) {
  const price = Object.fromEntries((products || []).map(p => [p.id, p.price]))
  let extended = 0
  let discounts = 0
  for (const l of lines || []) {
    if (!(l && Object.hasOwn(price, l.product_id))) continue
    const c = lineCents(l, price[l.product_id])
    extended += c.extended
    discounts += c.discount
  }
  const tax = 0
  const total = extended - discounts
  return { extended: extended / 100, discounts: discounts / 100, tax: tax / 100, total: total / 100, grand: (total + tax) / 100 }
}

export function cartTotal(products, lines) {
  return saleTotals(products, lines).grand
}

// Change owed, or null when the cash doesn't cover the total.
export function changeDue(total, tendered) {
  const diff = cents(tendered) - cents(total)
  return diff >= 0 ? diff / 100 : null
}

// A sale line as stored: product + qty, plus only the register edits made.
function saleLine(l) {
  const out = { product_id: l.product_id, qty: Number(l.qty) }
  if (isAmount(l.unit_price)) out.unit_price = l.unit_price
  if (isAmount(l.extended)) out.extended = l.extended
  const d = l.discount
  if (d && typeof d === 'object' && (isAmount(d.pct) || isAmount(d.amount))) {
    out.discount = isAmount(d.pct) ? { name: String(d.name || ''), pct: d.pct } : { name: String(d.name || ''), amount: d.amount }
  }
  if (l.waive_tax === true) out.waive_tax = true
  const comm = Array.isArray(l.commissions) ? l.commissions.filter(c => c && c.employee) : []
  if (comm.length) out.commissions = comm.map(c => ({ employee: String(c.employee), pct: Number(c.pct) || 0 }))
  return out
}
