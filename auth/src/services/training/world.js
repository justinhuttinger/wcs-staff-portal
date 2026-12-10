// auth/src/services/training/world.js
// Builds the fake world one training attempt runs in: contacts, their text
// conversations, and a clock. Every name, phone and email is invented (the
// repo is public): phones are (503) 555-01xx, emails are @example.com.
//
// A mission's seed names contacts by `ref` ("lead", "member"); checks address
// contacts by that ref, so the generated ids never need to be known up front.
const crypto = require('node:crypto')

const FIRST = ['Dana', 'Marcus', 'Priya', 'Tyler', 'Megan', 'Luis', 'Hannah', 'Jordan', 'Kayla', 'Devin',
  'Rosa', 'Caleb', 'Nina', 'Owen', 'Brianna', 'Eli', 'Sofia', 'Trevor', 'Alyssa', 'Mateo', 'Grace', 'Isaac']
const LAST = ['Reyes', 'Nguyen', 'Carter', 'Brooks', 'Patel', 'Hughes', 'Foster', 'Ramirez', 'Kim', 'Sullivan',
  'Ortiz', 'Bennett', 'Walsh', 'Coleman', 'Price', 'Jenkins', 'Morales', 'Hayes', 'Fischer', 'Lam']

function pick(list, rand) {
  return list[Math.min(list.length - 1, Math.floor(rand() * list.length))]
}

// Unique first+last per world: walk forward from the random pick on a clash.
function uniqueName(rand, used) {
  let f = FIRST.indexOf(pick(FIRST, rand))
  let l = LAST.indexOf(pick(LAST, rand))
  for (let i = 0; i < FIRST.length * LAST.length; i++) {
    const name = `${FIRST[f]} ${LAST[l]}`
    if (!used.has(name)) { used.add(name); return [FIRST[f], LAST[l]] }
    l = (l + 1) % LAST.length
    if (l === 0) f = (f + 1) % FIRST.length
  }
  throw new Error('ran out of fake names')
}

function buildWorld(seedTemplate, rand = Math.random, now = new Date()) {
  const seed = seedTemplate || {}
  const used = new Set()
  const contacts = (seed.contacts || []).map((c, i) => {
    const [first, last] = c.first_name && c.last_name ? [c.first_name, c.last_name] : uniqueName(rand, used)
    return {
      id: crypto.randomUUID(),
      ref: c.ref,
      first_name: first,
      last_name: last,
      phone: `(503) 555-01${String(i % 100).padStart(2, '0')}`,
      email: `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '') + '@example.com',
      tags: [...(c.tags || [])],
      notes: [...(c.notes || [])],
    }
  })
  const idByRef = Object.fromEntries(contacts.map(c => [c.ref, c.id]))
  const conversations = (seed.conversations || [])
    .filter(cv => idByRef[cv.ref])
    .map(cv => ({
      contact_id: idByRef[cv.ref],
      unread: !!cv.unread,
      messages: (cv.messages || []).map(m => ({
        dir: m.dir === 'out' ? 'out' : 'in',
        body: String(m.body || ''),
        at: new Date(now.getTime() - (Number(m.minutes_ago) || 0) * 60000).toISOString(),
      })),
    }))
  return { now: now.toISOString(), contacts, conversations }
}

module.exports = { buildWorld }
