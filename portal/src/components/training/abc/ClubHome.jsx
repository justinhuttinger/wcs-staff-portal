// Club Home: the page ABC opens on. Copied from ABC's own help screenshots
// (help.abcfinancial.com, Club Home): Club Announcements (top), Upcoming
// Events and the Point of Sale featured-item grid (below), and the Member
// Profile column for the last member checked in (or the one clicked in Club
// Check In). Accent colours follow the club's theme in the copied screens.
// Announcements, classes, trainers and appointments are invented.
import { useEffect, useMemo, useState } from 'react'
import { fullName, money } from './people'
import { Silhouette } from './icons'
import { Button, Modal } from './ui'

const BLUE = '#0073BA'
const GREEN = '#76B856'

const I = {
  cal: 'M3 5.5h14v11H3zM3 8.5h14M6.5 3v4M13.5 3v4',
  person: 'M10 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4.5 16.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5',
  room: 'M3.5 9 10 3.5 16.5 9v7.5h-13zM8 16.5V12h4v4.5',
  search: 'M8.5 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM12.5 12.5 17 17',
  left: 'M12.5 4.5 7 10l5.5 5.5',
  right: 'M7.5 4.5 13 10l-5.5 5.5',
  enroll: 'M5 2.5h7l3.5 3.5v11.5H5zM12 2.5V6h3.5M10.25 9v5M7.75 11.5h5',
  bag: 'M4.5 7h11l-.8 10H5.3zM7.5 7V5.5a2.5 2.5 0 0 1 5 0V7',
  calendar: 'M3.5 5h13v12h-13zM3.5 8.5h13M7 3v3.5M13 3v3.5M7 11.5h1.5M11.5 11.5H13M7 14.5h1.5',
  alert: 'M10 3.5a4.5 4.5 0 0 0-4.5 4.5v3.5L4 14h12l-1.5-2.5V8A4.5 4.5 0 0 0 10 3.5zM8.5 16.5a1.5 1.5 0 0 0 3 0M15.5 2v4M13.5 4h4',
  note: 'M3.5 4h13v9.5H8L4.5 16.5V13.5h-1z',
  image: 'M4 4.5h12v11H4zM4 13l3.5-3.5 3 3 2-2 3.5 3.5M12.5 8a1 1 0 1 0 0-.01',
}
function Ic({ n, size = 18, color = 'currentColor', sw = 1.4, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none', ...style }}>
      <path d={I[n]} />
    </svg>
  )
}
const Kebab = ({ onClick, label }) => (
  <button type="button" className="ch-kebab" aria-label={label} onClick={onClick}>
    <svg width="4" height="16" viewBox="0 0 4 16" aria-hidden="true"><circle cx="2" cy="2" r="1.6" /><circle cx="2" cy="8" r="1.6" /><circle cx="2" cy="14" r="1.6" /></svg>
  </button>
)

const dayStr = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' }).toUpperCase()
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString()

function seedAnnouncements(nowIso) {
  return [
    { id: 'a1', title: 'Holiday Hours', body: 'We close at 6 PM on Christmas Eve and open at 8 AM on Christmas Day. Let members know at check in.', at: nowIso, label: 'NEW' },
    { id: 'a2', title: 'Bring A Friend Week', body: 'Members can bring a friend free all week. Get the friend’s name and number at the desk and add them as a guest.', at: addDays(nowIso, -3), label: 'UPDATED' },
    { id: 'a3', title: 'Towel Service', body: 'Fresh towels are behind the desk. Please restock the bins every two hours.', at: addDays(nowIso, -9), label: null },
  ]
}

// ---- Club Announcements ----
function Announcements({ now }) {
  const [list, setList] = useState(() => seedAnnouncements(now))
  const [i, setI] = useState(0)
  const [menu, setMenu] = useState(false)
  const [modal, setModal] = useState(null) // 'add' | 'delete'
  const [draft, setDraft] = useState({ title: '', expires: '', message: '' })
  const n = list.length
  useEffect(() => {
    if (n < 2 || modal || menu) return undefined
    const t = setInterval(() => setI(x => (x + 1) % n), 5000)
    return () => clearInterval(t)
  }, [n, modal, menu])
  const a = list[Math.min(i, n - 1)]
  const save = () => {
    setList(l => [{ id: `a${Date.now()}`, title: draft.title.trim(), body: draft.message.trim(), at: new Date().toISOString(), label: 'NEW' }, ...l])
    setI(0); setModal(null); setDraft({ title: '', expires: '', message: '' })
  }
  return (
    <section className="ch-card ch-ann" aria-label="Club Announcements">
      {a ? (
        <>
          <div className="ch-ann-date"><Ic n="cal" size={16} color="#75707D" /> {dayStr(a.at)}</div>
          <div className="ch-ann-title">{a.title}</div>
          <div className="ch-ann-body">{a.body}</div>
          <div className="ch-ann-foot">
            {a.label ? <span className="ch-tag">{a.label}</span> : <span />}
            <span className="ch-ann-nav">
              {i + 1} of {n}
              <button type="button" aria-label="Previous announcement" onClick={() => setI(x => (x - 1 + n) % n)}><Ic n="left" size={16} sw={2.2} color="#242128" /></button>
              <button type="button" aria-label="Next announcement" onClick={() => setI(x => (x + 1) % n)}><Ic n="right" size={16} sw={2.2} color="#242128" /></button>
            </span>
          </div>
        </>
      ) : <div className="ch-ann-body" style={{ marginTop: 40 }}>No announcements today.</div>}
      <div style={{ position: 'absolute', right: 16, top: 18 }}>
        <Kebab label="Announcement options" onClick={() => setMenu(m => !m)} />
        {menu && (
          <div className="ch-menu" onMouseLeave={() => setMenu(false)}>
            <button type="button" onClick={() => { setMenu(false); setModal('add') }}>Add Announcement</button>
            {a && <button type="button" onClick={() => { setMenu(false); setModal('delete') }}>Delete Announcement</button>}
          </div>
        )}
      </div>
      {modal === 'add' && (
        <Modal title="Add Announcement" onClose={() => setModal(null)} width={460}
          footer={<><Button onClick={() => setModal(null)}>Cancel</Button><Button kind="primary" disabled={!draft.title.trim() || !draft.message.trim()} onClick={save}>Save</Button></>}>
          <div className="abc-modal-body" style={{ display: 'grid', gap: 12 }}>
            <label>Title<input className="abc-input" value={draft.title} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} /></label>
            <label>Expiration Date<input className="abc-input" type="date" value={draft.expires} onChange={e => setDraft(d => ({ ...d, expires: e.target.value }))} /></label>
            <label>Message<textarea className="abc-input" style={{ height: 96, resize: 'none' }} value={draft.message} onChange={e => setDraft(d => ({ ...d, message: e.target.value }))} /></label>
          </div>
        </Modal>
      )}
      {modal === 'delete' && a && (
        <Modal title="Delete Announcement" onClose={() => setModal(null)}
          footer={<><Button onClick={() => setModal(null)}>Cancel</Button><Button kind="primary" onClick={() => { setList(l => l.filter(x => x.id !== a.id)); setI(0); setModal(null) }}>Yes, Delete</Button></>}>
          <div className="abc-modal-body" style={{ textAlign: 'center' }}>Delete &ldquo;{a.title}&rdquo;?</div>
        </Modal>
      )}
    </section>
  )
}

// ---- Upcoming Events ----
// Today's schedule (club time). Classes have a capacity; appointments are
// one-on-one (PT) and show UNBOOKED until someone is added.
const SCHEDULE = [
  ['class', '05:30', 45, 'Cycle 45', 'Tatum Fox', 'STUDIO B', 24, 18],
  ['class', '06:00', 45, 'Sets and Reps', 'Darby Knox', 'STUDIO A', 20, 14],
  ['appt', '07:00', 30, 'PT 30 MIN', 'Adrian Cole', 'N/A', 1, 1],
  ['class', '09:00', 45, 'Mobility Flow', 'Hazel Ortiz', 'STUDIO A', 20, 9],
  ['appt', '10:30', 60, 'Day One', 'Bianca Torres', 'TURF', 1, 1],
  ['class', '12:00', 30, 'Express HIIT', 'Juno Hale', 'TURF', 16, 12],
  ['appt', '13:15', 30, 'PT 30 MIN', 'Cyrus Webb', 'N/A', 1, 0],
  ['appt', '15:30', 30, 'PT 30 MIN', null, 'N/A', 1, 0],
  ['appt', '16:00', 60, 'Day One', 'Elise Navarro', 'TURF', 1, 1],
  ['class', '17:30', 45, 'Cycle 45', 'Fallon Reid', 'STUDIO B', 24, 22],
  ['class', '18:00', 60, 'Zumba', 'Lyla Grant', 'STUDIO A', 30, 17],
  ['appt', '18:30', 30, 'PT 30 MIN', 'Kara Stone', 'N/A', 1, 0],
  ['class', '19:00', 45, 'Sets and Reps', 'Darby Knox', 'STUDIO A', 20, 8],
]
const mins = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }
const clockOf = (m) => { const h = Math.floor(m / 60); const mm = String(m % 60).padStart(2, '0'); return `${h % 12 || 12}:${mm}` }
const range = (start, len) => {
  const a = mins(start); const b = a + len
  const ap = (m) => (m >= 720 ? 'PM' : 'AM')
  return ap(a) === ap(b) ? `${clockOf(a)} - ${clockOf(b)} ${ap(b)}` : `${clockOf(a)} ${ap(a)} - ${clockOf(b)} ${ap(b)}`
}
function clubMinutesNow() {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date())
  const get = (t) => Number(p.find(x => x.type === t)?.value || 0)
  return get('hour') * 60 + get('minute')
}

function UpcomingEvents({ onAdd, onViewAll }) {
  const [filter, setFilter] = useState('all')
  const [added, setAdded] = useState({}) // index -> extra members added in practice
  const nowM = clubMinutesNow()
  const events = SCHEDULE.map((e, i) => ({ i, kind: e[0], start: e[1], len: e[2], name: e[3], who: e[4], room: e[5], max: e[6], booked: e[7] + (added[i] || 0) }))
    .filter(e => mins(e.start) + e.len > nowM)
    .filter(e => filter === 'all' || (filter === 'class' ? e.kind === 'class' : e.kind === 'appt'))
  return (
    <section className="ch-col ch-events" aria-label="Upcoming Events">
      <h2 className="ch-h2">Upcoming Events</h2>
      <div className="ch-chips">
        {[['all', 'All'], ['class', 'Class'], ['appt', 'Appointment']].map(([k, l]) => (
          <button key={k} type="button" className={`ch-chip${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <div className="ch-scroll ch-events-list">
        {events.length === 0 && <div className="ch-empty">No more events today.</div>}
        {events.map(e => {
          const full = e.booked >= e.max
          const who = e.kind === 'appt' && e.booked === 0 ? 'UNBOOKED' : (e.who || 'N/A').toUpperCase()
          return (
            <div key={e.i} className="ch-card ch-event">
              <div className="ch-event-top">
                <div className="ch-event-name">{e.name}</div>
                <div className="ch-event-time">{range(e.start, e.len)}</div>
                <div className="ch-event-row"><Ic n="person" size={16} color="#75707D" />{who}</div>
                <div className="ch-event-row"><Ic n="room" size={16} color="#75707D" />{e.room}</div>
              </div>
              <div className="ch-event-foot">
                <span>{e.booked}/{e.max}</span>
                <span className="ch-bar"><span style={{ width: `${Math.min(100, (e.booked / e.max) * 100)}%` }} /></span>
                <button type="button" className="ch-add" disabled={full}
                  onClick={() => onAdd(() => setAdded(a => ({ ...a, [e.i]: (a[e.i] || 0) + 1 })))}>+ ADD</button>
              </div>
            </div>
          )
        })}
        {events.length > 0 && <button type="button" className="ch-viewall" onClick={onViewAll}>VIEW ALL</button>}
      </div>
    </section>
  )
}

// ---- Point of Sale (featured items) ----
function FeaturedItems({ products, onPick }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const featured = useMemo(() => {
    const list = products || []
    const query = q.trim().toLowerCase()
    return query ? list.filter(p => p.name.toLowerCase().includes(query)) : list.slice(0, 24)
  }, [products, q])
  return (
    <section className="ch-col ch-pos" aria-label="Point of Sale">
      <div className="ch-pos-head">
        <h2 className="ch-h2" style={{ margin: 0 }}>Point of Sale</h2>
        {open
          ? <input className="abc-input ch-pos-search" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search UPC or Item"
              onBlur={() => { if (!q) setOpen(false) }} onKeyDown={e => { if (e.key === 'Escape') { setQ(''); setOpen(false) } }} />
          : <button type="button" aria-label="Search items" onClick={() => setOpen(true)}><Ic n="search" size={18} color="#242128" sw={1.8} /></button>}
      </div>
      <div className="ch-scroll ch-pos-grid">
        {featured.length === 0 && <div className="ch-empty" style={{ gridColumn: '1 / -1' }}>No items found.</div>}
        {featured.map(p => (
          <button key={p.id} type="button" className="ch-item" onClick={() => onPick(p)}>
            <span className="ch-item-img"><Ic n="image" size={34} color="#fff" sw={1.6} /></span>
            <span className="ch-item-name">{p.name}</span>
            <span className="ch-item-price">{money(p.price)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

// ---- Member Profile ----
function memberServices(m) {
  if (!m) return []
  const h = [...String(m.id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7)
  const list = []
  if (m.membership_type === 'PREMIUM') list.push(['Tanning Unlimited', 'Unlimited', 'No Expiration'])
  if (h % 3 === 0) list.push(['PT 30 MIN', String(1 + (h % 8)), '12/31/2026'])
  if (h % 4 === 1) list.push(['Day One Session', '1', 'No Expiration'])
  return list
}

function MemberProfile({ member, onNav, onPos, onOpenMember }) {
  const [details, setDetails] = useState(true)
  const [tab, setTab] = useState('services')
  const [menu, setMenu] = useState(false)
  if (!member) {
    return (
      <section className="ch-member" aria-label="Member Profile">
        <div className="ch-photo"><Silhouette width={96} height={115} /></div>
        <div className="ch-empty" style={{ padding: 24 }}>Check in a member to see their profile here.</div>
      </section>
    )
  }
  const ok = member.status === 'active'
  const totalNext = Number(member.next_due || 0) + Number(member.past_due || 0)
  const secondary = member.membership_type === 'COUPLE' ? 1 : 0
  const services = memberServices(member)
  const amounts = [
    ['PAST DUE', member.past_due], ['NEXT DUE', member.next_due], ['LATE FEE', 0], ['SERVICE FEE', 0],
    ['TOTAL NEXT DUE', totalNext], ['TOTAL PAST DUE', member.past_due],
  ]
  const icons = [['enroll', 'Quick Enroll', () => onNav('calendar')], ['bag', 'POS', onPos], ['calendar', 'Calendar', () => onNav('calendar')], ['alert', 'Create Alert', () => onOpenMember(member.id)], ['note', 'Notes', () => onOpenMember(member.id)]]
  return (
    <section className="ch-member" aria-label="Member Profile">
      <div className="ch-photo"><Silhouette width={96} height={115} /></div>
      <div className="ch-status" style={{ background: ok ? GREEN : '#D9534F' }}>
        <span>{ok ? 'OK' : 'PROBLEM'}</span><span>{member.membership_type}</span>
      </div>
      <div className="ch-mcard">
        <div className="ch-mname">
          <span className="trunc">{fullName(member)}</span>
          <span style={{ position: 'relative' }}>
            <Kebab label="Member options" onClick={() => setMenu(m => !m)} />
            {menu && (
              <div className="ch-menu" style={{ right: 0 }} onMouseLeave={() => setMenu(false)}>
                <button type="button" onClick={() => { setMenu(false); onOpenMember(member.id) }}>Dashboard</button>
                <button type="button" onClick={() => { setMenu(false); onOpenMember(member.id) }}>Member Detail</button>
              </div>
            )}
          </span>
        </div>
        <div className="ch-micons">
          {icons.map(([n, label, fn]) => <button key={label} type="button" title={label} aria-label={label} onClick={fn}><Ic n={n} size={18} color="#242128" sw={1.3} /></button>)}
        </div>
        <div className="ch-mrow">
          <button type="button" className="ch-details" onClick={() => setDetails(d => !d)}>{details ? 'HIDE DETAILS –' : 'SHOW DETAILS +'}</button>
          <span className="ch-secondary" title="Secondary members"><Ic n="person" size={14} color={GREEN} sw={1.8} />{secondary}</span>
        </div>
        {details && (
          <div className="ch-amounts">
            <div className="ch-mline">Barcode <b>{member.barcode}</b></div>
            <div className="ch-mline">Agreement # <b>{member.agreement_number}</b></div>
            <div className="ch-amount-grid">
              {amounts.map(([l, v]) => <div key={l}><b>{money(v)}</b><span>{l}</span></div>)}
            </div>
          </div>
        )}
      </div>
      <div className="ch-mtabs">
        <div className="ch-tabs">
          {[['services', 'Services'], ['events', 'Events']].map(([k, l]) => (
            <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <div className="ch-scroll" style={{ maxHeight: 220 }}>
          {tab === 'services' && (services.length
            ? services.map(([n, count, exp]) => (
              <div key={n} className="ch-svc"><div><b>{n}</b><span>{exp}</span></div><b>{count}</b></div>
            ))
            : <div className="ch-empty">No services.</div>)}
          {tab === 'events' && <div className="ch-empty">No events scheduled.</div>}
        </div>
        <button type="button" className="ch-viewall" style={{ color: GREEN }} onClick={() => onOpenMember(member.id)}>VIEW ALL</button>
      </div>
    </section>
  )
}

export default function ClubHome({ state, member, onNav, onOpenMember, onPickItem, onPosMember, onAddToEvent }) {
  const [now] = useState(() => new Date().toISOString())
  return (
    <div className="ch abc-scroll" style={{ position: 'absolute', inset: 0, background: '#fff' }}>
      <div className="ch-wrap">
        <div className="ch-left">
          <Announcements now={now} />
          <div className="ch-row">
            <UpcomingEvents onAdd={onAddToEvent} onViewAll={() => onNav('calendar')} />
            <FeaturedItems products={state.products} onPick={onPickItem} />
          </div>
        </div>
        <div className="ch-divider" />
        <MemberProfile key={member?.id || 'none'} member={member} onNav={onNav} onPos={() => onPosMember(member)} onOpenMember={onOpenMember} />
      </div>
    </div>
  )
}
