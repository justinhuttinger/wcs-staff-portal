// The practice world a trainee works in, held in the browser for one attempt.
// Pure: simReducer(state, action) -> state. dispatchSim also appends each
// action to the log the server stores with the attempt.
//
// Actions: open_conversation, send_message, add_tag, remove_tag (CRM);
// check_in, complete_sale (front desk).
// A send with a blank body, a blank tag, a check-in with no member or a sale
// with an empty cart is ignored and not logged.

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

function isNoop(action) {
  if (action.type === 'send_message') return !String(action.body || '').trim()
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
    case 'check_in':
      return { ...state, checkins: [...(state.checkins || []), { member_id: action.member_id, via: action.via || 'search', at: action.at || new Date().toISOString() }] }
    case 'complete_sale':
      return {
        ...state,
        sales: [...(state.sales || []), {
          id: action.sale_id || `sale-${(state.sales || []).length + 1}`,
          member_id: action.member_id || null,
          lines: (action.lines || []).filter(l => l && l.product_id && Number(l.qty) > 0).map(l => ({ product_id: l.product_id, qty: Number(l.qty) })),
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
const cents = (n) => Math.round(Number(n) * 100)

export function cartTotal(products, lines) {
  const price = Object.fromEntries((products || []).map(p => [p.id, cents(p.price)]))
  return (lines || []).reduce((sum, l) => sum + (price[l.product_id] || 0) * (Number(l.qty) || 0), 0) / 100
}

// Change owed, or null when the cash doesn't cover the total.
export function changeDue(total, tendered) {
  const diff = cents(tendered) - cents(total)
  return diff >= 0 ? diff / 100 : null
}
