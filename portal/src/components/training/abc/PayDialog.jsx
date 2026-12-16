// Check Out: the pay page dialog (a third-party page inside ABC, Nunito Sans),
// copied from the POS recording:
//   Payment Method + Split; radio "Pay with Terminal"; a second radio row whose
//   dropdown holds Continue on Member's Device, Cash and (with a member) the
//   card on file "Visa **** nnnn". Cash opens "* Amount" + "Change Due" inside
//   that row. Items / Grand Total fold open. Check Out + Cancel.
//   Terminal and Member's Device wait for the customer (simulated), then
//   approve; then a spinner, then "Payment Successful" with the Grand Total
//   breakdown, Email Receipt and Save.
// The sale is recorded once, when the payment completes: onComplete({ tender,
// cash_tendered }) with tender 'card' (terminal or member's device),
// 'card_on_file' or 'cash' (what the mission checks read).
import { useEffect, useRef, useState } from 'react'
import { ClubLogo } from './icons'
import { Loading, MoneyInput } from './ui'
import { money } from './people'
import { cardLabel } from './history'
import { changeDue } from '../sim/store'

const h18 = { fontWeight: 800, fontSize: 18, lineHeight: '27px' }
const t16 = { fontWeight: 700, fontSize: 16, lineHeight: '24px' }
const grey = { fontWeight: 600, fontSize: 14, lineHeight: '20px', color: '#5F6368' }
const TENDER = { terminal: 'card', device: 'card', card_on_file: 'card_on_file', cash: 'cash' }
const WAIT_MS = { terminal: 2500, device: 3000 }

function Chevron({ open }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s', flex: 'none' }}>
      <path d="M7.5 5l5 5-5 5" fill="none" stroke="#202124" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const TerminalIcon = () => (
  <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true"><rect x="1.5" y="1" width="11" height="14" rx="1.5" fill="none" stroke="#5F6368" strokeWidth="1.3" /><path d="M4 4.5h6M4 7.5h6M4 10.5h3" stroke="#5F6368" strokeWidth="1.2" /></svg>
)
const DeviceIcon = () => (
  <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true"><path d="M3 13l8-10M9.5 2.5l2 1.5" fill="none" stroke="#5F6368" strokeWidth="1.4" strokeLinecap="round" /></svg>
)
const CashIcon = () => (
  <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><rect x="1" y="1.5" width="14" height="9" rx="1" fill="none" stroke="#5F6368" strokeWidth="1.2" /><circle cx="8" cy="6" r="2" fill="none" stroke="#5F6368" strokeWidth="1.2" /></svg>
)
const VisaIcon = () => (
  <svg width="20" height="12" viewBox="0 0 20 12" aria-hidden="true"><rect width="20" height="12" rx="1.5" fill="#fff" stroke="#DADCE0" /><text x="10" y="8.6" textAnchor="middle" fontSize="6.5" fontWeight="900" fontStyle="italic" fill="#1A1F71" fontFamily="Arial, sans-serif">VISA</text></svg>
)
// The green rosette with a white tick from the success screen.
function SuccessBadge() {
  const pts = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2 - Math.PI / 2
    const r = i % 2 ? 26 : 30
    return `${(32 + Math.cos(a) * r).toFixed(2)},${(32 + Math.sin(a) * r).toFixed(2)}`
  }).join(' ')
  return (
    <svg width="72" height="72" viewBox="0 0 64 64" aria-hidden="true" style={{ display: 'block', margin: '0 auto' }}>
      <polygon points={pts} fill="#6AB04C" strokeLinejoin="round" />
      <path d="M20 33l8 8 16-18" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Fold({ title, right, children }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="abc-pay-card" style={{ flexDirection: 'column', alignItems: 'stretch', marginTop: 16 }}>
      <button type="button" onClick={() => setOpen(o => !o)}
        style={{ height: 64, display: 'flex', alignItems: 'center', padding: '0 24px 0 28px', background: 'none', border: 0, cursor: 'pointer', fontFamily: 'inherit', color: '#202124' }}>
        <Chevron open={open} />
        <span style={{ ...h18, marginLeft: 12 }}>{title}</span>
        <span style={{ marginLeft: 'auto' }}>{right}</span>
      </button>
      {open && <div style={{ padding: '0 24px 16px 60px' }}>{children}</div>}
    </div>
  )
}

function Row({ left, right, style }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', ...style }}><span>{left}</span><span>{right}</span></div>
}

function Breakdown({ totals }) {
  return (
    <>
      <Row style={grey} left="Sub-Total" right={money(totals.total)} />
      <Row style={grey} left="Invoice Discount" right={money(0)} />
      <Row style={grey} left="Tax" right={money(totals.tax)} />
    </>
  )
}

export default function PayDialog(props) {
  const { club, onCancel, onComplete, onDone } = props
  // The cart clears once the sale is recorded; keep showing what was paid.
  const [{ member, items, totals }] = useState(() => ({ member: props.member, items: props.items, totals: props.totals }))
  const card = cardLabel(member)
  const others = [
    ...(member ? [['device', 'Continue on Member’s Device', DeviceIcon]] : []),
    ['cash', 'Cash', CashIcon],
    ...(card ? [['card_on_file', card, VisaIcon]] : []),
  ]
  const [step, setStep] = useState('blank')
  const [pick, setPick] = useState('terminal') // 'terminal' | 'other'
  const [other, setOther] = useState(card ? 'card_on_file' : member ? 'device' : 'cash')
  const [menu, setMenu] = useState(false)
  const [cash, setCash] = useState(0)
  const [emailed, setEmailed] = useState(false)
  const [result, setResult] = useState(null)
  const sent = useRef(false)
  const method = pick === 'terminal' ? 'terminal' : other
  const grand = totals.grand
  const change = changeDue(grand, cash)
  const canPay = method !== 'cash' || change !== null

  useEffect(() => {
    if (step === 'blank') { const t = setTimeout(() => setStep('method'), 1000); return () => clearTimeout(t) }
    if (step === 'terminal' || step === 'device') { const t = setTimeout(() => setStep('processing'), WAIT_MS[step]); return () => clearTimeout(t) }
    if (step === 'processing') {
      const t = setTimeout(() => {
        if (sent.current) return
        sent.current = true
        const tender = TENDER[method]
        const sale = tender === 'cash' ? { tender, cash_tendered: cash } : { tender, cash_tendered: null }
        setResult({ ...sale, method, change: tender === 'cash' ? changeDue(grand, cash) : 0 })
        onComplete(sale)
        setStep('done')
      }, 1200)
      return () => clearTimeout(t)
    }
    return undefined
  }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  const checkOut = () => { if (canPay) setStep(method === 'terminal' || method === 'device' ? method : 'processing') }
  const count = items.reduce((n, it) => n + it.qty, 0)
  const [, otherLabel, OtherIcon] = others.find(([k]) => k === other) || others[0]

  let body = null
  let actions = null
  if (step === 'method') {
    body = (
      <>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 32 }}>
          <span style={h18}>Payment Method</span>
          <span style={{ display: 'flex', alignItems: 'center', fontWeight: 600, fontSize: 16 }}>
            Split
            <span aria-hidden="true" style={{ width: 44, height: 22, borderRadius: 11, background: '#DADCE0', marginLeft: 8, position: 'relative' }}>
              <span style={{ position: 'absolute', left: 2, top: 2, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.3)' }} />
            </span>
          </span>
        </div>
        <button type="button" className="abc-pay-card" onClick={() => setPick('terminal')} aria-pressed={pick === 'terminal'}
          style={{ marginTop: 16, width: '100%', background: '#fff', padding: '0 14px', cursor: 'pointer', fontFamily: 'inherit', color: '#202124' }}>
          <span className={`abc-radio ${pick === 'terminal' ? 'on' : ''}`} />
          <span style={{ margin: '0 10px 0 14px', display: 'flex' }}><TerminalIcon /></span>
          <span style={t16}>Pay with Terminal</span>
        </button>
        <div className="abc-pay-card" style={{ marginTop: 16, position: 'relative', flexDirection: 'column', alignItems: 'stretch' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <button type="button" onClick={() => setPick('other')} aria-pressed={pick === 'other'}
              style={{ flex: 1, display: 'flex', alignItems: 'center', height: 42, background: 'none', border: 0, padding: '0 14px', cursor: 'pointer', fontFamily: 'inherit', color: '#202124' }}>
              <span className={`abc-radio ${pick === 'other' ? 'on' : ''}`} />
              <span style={{ margin: '0 10px 0 14px', display: 'flex' }}><OtherIcon /></span>
              <span style={t16}>{otherLabel}</span>
            </button>
            <button type="button" aria-label="More payment methods" onClick={() => setMenu(m => !m)}
              style={{ width: 43, height: 42, borderLeft: '1px solid #DADCE0', background: 'none', borderTop: 0, borderRight: 0, borderBottom: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ borderTop: '5px solid #5F6368', borderLeft: '4px solid transparent', borderRight: '4px solid transparent' }} />
            </button>
          </div>
          {pick === 'other' && other === 'cash' && (
            <div style={{ borderTop: '1px solid #DADCE0', padding: '10px 14px 14px' }}>
              <label style={{ display: 'block' }}>
                <span style={{ ...grey, fontSize: 14, color: '#3C4043' }}><span style={{ color: '#3C4043' }}>* </span>Amount</span>
                <MoneyInput value={cash} onChange={setCash} onEnter={checkOut} autoFocus className="abc-pay-input sm" />
              </label>
              <div style={{ ...grey, display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.2" fill="none" stroke="#80868B" /><path d="M6 5.2v3.3M6 3.4v.2" stroke="#80868B" strokeWidth="1.2" strokeLinecap="round" /></svg>
                Change Due: {money(change === null ? 0 : change)}
              </div>
            </div>
          )}
          {menu && (
            <div role="listbox" style={{ position: 'absolute', left: -1, right: -1, top: 43, background: '#fff', border: '1px solid #DADCE0', zIndex: 2, boxShadow: '0 4px 12px rgba(0,0,0,.12)' }}>
              {others.map(([k, label, Icon]) => (
                <div key={k} role="option" aria-selected={k === other} onClick={() => { setOther(k); setPick('other'); setMenu(false) }}
                  style={{ ...t16, padding: '10px 16px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, background: k === other ? '#F1F3F4' : '#fff' }}>
                  <Icon />{label}
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{ height: 1, background: '#DADCE0', margin: '16px 23px 0' }} />
        <Fold title="Items" right={<span style={{ fontWeight: 600, fontSize: 16 }}>{count} {count === 1 ? 'Item' : 'Items'}</span>}>
          {items.map(it => (
            <div key={it.key} style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', gap: 8, fontSize: 14, lineHeight: '20px' }}>
                <span style={grey}>{it.qty}x</span>
                <span style={{ fontWeight: 700, flex: 1 }}>{it.name}</span>
                <span style={{ fontWeight: 700, color: '#3C4043' }}>{money(it.extended)}</span>
              </div>
              {it.discount > 0 && <Row style={grey} left={`Discount ${it.discountText}`} right={`-${money(it.discount)}`} />}
            </div>
          ))}
        </Fold>
        <Fold title="Grand Total" right={<span style={h18}>{money(grand)}</span>}>
          <Breakdown totals={totals} />
        </Fold>
      </>
    )
    actions = (
      <>
        <button type="button" className="abc-pay-btn dark" disabled={!canPay} onClick={checkOut}>Check Out</button>
        <button type="button" className="abc-pay-btn light" style={{ marginTop: 12 }} onClick={onCancel}>Cancel</button>
      </>
    )
  } else if (step === 'terminal' || step === 'device') {
    body = (
      <div style={{ textAlign: 'center', marginTop: 96 }}>
        <Loading style={{ position: 'relative', margin: '0 auto' }} />
        <div style={{ ...h18, marginTop: 40 }}>{step === 'terminal' ? 'Terminal activated' : 'Sent to the member’s device'}</div>
        <div style={{ ...grey, fontSize: 16, lineHeight: '24px', marginTop: 8 }}>
          {step === 'terminal'
            ? `Have the customer tap, insert or swipe their card (or Apple Pay) for ${money(grand)}.`
            : `Waiting for the member to finish paying ${money(grand)} on their device.`}
        </div>
      </div>
    )
    actions = <button type="button" className="abc-pay-btn light" onClick={() => setStep('method')}>Cancel</button>
  } else if (step === 'done') {
    body = (
      <>
        <div style={{ textAlign: 'center', marginTop: 96 }}>
          <SuccessBadge />
          <div style={{ ...h18, fontSize: 24, lineHeight: '32px', marginTop: 28 }}>Payment Successful</div>
        </div>
        <div style={{ flex: 1 }} />
      </>
    )
    actions = (
      <>
        <div className="abc-pay-card" style={{ display: 'block', padding: '0 24px 16px' }}>
          <Row style={{ ...h18, height: 64, alignItems: 'center', borderBottom: '1px solid #DADCE0', marginBottom: 10 }} left="Grand Total" right={money(grand)} />
          <Breakdown totals={totals} />
          {result && result.tender === 'cash' && (
            <>
              <Row style={grey} left="Cash Tendered" right={money(result.cash_tendered)} />
              <Row style={{ ...grey, color: '#202124', fontWeight: 800 }} left="Change Due" right={money(result.change)} />
            </>
          )}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '16px 0 12px 6px', fontWeight: 600, fontSize: 15, cursor: 'pointer' }}>
          <input type="checkbox" checked={emailed} onChange={e => setEmailed(e.target.checked)} style={{ width: 16, height: 16, accentColor: '#202124' }} />
          Email Receipt
        </label>
        <button type="button" className="abc-pay-btn dark" onClick={() => (onDone ? onDone({ emailed, ...result }) : onCancel())}>Save</button>
      </>
    )
  }

  const showFrame = step !== 'blank' && step !== 'processing'
  return (
    <>
      <div className="abc-backdrop" />
      <div className="abc-pay" role="dialog" aria-label="Payment">
        {showFrame && (
          <div className="abc-pay-in">
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <span style={{ marginLeft: 36 }}><ClubLogo size={40} /></span>
              <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                <div style={{ fontWeight: 700, fontSize: 16, lineHeight: '20px' }}>{member ? `${member.first_name} ${member.last_name}` : 'Guest'}</div>
                <div style={{ fontWeight: 700, fontSize: 14, lineHeight: '20px', color: '#5F6368', opacity: 0.9 }}>{String(club?.name || '').toUpperCase()}</div>
              </div>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>{body}</div>
            <div style={{ flex: 'none', paddingTop: 16 }}>{actions}</div>
          </div>
        )}
        {step === 'processing' && <Loading style={{ position: 'absolute', left: '50%', top: '45%', transform: 'translate(-50%, -50%)' }} />}
      </div>
    </>
  )
}
