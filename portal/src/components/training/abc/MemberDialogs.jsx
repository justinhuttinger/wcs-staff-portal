// Member dialogs shared by every place that opens them (Club Home's Member
// Profile, Attended Check In, the member Dashboard and Member Details), so
// one button always does one thing and writes to the one member record.
// Field names and order follow ABC's help screenshots: Edit Member Alert,
// Add Note, Quick Enroll, Freeze (Invoices > Edit > Freeze) and Cancel
// Membership (Invoices > Edit > Cancel Membership). Card payments go through
// the Lane/7000 card reader step.
import { useMemo, useState } from 'react'
import { fullName, mdy, money } from './people'
import { Button, Modal, MoneyInput, Select } from './ui'
import { bookedCount, clockRange, eventsOn } from './schedule'

const L = ({ children, req }) => <label className="abc-label">{children}{req && <span style={{ color: '#D74C4C' }}>*</span>}</label>
const field = { display: 'flex', flexDirection: 'column', gap: 2 }
const dayIso = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
const addMonths = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, d)); return t.toISOString().slice(0, 10) }
const ymdToMdy = (ymd) => { const [y, m, d] = String(ymd).split('-'); return ymd ? `${m}/${d}/${y}` : '' }
export function monthsBetween(start, end) {
  if (!start || !end) return 0
  const [a, b] = [start, end].map(s => s.split('-').map(Number))
  let n = (b[0] - a[0]) * 12 + (b[1] - a[1])
  if (b[2] > a[2]) n += 1
  return Math.max(0, n)
}

// ---- Create Alert (Edit Member Alert) ----
const ALERT_COLORS = [['red', 'Red', '#FF0000'], ['orange', 'Orange', '#FF8C00'], ['blue', 'Blue', '#0000FF'], ['green', 'Green', '#008000']]
const YES_NO = [{ value: 'No', label: 'No' }, { value: 'Yes', label: 'Yes' }]
export function CreateAlertModal({ member, onSave, onClose }) {
  const [v, setV] = useState({ text: '', color: 'red', sound: 'No Sound', note: '', once: 'No', expires: '', ack: 'No', door: 'Yes' })
  const set = (k) => (x) => setV(o => ({ ...o, [k]: x }))
  const swatch = ALERT_COLORS.find(c => c[0] === v.color)[2]
  return (
    <Modal title="Edit Member Alert" onClose={onClose} width={760}
      footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!v.text.trim()} onClick={() => onSave({ text: v.text, color: v.color, note: v.note, expires: v.expires, level: v.color === 'red' ? 'danger' : 'info' })}>Save</Button></>}>
      <div className="abc-modal-body" style={{ display: 'grid', gap: 14 }}>
        <div><b style={{ fontSize: 18 }}>{fullName(member)}</b><div style={{ fontSize: 11, color: '#75707D' }}>BARCODE {member.barcode} · AGREEMENT NUMBER {member.agreement_number}</div></div>
        <b>Message Attributes</b>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12 }}>
          <div style={field}><L req>Text </L><input className="abc-input" autoFocus maxLength={60} value={v.text} onChange={e => set('text')(e.target.value)} /></div>
          <div style={field}><L>Color</L><Select value={v.color} onChange={set('color')} options={ALERT_COLORS.map(([value, label]) => ({ value, label }))} /></div>
          <div style={field}><L>Sound</L><Select value={v.sound} onChange={set('sound')} options={['No Sound', 'Chime', 'Buzzer'].map(x => ({ value: x, label: x }))} /></div>
        </div>
        <div style={field}><L>Note <span style={{ float: 'right' }}>({255 - v.note.length}/255)</span></L>
          <textarea className="abc-input" style={{ height: 64, resize: 'none' }} maxLength={255} placeholder="Type here..." value={v.note} onChange={e => set('note')(e.target.value)} /></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
          <div style={field}><L>Show One Time</L><Select value={v.once} onChange={set('once')} options={YES_NO} /></div>
          <div style={field}><L>Expiration Date</L><input className="abc-input" type="date" value={v.expires} onChange={e => set('expires')(e.target.value)} /></div>
          <div style={field}><L>Acknowledge</L><Select value={v.ack} onChange={set('ack')} options={YES_NO} /></div>
          <div style={field}><L>Allow Door Access</L><Select value={v.door} onChange={set('door')} options={[...YES_NO].reverse()} /></div>
        </div>
        <b>Preview</b>
        <div className="abc-pill" style={{ borderColor: swatch, color: swatch, background: '#FDF5F5', minHeight: 30 }}><div>{v.text.toUpperCase()}</div></div>
      </div>
    </Modal>
  )
}

// ---- Add Note ----
const TEMPLATES = ['None', 'Called member', 'Billing question', 'PT interest', 'Freeze request', 'Cancel request']
export function AddNoteModal({ onSave, onClose }) {
  const [tpl, setTpl] = useState('None')
  const [text, setText] = useState('')
  return (
    <Modal title="Add Note" onClose={onClose} width={480}
      footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!text.trim()} onClick={() => onSave(text)}>OK</Button></>}>
      <div className="abc-modal-body" style={{ display: 'grid', gap: 12 }}>
        <div style={field}><L>Template</L><Select value={tpl} onChange={(t) => { setTpl(t); if (t !== 'None') setText(x => (x ? x : `${t}: `)) }} options={TEMPLATES.map(x => ({ value: x, label: x }))} /></div>
        <div style={field}><L req>Note </L><textarea className="abc-input" autoFocus style={{ height: 110, resize: 'none' }} value={text} onChange={e => setText(e.target.value)} /></div>
      </div>
    </Modal>
  )
}

// ---- Quick Enroll ----
export function QuickEnrollModal({ member, members, now, onSave, onClose }) {
  const [day, setDay] = useState(0)
  const nowMs = Date.now()
  const events = useMemo(() => eventsOn(now, day).filter(e => Date.parse(e.at) > nowMs - e.minutes * 60000), [now, day, nowMs])
  const [pick, setPick] = useState(null)
  const enrolled = new Set((member.enrollments || []).map(x => x.event_id))
  return (
    <Modal title="Quick Enroll" onClose={onClose} width={560}
      footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!pick} onClick={() => onSave(events.find(e => e.id === pick))}>Enroll</Button></>}>
      <div className="abc-modal-body" style={{ display: 'grid', gap: 12 }}>
        <div>Enroll <b>{fullName(member)}</b> in an event.</div>
        <div style={field}><L>Date</L><Select value={day} onChange={(d) => { setDay(d); setPick(null) }}
          options={[0, 1, 2, 3, 4, 5, 6].map(d => ({ value: d, label: d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : new Date(Date.parse(now) + d * 86400000).toLocaleDateString('en-US', { weekday: 'long', month: '2-digit', day: '2-digit', timeZone: 'America/Los_Angeles' }) }))} /></div>
        <div className="abc-scroll" style={{ maxHeight: 300, border: '1px solid #E6E6E6', borderRadius: 4 }}>
          {events.length === 0 && <div style={{ padding: 16, color: '#75707D' }}>No events left on this day.</div>}
          {events.map(e => {
            const count = bookedCount(e, members)
            const full = count >= e.max || enrolled.has(e.id)
            return (
              <label key={e.id} style={{ display: 'grid', gridTemplateColumns: '24px 1fr 130px 60px', alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid #F0F0F0', cursor: full ? 'default' : 'pointer', opacity: full ? 0.5 : 1 }}>
                <input type="radio" name="qe" disabled={full} checked={pick === e.id} onChange={() => setPick(e.id)} />
                <span><b>{e.name}</b><br /><span style={{ fontSize: 12, color: '#75707D' }}>{e.employee || 'Unbooked'} · {e.location}</span></span>
                <span>{clockRange(e)}</span>
                <span>{enrolled.has(e.id) ? 'Enrolled' : `${count}/${e.max}`}</span>
              </label>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}

// ---- Signature step (Sign Document / Skip Signature, then Save) ----
function SignStep({ signing, onSigned }) {
  const [signed, setSigned] = useState(false)
  if (!signing) return null
  return (
    <div style={{ marginTop: 12 }}>
      <L>Member Signature</L>
      <button type="button" onClick={() => { setSigned(true); onSigned() }}
        style={{ width: '100%', height: 90, border: '1px dashed #CECED9', borderRadius: 4, background: '#FAFAFA', cursor: 'pointer', fontFamily: 'cursive', fontSize: 26, color: '#242128' }}>
        {signed ? 'signed' : <span style={{ fontFamily: 'Roboto, sans-serif', fontSize: 13, color: '#75707D' }}>Have the member sign here (click to sign)</span>}
      </button>
    </div>
  )
}

// ---- Freeze (Invoices > Edit > Freeze) ----
export function FreezeModal({ member, now, onSave, onClose }) {
  const today = dayIso(now)
  const [v, setV] = useState({ type: 'Time', duration: 'Fixed', start: today, end: addMonths(today, 1), payments: 1, dues: 0, reason: '' })
  const [stage, setStage] = useState('form') // form | sign | review
  const [signed, setSigned] = useState(false)
  const set = (k) => (x) => setV(o => ({ ...o, [k]: x }))
  const months = v.duration === 'Indefinite' ? 12 : v.type === 'Billing' ? Number(v.payments) : monthsBetween(v.start, v.end)
  const valid = v.start && (v.duration === 'Indefinite' || v.type === 'Billing' || (v.end && v.end > v.start))
  const footer = stage === 'form'
    ? <><Button onClick={onClose}>Cancel</Button><Button disabled={!valid} onClick={() => setStage('review')}>Skip Signature</Button><Button kind="primary" disabled={!valid} onClick={() => setStage('sign')}>Sign Document</Button></>
    : <><Button onClick={() => setStage('form')}>Back</Button><Button kind="primary" disabled={stage === 'sign' && !signed} onClick={() => onSave({ months, start: v.start, end: v.duration === 'Fixed' && v.type !== 'Billing' ? v.end : null, freeze_type: v.type, reason: v.reason, signed })}>Save</Button></>
  return (
    <Modal title="Freeze" onClose={onClose} width={560} footer={footer}>
      <div className="abc-modal-body" style={{ display: 'grid', gap: 12 }}>
        <div><b>{fullName(member)}</b> · Agreement # {member.agreement_number}</div>
        {stage === 'form' ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={field}><L>Type</L><Select value={v.type} onChange={set('type')} options={['Billing', 'Time', 'Prorate'].map(x => ({ value: x, label: x }))} /></div>
              <div style={field}><L>Duration</L><Select value={v.duration} onChange={set('duration')} options={['Fixed', 'Indefinite'].map(x => ({ value: x, label: x }))} /></div>
              <div style={field}><L req>Start Date</L><input className="abc-input" type="date" value={v.start} onChange={e => set('start')(e.target.value)} /></div>
              {v.type !== 'Billing' && v.duration === 'Fixed' && (
                <div style={field}><L req>End Date</L><input className="abc-input" type="date" value={v.end} min={v.start} onChange={e => set('end')(e.target.value)} /></div>
              )}
              {v.type === 'Billing' && (
                <>
                  <div style={field}><L>Number Payments</L><Select value={v.payments} onChange={set('payments')} options={Array.from({ length: 24 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} /></div>
                  <div style={field}><L>Dues Amount</L><MoneyInput value={v.dues} onChange={set('dues')} /></div>
                </>
              )}
            </div>
            <div style={field}><L>Comments</L><input className="abc-input" value={v.reason} onChange={e => set('reason')(e.target.value)} placeholder="Type here..." /></div>
            <div style={{ color: '#75707D' }}>{v.duration === 'Indefinite' ? 'Indefinite freezes last 12 months, then the membership is cancelled if it is not reinstated.' : `Freeze length: ${months} month${months === 1 ? '' : 's'}`}</div>
          </>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', rowGap: 6 }}>
              <span>Type</span><b>{v.type}</b>
              <span>Start Date</span><b>{ymdToMdy(v.start)}</b>
              {v.type !== 'Billing' && v.duration === 'Fixed' && <><span>End Date</span><b>{ymdToMdy(v.end)}</b></>}
              <span>Length</span><b>{months} month{months === 1 ? '' : 's'}</b>
            </div>
            <SignStep signing={stage === 'sign'} onSigned={() => setSigned(true)} />
          </>
        )}
      </div>
    </Modal>
  )
}

// ---- Cancel Membership (Invoices > Edit > Cancel Membership) ----
const REASONS = ['Select One', 'Moving', 'Financial', 'Medical', 'Not Using', 'Unhappy With Service', 'Other']
export function upcomingInvoices(member, now) {
  const first = new Date(now)
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1 + i, 10))
    return { id: `inv${i}`, due: mdy(d.toISOString()), profit: 'DUES', amount: Number(member.next_due || 0) }
  })
}
export function CancelModal({ member, now, onSave, onClose }) {
  const invoices = useMemo(() => upcomingInvoices(member, now), [member, now])
  const [v, setV] = useState({ date: dayIso(now), reason: 'Select One', now: false, comments: '', last: -1, noBill: true, fee: 0 })
  const [stage, setStage] = useState('form')
  const [signed, setSigned] = useState(false)
  const set = (k) => (x) => setV(o => ({ ...o, [k]: x }))
  const billed = v.now || v.noBill ? [] : invoices.slice(0, v.last + 1)
  const total = Math.round(billed.reduce((s, x) => s + x.amount * 100, 0)) / 100
  const valid = v.reason !== 'Select One'
  const save = () => onSave({ reason: v.reason, fee: Math.round(Number(v.fee) * 100) / 100, final_dues: total, cancel_now: v.now, date: v.date, signed })
  const footer = stage === 'form'
    ? <><Button onClick={onClose}>Cancel</Button><Button disabled={!valid} onClick={() => setStage('review')}>Skip Signature</Button><Button kind="primary" disabled={!valid} onClick={() => setStage('sign')}>Sign Document</Button></>
    : <><Button onClick={() => setStage('form')}>Back</Button><Button kind="primary" disabled={stage === 'sign' && !signed} onClick={save}>Save</Button></>
  return (
    <Modal title="Cancel Membership" onClose={onClose} width={600} footer={footer}>
      <div className="abc-modal-body abc-scroll" style={{ maxHeight: '62vh', display: 'grid', gap: 10 }}>
        {stage === 'form' ? (
          <>
            <b style={{ fontSize: 16 }}>Effective</b>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={field}><L>Cancellation Date</L><input className="abc-input" type="date" disabled={v.now} value={v.now ? dayIso(now) : v.date} onChange={e => set('date')(e.target.value)} /></div>
              <div style={field}><L req>Cancellation Reason</L><Select value={v.reason} onChange={set('reason')} options={REASONS.map(x => ({ value: x, label: x }))} /></div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={v.now} onChange={e => set('now')(e.target.checked)} /> Cancel Now</label>
            {v.now && <div style={{ color: '#D74C4C' }}>Canceling this member now will disable billing of all invoices</div>}
            <div style={field}><L>Comments</L><input className="abc-input" placeholder="Type here..." value={v.comments} onChange={e => set('comments')(e.target.value)} /></div>
            <b style={{ fontSize: 16, marginTop: 6 }}>Payables</b>
            <div>Select the last invoice for which the member is responsible or None to not bill any other amounts.</div>
            <div style={{ display: 'flex', gap: 40, fontSize: 12 }}>
              <span>INVOICES TO BILL <b style={{ marginLeft: 16 }}>{billed.length ? billed.at(-1).due : 'None'}</b></span>
              <span>INVOICES TOTAL <b style={{ marginLeft: 16 }}>{money(total)}</b></span>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: v.now ? 0.5 : 1 }}>
              <input type="checkbox" disabled={v.now} checked={v.now || v.noBill} onChange={e => { set('noBill')(e.target.checked); if (e.target.checked) set('last')(-1) }} /> Do not bill any invoices
            </label>
            <div style={{ border: '1px solid #E6E6E6', borderRadius: 4, opacity: v.now || v.noBill ? 0.55 : 1 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '50px 1fr 1fr 1fr 1fr', background: '#F5F4F5', fontSize: 11, fontWeight: 700, padding: '6px 8px' }}>
                <span>BILL</span><span>DUE DATE</span><span>PROFIT CENTER</span><span style={{ textAlign: 'right' }}>INVOICE AMOUNT</span><span style={{ textAlign: 'right' }}>AMOUNT DUE</span>
              </div>
              {invoices.map((inv, i) => (
                <label key={inv.id} style={{ display: 'grid', gridTemplateColumns: '50px 1fr 1fr 1fr 1fr', padding: '6px 8px', borderTop: '1px solid #F0F0F0' }}>
                  <input type="checkbox" disabled={v.now || v.noBill} checked={!v.now && !v.noBill && i <= v.last}
                    onChange={() => set('last')(i === v.last ? i - 1 : i)} />
                  <span>{inv.due}</span><span>{inv.profit}</span><span style={{ textAlign: 'right' }}>{money(inv.amount)}</span><span style={{ textAlign: 'right' }}>{money(inv.amount)}</span>
                </label>
              ))}
            </div>
            <b style={{ fontSize: 16, marginTop: 6 }}>Cancellation Fees</b>
            <div>Enter an amount greater than $0.00 to charge a cancellation fee.</div>
            <div style={{ ...field, width: 200 }}><L>Cancellation Fee Amount</L><MoneyInput value={v.fee} onChange={set('fee')} /></div>
          </>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '170px 1fr', rowGap: 6 }}>
              <span>Member</span><b>{fullName(member)}</b>
              <span>Cancellation Date</span><b>{ymdToMdy(v.now ? dayIso(now) : v.date)}</b>
              <span>Reason</span><b>{v.reason}</b>
              <span>Invoices To Bill</span><b>{billed.length ? `${billed.length} (${money(total)})` : 'None'}</b>
              <span>Cancellation Fee</span><b>{money(v.fee)}</b>
            </div>
            <SignStep signing={stage === 'sign'} onSigned={() => setSigned(true)} />
          </>
        )}
      </div>
    </Modal>
  )
}

// ---- Lane/7000 card reader ----
// What the desk sees while the member uses the card reader: the amount on
// the device, then Approved. "Tap card" stands in for the member's card.
export function LaneReader({ amount, onApproved, onCancel }) {
  const [stage, setStage] = useState('waiting') // waiting | processing | approved
  const tap = () => { setStage('processing'); setTimeout(() => setStage('approved'), 1400) }
  return (
    <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
      <div className="lane7000" aria-label="Lane/7000 card reader">
        <div className="lane-screen">
          {stage === 'waiting' && <><div style={{ fontSize: 13 }}>Total</div><div style={{ fontSize: 26, fontWeight: 700 }}>{money(amount)}</div><div style={{ marginTop: 10 }}>Insert, swipe or tap card</div></>}
          {stage === 'processing' && <><div style={{ fontSize: 18 }}>Processing...</div><div style={{ marginTop: 6 }}>Do not remove card</div></>}
          {stage === 'approved' && <><div style={{ fontSize: 22, fontWeight: 700, color: '#3c9a3c' }}>APPROVED</div><div style={{ marginTop: 6 }}>Thank you</div></>}
        </div>
        <div className="lane-brand">Lane/7000</div>
      </div>
      <div style={{ display: 'grid', gap: 10, maxWidth: 260 }}>
        {stage === 'waiting' && <>
          <b>Waiting for the card reader</b>
          <span style={{ color: '#75707D' }}>Ask the member to insert, swipe or tap their card on the Lane/7000.</span>
          <Button kind="primary" onClick={tap}>Member taps card</Button>
          <Button onClick={onCancel}>Cancel</Button>
        </>}
        {stage === 'processing' && <b>Processing...</b>}
        {stage === 'approved' && <><b style={{ color: '#3c9a3c' }}>Card approved</b><Button kind="primary" onClick={onApproved}>Finish</Button></>}
      </div>
    </div>
  )
}

// ---- Take a payment toward the past-due balance ----
export function PaymentModal({ member, onSave, onClose }) {
  const [amount, setAmount] = useState(Number(member.past_due || 0))
  const [method, setMethod] = useState('card')
  const [reader, setReader] = useState(false)
  const ok = amount > 0 && amount <= Number(member.past_due || 0) + 0.001
  const pay = () => (method === 'card' ? setReader(true) : onSave({ amount, tender: method }))
  return (
    <Modal title="Make Payment" onClose={onClose} width={reader ? 620 : 460}
      footer={reader ? null : <><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!ok} onClick={pay}>Pay {money(amount)}</Button></>}>
      <div className="abc-modal-body" style={{ display: 'grid', gap: 12, paddingBottom: 24 }}>
        {reader ? <LaneReader amount={amount} onCancel={() => setReader(false)} onApproved={() => onSave({ amount, tender: 'card' })} /> : (
          <>
            <div><b>{fullName(member)}</b></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 4 }}>
              <span>Total Past Due</span><b style={{ textAlign: 'right', color: member.past_due ? '#D74C4C' : undefined }}>{money(member.past_due)}</b>
              <span>Next Due</span><span style={{ textAlign: 'right' }}>{money(member.next_due)}</span>
            </div>
            <div style={field}><L>Amount</L><MoneyInput value={amount} onChange={setAmount} autoFocus /></div>
            {!ok && amount > 0 && <div style={{ color: '#D74C4C' }}>The amount can&apos;t be more than the past-due balance.</div>}
            <div style={field}><L>Payment Method</L><Select value={method} onChange={setMethod} options={[{ value: 'card', label: 'Credit Card' }, { value: 'card_on_file', label: 'Card on File' }, { value: 'cash', label: 'Cash' }]} /></div>
          </>
        )}
      </div>
    </Modal>
  )
}
