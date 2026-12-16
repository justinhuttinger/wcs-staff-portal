// Members tab: Member Details, laid out from ABC's help screenshots (the
// DETAILS side menu, the member header with Quick Enroll / Create Alert /
// Calendar / POS, and the Dashboard tiles: Services, Notes, Events, Personal,
// Billing, Agreement, Quick Links, Purchase Items). Invoices > Edit holds
// Freeze and Cancel Membership. Every action goes through `act` so it opens
// the same dialog as on Club Home and Attended Check In.
import { useState } from 'react'
import { fullName, mdy, money } from './people'
import { Silhouette } from './icons'
import { Button, Modal, Select } from './ui'
import { UDF_FIELDS, memberActivity, memberDocuments, memberServices, memberUdf } from './memberInfo'
import { upcomingInvoices } from './MemberDialogs'
import AgreementActions from './AgreementActions'
import { Ic } from './ClubHome'

export const DETAIL_TABS = ['Dashboard', 'Personal', 'Agreement', 'Services', 'Billing', 'Notes', 'Invoices', 'Events', 'Member Alerts', 'Activities', 'Check In History', 'User Defined Fields', 'Documents']

const STATUS = { active: 'Active', past_due: 'Active', frozen: 'Frozen', expired: 'Expired', cancelled: 'Cancelled', prospect: 'Expired' }
export const statusLabel = (m) => STATUS[m.status] || 'Active'

// Invented contact details, stable per member (555-01xx, example.com).
export function personal(m) {
  let h = 0
  for (const ch of String(m.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return {
    email: m.email || `${m.first_name}.${m.last_name}`.toLowerCase().replace(/[^a-z.]/g, '') + '@example.com',
    phone: m.phone || `(${['503', '971', '541'][h % 3]}) 555-01${String(h % 100).padStart(2, '0')}`,
    address: `${100 + (h % 9000)} Main St, Anytown, OR`,
    birthday: `${String(1 + (h % 12)).padStart(2, '0')}/${String(1 + (h % 28)).padStart(2, '0')}/${m.birth_year || 1990}`,
  }
}

function Tile({ title, onOpen, children, style }) {
  return (
    <section className="md-tile" style={style} aria-label={title}>
      <div className="md-tile-h"><b>{title}</b>{onOpen && <button type="button" className="md-arrow" aria-label={`Open ${title}`} onClick={onOpen}>›</button>}</div>
      {children}
    </section>
  )
}
const Lbl = ({ children }) => <div className="md-lbl">{children}</div>

export function MemberHeader({ member, act }) {
  return (
    <div className="md-head">
      <div className="md-photo"><Silhouette width={80} height={96} /></div>
      <div>
        <div className="md-name">{fullName(member)}</div>
        <div className="md-facts">
          <div><Lbl>MEMBERSHIP TYPE</Lbl><a className="abc-link">{member.membership_type}</a></div>
          <div><Lbl>MEMBERSHIP STATUS</Lbl>{statusLabel(member)}</div>
          <div><Lbl>BARCODE</Lbl><a className="abc-link">{member.barcode}</a></div>
        </div>
        <div className="md-actions">
          {[['enroll', 'Quick Enroll', 'enroll'], ['alert', 'Create Alert', 'alert'], ['calendar', 'Calendar', 'calendar'], ['pos', 'POS', 'bag']].map(([k, l, n]) => (
            <button key={k} type="button" onClick={() => act(k, member)}><span className="md-ic"><Ic n={n} size={20} color="#242128" sw={1.3} /></span>{l}</button>
          ))}
        </div>
      </div>
    </div>
  )
}

function Dashboard({ member, act, go, state }) {
  const p = personal(member)
  const services = memberServices(member)
  const notes = [...(member.notes || [])].reverse().slice(0, 2)
  const events = member.enrollments || []
  const secondary = (state.members || []).filter(x => x.id !== member.id && member.membership_type === 'COUPLE' && x.last_name === member.last_name).slice(0, 1)
  const recent = (state.sales || []).filter(s => s.member_id === member.id).flatMap(s => s.lines.map(l => l.product_id))
  const purchase = [...new Set(recent)].map(id => (state.products || []).find(x => x.id === id)).filter(Boolean).slice(0, 5)
  return (
    <div className="md-grid">
      <Tile title="Services" onOpen={() => go('Services')}>
        {services.length ? <ul className="md-list">{services.map(([n]) => <li key={n}><a className="abc-link">{n}</a></li>)}</ul> : <div className="md-none">None</div>}
      </Tile>
      <Tile title="Notes" onOpen={() => go('Notes')} style={{ gridColumn: 'span 2' }}>
        {notes.length === 0 && <div className="md-none">No notes.</div>}
        {notes.map((n, i) => <div key={i} style={{ marginBottom: 10 }}><div>{n.body}</div><div className="md-sub">{mdy(n.at)} at {new Date(n.at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div></div>)}
        <button type="button" className="md-link" onClick={() => act('note', member)}>+ ADD NOTE</button>
      </Tile>
      <Tile title="Events" onOpen={() => go('Events')}>
        {events.length ? <ul className="md-list">{events.map(e => <li key={e.event_id}><a className="abc-link">{e.name}</a></li>)}</ul> : <div className="md-none">None</div>}
      </Tile>
      <Tile title="Personal" onOpen={() => go('Personal')}>
        <Lbl>EMAIL</Lbl><div className="md-v"><a className="abc-link">{p.email}</a></div>
        <Lbl>ADDRESS</Lbl><div className="md-v">{p.address}</div>
        <Lbl>PHONE NUMBER</Lbl><div className="md-v">{p.phone}</div>
        <Lbl>BIRTHDAY</Lbl><div className="md-v">{p.birthday}</div>
        <Lbl>SECONDARY MEMBERS</Lbl><div className="md-v">{secondary.length ? secondary.map(fullName).join(', ') : '--'}</div>
      </Tile>
      <Tile title="Billing" onOpen={() => go('Billing')}>
        <div className="md-two">
          <div><Lbl>PRIMARY</Lbl><a className="abc-link">Credit Card - {String(member.barcode).slice(-4)}</a></div>
          <div><Lbl>TOTAL NEXT DUE</Lbl>{money(Number(member.next_due || 0) + Number(member.past_due || 0))}</div>
          <div><Lbl>LATE FEE</Lbl>{money(0)}</div>
          <div><Lbl>PAST DUE</Lbl><span style={{ color: member.past_due ? '#D74C4C' : undefined, fontWeight: member.past_due ? 700 : 400 }}>{money(member.past_due)}</span></div>
        </div>
        <button type="button" className="md-link" onClick={() => go('Invoices')}>VIEW INVOICES</button>
        {member.past_due > 0 && <button type="button" className="md-link" style={{ marginLeft: 16 }} onClick={() => act('pay', member)}>MAKE PAYMENT</button>}
      </Tile>
      <Tile title="Agreement" onOpen={() => go('Agreement')}>
        <div className="md-two">
          <div><Lbl>AGREEMENT #</Lbl>{member.agreement_number}</div>
          <div><Lbl>TERM</Lbl>Open</div>
          <div><Lbl>PAY FREQUENCY</Lbl>Monthly</div>
        </div>
        <button type="button" className="md-link">VIEW DOCUMENTS</button>
      </Tile>
      <Tile title="Quick Links">
        {['Member Alerts', 'Activities', 'Check In History', 'User Defined Fields'].map(t => <div key={t}><a className="abc-link" onClick={() => go(t)}>{t}</a></div>)}
      </Tile>
      <Tile title="Purchase Items" onOpen={() => act('pos', member)} style={{ gridColumn: '1 / -1' }}>
        <div style={{ display: 'flex', gap: 16 }}>
          {(purchase.length ? purchase : (state.products || []).slice(0, 5)).map(x => (
            <button key={x.id} type="button" className="md-buy" onClick={() => act('pos', member, x)}>
              <span className="md-buy-img">{x.name}</span><span className="abc-link">{x.name}</span>
            </button>
          ))}
        </div>
      </Tile>
    </div>
  )
}

function Invoices({ member, act, now }) {
  const [menu, setMenu] = useState(false)
  const invoices = upcomingInvoices(member, now).slice(0, 4)
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="md-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <Tile title="Balance">
          <div className="md-row"><span>ABC Account Balance Due</span><b>{money(member.past_due)}</b></div>
          <div className="md-row"><span>Total ABC Account Balance</span><b>{money(Number(member.past_due || 0) + Number(member.next_due || 0))}</b></div>
        </Tile>
        <Tile title="Agreement Status">
          <div className="md-row"><span>Current Status</span><b>{member.status === 'active' ? 'OK' : statusLabel(member) === 'Active' ? 'Past Due' : statusLabel(member)}</b></div>
          {member.freeze && <div className="md-row"><span>Freeze</span><b>{member.freeze.months} month{member.freeze.months === 1 ? '' : 's'}</b></div>}
        </Tile>
      </div>
      <Tile title="Invoices">
        <div className="md-table">
          <div className="md-tr md-th"><span>DUE DATE</span><span>PROFIT CENTER</span><span>AMOUNT</span><span>STATUS</span></div>
          {member.past_due > 0 && <div className="md-tr"><span>{mdy(new Date(Date.parse(now) - 3 * 86400000).toISOString())}</span><span>DUES</span><span>{money(member.past_due)}</span><span style={{ color: '#D74C4C', fontWeight: 700 }}>Past Due</span></div>}
          {invoices.map(inv => <div key={inv.id} className="md-tr"><span>{inv.due}</span><span>{inv.profit}</span><span>{money(inv.amount)}</span><span>{member.status === 'cancelled' || member.status === 'frozen' ? 'On Hold' : 'Scheduled'}</span></div>)}
        </div>
      </Tile>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, position: 'relative' }}>
        <Button size="sm">Print</Button>
        {member.past_due > 0 && <Button size="sm" onClick={() => act('pay', member)}>Make Payment</Button>}
        <Button kind="primary" size="sm" onClick={() => setMenu(m => !m)}>Edit <span className="abc-caret" /></Button>
        {menu && (
          <div className="ch-menu" style={{ top: 34 }} onMouseLeave={() => setMenu(false)}>
            <button type="button" disabled={member.status === 'cancelled'} onClick={() => { setMenu(false); act('freeze', member) }}>Freeze</button>
            <button type="button" disabled={member.status === 'cancelled'} onClick={() => { setMenu(false); act('cancel', member) }}>Cancel Membership</button>
          </div>
        )}
      </div>
    </div>
  )
}

function SimpleTab({ tab, member, act, state, now }) {
  const p = personal(member)
  if (tab === 'Personal') {
    return <Tile title="Personal">{[['First Name', member.first_name], ['Last Name', member.last_name], ['Email', p.email], ['Primary Phone', p.phone], ['Address', p.address], ['Date of Birth', p.birthday]].map(([k, v]) => <div key={k} className="md-row"><span>{k}</span><b>{v}</b></div>)}</Tile>
  }
  if (tab === 'Agreement') {
    return <Tile title="Agreement">{[['Agreement #', member.agreement_number], ['Membership Type', member.membership_type], ['Agreement Term', 'Open'], ['Payment Frequency', 'Monthly'], ['Payment Amount', money(member.next_due)], ['Status', statusLabel(member)]].map(([k, v]) => <div key={k} className="md-row"><span>{k}</span><b>{v}</b></div>)}</Tile>
  }
  if (tab === 'Services') {
    const s = memberServices(member)
    return <Tile title="Services">{s.length ? s.map(([n, c, e]) => <div key={n} className="md-row"><span>{n}<div className="md-sub">{e}</div></span><b>{c}</b></div>) : <div className="md-none">No services.</div>}</Tile>
  }
  if (tab === 'Billing') {
    return <Tile title="Billing">{[['ABC Billing', `Credit Card - ${String(member.barcode).slice(-4)}`], ['Card on File', 'Use payment option from Primary ABC Billing'], ['Next Due', money(member.next_due)], ['Past Due', money(member.past_due)]].map(([k, v]) => <div key={k} className="md-row"><span>{k}</span><b>{v}</b></div>)}</Tile>
  }
  if (tab === 'Notes') {
    return (
      <Tile title="Notes">
        <div style={{ textAlign: 'right' }}><Button size="sm" onClick={() => act('note', member)}>Create</Button></div>
        {(member.notes || []).length === 0 && <div className="md-none">No notes.</div>}
        {[...(member.notes || [])].reverse().map((n, i) => <div key={i} className="md-row" style={{ display: 'block' }}><div>{n.body}</div><div className="md-sub">{mdy(n.at)}</div></div>)}
      </Tile>
    )
  }
  if (tab === 'Events') {
    return (
      <Tile title="Events">
        <div style={{ textAlign: 'right' }}><Button size="sm" onClick={() => act('enroll', member)}>Quick Enroll</Button></div>
        {(member.enrollments || []).length === 0 && <div className="md-none">No events.</div>}
        {(member.enrollments || []).map(e => <div key={e.event_id} className="md-row"><span>{e.name}</span><b>{e.start ? new Date(e.start).toLocaleString('en-US', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Los_Angeles' }) : ''}</b></div>)}
      </Tile>
    )
  }
  if (tab === 'Member Alerts') {
    return (
      <Tile title="Member Alerts">
        <div style={{ textAlign: 'right' }}><Button size="sm" onClick={() => act('alert', member)}>Create</Button></div>
        {(member.alerts || []).length === 0 && <div className="md-none">No alerts.</div>}
        {(member.alerts || []).map((a, i) => <div key={i} className="md-row"><span style={{ fontWeight: 700, color: a.level === 'danger' ? '#FF0000' : '#0000FF' }}>{a.text}</span><span className="md-sub">{a.note || ''}</span></div>)}
      </Tile>
    )
  }
  if (tab === 'Check In History') {
    const list = (state.checkins || []).filter(c => c.member_id === member.id).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    return <Tile title="Check In History">{list.length ? list.map((c, i) => <div key={i} className="md-row"><span>{new Date(c.at).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })}</span><b>{c.via === 'barcode' ? 'Barcode' : 'Search'}</b></div>) : <div className="md-none">No check-ins on record in practice.</div>}</Tile>
  }
  if (tab === 'Activities') return <ActivitiesTab member={member} state={state} />
  if (tab === 'User Defined Fields') return <UdfTab key={member.id} member={member} act={act} />
  if (tab === 'Documents') return <DocumentsTab member={member} state={state} now={now} />
  return <Tile title={tab}><div className="md-none">Not part of practice yet.</div></Tile>
}

const dt = (iso) => new Date(iso).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })

function ActivitiesTab({ member, state }) {
  const [kind, setKind] = useState('All')
  const all = memberActivity(member, state)
  const kinds = ['All', ...new Set(all.map(a => a.kind))]
  const list = kind === 'All' ? all : all.filter(a => a.kind === kind)
  return (
    <Tile title="Activities">
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
        <Select value={kind} onChange={setKind} width={180} ariaLabel="Activity type" options={kinds.map(k => ({ value: k, label: k }))} />
      </div>
      <div className="md-table">
        <div className="md-tr md-th" style={{ gridTemplateColumns: '180px 140px 1fr 140px' }}><span>DATE</span><span>ACTIVITY</span><span>DETAILS</span><span>EMPLOYEE</span></div>
        {list.length === 0 && <div className="md-none">No activity yet. Check-ins, payments, sales, freezes and notes show here.</div>}
        {list.map((a, i) => (
          <div key={i} className="md-tr" style={{ gridTemplateColumns: '180px 140px 1fr 140px' }}>
            <span>{dt(a.at)}</span><span>{a.kind}</span><span>{a.detail}</span><span>{a.kind === 'Check In' ? 'System' : 'Taylor Brooks'}</span>
          </div>
        ))}
      </div>
    </Tile>
  )
}

function UdfTab({ member, act }) {
  const saved = memberUdf(member)
  const [v, setV] = useState(saved)
  const dirty = UDF_FIELDS.some(([k]) => (v[k] || '') !== (saved[k] || ''))
  return (
    <Tile title="User Defined Fields">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, maxWidth: 720 }}>
        {UDF_FIELDS.map(([k, label, opts]) => (
          <div key={k} style={{ gridColumn: opts ? undefined : '1 / -1' }}>
            <span className="abc-label">{label}</span>
            {opts
              ? <Select value={v[k] || ''} onChange={(x) => setV(o => ({ ...o, [k]: x }))} ariaLabel={label} options={opts.map(o => ({ value: o, label: o || 'Select One' }))} />
              : <input className="abc-input" aria-label={label} value={v[k] || ''} placeholder="Type here..." onChange={(e) => setV(o => ({ ...o, [k]: e.target.value }))} />}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <Button size="sm" disabled={!dirty} onClick={() => setV(saved)}>Reset</Button>
        <Button kind="primary" size="sm" disabled={!dirty} onClick={() => act('udf', member, v)}>Save</Button>
      </div>
    </Tile>
  )
}

function DocumentsTab({ member, state, now }) {
  const [view, setView] = useState(null)
  const docs = memberDocuments(member, state, now)
  return (
    <Tile title="Documents">
      <div className="md-table">
        <div className="md-tr md-th" style={{ gridTemplateColumns: '1fr 160px 120px 80px' }}><span>DOCUMENT</span><span>DATE</span><span>STATUS</span><span /></div>
        {docs.map(d => (
          <div key={d.id} className="md-tr" style={{ gridTemplateColumns: '1fr 160px 120px 80px' }}>
            <span>{d.name}</span><span>{mdy(d.at)}</span><span>{d.signed ? 'Signed' : 'Not signed'}</span>
            <span><a className="abc-link" onClick={() => setView(d)}>View</a></span>
          </div>
        ))}
      </div>
      {view && (
        <Modal title={view.name} onClose={() => setView(null)} width={560} footer={<Button kind="primary" onClick={() => setView(null)}>Close</Button>}>
          <div className="abc-modal-body" style={{ display: 'grid', gap: 10, paddingBottom: 20 }}>
            <div><b>{fullName(member)}</b> · Agreement # {member.agreement_number}</div>
            <div>Date: {mdy(view.at)}</div>
            <div style={{ color: '#75707D' }}>Practice copy. The real document has the club&apos;s terms and the member&apos;s signature.</div>
            <div style={{ fontFamily: 'cursive', fontSize: 24, borderTop: '1px solid #E6E6E6', paddingTop: 10 }}>{view.signed ? fullName(member) : ''}</div>
          </div>
        </Modal>
      )}
    </Tile>
  )
}

export default function MemberDetails({ member, state, act, now, tab, setTab, onBack }) {
  return (
    <div className="md-page">
      <nav className="md-nav" aria-label="Member details">
        <div className="md-nav-h">‹‹ DETAILS</div>
        {DETAIL_TABS.map(t => <button key={t} type="button" className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </nav>
      <div className="md-body abc-scroll">
        <div className="md-crumb"><a className="abc-link" onClick={onBack}>Manage Members</a> › {fullName(member)}</div>
        <MemberHeader member={member} act={act} />
        <AgreementActions member={member} tab={tab} act={act} />
        {tab === 'Dashboard' && <Dashboard member={member} act={act} go={setTab} state={state} />}
        {tab === 'Invoices' && <Invoices member={member} act={act} now={now} />}
        {tab !== 'Dashboard' && tab !== 'Invoices' && <SimpleTab tab={tab} member={member} act={act} state={state} now={now} />}
      </div>
    </div>
  )
}
