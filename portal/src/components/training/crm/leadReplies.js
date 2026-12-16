// AI text replies in free-play practice GHL. After the trainee texts a
// contact, the contact "reads" it, types for a bit and answers (or leaves
// them on read). The reply is a receive_message sim action, so it lands in
// Conversations as unread like a real inbound text. Missions never get
// replies: their worlds are graded and must stay fixed.
import { createContext, useContext } from 'react'
import { fieldValue } from './crmData.js'

// Contact ids currently "typing", for the bubble in the thread.
export const TypingContext = createContext(new Set())
export const useTyping = () => useContext(TypingContext)

// Quiet time before the lead starts typing (they don't sit on their phone),
// then typing time that grows with the length of the reply.
export const readDelayMs = (rand = Math.random) => 3000 + Math.round(rand() * 5000)
export const typingMs = (reply) => Math.min(6000, 1200 + String(reply || '').length * 45)

// What the server needs to answer: who the lead is and the thread so far.
export function replyRequest(state, contactId, difficulty) {
  const contact = (state.contacts || []).find(c => c.id === contactId)
  const conv = (state.conversations || []).find(c => c.contact_id === contactId)
  if (!contact || !conv || !conv.messages.length) return null
  const messages = conv.messages.slice(-30).map(m => ({ dir: m.dir, body: m.body }))
  if (messages[messages.length - 1].dir !== 'out') return null
  return {
    contact: { id: contact.id, first_name: contact.first_name, last_name: contact.last_name, source: fieldValue(contact, 'utm_source', new Date()) || fieldValue(contact, 'contact_source', new Date()) || '', tags: contact.tags || [] },
    messages,
    difficulty,
  }
}
