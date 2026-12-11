// The practice world a trainee works in, held in the browser for one attempt.
// Pure: simReducer(state, action) -> state. dispatchSim also appends each
// action to the log the server stores with the attempt.
//
// Actions: open_conversation, send_message, add_tag, remove_tag, open_contact,
// update_field, add_note, set_owner, add_follower, remove_follower (CRM);
// check_in, complete_sale (front desk).
// A send with a blank body, a blank tag, a blank note, a field update with no
// field name, an open_contact with no contact, a check-in with no member or a
// sale with an empty cart is ignored and not logged.

const clone = (v) => JSON.parse(JSON.stringify(v))

export function initSim(world) {
  return { state: clone(world || { contacts: [], conversations: [] }), log: [] }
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
  if (action.type === 'open_contact') return !action.contact_id
  if (action.type === 'update_field') return !String(action.field || '').trim()
  if (action.type === 'add_follower' || action.type === 'remove_follower') return !String(action.follower || '').trim()
  if (action.type === 'add_tag' || action.type === 'remove_tag') return !String(action.tag || '').trim()
  if (action.type === 'check_in') return !action.member_id
  if (action.type === 'complete_sale') return !(action.lines || []).some(l => l && l.product_id && Number(l.qty) > 0)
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
