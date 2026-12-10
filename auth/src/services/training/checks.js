// auth/src/services/training/checks.js
// Grades a training attempt. Pure: (mission, seedWorld, finalState, actionLog)
// -> { score, passed, results }. No I/O, so it runs the same in tests.
//
// Contacts are always resolved by ref from the SEED world the server stored,
// never from the posted state, so a client can't invent a contact to satisfy
// a check. The posted state is only read for what the trainee changed.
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
}

function gradeAttempt(mission, seedWorld, finalState, actionLog) { // eslint-disable-line no-unused-vars
  const checks = arr(mission && mission.checks)
  const state = finalState && typeof finalState === 'object' ? finalState : {}
  let total = 0
  let earned = 0
  const results = checks.map(check => {
    const weight = Math.max(0, Number(check.weight) || 0)
    total += weight
    const contact = arr(seedWorld && seedWorld.contacts).find(c => c.ref === check.ref)
    const evaluate = EVALUATORS[check.type]
    let ok = false
    let message
    if (!evaluate) {
      message = `Unknown check type: ${check.type}`
    } else if (!contact) {
      message = `Mission setup error: no contact "${check.ref}"`
    } else {
      try {
        ok = !!evaluate({ contact, reply: replyFor(seedWorld, state, contact.id), seedWorld, state }, check)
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

module.exports = { gradeAttempt, PASS_MARK }
