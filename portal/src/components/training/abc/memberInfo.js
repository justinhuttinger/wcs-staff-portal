// Display-only member extras shared by Club Home and Member Details.
// Services are invented from the member id so they're stable per member.
export function memberServices(m) {
  if (!m) return []
  const h = [...String(m.id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7)
  const list = []
  if (m.membership_type === 'PREMIUM') list.push(['Tanning Unlimited', 'Unlimited', 'No Expiration'])
  if (h % 3 === 0) list.push(['PT 30 MIN', String(1 + (h % 8)), '12/31/2026'])
  if (h % 4 === 1) list.push(['Day One Session', '1', 'No Expiration'])
  return list
}

const money2 = (n) => `$${Number(n || 0).toFixed(2)}`
const sortNewest = (list) => list.filter(x => x.at).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

// Activities: everything that happened on the member's account in this
// practice world, newest first. { at, kind, detail }
export function memberActivity(member, state) {
  if (!member) return []
  const mine = (list) => (list || []).filter(x => x && x.member_id === member.id)
  const out = [
    ...mine(state.checkins).map(c => ({ at: c.at, kind: 'Check In', detail: c.via === 'barcode' ? 'Barcode scan' : 'Member search' })),
    ...mine(state.payments).map(p => ({ at: p.at, kind: 'Payment', detail: `${money2(p.amount)} by ${p.tender === 'card' ? 'Credit Card' : p.tender === 'card_on_file' ? 'Card on File' : p.tender === 'cash' ? 'Cash' : p.tender}` })),
    ...mine(state.freezes).map(f => ({ at: f.at, kind: 'Freeze', detail: `${f.months} month${f.months === 1 ? '' : 's'}${f.reason ? `: ${f.reason}` : ''}` })),
    ...mine(state.cancellations).map(c => ({ at: c.at, kind: 'Cancellation', detail: `${c.reason || 'No reason'}. Fee ${money2(c.fee)}, final dues ${money2(c.final_dues)}` })),
    ...mine(state.sales).map(s => ({ at: s.at, kind: 'POS Sale', detail: `${(s.lines || []).reduce((n, l) => n + (Number(l.qty) || 0), 0)} item(s)` })),
    ...(member.notes || []).map(n => ({ at: n.at, kind: 'Note', detail: n.body })),
  ]
  return sortNewest(out)
}

// Documents on file: the membership agreement (Image System), the signed
// contract (Member Document), the welcome email and any signed freeze or
// cancellation form. { id, name, at, signed, location, type, file }
export const DOC_LOCATIONS = ['All', 'Club', 'Image System', 'EMail', 'Member Document', 'Previous Company Documents']
export function memberDocuments(member, state, now) {
  if (!member) return []
  const joined = new Date(Date.parse(now || new Date().toISOString()) - Number(member.join_months_ago || 0) * 30 * 86400000).toISOString()
  const agr = (state.agreements || []).find(a => a.member_id === member.id)
  const at = agr?.at || joined
  const stamp = (iso) => iso.slice(0, 19).replace('T', ' ')
  const docs = [
    { id: 'agreement', name: `Membership Agreement #${member.agreement_number}`, at, signed: agr ? !!agr.signed : true, location: 'Image System', type: 'AGREEMENT', file: '--' },
    { id: 'contract', name: 'Membership Contract', at, signed: agr ? !!agr.signed : true, location: 'Member Document', type: 'CONTRACT', file: `CONTRACT - ${stamp(at)}` },
    { id: 'welcome', name: 'Welcome Email', at: new Date(Date.parse(at) - 2 * 3600000).toISOString(), signed: false, location: 'EMail', type: 'EMAIL', file: '--' },
  ]
  for (const [i, f] of (state.freezes || []).filter(x => x.member_id === member.id).entries()) docs.push({ id: `freeze-${i}`, name: 'Freeze Request', at: f.at, signed: true, location: 'Member Document', type: 'FREEZE', file: `FREEZE - ${stamp(f.at)}` })
  for (const [i, c] of (state.cancellations || []).filter(x => x.member_id === member.id).entries()) docs.push({ id: `cancel-${i}`, name: 'Cancellation Request', at: c.at, signed: true, location: 'Member Document', type: 'CANCEL', file: `CANCEL - ${stamp(c.at)}` })
  return sortNewest(docs)
}
// The Documents search: "All" lists everything, any other location only its own.
export const documentsAt = (docs, location) => (location === 'All' ? docs : docs.filter(d => d.location === location))

// User Defined Fields the club tracks on every member. Practice defaults are
// invented from the member id; saved values live on member.udf.
export const UDF_FIELDS = [
  ['referral_source', 'Referral Source', ['', 'Walk In', 'Friend', 'Website', 'Facebook', 'Instagram', 'Google', 'Event']],
  ['fitness_goal', 'Fitness Goal', ['', 'Lose Weight', 'Build Muscle', 'Get Stronger', 'Improve Health', 'Train for an Event']],
  ['shirt_size', 'T-Shirt Size', ['', 'XS', 'S', 'M', 'L', 'XL', 'XXL']],
  ['preferred_contact', 'Preferred Contact', ['', 'Text', 'Call', 'Email']],
  ['medical_notes', 'Medical Notes', null],
]
export function memberUdf(member) {
  if (!member) return {}
  const h = [...String(member.id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7)
  const base = Object.fromEntries(UDF_FIELDS.map(([k, , opts], i) => [k, opts ? opts[1 + ((h >> (i * 3)) % (opts.length - 1))] : '']))
  return { ...base, ...(member.udf || {}) }
}

// Alerts as the Club Check In feed shows them: red (warning sign) for status
// problems and red custom alerts, green / orange for those colours, and the
// light-blue bell for the rest (NEED PHOTO, a nickname...). Alerts past their
// expiry date (yyyy-mm-dd, club day) drop off.
export function alertKind(a) {
  if (a.color === 'green') return 'ok'
  if (a.color === 'orange') return 'warn'
  if (a.color === 'blue') return 'info'
  if (a.level === 'danger' || a.color === 'red') return 'danger'
  return 'info'
}
export function liveAlerts(alerts, now) {
  const today = new Date(now || Date.now()).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
  return (alerts || []).map((a, i) => ({ ...a, i })).filter(a => !a.expires || a.expires >= today)
}
