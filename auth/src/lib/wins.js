// Pure helpers for Home's "Wins today" feed. No I/O.

/**
 * ABC's create_timestamp is a bare local time in ABC's own zone (Central):
 * read against the sync log, Central is the only zone that never puts a
 * creation after the row's latest sync. Returns an ISO instant, or null.
 */
function centralToISO(raw) {
  const m = String(raw || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/)
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m.map(Number)
  const guess = Date.UTC(y, mo - 1, d, h, mi, s || 0)
  // Offset of Chicago at (about) that instant, DST-correct.
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', timeZoneName: 'shortOffset' })
    .formatToParts(new Date(guess)).find(p => p.type === 'timeZoneName')?.value || 'GMT-6'
  const off = Number((name.match(/GMT([+-]\d+)/) || [])[1] || -6)
  return new Date(guess - off * 3600 * 1000).toISOString()
}

const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
const phone10 = p => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : null }

/** Keys that say two records are the same person: email, phone, full name. */
function personKeys({ email, phone, name }) {
  const keys = []
  if (email && email.includes('@')) keys.push('e:' + norm(email))
  const p = phone10(phone)
  if (p) keys.push('p:' + p)
  if (name && norm(name).includes(' ')) keys.push('n:' + norm(name))
  return keys
}

const KIND_LABEL = { membership: 'Membership sold', pt: 'PT sold', dayone: 'Day One booked', vip: 'VIP added' }

/**
 * Attach `related` to each win: the person's other wins today plus any Day
 * One on the books around today, so a tap can say "also booked a Day One".
 * `dayOnes` rows: { id, keys, date, trainer, outcome, status }.
 */
function linkWins(wins, dayOnes = []) {
  const byKey = new Map()
  for (const w of wins) for (const k of w.keys || []) {
    if (!byKey.has(k)) byKey.set(k, [])
    byKey.get(k).push(w)
  }
  const d1ByKey = new Map()
  for (const d of dayOnes) for (const k of d.keys || []) {
    if (!d1ByKey.has(k)) d1ByKey.set(k, [])
    d1ByKey.get(k).push(d)
  }
  return wins.map(w => {
    const seen = new Set([w.id])
    const related = []
    for (const k of w.keys || []) for (const o of byKey.get(k) || []) {
      if (seen.has(o.id)) continue
      seen.add(o.id)
      related.push({ kind: o.kind, label: KIND_LABEL[o.kind], at: o.at, who: o.who })
    }
    if (w.kind !== 'dayone' && w.kind !== 'pt') {
      const d1seen = new Set()
      for (const k of w.keys || []) for (const d of d1ByKey.get(k) || []) {
        if (d1seen.has(d.id) || seen.has('d' + d.id)) continue
        d1seen.add(d.id)
        related.push({ kind: 'dayone_appt', label: 'Day One', date: d.date, who: d.trainer, outcome: d.outcome || d.status || null })
      }
    }
    const { keys, ...rest } = w
    return { ...rest, related }
  })
}

module.exports = { centralToISO, personKeys, linkWins, KIND_LABEL, phone10 }
