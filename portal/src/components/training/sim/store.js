// The practice world a trainee works in, held in the browser for one attempt.
// Pure: simReducer(state, action) -> state. dispatchSim also appends each
// action to the log the server stores with the attempt.
//
// Actions: open_conversation, send_message, add_tag, remove_tag.
// A send with a blank body (or a blank tag) is ignored and not logged.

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
    default:
      return state
  }
}

export function dispatchSim(sim, action) {
  if (isNoop(action)) return sim
  const stamped = { ...action, at: new Date().toISOString() }
  return { state: simReducer(sim.state, stamped), log: [...sim.log, stamped] }
}
