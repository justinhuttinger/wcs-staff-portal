// New Agreement (Electronic Agreement Entry), laid out from the club's own
// walkthrough recording. It opens on "Choose a plan" (the WCS ABC app's
// stepped picker: Membership -> Term -> Payment, with "Use ABC plan list" for
// ABC's dropdowns). Then Tab View: Plan, Personal, Agreement, Payment Amounts,
// Fees, Billing Info down the left. Clicking a section checks it: a green
// check, or a red "no" icon plus red Error messages bottom left (e.g.
// "Postal Code is a required field."). Billing Info needs a card added with
// Add -> Add Payment Card -> Activate Terminal. Sign Agreement opens the
// Agreement PDF page, which walks each signature on the pad; Finished Signing
// comes back here, and Save and Pay sends today's dues and enrollment fee to
// Point Of Sale.
//
// Opened three ways: New Agreement (a walk-in), Convert to Primary Member
// (a prospect, Personal tab) and Rewrite (a current or former member, Agreement tab).
// The last two start with that person's details filled in.
import { useMemo, useState } from 'react'
import './na.css'
import { money } from './people'
import { Button, Modal, Select } from './ui'
import { ClubLogo } from './icons'
import { DEPARTMENTS, EMPLOYEES } from './pos'
import { CATEGORIES, PLANS, SIGNATURES, blankAgreement, dueToday, nextPlanQuestion, paymentAmounts, planCategory, planFees, sectionErrors } from './plans'

export const SECTIONS = ['Plan', 'Personal', 'Agreement', 'Payment Amounts', 'Fees', 'Billing Info']

const L = ({ children, req }) => <label className="abc-label">{children}{req && <span>*</span>}</label>
const mdy = (d) => d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', timeZone: 'America/Los_Angeles' })
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const addMonths = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x }
const PAY_LABELS = { CC: 'Credit Card', ACH: 'Bank (ACH)', '': 'No billing method' }
const PAY_SUBS = { CC: 'Dues charged to a card', ACH: 'Dues drafted from a bank' }

function StatusIcon({ ok }) {
  return ok
    ? <svg width="18" height="16" viewBox="0 0 18 16" aria-label="Complete"><path d="M2 9l4.5 4.5L16 2.5" fill="none" stroke="#3C9A3C" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
    : <svg width="16" height="16" viewBox="0 0 16 16" aria-label="Incomplete"><circle cx="8" cy="8" r="7.5" fill="#D32F2F" /><path d="M4 11.5L12 4.5" stroke="#fff" strokeWidth="2.2" /></svg>
}

function Txt({ f, set, k, ...rest }) {
  return <input className="abc-input" value={f[k]} onChange={(e) => set(k, e.target.value)} {...rest} />
}

function Card({ title, children, right, style }) {
  return (
    <div className="eae-card" style={style}>
      {(title || right) && <div className="eae-card-h">{title && <h4><span className="eae-grip" aria-hidden="true" />{title}</h4>}{right}</div>}
      {children}
    </div>
  )
}

function Field({ label, req, children }) {
  return <div className="eae-field"><L req={req}>{label}</L>{children}</div>
}

// ---- Choose a plan (the WCS ABC app's picker) ----
function PlanPicker({ current, onPick, onKeep, onAbcList }) {
  const [picks, setPicks] = useState({})
  const q = nextPlanQuestion(PLANS, picks)
  const choose = (key, o) => {
    const next = { ...picks, [key]: o }
    const after = nextPlanQuestion(PLANS, next)
    if (after.plan) onPick(after.plan.id)
    else setPicks(next)
  }
  if (q.plan) return null
  const steps = [['group', 'Membership'], ['term', q.key === 'term' ? q.name : 'Term'], ['pay', 'Payment']]
  const qIndex = steps.findIndex(s => s[0] === q.key)
  const label = (key, v) => (key === 'pay' ? PAY_LABELS[v] : v)
  return (
    <div className="eae-picker">
      <div className="eae-picker-top">
        <h3>{current ? 'Change plan' : 'Choose a plan'}</h3>
        <div className="eae-picker-links">
          {current && <button type="button" onClick={onKeep}>Keep current plan</button>}
          <button type="button" onClick={onAbcList}>Use ABC plan list</button>
        </div>
      </div>
      <ol className="eae-steps">
        {steps.map(([key, name], i) => {
          const done = i < qIndex
          const now = i === qIndex
          const v = key in picks ? picks[key] : q.auto[key]
          return (
            <li key={key} className={now ? 'now' : done ? 'done' : ''} title={done ? `Change ${name.toLowerCase()}` : undefined}
              onClick={done ? () => setPicks(p => Object.fromEntries(Object.entries(p).filter(([k]) => steps.findIndex(s => s[0] === k) < i))) : undefined}>
              <span className="eae-dot">{done ? '✓' : i + 1}</span>
              <span className="eae-slabel"><span>{name}</span>{done ? <b>{label(key, v) || '-'}</b> : now ? <b>Choose below</b> : null}</span>
            </li>
          )
        })}
      </ol>
      <p className="eae-q">{q.label}</p>
      <div className="eae-tiles">
        {q.options.map(o => {
          const p = q.key === 'id' ? PLANS.find(x => x.id === o) : null
          return (
            <button key={o} type="button" className="eae-tile" onClick={() => choose(q.key, o)}>
              <span className="eae-tname">{p ? p.name : label(q.key, o) || 'None'}</span>
              {q.key === 'pay' && PAY_SUBS[o] && <span className="eae-tsub">{PAY_SUBS[o]}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ---- Find Employee (Sales Person magnifier) ----
function FindEmployee({ onPick, onClose }) {
  const [q, setQ] = useState({ last: '', first: '', dept: 'All' })
  const [rows, setRows] = useState(null)
  const search = () => setRows(EMPLOYEES.filter(e => {
    const [first, ...rest] = e.name.split(' ')
    const last = rest.join(' ')
    return (!q.last.trim() || last.toLowerCase().startsWith(q.last.trim().toLowerCase())) &&
      (!q.first.trim() || first.toLowerCase().startsWith(q.first.trim().toLowerCase())) &&
      (q.dept === 'All' || e.department === q.dept)
  }))
  const opt = (xs) => xs.map(x => ({ value: x, label: x }))
  return (
    <Modal title="Find Employee" width={640} onClose={onClose}
      footer={<><Button kind="primary" onClick={search}>Search</Button><Button onClick={onClose}>Cancel</Button></>}>
      <div className="abc-modal-body" onKeyDown={(e) => { if (e.key === 'Enter') search() }}>
        <div className="eae-grid3">
          <Field label="Last Name"><input className="abc-input" autoFocus aria-label="Employee Last Name" value={q.last} onChange={(e) => setQ(x => ({ ...x, last: e.target.value }))} /></Field>
          <Field label="First Name"><input className="abc-input" value={q.first} onChange={(e) => setQ(x => ({ ...x, first: e.target.value }))} /></Field>
          <Field label="Barcode"><input className="abc-input" /></Field>
          <Field label="Status"><Select value="Active" onChange={() => {}} options={opt(['Active', 'Inactive', 'All'])} /></Field>
          <Field label="Club"><Select value="club" onChange={() => {}} options={[{ value: 'club', label: '00000Practice Club' }]} /></Field>
          <Field label="Department"><Select value={q.dept} onChange={(v) => setQ(x => ({ ...x, dept: v }))} options={opt(DEPARTMENTS)} /></Field>
        </div>
        <table className="eae-emp">
          <thead><tr><th>NAME</th><th>DEPARTMENT</th></tr></thead>
          <tbody>
            {rows == null && <tr><td colSpan={2} className="na-muted">Type a last name and Search.</td></tr>}
            {rows && rows.length === 0 && <tr><td colSpan={2} className="na-muted">No employees found.</td></tr>}
            {(rows || []).slice(0, 50).map(e => (
              <tr key={e.name}><td><a className="abc-link" onClick={() => onPick(e.name)}>{e.name}</a></td><td>{e.department}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  )
}

// ---- Add Payment Card (the card terminal page) ----
function AddPaymentCard({ club, person, method, onSave, onClose }) {
  const [stage, setStage] = useState('capture') // capture | waiting | card
  const [zip, setZip] = useState('')
  const [bank, setBank] = useState({ name: person, routing: '', account: '' })
  const activate = () => { setStage('waiting'); setTimeout(() => setStage('card'), 1800) }
  const card = { last4: '1881', brand: 'VISA', exp: '08/29' }
  const ach = method === 'checking'
  return (
    <>
      <div className="abc-backdrop" />
      <div className="eae-paycard" role="dialog" aria-label="Add Payment Card">
        <div className="eae-paycard-h">
          <ClubLogo size={36} />
          <div><b>New Member</b><span>{String(club?.name || '').toUpperCase()}</span></div>
        </div>
        <h4>Add Payment {ach ? 'Account' : 'Card'}</h4>
        {ach ? (
          <div className="eae-paycard-body">
            <Field label="Account Holder" req><input className="abc-input" value={bank.name} onChange={(e) => setBank(b => ({ ...b, name: e.target.value }))} /></Field>
            <Field label="Routing Number" req><input className="abc-input" aria-label="Routing Number" maxLength={9} value={bank.routing} onChange={(e) => setBank(b => ({ ...b, routing: e.target.value.replace(/\D/g, '') }))} /></Field>
            <Field label="Account Number" req><input className="abc-input" aria-label="Account Number" value={bank.account} onChange={(e) => setBank(b => ({ ...b, account: e.target.value.replace(/\D/g, '') }))} /></Field>
            <div className="eae-paycard-foot">
              <button type="button" className="eae-pbtn dark" disabled={!(bank.name.trim() && bank.routing.length === 9 && bank.account.length >= 4)}
                onClick={() => onSave({ method: 'checking', name: bank.name.trim(), last4: bank.account.slice(-4), type: 'Checking' })}>Save</button>
              <button type="button" className="eae-pbtn light" onClick={onClose}>Cancel</button>
            </div>
          </div>
        ) : stage !== 'card' ? (
          <div className="eae-paycard-body">
            <button type="button" className="eae-pbtn grey" disabled>Continue on Member&rsquo;s Device</button>
            <div className="eae-or">Or fill it out yourself</div>
            <div className="eae-terminal" aria-hidden="true">
              <svg width="56" height="80" viewBox="0 0 56 80"><rect x="4" y="2" width="48" height="76" rx="8" fill="#f1f1f3" stroke="#c9c9cf" strokeWidth="2" /><rect x="11" y="10" width="34" height="22" rx="3" fill="#fff" stroke="#c9c9cf" />{[0, 1, 2].map(r => [0, 1, 2].map(c => <rect key={`${r}${c}`} x={12 + c * 12} y={40 + r * 10} width="8" height="6" rx="1.5" fill="#d8d8dd" />))}</svg>
            </div>
            <b className="eae-cap">{stage === 'waiting' ? 'Waiting for card...' : 'Capture Payment Info'}</b>
            <span className="eae-cap-sub">{stage === 'waiting' ? 'Ask the member to tap, insert or swipe their card on the terminal.' : 'Use Terminal to Capture Payment Info'}</span>
            <div className="eae-paycard-foot">
              <button type="button" className="eae-pbtn dark" disabled={stage === 'waiting'} onClick={activate}>{stage === 'waiting' ? <span className="eae-bars" /> : 'Activate Terminal'}</button>
              <button type="button" className="eae-pbtn light" onClick={onClose}>Cancel</button>
            </div>
          </div>
        ) : (
          <div className="eae-paycard-body">
            <Field label="Card Number"><div className="abc-input na-ro">**** **** **** {card.last4}<span className="eae-visa">{card.brand}</span></div></Field>
            <Field label="Expiration Date"><div className="abc-input na-ro">{card.exp}</div></Field>
            <Field label="Cardholder Name" req><div className="abc-input na-ro">{person.toUpperCase() || 'CARDHOLDER'}</div></Field>
            <div className="eae-grid2">
              <Field label="Country"><div className="abc-input na-ro">United States</div></Field>
              <Field label="ZIP Code" req><input className="abc-input" aria-label="ZIP Code" autoFocus maxLength={5} value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, ''))} /></Field>
            </div>
            <span className="eae-cap-sub" style={{ textAlign: 'left' }}>Confirm the billing ZIP code with the member.</span>
            <div className="eae-paycard-foot">
              <button type="button" className="eae-pbtn dark" disabled={zip.length !== 5}
                onClick={() => onSave({ method: 'card', name: person, ...card, zip })}>Save</button>
              <button type="button" className="eae-pbtn light" onClick={onClose}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

// ---- Agreement PDF: the signature pad walk ----
function AgreementPdf({ f, plan, agreementNumber, due, nowD, club, onFinish, onBack }) {
  const [i, setI] = useState(0)
  const [signed, setSigned] = useState({}) // key -> 'signed' | 'crossed'
  const sig = SIGNATURES[i]
  const allDone = SIGNATURES.every(s => signed[s.key])
  const mark = (v) => { setSigned(x => ({ ...x, [sig.key]: v })); if (i < SIGNATURES.length - 1) setTimeout(() => setI(i + 1), 500) }
  const name = `${f.first} ${f.last}`.trim()
  return (
    <div className="eae-pdf">
      <div className="eae-head"><b>Agreement PDF</b><div className="na-links"><a className="abc-link" onClick={onBack}>Back to agreement</a></div></div>
      <div className="eae-pdf-top">
        <p className="eae-pdf-note">This contract needs to be signed or re-signed. Use the signature pad to complete all signatures.</p>
        <div className="eae-pdf-prompt"><span>Please sign signature pad for:</span><b>{sig.text(plan)}</b></div>
        <div className="eae-pad" aria-label="Signature pad">
          {signed[sig.key] === 'signed' ? <span className="na-signature">{sig.who.includes('Initials') ? `${f.first[0] || ''}${f.last[0] || ''}` : name}</span>
            : signed[sig.key] === 'crossed' ? <span className="eae-crossed">Not needed</span>
              : (
                <>
                  <span className="eae-pad-wait">WAITING FOR SIGNATURE</span>
                  <button type="button" className="abc-btn primary sm" onClick={() => mark('signed')}>{sig.who.includes('Initials') ? 'Member initials' : `${sig.who} signs`}</button>
                  {sig.optional && <button type="button" className="abc-link eae-linkbtn" onClick={() => mark('crossed')}>Cross out (not needed)</button>}
                </>
              )}
        </div>
        <div className="eae-pdf-btns">
          <div><Button disabled={i === 0} onClick={() => setI(i - 1)}>Previous</Button><Button disabled={i === SIGNATURES.length - 1} onClick={() => setI(i + 1)}>Next</Button></div>
          <Button kind="primary" disabled={!allDone} onClick={onFinish}>Finished Signing</Button>
          <Button onClick={() => { setSigned({}); setI(0) }}>Manage Signatures</Button>
          <span className="na-muted">{Object.keys(signed).length} of {SIGNATURES.length} signed</span>
        </div>
      </div>
      <div className="eae-viewer">
        <div className="eae-viewer-bar">DocumentPdfDisplay.jsp <span>1 / 2</span></div>
        <div className="eae-page">
          <div className="eae-page-h"><ClubLogo size={42} /><div>{club?.name}<br />100 Main St, Anytown, OR<br />(503) 555-0100</div><div className="eae-page-no">Agreement # {agreementNumber}<br />Barcode {f.barcode}<br />Date {mdy(nowD)}</div></div>
          <table className="eae-page-t"><tbody>
            <tr><td><b>{f.first}</b><small>First Name</small></td><td><b>{f.last}</b><small>Last Name</small></td><td><b>{f.dob}</b><small>Birth Date</small></td></tr>
            <tr><td><b>{f.street}</b><small>Street Address</small></td><td><b>{f.city}</b><small>City</small></td><td><b>{f.state} {f.postal}</b><small>State / Zip</small></td></tr>
            <tr><td><b>{f.phone || 'None'}</b><small>Primary Phone</small></td><td colSpan={2}><b>{f.email || 'None'}</b><small>Email</small></td></tr>
          </tbody></table>
          <h5>Membership Privileges, Notices, Disclosures &amp; Agreements</h5>
          <div className="eae-page-2col">
            <div>MEMBERSHIP TYPE: <b>{plan.type}</b><br />PAYMENT PLAN: <b>{plan.name}</b><br /><br />{SIGNATURES[0].text(plan)} <i>{signed.terms ? `${f.first[0] || ''}${f.last[0] || ''}` : '____'}</i></div>
            <div>
              {[['Agreement Begin Date', mdy(nowD)], ['Obligation Date', plan.months === 1 ? 'OPEN' : mdy(addMonths(nowD, plan.months))], ...due.lines.map(l => [l.name, money(l.amount)]), ['Total Due Today', money(due.total)]].map(([k, v], n) => (
                <div key={k} className="eae-page-row"><span>{n + 1}. {k}:</span><b>{v}</b></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function NewAgreement({ state, now, person, mode = 'new', onCheckIn, onSaved, onOpenFind, toast, busy }) {
  const [f, setF] = useState(() => blankAgreement(person))
  const [view, setView] = useState('tab')
  const [tab, setTab] = useState('Plan')
  const [visited, setVisited] = useState(() => new Set())
  const [open, setOpen] = useState(() => new Set(SECTIONS))
  const [picker, setPicker] = useState(true)
  const [abcList, setAbcList] = useState(false)
  const [modal, setModal] = useState(null) // cancel | notes | employee | card
  const [page, setPage] = useState('form') // form | pdf
  const [signed, setSigned] = useState(false)
  const [errors, setErrors] = useState([])
  const [note, setNote] = useState('')
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setSigned(false) }
  const plan = PLANS.find(p => p.id === f.plan_id) || null
  const fees = f.fees || planFees(plan)
  const due = dueToday(plan, f.amounts)
  const errs = sectionErrors(f)
  const ready = SECTIONS.every(s => !errs[s].length)
  const nowD = new Date(now)
  const agreementNumber = useMemo(() => `00000-${String(Math.floor(Math.random() * 99999)).padStart(5, '0')}`, [])
  const agreementType = mode === 'convert' ? 'Convert: Open' : mode === 'rewrite' ? 'Rewrite: Open' : 'New: Open'
  const similar = mode === 'new' && f.first.trim() && f.last.trim()
    ? (state.members || []).filter(m => m.last_name.toLowerCase() === f.last.trim().toLowerCase() && m.first_name.toLowerCase() === f.first.trim().toLowerCase())
    : []

  const showErrors = (list) => { setErrors(list.map((m, n) => ({ m, id: `${Date.now()}-${n}` }))); if (list.length) setTimeout(() => setErrors([]), 6000) }
  const check = (s) => { setVisited(v => new Set(v).add(s)); showErrors(errs[s]) }
  const go = (s) => { check(s); setTab(s) }
  const pickPlan = (id) => {
    const p = PLANS.find(x => x.id === id)
    setF(x => ({ ...x, plan_id: id, fees: planFees(p), amounts: {}, billing: x.billing && x.billing.method !== p?.method ? null : x.billing }))
    setSigned(false); setPicker(false); setAbcList(false); setVisited(v => new Set(v).add('Plan'))
  }
  const setFee = (n, patch) => { setF(x => ({ ...x, fees: fees.map((fe, j) => (j === n ? { ...fe, ...patch } : fe)) })); setSigned(false) }
  const setAmount = (key, v) => { const n = Number(v); setF(x => ({ ...x, amounts: { ...x.amounts, [key]: Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0 } })); setSigned(false) }

  const record = () => ({
    plan_id: plan.id, plan_name: plan.name, membership_type: plan.type, dues: plan.pif ? 0 : plan.dues, term: plan.months,
    first_name: f.first, last_name: f.last, dob: f.dob, email: f.email.trim() || null, phone: f.phone,
    street: f.street, city: f.city, state: f.state, postal: f.postal,
    barcode: f.barcode, agreement_number: agreementNumber, agreement_type: agreementType, managed: f.managed, sales_person: f.sales_person,
    fees: fees.filter(x => x.apply).map(x => ({ name: x.name, amount: x.amount, recurring: x.recurring })),
    due_lines: due.lines.map(l => ({ name: l.name, amount: l.amount })),
    due_today: due.total, method: f.billing?.method || plan.method, card_on_file: f.card_on_file, club_account: f.club_account, signed,
    member_id: person?.id || undefined, mode,
  })

  const salesField = (
    <div className="eae-lookup">
      <input className="abc-input" readOnly aria-label="Sales Person" value={f.sales_person} placeholder="" onClick={() => setModal('employee')} />
      {f.sales_person
        ? <button type="button" aria-label="Clear Sales Person" onClick={() => set('sales_person', '')}>✖</button>
        : <button type="button" aria-label="Find Sales Person" onClick={() => setModal('employee')}><svg width="15" height="15" viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="5" fill="none" stroke="#242128" strokeWidth="1.8" /><path d="M10.5 10.5L15 15" stroke="#242128" strokeWidth="1.8" /></svg></button>}
    </div>
  )

  const sections = {
    Plan: abcList || !plan ? (
      <Card>
        <div className="eae-grid2" style={{ maxWidth: 560 }}>
          <Field label="Change Plan Category"><Select value={f.category} onChange={(v) => set('category', v)} options={CATEGORIES.map(c => ({ value: c, label: c }))} /></Field>
          <Field label="Change Agreement Plan"><Select value={f.plan_id} onChange={pickPlan} ariaLabel="Agreement Plan" width={300}
            options={[{ value: '', label: 'Select One' }, ...PLANS.filter(p => f.category === 'All' || planCategory(p) === f.category).map(p => ({ value: p.id, label: p.name }))]} /></Field>
        </div>
        <button type="button" className="abc-link eae-linkbtn" style={{ marginTop: 12 }} onClick={() => { setAbcList(false); setPicker(true) }}>Use the plan picker</button>
      </Card>
    ) : (
      <Card style={{ maxWidth: 520 }}>
        <div className="eae-current">
          <div><span className="eae-clabel">PLAN</span><b>{plan.name}</b></div>
          <button type="button" className="eae-dark" onClick={() => setPicker(true)}>Change plan</button>
        </div>
      </Card>
    ),
    Personal: (
      <div className="eae-cols">
        <Card title="Member Profile">
          <Field label="First Name" req><Txt f={f} set={set} k="first" aria-label="First Name" /></Field>
          <Field label="Last Name" req><Txt f={f} set={set} k="last" aria-label="Last Name" /></Field>
          {similar.length > 0 && (
            <div className="na-similar">A member with a similar name already exists. <a className="abc-link" onClick={() => onOpenFind({ first: f.first.trim(), last: f.last.trim() })}>Click to View Results</a></div>
          )}
          <Field label="Street Address" req><Txt f={f} set={set} k="street" aria-label="Street Address" /></Field>
          <Field label="City" req><Txt f={f} set={set} k="city" aria-label="City" /></Field>
          <Field label="State/Province"><Select value={f.state} onChange={(v) => set('state', v)} options={[['OR', 'OR - Oregon'], ['WA', 'WA - Washington'], ['ID', 'ID - Idaho'], ['CA', 'CA - California']].map(([value, label]) => ({ value, label }))} /></Field>
          <Field label="Postal Code" req><Txt f={f} set={set} k="postal" aria-label="Postal Code" maxLength={10} /></Field>
          <Field label="Date of Birth" req><input type="date" className="abc-input" aria-label="Date of Birth" value={f.dob} onChange={(e) => set('dob', e.target.value)} /></Field>
          <Field label="Gender"><Select value={f.gender} onChange={(v) => set('gender', v)} options={[{ value: '', label: 'Select One' }, { value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }, { value: 'X', label: 'Other' }]} /></Field>
          <Field label="Email Address"><Txt f={f} set={set} k="email" aria-label="Email Address" placeholder="name@example.com" /></Field>
          <Field label="Primary Phone"><Txt f={f} set={set} k="phone" aria-label="Primary Phone" placeholder="(503) 555-0100" /></Field>
        </Card>
        <Card title="Emergency Contact">
          <Field label="First Name"><Txt f={f} set={set} k="ec_first" /></Field>
          <Field label="Last Name"><Txt f={f} set={set} k="ec_last" /></Field>
          <Field label="Emergency Phone"><Txt f={f} set={set} k="ec_phone" /></Field>
        </Card>
      </div>
    ),
    Agreement: (
      <>
        <div className="eae-cols">
          <Card title="Membership">
            <Field label="Agreement Number" req><div className="eae-agrno"><span className="abc-input na-ro">00000</span><span className="abc-input na-ro">{agreementNumber.slice(6)}</span></div></Field>
            <Field label="Barcode" req><Txt f={f} set={set} k="barcode" aria-label="Barcode" placeholder="Type the number on the key tag" /></Field>
            <Field label="Agreement Type"><div className="eae-plain">{agreementType}</div></Field>
            <Field label="Managed Type"><div className="abc-input na-ro">{f.managed}</div></Field>
            <Field label="Membership Type"><Select value={plan ? plan.type : ''} onChange={() => {}} options={[{ value: plan ? plan.type : '', label: plan ? plan.type : 'Select a plan first' }]} /></Field>
            <Field label="Billing Frequency"><div className="eae-plain">{plan ? (plan.pif ? 'None' : 'Monthly') : ''}</div></Field>
          </Card>
          <Card title="Sales Information">
            <Field label="Sales Person" req>{salesField}</Field>
            <Field label="Referred By"><div className="eae-lookup"><Txt f={f} set={set} k="referred_by" /><button type="button" aria-label="Find member" onClick={() => toast('Referred By search is not part of practice.')}>⌕</button></div></Field>
            <Field label="Campaign"><Select value={f.campaign} onChange={(v) => set('campaign', v)} options={['None', 'Walk In', 'Web Lead', 'Referral', 'VIP Pass'].map(x => ({ value: x, label: x }))} /></Field>
          </Card>
        </div>
        <Card title="Dates">
          <div className="eae-grid3">
            <Field label="Member Since"><div className="abc-input na-ro">{mdy(nowD)}</div></Field>
            <Field label="Sign Date"><div className="abc-input na-ro">{mdy(nowD)}</div></Field>
            <Field label="Begin Date" req><div className="abc-input na-ro">{mdy(nowD)}</div></Field>
          </div>
        </Card>
      </>
    ),
    'Payment Amounts': !plan ? <Card><div className="na-muted">Choose a plan first.</div></Card> : (
      <table className="eae-table" style={{ maxWidth: 520 }}>
        <thead><tr><th>NAME</th><th>AMOUNT</th></tr></thead>
        <tbody>
          {paymentAmounts(plan, f.amounts).map(l => (
            <tr key={l.key}><td>{l.name}</td><td><input className="abc-input eae-amt" aria-label={l.name} inputMode="decimal"
              defaultValue={l.amount.toFixed(2)} onBlur={(e) => { setAmount(l.key, e.target.value); e.target.value = (Number(e.target.value) || 0).toFixed(2) }} /></td></tr>
          ))}
          <tr><td>TOTAL DUE TODAY<span style={{ color: '#D32F2F' }}>*</span></td><td><input className="abc-input eae-amt" disabled value={due.total.toFixed(2)} aria-label="Total Due Today" /></td></tr>
        </tbody>
      </table>
    ),
    Fees: !plan ? <Card><div className="na-muted">Choose a plan first.</div></Card> : (
      <table className="eae-table" style={{ maxWidth: 640 }}>
        <thead><tr><th>DUE DATE</th><th>NAME</th><th>AMOUNT</th><th>APPLY</th><th>RECURRING</th></tr></thead>
        <tbody>
          {fees.length === 0 && <tr><td colSpan={5} className="na-muted">No fees on this plan.</td></tr>}
          {fees.map((fe, n) => (
            <tr key={fe.key}>
              <td><div className="abc-input na-ro" style={{ width: 110 }}>{mdy(addDays(nowD, fe.days || 0))}</div></td>
              <td>{fe.name}</td>
              <td><div className="abc-input na-ro" style={{ width: 70 }}>{fe.amount.toFixed(2)}</div></td>
              <td><Select value={fe.apply ? 'Yes' : 'No'} width={80} onChange={(v) => setFee(n, { apply: v === 'Yes' })} options={['Yes', 'No'].map(x => ({ value: x, label: x }))} /></td>
              <td><Select value={fe.recurring ? 'Yes' : 'No'} width={80} onChange={(v) => setFee(n, { recurring: v === 'Yes' })} options={['Yes', 'No'].map(x => ({ value: x, label: x }))} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    ),
    'Billing Info': (
      <div className="eae-cols">
        <div>
          <Card><label className="eae-cb big"><input type="checkbox" checked={f.buyer} onChange={(e) => set('buyer', e.target.checked)} /> Buyer&rsquo;s Information<i>(if not member)</i></label></Card>
          <Card title={null}>
            <div className="eae-card-h"><h4 style={{ fontWeight: 500 }}>Primary ABC Billing</h4><button type="button" className="eae-dark" onClick={() => setModal('card')}>{f.billing ? 'Edit' : 'Add'}</button></div>
            <div className="eae-info">This is how the Dues are Paid for.</div>
            <Field label="Payment Method" req><Select value={plan ? plan.method : 'card'} onChange={() => {}} options={[{ value: 'card', label: 'Credit Card' }, { value: 'checking', label: 'EFT Checking' }]} /></Field>
            {f.billing && (
              <>
                <Field label="Name"><div className="abc-input na-ro">{f.billing.name}</div></Field>
                <Field label="Account Number"><div className="abc-input na-ro">XXXX-XXXX-XXXX-{f.billing.last4}</div></Field>
                {f.billing.exp && <Field label="Expiration Date"><div className="abc-input na-ro">{f.billing.exp}</div></Field>}
              </>
            )}
          </Card>
        </div>
        <div>
          <Card>
            <label className="eae-cb big"><input type="checkbox" checked={f.card_on_file} onChange={(e) => set('card_on_file', e.target.checked)} /> Enable Card on File</label>
            <div className="eae-info">This Card can be used for in club charges at the POS without the card being present.</div>
            {f.card_on_file && <label className="eae-cb"><input type="checkbox" checked={f.cof_primary} onChange={(e) => set('cof_primary', e.target.checked)} /> Use payment option from Primary ABC Billing</label>}
          </Card>
          <Card>
            <label className="eae-cb big"><input type="checkbox" checked={f.club_account} onChange={(e) => set('club_account', e.target.checked)} /> Enable Club Account</label>
            <div className="eae-info">This is how the Recurring Services like PT are paid for.</div>
            {f.club_account && <>
              <label className="eae-cb"><input type="checkbox" checked={f.ca_primary} onChange={(e) => set('ca_primary', e.target.checked)} /> Use payment option from Primary ABC Billing</label>
              <Field label="Bill via ABC"><Select value={f.bill_via_abc} onChange={(v) => set('bill_via_abc', v)} options={['Yes', 'No'].map(x => ({ value: x, label: x }))} /></Field>
            </>}
          </Card>
        </div>
      </div>
    ),
  }

  const holdIt = () => {
    if (!plan || !f.first.trim() || !f.last.trim()) return showErrors(['Choose a plan and enter the member’s first and last name before Save & Hold.'])
    busy(700, () => { onSaved(record(), false); toast('Agreement saved to the Hold queue.', 'success') })
  }
  const signIt = () => {
    setVisited(new Set(SECTIONS))
    const missing = SECTIONS.flatMap(s => errs[s])
    if (missing.length) { showErrors(missing); const first = SECTIONS.find(s => errs[s].length); if (first) setTab(first); return }
    busy(900, () => setPage('pdf'))
  }

  const title = (
    <div className="eae-head">
      <b>Electronic Agreement Entry{plan && !picker ? `: ${plan.name}` : ''}</b>
      <div className="na-links">
        {plan && !picker && <>
          <a className="abc-link" onClick={() => toast('Switch User is not part of practice.')}>Switch User</a>
          <a className="abc-link" onClick={() => toast('Member Photo is not part of practice.')}>Member Photo</a>
          <a className="abc-link" onClick={() => setModal('notes')}>Notes</a>
          <a className="abc-link" onClick={() => setView(v => (v === 'tab' ? 'full' : 'tab'))}>{view === 'tab' ? 'Full View' : 'Tab View'}</a>
        </>}
        <a className="abc-link" onClick={onCheckIn}>Check In</a>
      </div>
    </div>
  )

  if (page === 'pdf' && plan) {
    return (
      <div className="eae">
        <AgreementPdf f={f} plan={plan} agreementNumber={agreementNumber} due={due} nowD={nowD} club={state.club}
          onBack={() => setPage('form')}
          onFinish={() => busy(900, () => { setSigned(true); setPage('form'); toast('All signatures captured. Click Save and Pay.', 'success') })} />
      </div>
    )
  }

  return (
    <div className="eae">
      {title}
      {picker ? (
        <div className="eae-scroll abc-scroll">
          {abcList ? sections.Plan : <PlanPicker current={plan ? plan.name : ''} onPick={pickPlan} onKeep={() => setPicker(false)} onAbcList={() => setAbcList(true)} />}
        </div>
      ) : view === 'tab' ? (
        <div className="eae-body">
          <nav className="eae-tabs" aria-label="Agreement sections">
            {SECTIONS.map(s => (
              <button key={s} type="button" className={s === tab ? 'on' : ''} onClick={() => go(s)}>
                <span>{s}</span>{visited.has(s) && <StatusIcon ok={!errs[s].length} />}
              </button>
            ))}
          </nav>
          <section className="eae-panel abc-scroll">
            <h3>{tab}</h3>
            {sections[tab]}
          </section>
        </div>
      ) : (
        <div className="eae-scroll abc-scroll">
          <div style={{ textAlign: 'right', marginBottom: 8 }}>
            <a className="abc-link" onClick={() => setOpen(new Set(SECTIONS))}>Expand All</a>
            <a className="abc-link" style={{ marginLeft: 16 }} onClick={() => setOpen(new Set())}>Close All</a>
          </div>
          {SECTIONS.map(s => (
            <div key={s} style={{ marginBottom: 16 }}>
              <button type="button" className="na-sec" onClick={() => { check(s); setOpen(o => { const n = new Set(o); n.has(s) ? n.delete(s) : n.add(s); return n }) }}>
                <span>≡</span> {s} {visited.has(s) && <StatusIcon ok={!errs[s].length} />}
              </button>
              {open.has(s) && sections[s]}
            </div>
          ))}
        </div>
      )}
      {!picker && (
        <div className="eae-foot">
          {signed
            ? <><span className="na-muted" style={{ marginRight: 'auto' }}>Signed. Save and Pay takes today&rsquo;s {money(due.total)} in Point Of Sale.</span>
              <Button kind="primary" onClick={() => busy(900, () => onSaved(record(), true))}>Save and Pay</Button></>
            : <><Button kind="primary" onClick={holdIt}>Save &amp; Hold</Button><Button kind="primary" onClick={signIt}>Sign Agreement</Button></>}
          <Button onClick={() => setModal('cancel')}>Cancel</Button>
        </div>
      )}
      {picker && <div className="eae-foot"><Button onClick={() => setModal('cancel')}>Close</Button></div>}

      {errors.length > 0 && (
        <div className="eae-errors" role="alert">
          {errors.map(e => <div key={e.id} className="eae-error"><b>▲ Error</b><span>{e.m}</span></div>)}
        </div>
      )}
      {modal === 'employee' && <FindEmployee onClose={() => setModal(null)} onPick={(name) => { set('sales_person', name); setModal(null) }} />}
      {modal === 'card' && (
        <AddPaymentCard club={state.club} person={`${f.first} ${f.last}`.trim()} method={plan ? plan.method : 'card'} onClose={() => setModal(null)}
          onSave={(b) => { setModal(null); busy(900, () => { set('billing', b); setVisited(v => new Set(v).add('Billing Info')) }) }} />
      )}
      {modal === 'cancel' && (
        <Modal title="Cancel Agreement" onClose={() => setModal(null)}
          footer={<><Button onClick={() => setModal(null)}>No</Button><Button kind="primary" onClick={() => { setModal(null); setF(blankAgreement(person)); setTab('Plan'); setVisited(new Set()); setPicker(true); setSigned(false); toast('Agreement cancelled.') }}>Yes</Button></>}>
          <div className="abc-modal-body">Cancel this agreement and remove all entered data?</div>
        </Modal>
      )}
      {modal === 'notes' && (
        <Modal title="Notes" onClose={() => setModal(null)} footer={<Button kind="primary" onClick={() => setModal(null)}>OK</Button>}>
          <div className="abc-modal-body"><textarea className="abc-input" style={{ height: 120, width: '100%' }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Type here..." /></div>
        </Modal>
      )}
    </div>
  )
}

