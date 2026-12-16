// Club Home: the page ABC opens on, laid out as the club's own Club Home
// recordings show it: a grey page of white cards (Club Announcements across
// the top, Upcoming Events and Point of Sale under it) and the Member Profile
// column for the last member checked in (or the one clicked in Club Check In).
// Announcements, classes, trainers, appointments and people are invented.
import { useEffect, useMemo, useState } from 'react'
import { fullName, money } from './people'
import { Silhouette } from './icons'
import { Button, Modal } from './ui'
import { memberServices } from './memberInfo'
import { bookedCount, clockRange, eventsOn } from './schedule'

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
  sliders: 'M3 6.5h8M15 6.5h2M3 13.5h2M9 13.5h8M13 4.5v4M7 11.5v4',
  check: 'M4.5 10.5 8 14l7.5-8',
  globe: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM3 10h14M10 3c-2.2 2-2.2 12 0 14M10 3c2.2 2 2.2 12 0 14',
}
export function Ic({ n, size = 18, color = 'currentColor', sw = 1.4, style }) {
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
// The picture ABC shows in an empty card (no announcements, no services):
// two little sheets of paper and a sparkle. Drawn here, not copied.
export function EmptyArt({ width = 128 }) {
  return (
    <svg width={width} height={width * 0.62} viewBox="0 0 128 80" aria-hidden="true" style={{ flex: 'none' }}>
      <rect x="4" y="14" width="64" height="58" rx="3" fill="#F7F7FA" stroke="#E7E7EE" />
      {[26, 40, 54].map(y => <g key={y}><rect x="12" y={y} width="8" height="7" rx="1.5" fill="#E3E3EA" /><rect x="25" y={y + 2} width="30" height="3" rx="1.5" fill="#ECECF1" /></g>)}
      <rect x="44" y="30" width="72" height="44" rx="3" fill="#fff" stroke="#DCDCE6" transform="rotate(4 80 52)" />
      <g transform="rotate(4 80 52)">
        <rect x="52" y="38" width="11" height="10" rx="1" fill="#2F6DB5" />
        <rect x="67" y="40" width="34" height="3" rx="1.5" fill="#D9DCE6" />
        {[53, 59, 65].map(y => <rect key={y} x="52" y={y} width="56" height="2.5" rx="1.25" fill="#E3E5EC" />)}
      </g>
      <path d="M100 4l2.2 6.3 6.3 2.2-6.3 2.2L100 21l-2.2-6.3-6.3-2.2 6.3-2.2z" fill="#F5CB3C" />
      <path d="M112 16l1 2.8 2.8 1-2.8 1-1 2.8-1-2.8-2.8-1 2.8-1z" fill="#F5CB3C" />
    </svg>
  )
}

// ---- Club Announcements ----
// Starts empty, as the club's real Club Home does day to day; the kebab adds
// one (and deletes the one showing).
function Announcements() {
  const [list, setList] = useState([])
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
  const a = n ? list[Math.min(i, n - 1)] : null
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
            {n > 1 && (
              <span className="ch-ann-nav">
                {i + 1} of {n}
                <button type="button" aria-label="Previous announcement" onClick={() => setI(x => (x - 1 + n) % n)}><Ic n="left" size={16} sw={2.2} color="#242128" /></button>
                <button type="button" aria-label="Next announcement" onClick={() => setI(x => (x + 1) % n)}><Ic n="right" size={16} sw={2.2} color="#242128" /></button>
              </span>
            )}
          </div>
        </>
      ) : (
        <div className="ch-ann-empty"><EmptyArt /><span>There are no Announcements to display.</span></div>
      )}
      <div className="ch-ann-kebab">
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
// Today's events from the shared schedule; members enrolled in practice
// (Quick Enroll, + ADD, Calendar) count toward the booked number. The sliders
// icon by the title filters by kind, as in ABC.
function UpcomingEvents({ now, members, onAdd, onViewAll }) {
  const [filter, setFilter] = useState('all')
  const [menu, setMenu] = useState(false)
  const nowMs = Date.now()
  const events = eventsOn(now, 0)
    .filter(e => Date.parse(e.at) + e.minutes * 60000 > nowMs)
    .filter(e => filter === 'all' || (filter === 'class' ? e.kind === 'class' : e.kind === 'appt'))
  return (
    <section className="ch-card ch-events" aria-label="Upcoming Events">
      <div className="ch-head">
        <h2 className="ch-h2">Upcoming Events</h2>
        <span style={{ position: 'relative' }}>
          <button type="button" className="ch-headbtn" aria-label="Filter events" title="Filter" onClick={() => setMenu(m => !m)}>
            <Ic n="sliders" size={16} color="#242128" sw={1.6} />
          </button>
          {menu && (
            <div className="ch-menu" onMouseLeave={() => setMenu(false)}>
              {[['all', 'All'], ['class', 'Class'], ['appt', 'Appointment']].map(([k, l]) => (
                <button key={k} type="button" className={filter === k ? 'on' : ''} onClick={() => { setFilter(k); setMenu(false) }}>{l}</button>
              ))}
            </div>
          )}
        </span>
      </div>
      <div className="ch-events-list">
        {events.length === 0 && <div className="ch-empty-card"><EmptyArt width={110} /><span>There are no Upcoming Events to display.</span></div>}
        {events.map(e => {
          const booked = bookedCount(e, members)
          const full = booked >= e.max
          const who = e.kind === 'appt' && booked === 0 ? 'UNBOOKED' : (e.employee || 'N/A').toUpperCase()
          return (
            <div key={e.id} className="ch-event">
              <div className="ch-event-top">
                <div className="ch-event-name">{e.name}</div>
                <div className="ch-event-time">{clockRange(e)}</div>
                <div className="ch-event-row"><Ic n="person" size={18} color="#4A4650" sw={1.6} />{who}</div>
                <div className="ch-event-row"><Ic n="room" size={18} color="#4A4650" sw={1.6} />{e.location}</div>
              </div>
              <div className="ch-event-foot">
                <span>{booked}/{e.max}</span>
                {full
                  ? <span className="ch-full" title="Full"><Ic n="check" size={16} color={GREEN} sw={1.8} /></span>
                  : <>
                      <span className="ch-bar"><span style={{ width: `${Math.min(100, (booked / e.max) * 100)}%` }} /></span>
                      <button type="button" className="ch-add" onClick={() => onAdd(e)}>+ ADD</button>
                    </>}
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
    <section className="ch-card ch-pos" aria-label="Point of Sale">
      <div className="ch-head">
        <h2 className="ch-h2">Point of Sale</h2>
        {open
          ? <input className="abc-input ch-pos-search" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search UPC or Item"
              onBlur={() => { if (!q) setOpen(false) }} onKeyDown={e => { if (e.key === 'Escape') { setQ(''); setOpen(false) } }} />
          : <button type="button" className="ch-headbtn" aria-label="Search items" onClick={() => setOpen(true)}><Ic n="search" size={18} color="#242128" sw={1.8} /></button>}
      </div>
      <div className="ch-pos-grid">
        {featured.length === 0 && <div className="ch-empty" style={{ gridColumn: '1 / -1' }}>No items found.</div>}
        {featured.map(p => (
          <button key={p.id} type="button" className="ch-item" onClick={() => onPick(p)}>
            <span className="ch-item-img"><Ic n="image" size={40} color="#fff" sw={1.5} /></span>
            <span className="ch-item-name">{p.name}</span>
            <span className="ch-item-price">{money(p.price)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

// ---- Member Profile ----
// The last member checked in: square photo, the green OK bar, name and quick
// actions with SHOW DETAILS + (closed, as ABC opens it), then Services / Events.
function MemberProfile({ member, act, onOpenMember }) {
  const [details, setDetails] = useState(false)
  const [tab, setTab] = useState('services')
  const [menu, setMenu] = useState(false)
  if (!member) {
    return (
      <section className="ch-member" aria-label="Member Profile">
        <div className="ch-photo"><Silhouette width={110} height={132} /></div>
        <div className="ch-mcard"><div className="ch-empty">Check in a member to see their profile here.</div></div>
      </section>
    )
  }
  const ok = member.status === 'active' && !(member.alerts || []).some(a => a.level === 'danger')
  const totalNext = Number(member.next_due || 0) + Number(member.past_due || 0)
  const secondary = member.membership_type === 'COUPLE' ? 1 : 0
  const services = memberServices(member)
  const amounts = [
    ['PAST DUE', member.past_due], ['NEXT DUE', member.next_due], ['LATE FEE', 0], ['SERVICE FEE', 0],
    ['TOTAL NEXT DUE', totalNext], ['TOTAL PAST DUE', member.past_due],
  ]
  const icons = [['enroll', 'Quick Enroll', 'enroll'], ['bag', 'POS', 'pos'], ['calendar', 'Calendar', 'calendar'], ['alert', 'Create Alert', 'alert'], ['note', 'Notes', 'note']]
  const events = member.enrollments || []
  return (
    <section className="ch-member" aria-label="Member Profile">
      <div className="ch-photo"><Silhouette width={110} height={132} /></div>
      <div className="ch-status" style={{ background: ok ? GREEN : '#D9534F' }}>
        <span>{ok ? 'OK' : 'PROBLEM'}</span><span className="trunc">{member.membership_type}</span>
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
          {icons.map(([n, label, kind]) => <button key={label} type="button" title={label} aria-label={label} onClick={() => act(kind, member)}><Ic n={n} size={18} color="#242128" sw={1.3} /></button>)}
        </div>
        <div className="ch-mrow">
          <button type="button" className="ch-details" onClick={() => setDetails(d => !d)}>{details ? 'HIDE DETAILS –' : 'SHOW DETAILS +'}</button>
          {details && <span className="ch-secondary" title="Secondary members"><Ic n="person" size={14} color={GREEN} sw={1.8} />{secondary}</span>}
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
        {tab === 'services' && (services.length
          ? <>
              {services.map(([n, count, exp]) => (
                <div key={n} className="ch-svc"><div><b>{n}</b><span>{exp}</span></div><b>{count}</b></div>
              ))}
              <button type="button" className="ch-viewall" onClick={() => onOpenMember(member.id)}>VIEW ALL</button>
            </>
          : <div className="ch-empty-card"><EmptyArt width={110} /></div>)}
        {tab === 'events' && (events.length
          ? <>
              {events.map(e => (
                <div key={e.event_id} className="ch-svc"><div><b>{e.name}</b><span>{e.start ? new Date(e.start).toLocaleString('en-US', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Los_Angeles' }) : ''}</span></div></div>
              ))}
              <button type="button" className="ch-viewall" onClick={() => onOpenMember(member.id)}>VIEW ALL</button>
            </>
          : <div className="ch-empty-card"><EmptyArt width={110} /></div>)}
      </div>
    </section>
  )
}

// Grey page, white cards: Announcements across the first two columns, Upcoming
// Events and Point of Sale under it, the member column on the right. The
// columns keep ABC's widths and centre on wide screens instead of stretching.
export default function ClubHome({ state, member, act, onNav, onOpenMember, onPickItem, onAddToEvent }) {
  const [now] = useState(() => new Date().toISOString())
  return (
    <div className="ch abc-scroll" style={{ position: 'absolute', inset: 0 }}>
      <div className="ch-wrap">
        <Announcements />
        <UpcomingEvents now={now} members={state.members} onAdd={onAddToEvent} onViewAll={() => onNav('calendar')} />
        <FeaturedItems products={state.products} onPick={onPickItem} />
        <MemberProfile key={member?.id || 'none'} member={member} act={act} onOpenMember={onOpenMember} />
      </div>
    </div>
  )
}
