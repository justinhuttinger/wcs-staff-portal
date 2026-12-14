// Derived, display-only data for the practice CRM. The world (contacts,
// conversations) comes from the server; everything here is invented from it
// deterministically (hash of the contact id) so a screen looks the same on
// every render. Nothing is real: staff names, products and numbers are made up.

// How long each loading state shows, in ms (build sheet sections 11 and 2.5).
export const TIMING = {
  routeBar: 700, // top loading bar run before it fades (.8s fade in CSS)
  listFirst: 1800, // Contacts first load: full gradient skeleton
  listRows: 600, // back / paging / search: row skeletons only
  detail: 1600, // Contact Details panel skeletons
  associations: 600,
  appointments: 900,
  opportunities: 1400,
  dashboard: 1200, // widgets before the charts animate in
  searchDebounce: 280,
  searchLoad: 450,
}

export const TZ = 'America/Los_Angeles'
export const PAGE_SIZE = 20

// Invented staff for owners, followers and senders.
export const STAFF = ['Avery Lin', 'Morgan Tate', 'Reese Holt', 'Jamie Cole', 'Quinn Barlow']
export const ME = { name: 'Alex Brooks', initials: 'AB' }

export function hash(str) {
  let h = 2166136261
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) }
  return h >>> 0
}

const PALETTE = ['#d0f8ab', '#a5f0fc', '#b9e6fe', '#fce7f6', '#ffd6ae']
export const fullName = (c) => [c?.first_name, c?.last_name].map(s => String(s || '').trim()).filter(Boolean).join(' ')
export const avatarBg = (name) => (String(name || '').trim() ? PALETTE[hash(String(name).trim().toLowerCase()) % PALETTE.length] : '#f2f4f7')
export function initials(c) {
  const s = [c?.first_name, c?.last_name].map(v => String(v || '').trim()[0] || '').join('').toUpperCase()
  return s || '?'
}
export const nameInitials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?'

export function paginate(list, page, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(list.length / size))
  const p = Math.min(Math.max(1, page), pages)
  const start = (p - 1) * size
  return { rows: list.slice(start, start + size), pages, page: p, start }
}

const digits = (s) => String(s || '').replace(/\D/g, '')
export function searchContacts(list, q) {
  const query = String(q || '').trim().toLowerCase()
  if (!query) return list
  const qd = digits(query)
  return list.filter(c => {
    const name = fullName(c).toLowerCase()
    if (name.includes(query) || String(c.email || '').toLowerCase().includes(query)) return true
    return qd.length >= 3 && qd.length === query.replace(/[\s()+-]/g, '').length && digits(c.phone).includes(qd)
  })
}

export function highlight(text, q) {
  const s = String(text || '')
  const query = String(q || '').trim()
  const i = query ? s.toLowerCase().indexOf(query.toLowerCase()) : -1
  if (i < 0) return [{ text: s, hit: false }]
  const out = []
  if (i > 0) out.push({ text: s.slice(0, i), hit: false })
  out.push({ text: s.slice(i, i + query.length), hit: true })
  if (i + query.length < s.length) out.push({ text: s.slice(i + query.length), hit: false })
  return out
}

export function relTime(at, now) {
  const s = Math.max(0, (new Date(now) - new Date(at)) / 1000)
  if (s < 60) return 'just now'
  const unit = (n, w) => `${n} ${w}${n === 1 ? '' : 's'} ago`
  if (s < 3600) return unit(Math.floor(s / 60), 'minute')
  if (s < 86400) return unit(Math.floor(s / 3600), 'hour')
  if (s < 86400 * 30) return unit(Math.floor(s / 86400), 'day')
  if (s < 86400 * 365) return unit(Math.floor(s / (86400 * 30)), 'month')
  return unit(Math.floor(s / (86400 * 365)), 'year')
}

const fmt = (opts) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...opts })
const DATE = fmt({ month: 'short', day: 'numeric', year: 'numeric' })
const TIME = fmt({ hour: '2-digit', minute: '2-digit', hour12: true })
const SHORT = fmt({ month: 'short', day: 'numeric' })
const DAYKEY = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' })
export const fmtDateTime = (iso) => ({ date: DATE.format(new Date(iso)), time: TIME.format(new Date(iso)) })
export const fmtDate = (iso) => DATE.format(new Date(iso))
export const fmtTime = (iso) => TIME.format(new Date(iso))
export const fmtShort = (iso) => SHORT.format(new Date(iso))
export const dayKey = (iso) => DAYKEY.format(new Date(iso))
// "Oct 1 2026, 9:08 AM (PST)" as on note cards and the details footer.
export const fmtStamp = (iso) => `${DATE.format(new Date(iso)).replace(',', '')}, ${fmt({ hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))} (PST)`

const minutesBefore = (now, m) => new Date(new Date(now).getTime() - m * 60000).toISOString()

// Table rows for the Contacts list: world order is newest first.
export function contactRows(contacts, conversations, now) {
  const byContact = Object.fromEntries((conversations || []).map(cv => [cv.contact_id, cv]))
  let offset = 0
  return (contacts || []).map((c, index) => {
    const h = hash(c.id)
    offset += index === 0 ? 17 + (h % 40) : 40 + (h % 160)
    const created = minutesBefore(now, offset)
    const last = byContact[c.id]?.messages?.at(-1)
    let activity = null
    if (last) activity = { type: 'sms', at: last.at }
    else if (h % 5 > 1) activity = { type: ['email', 'call', 'sms'][h % 3], at: minutesBefore(created, -((h >> 3) % Math.max(1, offset - 5))) }
    return { contact: c, index, created, activity }
  })
}

const has = (c, ...tags) => (c.tags || []).some(t => tags.includes(String(t).toLowerCase()))
export const isLead = (c) => has(c, 'web lead', 'facebook', 'tour booked', 'vip pass')
export const isMember = (c) => has(c, 'member')

const PRODUCTS = ['Bottled Water', 'Sports Drink', 'Protein Bar', 'Energy Drink', 'Trail Mix']
const OBJECTS = [
  ['companies', 'Companies', 'Company', true],
  ['abc_agreements', 'ABC Agreements', 'ABC Agreement', false],
  ['abc_event_attendances', 'ABC Event Attendances', 'ABC Event Attendance', false],
  ['abc_recurring_services', 'ABC Recurring Services', 'ABC Recurring Service', true],
  ['abc_sales', 'ABC Sales', 'ABC Sale', false],
  ['abc_pt_acquisitions', 'ABC PT Acquisitions', 'ABC PT Acquisition', true],
  ['abc_check_ins', 'ABC Check-Ins', 'ABC Check-In', true],
  ['day_ones', 'Day Ones', 'Day One', false],
  ['lead_touches', 'Lead Touches', 'Lead Touch', false],
]

export function associationsFor(c, now) {
  const h = hash(c.id)
  const name = fullName(c) || 'Contact'
  const day = (n) => fmtDate(minutesBefore(now, 60 * 24 * n + 90))
  const counts = {
    abc_agreements: has(c, 'member', 'cancelled') ? 1 : 0,
    abc_sales: isMember(c) ? 1 + (h % 4) : 0,
    abc_check_ins: isMember(c) ? h % 3 : 0,
    day_ones: has(c, 'day one', 'vip pass') ? 1 : 0,
    lead_touches: isLead(c) ? 1 : 0,
  }
  const title = (key, i) => {
    if (key === 'abc_agreements') return `${has(c, 'cancelled') ? 'CANCELLED' : 'SINGLE'} - ${name} - ${day(30 + (h % 200))}`
    if (key === 'abc_sales') return `${PRODUCTS[(h + i) % PRODUCTS.length]} - ${name} - ${day(1 + i * 3 + (h % 3))}`
    if (key === 'abc_check_ins') return `Check-In - ${name} - ${day(i + 1)}`
    if (key === 'day_ones') return `Day One - ${name} - ${day(1)}`
    return `Web Form - ${name} - ${day(0)}`
  }
  return OBJECTS.map(([key, label, singular, disabled]) => {
    const count = counts[key] || 0
    return {
      key, label, singular, disabled, count,
      records: Array.from({ length: count }, (_, i) => ({ id: `${c.id}:${key}:${i}`, title: title(key, i), owner: null })),
    }
  })
}

const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1)
export const APPT_LABEL = { confirmed: 'Confirmed', showed: 'Showed', noshow: 'No Show', cancelled: 'Cancelled' }

// A contact's opportunities and appointments, from the practice world, so the
// Opportunities board, Calendars and Contact Details all show the same records.
export function opportunitiesFor(c, state) {
  if (state && Array.isArray(state.opportunities)) {
    return state.opportunities.filter(o => o.contact_id === c.id)
      .map(o => ({ ...o, status: o.status === 'won' || o.stage === 'Joined' ? 'Won' : cap(o.status || 'open') }))
  }
  if (isLead(c)) {
    const stage = has(c, 'vip pass') ? 'Trial Started' : has(c, 'tour booked') ? 'Tour Booked' : 'New Lead'
    return [{ id: `${c.id}:opp`, name: fullName(c), pipeline: 'Membership Pipeline', stage, value: 0, status: 'Open' }]
  }
  if (isMember(c)) return [{ id: `${c.id}:opp`, name: fullName(c), pipeline: 'Membership Pipeline', stage: 'Won', value: 0, status: 'Won' }]
  return []
}

export function appointmentsFor(c, now, state) {
  if (state && Array.isArray(state.appointments)) {
    const nowMs = Date.parse(now)
    const list = state.appointments.filter(a => a.contact_id === c.id)
      .map(a => {
        const cal = CAL_NAMES[a.calendar] || a.calendar
        return { ...a, calendar: cal, title: a.title || `${cal} - ${fullName(c)}` }
      })
      .sort((x, y) => Date.parse(x.at) - Date.parse(y.at))
    const done = (a) => Date.parse(a.at) < nowMs || a.status === 'showed' || a.status === 'noshow'
    return { upcoming: list.filter(a => !done(a) && a.status !== 'cancelled'), past: list.filter(a => done(a) || a.status === 'cancelled').reverse() }
  }
  const h = hash(c.id)
  const at = (days, hour) => {
    const d = new Date(new Date(now).getTime() + days * 86400000)
    d.setUTCHours(hour + 8, 30, 0, 0) // Pacific afternoon/evening
    return d.toISOString()
  }
  const list = []
  if (has(c, 'tour booked')) list.push({ id: `${c.id}:tour`, calendar: 'Gym Tour', title: `Gym Tour - ${fullName(c)}`, at: at(1 + (h % 3), 9), status: 'confirmed' })
  if (has(c, 'vip pass')) list.push({ id: `${c.id}:d1`, calendar: 'Day One', title: `Day One - ${fullName(c)}`, at: at(1, 4), status: 'confirmed' })
  return { upcoming: list, past: [] }
}
const CAL_NAMES = { tour: 'Gym Tour', day_one: 'Day One' }

// ---- Fields (left panel folders) ----
const S = (key, label, options) => ({ key, label, type: 'select', options })
const T = (key, label) => ({ key, label, type: 'text' })
const D = (key, label) => ({ key, label, type: 'date' })

export const FOLDERS = [
  { key: 'contact', label: 'Contact', fields: [
    T('first_name', 'First name'), T('last_name', 'Last name'), { key: 'email', label: 'Email', type: 'email' },
    { key: 'phone', label: 'Phone', type: 'phone' }, D('date_of_birth', 'Date of birth'), T('contact_source', 'Contact source'),
    S('contact_type', 'Contact type', ['Lead', 'Customer']), S('gender', 'Gender', ['Female', 'Male', 'Non-binary', 'Prefer not to say']),
    D('trial_start_date', 'Trial Start Date'), D('trial_end_date', 'Trial End Date'), S('same_day_sale', 'Same Day Sale', ['No Sale', 'Same Day Sale']),
  ] },
  { key: 'general', label: 'General Info', fields: [T('business_name', 'Business name'), T('street_address', 'Street address'), T('city', 'City'), T('state', 'State'), T('postal_code', 'Postal code'), T('timezone', 'Time zone')] },
  { key: 'additional', label: 'Additional Info', fields: [T('fitness_goal', 'Fitness goal'), S('heard_about_us', 'How did you hear about us?', ['Google', 'Facebook', 'Instagram', 'Friend or family', 'Drove by']), T('best_time', 'Best time to reach')] },
  { key: 'pt', label: 'PT', fields: [S('pt_interest', 'PT interest', ['Yes', 'No', 'Maybe']), T('pt_trainer', 'PT trainer'), T('pt_notes', 'PT notes')] },
  { key: 'referral', label: 'Referral Information', fields: [T('referred_by', 'Referred by'), T('referral_code', 'Referral code'), T('referral_reward', 'Referral reward')] },
  { key: 'marketing', label: 'Marketing', fields: [T('utm_source', 'UTM source'), T('utm_campaign', 'UTM campaign'), T('ad_name', 'Ad name')] },
  { key: 'abc_membership', label: 'ABC Membership', fields: [T('membership_type', 'Membership type'), T('member_status', 'Member status'), D('join_date', 'Join date')] },
  { key: 'personal_training', label: 'Personal Training', fields: [S('pif_active', 'PIF active', ['Yes', 'No']), T('sessions_remaining', 'Sessions remaining'), D('last_session', 'Last session date')] },
  { key: 'abc_personal', label: 'ABC Personal', fields: [T('barcode', 'Barcode'), T('member_id', 'Member ID'), T('home_club', 'Home club')] },
  { key: 'abc_agreement', label: 'ABC Agreement', fields: [T('agreement_number', 'Agreement number'), T('agreement_status', 'Agreement status'), T('payment_plan', 'Payment plan'), D('next_due_date', 'Next due date')] },
  { key: 'abc_check_in', label: 'ABC Check In', fields: [D('last_check_in', 'Last check-in'), T('check_ins_30', 'Check-ins (last 30 days)'), T('total_check_ins', 'Total check-ins')] },
  { key: 'abc_location', label: 'ABC Location', fields: [T('club_name', 'Club name'), T('club_number', 'Club number')] },
  { key: 'abc_prospect', label: 'ABC Prospect', fields: [T('prospect_status', 'Prospect status'), T('prospect_source', 'Prospect source'), D('tour_date', 'Tour date')] },
]

// The value shown for a field: the trainee's edit, else a believable default.
export function fieldValue(c, key, now) {
  if (['first_name', 'last_name', 'email', 'phone'].includes(key)) return c[key] || ''
  const own = c.fields && Object.hasOwn(c.fields, key) ? c.fields[key] : undefined
  if (own !== undefined) return own ?? ''
  const h = hash(`${c.id}:${key}`)
  const member = isMember(c)
  const lead = isLead(c)
  switch (key) {
    case 'date_of_birth': return h % 3 ? `${1965 + (h % 40)}-${String(1 + (h % 12)).padStart(2, '0')}-${String(1 + (h % 28)).padStart(2, '0')}` : ''
    case 'contact_source': return lead ? 'web form' : member ? 'abc sync' : ''
    case 'contact_type': return member ? 'Customer' : 'Lead'
    case 'same_day_sale': return member ? 'No Sale' : ''
    case 'trial_start_date': return has(c, 'vip pass') ? dayKey(minutesBefore(now, 60 * 24)) : ''
    case 'trial_end_date': return has(c, 'vip pass') ? dayKey(minutesBefore(now, -60 * 24 * 6)) : ''
    case 'membership_type': return member ? ['SINGLE', 'PREMIUM', 'STUDENT'][h % 3] : ''
    case 'member_status': return member ? 'Active' : has(c, 'cancelled') ? 'Cancelled' : ''
    case 'club_name': return member || has(c, 'cancelled') ? 'Practice Club' : ''
    case 'club_number': return member || has(c, 'cancelled') ? '00000' : ''
    case 'barcode': return member ? String(100000 + (h % 900000)) : ''
    case 'agreement_status': return member ? 'Active' : has(c, 'cancelled') ? 'Cancelled' : ''
    case 'check_ins_30': return member ? String(h % 14) : ''
    case 'prospect_status': return lead ? 'Prospect' : ''
    case 'heard_about_us': return has(c, 'facebook') ? 'Facebook' : ''
    default: return ''
  }
}

// "Apr 9, 2002" from a stored YYYY-MM-DD value.
export function fmtFieldDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return v || ''
  const [y, m, d] = v.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, d)))
}
