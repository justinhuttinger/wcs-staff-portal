// New Agreement (Electronic Agreement Entry), from ABC's help pages. Opens in
// Tab View, the layout the club uses: sections listed down the left
// (Plan, Personal, Agreement, Fees, Payment Amounts, Billing Info), with a
// green check or a red "no" icon for complete and incomplete sections, and
// the chosen section on the right. Full View shows every section in one
// scrolling page with Expand All / Close All. Sign Agreement opens the
// agreement to sign; Save and Pay saves it, creates the member and sends
// what is due today to Point Of Sale as a pending sale. Plans are samples
// (plans.js).
import { useMemo, useState } from 'react'
import { money } from './people'
import { Button, Modal, Select } from './ui'
import { LaneReader } from './MemberDialogs'
import { EMPLOYEES } from './schedule'
import { CATEGORIES, PLANS, blankAgreement, dueToday, planFees, sectionStatus } from './plans'

export const SECTIONS = ['Plan', 'Personal', 'Agreement', 'Fees', 'Payment Amounts', 'Billing Info']

const L = ({ children, req }) => <label className="abc-label">{children}{req && <span style={{ color: '#D32F2F' }}>*</span>}</label>
const grid = (cols) => ({ display: 'grid', gridTemplateColumns: cols, gap: '14px 16px', alignItems: 'end' })
const mdy = (d) => d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', timeZone: 'America/Los_Angeles' })
const addMonths = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x }

function StatusIcon({ ok }) {
  return ok
    ? <svg width="16" height="16" viewBox="0 0 16 16" aria-label="Complete"><path d="M2 8.5l4 4L14 4" fill="none" stroke="#3C9A3C" strokeWidth="2.6" strokeLinecap="round" /></svg>
    : <svg width="16" height="16" viewBox="0 0 16 16" aria-label="Incomplete"><circle cx="8" cy="8" r="7.5" fill="#D32F2F" /><path d="M4 11.5L12 4.5" stroke="#fff" strokeWidth="2.2" /></svg>
}

function Txt({ f, set, k, ...rest }) {
  return <input className="abc-input" value={f[k]} onChange={(e) => set(k, e.target.value)} {...rest} />
}

function Box({ title, children }) {
  return <div className="na-box">{title && <h4>{title}</h4>}{children}</div>
}

export default function NewAgreement({ state, now, onCheckIn, onSaved, onOpenFind, toast, busy }) {
  const [f, setF] = useState(blankAgreement)
  const [view, setView] = useState('tab')
  const [tab, setTab] = useState('Plan')
  const [open, setOpen] = useState(() => new Set(SECTIONS))
  const [modal, setModal] = useState(null) // details | sign | cancel | reader | notes
  const [signed, setSigned] = useState(false)
  const [note, setNote] = useState('')
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setSigned(false) }
  const plan = PLANS.find(p => p.id === f.plan_id) || null
  const fees = f.fees || planFees(plan)
  const due = dueToday(plan, fees)
  const status = sectionStatus(f)
  const ready = SECTIONS.every(s => status[s])
  const nowD = new Date(now)
  const agreementNumber = useMemo(() => String(3000000000 + Math.floor(Math.random() * 99999999)), [])
  const similar = f.first.trim() && f.last.trim()
    ? (state.members || []).filter(m => m.last_name.toLowerCase() === f.last.trim().toLowerCase() && m.first_name.toLowerCase() === f.first.trim().toLowerCase())
    : []

  const pickPlan = (id) => { const p = PLANS.find(x => x.id === id); setF(x => ({ ...x, plan_id: id, fees: planFees(p) })); setSigned(false) }
  const setFee = (i, patch) => { setF(x => ({ ...x, fees: fees.map((fe, j) => (j === i ? { ...fe, ...patch } : fe)) })); setSigned(false) }

  const record = () => ({
    plan_id: plan.id, plan_name: plan.name, membership_type: plan.type, dues: plan.dues, term: plan.term,
    first_name: f.first, last_name: f.last, dob: f.dob, email: f.no_email ? null : f.email, phone: f.phone,
    barcode: f.barcode, agreement_number: agreementNumber, managed: f.managed, sales_person: f.sales_person,
    fees: fees.filter(x => x.apply).map(x => ({ name: x.name, amount: x.amount, recurring: x.recurring })),
    due_today: due.total, method: f.method, card_on_file: f.card_on_file, signed,
  })

  const sections = {
    Plan: (
      <Box>
        <div style={{ display: 'grid', gap: 14, maxWidth: 520 }}>
          <div><L>Change Plan Category</L><Select value={f.category} onChange={(v) => set('category', v)} options={CATEGORIES.map(c => ({ value: c, label: c }))} /></div>
          <div><L>Change Agreement Plan</L><Select value={f.plan_id} onChange={pickPlan} ariaLabel="Agreement Plan"
            options={[{ value: '', label: 'Select One' }, ...PLANS.filter(p => f.category === 'All' || p.category === f.category).map(p => ({ value: p.id, label: p.name }))]} /></div>
        </div>
        {plan && (
          <div className="na-details">
            <b>≡ Plan Details</b>
            <div>Plan Name: {plan.name}</div>
            <div>Payment Schedule: {plan.pif ? 'Cash Open' : 'Monthly'}</div>
            <div>Billing Frequency: {plan.pif ? 'None' : 'Monthly'}</div>
            <div style={{ marginTop: 8 }}>Membership Type: {plan.type}</div>
            <div>Managed Type: ABC Managed</div>
          </div>
        )}
      </Box>
    ),
    Personal: (
      <>
        <Box title="Member Profile">
          <div style={grid('1fr 70px 1fr')}>
            <div><L req>First Name</L><Txt f={f} set={set} k="first" aria-label="First Name" /></div>
            <div><L>M.I.</L><Txt f={f} set={set} k="mi" maxLength={1} /></div>
            <div><L req>Last Name</L><Txt f={f} set={set} k="last" aria-label="Last Name" /></div>
          </div>
          {similar.length > 0 && (
            <div className="na-similar">A member with a similar name already exists. <a className="abc-link" onClick={() => onOpenFind({ first: f.first.trim(), last: f.last.trim() })}>Click to View Results</a></div>
          )}
          <div style={{ ...grid('1fr 1fr'), marginTop: 14 }}>
            <div><L>Country</L><Select value={f.country} onChange={(v) => set('country', v)} options={[{ value: 'United States', label: 'United States' }]} /></div>
            <div><L>Street</L><Txt f={f} set={set} k="street" /></div>
          </div>
          <div style={{ ...grid('1fr 110px 120px'), marginTop: 14 }}>
            <div><L>City</L><Txt f={f} set={set} k="city" /></div>
            <div><L>State</L><Select value={f.state} onChange={(v) => set('state', v)} options={['OR', 'WA', 'ID', 'CA'].map(s => ({ value: s, label: s }))} /></div>
            <div><L>Postal Code</L><Txt f={f} set={set} k="postal" maxLength={10} /></div>
          </div>
          <div style={{ ...grid('1fr 1fr'), marginTop: 14 }}>
            <div><L req>Date of Birth</L><input type="date" className="abc-input" aria-label="Date of Birth" value={f.dob} onChange={(e) => set('dob', e.target.value)} /></div>
            <div><L>Gender</L><Select value={f.gender} onChange={(v) => set('gender', v)} options={[{ value: '', label: 'Select One' }, { value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }, { value: 'X', label: 'Other' }]} /></div>
          </div>
          <div style={{ ...grid('1fr 1fr'), marginTop: 14 }}>
            <div>
              <L req>Email Address</L><Txt f={f} set={set} k="email" aria-label="Email Address" disabled={f.no_email} placeholder="name@example.com" />
              <label className="na-check"><input type="checkbox" checked={f.no_email} onChange={(e) => set('no_email', e.target.checked)} /> None</label>
            </div>
            <div style={{ alignSelf: 'start' }}><L req>Primary Phone</L><Txt f={f} set={set} k="phone" aria-label="Primary Phone" placeholder="(503) 555-0100" /></div>
          </div>
        </Box>
        <Box title="Emergency Contact">
          <div style={grid('1fr 1fr 1fr')}>
            <div><L>First Name</L><Txt f={f} set={set} k="ec_first" /></div>
            <div><L>Last Name</L><Txt f={f} set={set} k="ec_last" /></div>
            <div><L>Emergency Phone</L><Txt f={f} set={set} k="ec_phone" /></div>
          </div>
        </Box>
      </>
    ),
    Agreement: (
      <>
        <Box title="Membership">
          <div style={grid('1fr 1fr')}>
            <div><L req>Agreement Number</L><div className="abc-input na-ro">{agreementNumber}</div></div>
            <div><L req>Barcode</L><Txt f={f} set={set} k="barcode" aria-label="Barcode" placeholder="Scan or type the key tag" /></div>
            <div><L req>Managed Type</L><Select value={f.managed} onChange={(v) => set('managed', v)} options={['ABC Managed', 'Club Managed'].map(x => ({ value: x, label: x }))} /></div>
            <div><L req>Membership Type</L><div className="abc-input na-ro">{plan ? plan.type : 'Select a plan first'}</div></div>
            <div><L>Agreement Term</L><div className="abc-input na-ro">{plan ? (plan.term === 1 ? 'Month to Month' : `${plan.term} months`) : ''}</div></div>
            <div><L>Billing Frequency</L><div className="abc-input na-ro">{plan ? (plan.pif ? 'None' : 'Monthly') : ''}</div></div>
          </div>
        </Box>
        <Box title="Sales Information">
          <div style={grid('1fr 1fr')}>
            <div><L req>Sales Person</L><Select value={f.sales_person} onChange={(v) => set('sales_person', v)} ariaLabel="Sales Person"
              options={[{ value: '', label: 'Select One' }, { value: 'Taylor Brooks', label: 'Taylor Brooks' }, ...EMPLOYEES.map(e => ({ value: e, label: e }))]} /></div>
            <div><L>Referred By</L><Txt f={f} set={set} k="referred_by" /></div>
          </div>
        </Box>
        <Box title="Dates">
          <div style={grid('1fr 1fr 1fr')}>
            <div><L>Sign Date</L><div className="abc-input na-ro">{mdy(nowD)}</div></div>
            <div><L>Begin Date</L><div className="abc-input na-ro">{mdy(nowD)}</div></div>
            <div><L>Expiration Date</L><div className="abc-input na-ro">{plan ? (plan.term === 1 ? 'Open' : mdy(addMonths(nowD, plan.term))) : ''}</div></div>
          </div>
          {plan && !plan.pif && (
            <table className="na-table" style={{ marginTop: 14 }}>
              <thead><tr><th>PROFIT CENTER</th><th>FIRST DUE DATE</th><th>NUMBER OF PAYMENTS</th><th>PAYMENT AMOUNT</th></tr></thead>
              <tbody><tr><td>DUES</td><td>{mdy(addMonths(nowD, 1))}</td><td>{plan.term === 1 ? 'Open' : plan.term - 1}</td><td>{money(plan.dues)}</td></tr></tbody>
            </table>
          )}
        </Box>
      </>
    ),
    Fees: (
      <Box>
        {!plan ? <div className="na-muted">Select a plan first.</div> : (
          <table className="na-table">
            <thead><tr><th>FEE</th><th>APPLY</th><th>RECURRING</th><th>AMOUNT</th><th>DUE DATE</th></tr></thead>
            <tbody>{fees.map((fe, i) => (
              <tr key={fe.key}>
                <td>{fe.name}</td>
                <td><Select value={fe.apply ? 'Yes' : 'No'} width={90} onChange={(v) => setFee(i, { apply: v === 'Yes' })} options={['Yes', 'No'].map(x => ({ value: x, label: x }))} /></td>
                <td>{fe.recurring ? 'Yes' : 'No'}</td>
                <td>{money(fe.amount)}</td>
                <td>{fe.today ? mdy(nowD) : mdy(addMonths(nowD, 2))}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Box>
    ),
    'Payment Amounts': (
      <Box>
        {!plan ? <div className="na-muted">Select a plan first.</div> : (
          <table className="na-table">
            <thead><tr><th>DUE TODAY</th><th style={{ textAlign: 'right' }}>AMOUNT</th></tr></thead>
            <tbody>
              {due.lines.map(l => <tr key={l.name}><td>{l.name}</td><td style={{ textAlign: 'right' }}>{money(l.amount)}</td></tr>)}
              <tr className="na-total"><td>Total Due Today</td><td style={{ textAlign: 'right' }}>{money(due.total)}</td></tr>
            </tbody>
          </table>
        )}
      </Box>
    ),
    'Billing Info': (
      <Box title="Primary ABC Billing">
        <div style={grid('1fr 1fr')}>
          <div><L req>Payment Method</L><Select value={f.method} onChange={(v) => set('method', v)} ariaLabel="Payment Method"
            options={[{ value: 'card', label: 'Credit Card' }, { value: 'checking', label: 'EFT Checking' }, { value: 'savings', label: 'EFT Savings' }]} /></div>
          <div />
        </div>
        {f.method === 'card' ? (
          <>
            <div style={{ ...grid('1fr 1fr 110px'), marginTop: 14 }}>
              <div><L req>Name on Card</L><Txt f={f} set={set} k="card_name" /></div>
              <div><L req>Card Number</L><Txt f={f} set={set} k="card_number" aria-label="Card Number" /></div>
              <div><L req>Expiration</L><Txt f={f} set={set} k="card_exp" placeholder="MM/YY" maxLength={5} /></div>
            </div>
            <div style={{ marginTop: 12 }}><Button size="sm" onClick={() => setModal('reader')}>Read card on Lane/7000</Button></div>
          </>
        ) : (
          <div style={{ ...grid('1fr 1fr 1fr'), marginTop: 14 }}>
            <div><L req>Name on Account</L><Txt f={f} set={set} k="bank_name" /></div>
            <div><L req>Routing Number</L><Txt f={f} set={set} k="routing" maxLength={9} /></div>
            <div><L req>Account Number</L><Txt f={f} set={set} k="account" /></div>
          </div>
        )}
        <label className="na-check" style={{ marginTop: 16 }}><input type="checkbox" checked={f.card_on_file} onChange={(e) => set('card_on_file', e.target.checked)} /> Enable Card on File</label>
      </Box>
    ),
  }

  const holdIt = () => {
    if (!plan || !f.first.trim() || !f.last.trim()) return toast('Choose a plan and enter the member’s first and last name before Save & Hold.')
    busy(700, () => { onSaved(record(), false); toast('Agreement saved to the Hold queue.', 'success') })
  }

  return (
    <div className="na">
      <div className="na-head">
        <div><b>Electronic Agreement Entry:</b> <i>{plan ? plan.name : ''}</i></div>
        <div className="na-links">
          <a className="abc-link" onClick={() => toast('Switch User is not part of practice.')}>Switch User</a>
          <a className="abc-link" onClick={() => toast('Member Photo is not part of practice.')}>Member Photo</a>
          <a className="abc-link" onClick={() => setModal('notes')}>Notes</a>
          <a className="abc-link" onClick={() => setView(v => (v === 'tab' ? 'full' : 'tab'))}>{view === 'tab' ? 'Full View' : 'Tab View'}</a>
          <a className="abc-link" onClick={onCheckIn}>Check In</a>
        </div>
      </div>
      {view === 'tab' ? (
        <div className="na-body">
          <nav className="na-tabs" aria-label="Agreement sections">
            {SECTIONS.map(s => (
              <button key={s} type="button" className={s === tab ? 'on' : ''} onClick={() => setTab(s)}>
                <span>{s}</span><StatusIcon ok={status[s]} />
              </button>
            ))}
          </nav>
          <section className="na-panel abc-scroll">
            <h3>{tab}</h3>
            {sections[tab]}
          </section>
        </div>
      ) : (
        <div className="na-full abc-scroll">
          <div style={{ textAlign: 'right', marginBottom: 8 }}>
            <a className="abc-link" onClick={() => setOpen(new Set(SECTIONS))}>Expand All</a>
            <a className="abc-link" style={{ marginLeft: 16 }} onClick={() => setOpen(new Set())}>Close All</a>
          </div>
          {SECTIONS.map(s => (
            <div key={s} style={{ marginBottom: 16 }}>
              <button type="button" className="na-sec" onClick={() => setOpen(o => { const n = new Set(o); n.has(s) ? n.delete(s) : n.add(s); return n })}>
                <span>≡</span> {s} <StatusIcon ok={status[s]} />
              </button>
              {open.has(s) && sections[s]}
            </div>
          ))}
        </div>
      )}
      <div className="na-foot">
        {!ready && <span className="na-muted" style={{ marginRight: 'auto' }}>Complete every section to sign. Sections with a red icon still need information.</span>}
        <Button kind="primary" onClick={holdIt}>Save & Hold</Button>
        <Button kind="primary" disabled={!ready} onClick={() => setModal('sign')}>Sign Agreement</Button>
        <Button onClick={() => setModal('cancel')}>Cancel</Button>
      </div>

      {modal === 'sign' && plan && (
        <Modal title="Agreement" width={620} onClose={() => setModal(null)}
          footer={<>
            <Button onClick={() => setModal(null)}>Back</Button>
            {signed
              ? <Button kind="primary" onClick={() => { setModal(null); busy(900, () => onSaved(record(), true)) }}>Save and Pay</Button>
              : <Button kind="primary" onClick={() => setSigned(true)}>Member Signs</Button>}
          </>}>
          <div className="abc-modal-body na-doc">
            <h4>Membership Agreement</h4>
            <p><b>{f.first} {f.last}</b> · Agreement # {agreementNumber} · Barcode {f.barcode}</p>
            <p>Plan: {plan.name} ({plan.type}). Term: {plan.term === 1 ? 'month to month' : `${plan.term} months`} starting {mdy(nowD)}.{!plan.pif && ` Dues of ${money(plan.dues)} are billed monthly starting ${mdy(addMonths(nowD, 1))}.`}</p>
            <table className="na-table">
              <tbody>{due.lines.map(l => <tr key={l.name}><td>{l.name}</td><td style={{ textAlign: 'right' }}>{money(l.amount)}</td></tr>)}
                <tr className="na-total"><td>Due Today</td><td style={{ textAlign: 'right' }}>{money(due.total)}</td></tr></tbody>
            </table>
            <div className="na-sign">{signed ? <span className="na-signature">{f.first} {f.last}</span> : <span className="na-muted">Member signature</span>}</div>
            {signed && <p className="na-muted">Signed. Save and Pay saves the agreement and creates a pending sale in Point Of Sale for {money(due.total)}.</p>}
          </div>
        </Modal>
      )}
      {modal === 'cancel' && (
        <Modal title="Cancel Agreement" onClose={() => setModal(null)}
          footer={<><Button onClick={() => setModal(null)}>No</Button><Button kind="primary" onClick={() => { setModal(null); setF(blankAgreement()); setTab('Plan'); setSigned(false); toast('Agreement cancelled.') }}>Yes</Button></>}>
          <div className="abc-modal-body">Cancel this agreement and remove all entered data?</div>
        </Modal>
      )}
      {modal === 'notes' && (
        <Modal title="Notes" onClose={() => setModal(null)} footer={<Button kind="primary" onClick={() => setModal(null)}>OK</Button>}>
          <div className="abc-modal-body"><textarea className="abc-input" style={{ height: 120, width: '100%' }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Type here..." /></div>
        </Modal>
      )}
      {modal === 'reader' && (
        <Modal title="Read Card" width={560} onClose={() => setModal(null)}>
          <div className="abc-modal-body" style={{ paddingBottom: 24 }}>
            <LaneReader amount={0} onCancel={() => setModal(null)}
              onApproved={() => { setF(x => ({ ...x, card_name: `${x.first} ${x.last}`.trim() || 'Card Holder', card_number: '4111 1111 1111 1881', card_exp: '08/29' })); setSigned(false); setModal(null) }} />
          </div>
        </Modal>
      )}
    </div>
  )
}
