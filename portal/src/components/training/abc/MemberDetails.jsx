// Members tab: Member Details, laid out from ABC's help screenshots (the
// DETAILS side menu, the member header with Quick Enroll / Create Alert /
// Calendar / POS, and the Dashboard tiles: Services, Notes, Events, Personal,
// Billing, Agreement, Quick Links, Purchase Items). Invoices > Edit holds
// Freeze and Cancel Membership. Every action goes through `act` so it opens
// the same dialog as on Club Home and Attended Check In.
// From the recordings: Invoices has a View select (ABC upcoming invoices,
// ABC History dues + payments, Club History POS receipts); Documents starts
// on Location "Club" (nothing) until All + Search; Member Alerts lists and
// creates custom alerts; Personal is Personal Details / Demographics /
// Membership Details.
import { useState } from 'react'
import { fullName, mdy, money } from './people'
import { Silhouette } from './icons'
import { Button, Modal, Select } from './ui'
import { DOC_LOCATIONS, UDF_FIELDS, alertKind, documentsAt, liveAlerts, memberActivity, memberDocuments, memberServices, memberUdf } from './memberInfo'
import { abcHistory, abcInvoices, clubHistory, inRange } from './history'
import AgreementActions from './AgreementActions'
import { Ic } from './ClubHome'
import ReceiptModal from './Receipt'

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
      <div className="md-tile-h"><b>{title}</b>{onOpen && <button type="button" className="md-arrow" aria-label={`Open ${title}`} title={title} onClick={onOpen}><Ic n="right" size={16} color="#fff" sw={2.4} /></button>}</div>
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

// The Dashboard's own header, as the recordings show it: a big photo with
// Remove / Change under it, the name and agreement number, the three facts,
// then a row of icon buttons with blue captions.
function DashHeader({ member, act }) {
  const actions = [['enroll', 'Quick Enroll', 'enroll'], ['alert', 'Create Alert', 'alert'], ['calendar', 'Calendar', 'calendar'], ['pos', 'POS', 'bag'], [null, 'Language', 'globe']]
  return (
    <div className="md-dhead">
      <div className="md-dphoto-col">
        <div className="md-dphoto"><Silhouette width={110} height={132} /></div>
        <div className="md-dphoto-acts">
          <a className="abc-link" title="Not part of practice yet">Remove</a>
          <button type="button" className="md-change" title="Not part of practice yet">Change <span className="abc-caret" /></button>
        </div>
      </div>
      <div className="md-dinfo">
        <div className="md-dname">{fullName(member)}</div>
        <div className="md-dagr">{member.agreement_number}</div>
        <div className="md-dfacts">
          <div><Lbl>MEMBERSHIP TYPE</Lbl><a className="abc-link">{member.membership_type}</a></div>
          <div><Lbl>MEMBERSHIP STATUS</Lbl>{statusLabel(member)}</div>
          <div><Lbl>BARCODE</Lbl><a className="abc-link">{member.barcode}</a></div>
        </div>
        <div className="md-dactions">
          {actions.map(([k, l, n]) => (
            <button key={l} type="button" title={k ? l : 'Not part of practice yet'} onClick={() => { if (k) act(k, member) }}>
              <Ic n={n} size={20} color="#4A4650" sw={1.3} />{l}
            </button>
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
        <button type="button" className="md-link md-addnote" onClick={() => act('note', member)}>+ ADD NOTE</button>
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

const INVOICE_VIEWS = ['ABC', 'ABC History', 'Club', 'Club History', 'Pre-Pay', 'Schedules']
const dtShort = (iso) => new Date(iso).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Los_Angeles' }).replace(',', '')
const Kv = ({ k, v }) => <div className="md-kv"><span>{k}</span><span>{v}</span></div>
const NoRows = () => <div className="abc-norows" style={{ padding: '40px 0' }}>No Rows To Show</div>

function BalanceTile({ club, member }) {
  return (
    <Tile title="Balance" style={{ minHeight: 0 }}>
      {club
        ? <><Kv k="Club Account Balance Due" v={money(0)} /><Kv k="Total Club Account Balance" v={money(0)} /></>
        : <><Kv k="ABC Account Balance Due" v={money(member.past_due)} /><Kv k="Total ABC Account Balance" v={money(Number(member.past_due || 0) + Number(member.next_due || 0))} /></>}
    </Tile>
  )
}

// Transaction Date: a date range + Search that filters the history below.
function TxDate({ onSearch }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  return (
    <Tile title="Transaction Date" style={{ minHeight: 0 }}>
      <span className="abc-label">Date Range</span>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input className="abc-input" type="date" aria-label="From" value={from} onChange={e => setFrom(e.target.value)} style={{ width: 140 }} />
        <span>-</span>
        <input className="abc-input" type="date" aria-label="To" value={to} onChange={e => setTo(e.target.value)} style={{ width: 140 }} />
        <Button size="sm" onClick={() => onSearch({ from, to })}>Search</Button>
      </div>
    </Tile>
  )
}

function Invoices({ member, act, now, state }) {
  const [view, setView] = useState('ABC')
  return (
    <div>
      <div className="md-filter" style={{ borderTop: 0, paddingTop: 0 }}>
        <label><span className="abc-label">View</span>
          <Select width={200} value={view} onChange={setView} ariaLabel="View" options={INVOICE_VIEWS.map(v => ({ value: v, label: v }))} />
        </label>
      </div>
      {view === 'ABC' && <AbcInvoices member={member} act={act} now={now} />}
      {view === 'ABC History' && <AbcHistoryView member={member} state={state} now={now} />}
      {view === 'Club History' && <ClubHistoryView member={member} state={state} now={now} />}
      {!['ABC', 'ABC History', 'Club History'].includes(view) && <Tile title={view}><div className="md-none">Not part of practice yet. ABC, ABC History and Club History are.</div></Tile>}
    </div>
  )
}

function AbcInvoices({ member, act, now }) {
  const [menu, setMenu] = useState(false)
  const invoices = abcInvoices(member, now)
  const held = member.status === 'cancelled' || member.status === 'frozen'
  const cols = { gridTemplateColumns: '130px 1fr 140px 140px' }
  const pastDue = member.past_due > 0
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="md-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <BalanceTile member={member} />
        <Tile title="Agreement Status" style={{ minHeight: 0 }}>
          <Kv k="Current Status" v={member.status === 'active' ? 'OK' : statusLabel(member) === 'Active' ? 'Past Due' : statusLabel(member)} />
          {member.freeze && <Kv k="Freeze" v={`${member.freeze.months} month${member.freeze.months === 1 ? '' : 's'}`} />}
        </Tile>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, position: 'relative' }}>
        <Button size="sm">Print</Button>
        {pastDue && <Button size="sm" onClick={() => act('pay', member)}>Make Payment</Button>}
        <Button kind="primary" size="sm" onClick={() => setMenu(m => !m)}>Edit <span className="abc-caret" /></Button>
        {menu && (
          <div className="ch-menu" style={{ top: 34 }} onMouseLeave={() => setMenu(false)}>
            <button type="button" disabled={member.status === 'cancelled'} onClick={() => { setMenu(false); act('freeze', member) }}>Freeze</button>
            <button type="button" disabled={member.status === 'cancelled'} onClick={() => { setMenu(false); act('cancel', member) }}>Cancel Membership</button>
          </div>
        )}
      </div>
      <div className="md-tile" style={{ padding: '8px 16px' }}>
        <div className="md-table">
          <div className="md-tr md-th" style={cols}><span>DUE DATE ({invoices.length + (pastDue ? 1 : 0)})</span><span>PROFIT CENTER</span><span style={{ textAlign: 'right' }}>INVOICE AMOUNT</span><span style={{ textAlign: 'right' }}>AMOUNT DUE</span></div>
          {pastDue && <div className="md-tr" style={cols}><span>{mdy(new Date(Date.parse(now) - 3 * 86400000).toISOString())}</span><span>DUES</span><span style={{ textAlign: 'right' }}>{money(member.past_due)}</span><span style={{ textAlign: 'right', color: '#D74C4C', fontWeight: 700 }}>{money(member.past_due)} Past Due</span></div>}
          {invoices.map(inv => (
            <div key={inv.id} className="md-tr" style={cols}>
              <a className="abc-link" style={{ textDecoration: 'none' }}>{mdy(inv.at)}</a><span>{inv.profit}</span>
              <span style={{ textAlign: 'right', color: '#0073BA' }}>{money(inv.amount)}</span>
              <span style={{ textAlign: 'right' }}>{held && inv.profit === 'DUES' ? 'On Hold' : money(inv.amount)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function AbcHistoryView({ member, state, now }) {
  const [range, setRange] = useState({ from: '', to: '' })
  const [tab, setTab] = useState('all')
  const rows = tab === 'all' ? inRange(abcHistory(member, state, now), range.from, range.to) : []
  const cols = { gridTemplateColumns: '110px 120px 1fr 120px 130px 70px' }
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="md-grid" style={{ gridTemplateColumns: '1fr 1fr' }}><BalanceTile member={member} /><TxDate onSearch={setRange} /></div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}><Button size="sm">Print</Button></div>
      <div>
        <div className="md-tabs">
          <button type="button" className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>All Invoices</button>
          <button type="button" className={tab === 'refund' ? 'on' : ''} onClick={() => setTab('refund')}>Refundable Invoices</button>
        </div>
        <div className="md-tile" style={{ padding: '8px 16px' }}>
          <div className="md-table">
            <div className="md-tr md-th" style={cols}><span>CREATED DATE</span><span>EFFECTIVE DATE ({rows.length})</span><span>DESCRIPTION</span><span style={{ textAlign: 'right' }}>INVOICE AMOUNT</span><span style={{ textAlign: 'right' }}>PAYMENT AMOUNT</span><span style={{ textAlign: 'right' }}>REVERSE</span></div>
            {rows.length === 0 && <NoRows />}
            {rows.map(r => (
              <div key={r.id} className={`md-tr ${r.description === 'PAYMENT' ? 'pay' : ''}`} style={cols}>
                <span>{mdy(r.at)}</span><span>{mdy(r.at)}</span><span>{r.description}</span>
                <span style={{ textAlign: 'right' }}>{r.invoice != null ? money(r.invoice) : ''}</span>
                <span style={{ textAlign: 'right' }}>{r.payment != null ? money(r.payment) : ''}</span><span />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function ClubHistoryView({ member, state, now }) {
  const [range, setRange] = useState({ from: '', to: '' })
  const [open, setOpen] = useState(-1)
  const rows = inRange(clubHistory(member, state, now), range.from, range.to)
  const cols = { gridTemplateColumns: '90px 170px 140px 120px 1fr 90px 130px' }
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="md-grid" style={{ gridTemplateColumns: '1fr 1fr' }}><BalanceTile club member={member} /><TxDate onSearch={setRange} /></div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}><Button size="sm">Print</Button></div>
      <div className="md-tile" style={{ padding: '8px 16px' }}>
        <div className="md-table">
          <div className="md-tr md-th" style={cols}><span>DUE DATE ({rows.length})</span><span>TRANSACTION DATE</span><span>RECEIPT #</span><span>DESCRIPTION</span><span>ITEMS</span><span style={{ textAlign: 'right' }}>AMOUNT</span><span style={{ paddingLeft: 16 }}>PAYMENT</span></div>
          {rows.length === 0 && <NoRows />}
          {rows.map((r, i) => (
            <div key={r.id} className="md-tr" style={cols}>
              <span /><span>{dtShort(r.at)}</span>
              <span><a className="abc-link" onClick={() => setOpen(i)}>{r.receipt}</a></span>
              <span>POS Purchase</span>
              <span>{r.items.map(it => it.name).join(', ')}</span>
              <span style={{ textAlign: 'right' }}>{money(r.total)}</span>
              <span style={{ paddingLeft: 16 }}>{r.tenderLabel}</span>
            </div>
          ))}
        </div>
      </div>
      {rows[open] && (
        <ReceiptModal receipt={rows[open]} member={member} club={state.club} position={`${open + 1} of ${rows.length}`}
          onEmail={() => setOpen(-1)} onClose={() => setOpen(-1)} />
      )}
    </div>
  )
}

function SimpleTab({ tab, member, act, state, now }) {
  if (tab === 'Personal') return <PersonalTab member={member} now={now} />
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
  if (tab === 'Member Alerts') return <AlertsTab member={member} act={act} now={now} />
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

// Personal: Personal Details + Membership Details on the left, Demographics
// on the right, as on the real page. Contact details are invented (personal()).
function PersonalTab({ member, now }) {
  const p = personal(member)
  const [street, city] = p.address.split(', ')
  const zip = `97${String(100 + ([...String(member.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 899)).padStart(3, '0')}`
  const since = mdy(new Date(Date.parse(now || new Date().toISOString()) - Number(member.join_months_ago || 0) * 30 * 86400000).toISOString())
  const later = 'Editing is not part of practice yet.'
  const card = (title, edit, rows) => (
    <section className="md-tile" style={{ minHeight: 0 }} aria-label={title}>
      <div className="md-card-h"><span>{title}</span><a className="abc-link" title={later}>{edit}</a></div>
      {rows.map(([k, v]) => <Kv key={k} k={k} v={v} />)}
    </section>
  )
  return (
    <div className="md-grid" style={{ gridTemplateColumns: '1fr 1fr', alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 20 }}>
        {card('Personal Details', 'Edit Details', [['Name', fullName(member)], ['Gender', '--'], ['Date of Birth', p.birthday], ['Social Security #', '--'], ['Occupation', '--'], ['Employer', '--']])}
        {card('Membership Details', 'Edit Membership', [['Barcode', member.barcode], ['Previous Agreement #', '--'], ['Wellness Program ID', '--'],
          ['Membership Type', <a key="t" className="abc-link">{member.membership_type}</a>], ['Group', 'None'], ['Member Misc 1', '--'], ['Member Misc 2', '--'], ['Member Since', since], ['Status', statusLabel(member)]])}
      </div>
      {card('Demographics', 'Edit', [['Street', street], ['City', city], ['State', 'Oregon'], ['Zip Code', zip],
        ['Email Address', <a key="e" className="abc-link">{p.email}</a>], ['Driver\u2019s License', '--'], ['Primary Phone', p.phone], ['Mobile Phone', '--'],
        ['Work Phone', '--'], ['Work Phone Ext.', '--'], ['Fax Number', '--'], ['Member Availability', '--'], ['Emergency Phone', '--'],
        ['Emergency Phone Ext.', '--'], ['Emergency Contact', '--']])}
    </div>
  )
}

const ALERT_TEXT = { danger: '#D74C4C', info: '#0073BA', ok: '#2E7D32', warn: '#E07B00' }
// Member Alerts: Member + Status + Search, Create Alert, and the alert list.
// Custom alerts (a nickname, "see a manager") show on Club Check In and the
// member card at check-in; everything else belongs in Notes.
function AlertsTab({ member, act, now }) {
  const [status, setStatus] = useState('Active')
  const [applied, setApplied] = useState('Active')
  const all = (member.alerts || []).map((a, i) => ({ ...a, i }))
  const live = new Set(liveAlerts(member.alerts, now).map(a => a.i))
  const list = applied === 'All' ? all : all.filter(a => live.has(a.i) === (applied === 'Active'))
  const cols = { gridTemplateColumns: '1fr 180px 130px 130px' }
  const who = `${fullName(member).toUpperCase()} (${statusLabel(member)})`
  return (
    <div>
      <div className="md-filter">
        <label><span className="abc-label">Member</span><Select width={240} value="me" onChange={() => {}} ariaLabel="Member" options={[{ value: 'me', label: who }]} /></label>
        <label><span className="abc-label">Status</span><Select width={180} value={status} onChange={setStatus} ariaLabel="Status" options={['Active', 'Expired', 'All'].map(x => ({ value: x, label: x }))} /></label>
        <Button onClick={() => setApplied(status)}>Search</Button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <Button kind="primary" size="sm" onClick={() => act('alert', member)}>Create Alert</Button>
      </div>
      <div className="md-tile" style={{ padding: '8px 16px' }}>
        <div className="md-table">
          <div className="md-tr md-th" style={cols}><span>MESSAGE ({list.length})</span><span>DATE &amp; TIME</span><span>EXPIRATION</span><span>ACKNOWLEDGED</span></div>
          {list.length === 0 && <NoRows />}
          {list.map(a => (
            <div key={a.i} className="md-tr" style={cols}>
              <span><b style={{ color: ALERT_TEXT[alertKind(a)] }}>{String(a.text).toUpperCase()}</b>{a.note && <div className="md-sub">{a.note}</div>}</span>
              <span>{a.at ? dtShort(a.at) : '--'}</span>
              <span>{a.expires ? mdy(`${a.expires}T12:00:00`) : '--'}</span>
              <span>No</span>
            </div>
          ))}
        </div>
      </div>
      <div className="md-sub" style={{ marginTop: 10 }}>Alerts show on Club Check In and the member card when the member checks in. Use them only for what staff must see at the desk (a nickname, &ldquo;see a manager&rdquo;); everything else goes in Notes.</div>
    </div>
  )
}

// Documents: Location starts on "Club" (which finds nothing); switch to All
// and Search to list everything. The magnifier opens the document.
function DocumentsTab({ member, state, now }) {
  const [loc, setLoc] = useState('Club')
  const [applied, setApplied] = useState('Club')
  const [view, setView] = useState(null)
  const docs = documentsAt(memberDocuments(member, state, now), applied)
  const p = personal(member)
  const cols = { gridTemplateColumns: '40px 170px 1fr 170px 110px 130px' }
  return (
    <div>
      <div className="md-filter" style={{ borderBottom: 0 }}>
        <div style={{ width: '100%', fontSize: 18, fontWeight: 500 }}>Document</div>
        <label><span className="abc-label">Location</span><Select width={200} value={loc} onChange={setLoc} ariaLabel="Location" options={DOC_LOCATIONS.map(x => ({ value: x, label: x }))} /></label>
        <label><span className="abc-label">Member</span><Select width={240} value="me" onChange={() => {}} ariaLabel="Member" options={[{ value: 'me', label: `${fullName(member).toUpperCase()} (${statusLabel(member)})` }]} /></label>
        <Button onClick={() => setApplied(loc)}>Search</Button>
      </div>
      <div className="md-filter" style={{ borderTop: 0, paddingTop: 0 }}>
        <label><span className="abc-label">Email address</span><input className="abc-input" readOnly value={p.email} style={{ width: 260 }} /></label>
        <Button>Edit</Button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 12 }}>
        <Button size="sm">Upload</Button><Button size="sm">Scan</Button>
      </div>
      <div className="md-tile" style={{ padding: '8px 16px' }}>
        <div className="md-table">
          <div className="md-tr md-th" style={cols}><span /><span>DOCUMENT LOCATION ({docs.length})</span><span>FILE NAME</span><span>DATE</span><span>TYPE</span><span /></div>
          {docs.length === 0 && <NoRows />}
          {docs.map(d => (
            <div key={d.id} className="md-tr" style={cols}>
              <span><button type="button" className="md-mag" aria-label={`Open ${d.name}`} onClick={() => setView(d)}><SearchGlass /></button></span>
              <span>{d.location}</span><span>{d.file}</span><span>{dtShort(d.at)}</span><span>{d.type}</span>
              <span>{d.location === 'EMail' ? <a className="abc-link">Resend</a> : d.location === 'Member Document' ? <><a className="abc-link">Email</a><a className="abc-link" style={{ marginLeft: 16 }}>Delete</a></> : null}</span>
            </div>
          ))}
        </div>
      </div>
      {view && (
        <Modal title={view.name} onClose={() => setView(null)} width={560} footer={<Button kind="primary" onClick={() => setView(null)}>Close</Button>}>
          <div className="abc-modal-body" style={{ display: 'grid', gap: 10, paddingBottom: 20 }}>
            <div><b>{fullName(member)}</b> · Agreement # {member.agreement_number}</div>
            <div>{view.location} · {view.type} · {dtShort(view.at)}</div>
            {view.type === 'EMAIL'
              ? <div style={{ color: '#75707D' }}>Practice copy of the welcome email sent to {p.email}.</div>
              : <div style={{ color: '#75707D' }}>Practice copy. The real document has the club&apos;s terms and the member&apos;s signature.</div>}
            {view.type !== 'EMAIL' && <div style={{ fontFamily: 'cursive', fontSize: 24, borderTop: '1px solid #E6E6E6', paddingTop: 10 }}>{view.signed ? fullName(member) : ''}</div>}
          </div>
        </Modal>
      )}
    </div>
  )
}

const SearchGlass = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M11 11l5 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /><path d="M5.5 6h4M5.5 8.5h3" stroke="currentColor" strokeWidth="1" /></svg>
)

// The Dashboard is full width with no side menu (as in ABC: a black arrow on
// any card opens that page with the DETAILS menu on the left).
export default function MemberDetails({ member, state, act, now, tab, setTab }) {
  if (tab === 'Dashboard') {
    return (
      <div className="md-page md-dash abc-scroll">
        <div className="md-dash-in">
          <div className="md-dcrumb">{fullName(member)}</div>
          <DashHeader member={member} act={act} />
          <Dashboard member={member} act={act} go={setTab} state={state} />
        </div>
      </div>
    )
  }
  return (
    <div className="md-page">
      <nav className="md-nav" aria-label="Member details">
        <div className="md-nav-h">‹‹ DETAILS</div>
        {DETAIL_TABS.map(t => <button key={t} type="button" className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </nav>
      <div className="md-body abc-scroll">
        <div className="md-crumb"><b>{fullName(member)}</b></div>
        <MemberHeader member={member} act={act} />
        <AgreementActions member={member} tab={tab} act={act} />
        {tab === 'Invoices' && <Invoices member={member} act={act} now={now} state={state} />}
        {tab !== 'Invoices' && <SimpleTab tab={tab} member={member} act={act} state={state} now={now} />}
      </div>
    </div>
  )
}
