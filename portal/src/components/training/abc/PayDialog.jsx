// Check Out: the pay page dialog (a third-party page inside ABC, Nunito Sans).
// The Payment Method screen is copied from the recording; the screens after
// Continue were never recorded, so they follow the same look:
//   Cash -> amount tendered + change due; Credit Card -> card reader;
//   Card on File -> the member's saved card; Member's Device -> wait for them.
// The sale is recorded once, when the payment completes.
import { useEffect, useRef, useState } from 'react'
import { ClubLogo } from './icons'
import { MoneyInput } from './ui'
import { money } from './people'
import { changeDue } from '../sim/store'

const CHOICES = [['cash', 'Cash'], ['card', 'Credit Card'], ['card_on_file', 'Card on File']]
const h18 = { fontWeight: 800, fontSize: 18, lineHeight: '27px' }
const t16 = { fontWeight: 700, fontSize: 16, lineHeight: '24px' }
const grey = { fontWeight: 600, fontSize: 14, lineHeight: '20px', color: '#5F6368' }

function Chevron({ open }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s', flex: 'none' }}>
      <path d="M7.5 5l5 5-5 5" fill="none" stroke="#202124" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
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

export default function PayDialog(props) {
  const { club, onCancel, onComplete } = props
  // The cart clears once the sale is recorded; keep showing what was paid.
  const [{ member, items, totals }] = useState(() => ({ member: props.member, items: props.items, totals: props.totals }))
  const [step, setStep] = useState('blank')
  const [method, setMethod] = useState(member ? 'device' : 'other')
  const [other, setOther] = useState('cash')
  const [menu, setMenu] = useState(false)
  const [cash, setCash] = useState(0)
  const [ready, setReady] = useState(false)
  const [result, setResult] = useState(null)
  const sent = useRef(false)
  const choices = CHOICES.filter(([k]) => k !== 'card_on_file' || member)
  const tender = method === 'device' ? 'device' : other
  const grand = totals.grand

  useEffect(() => {
    if (step === 'blank') { const t = setTimeout(() => setStep('method'), 1000); return () => clearTimeout(t) }
    if (step === 'card' || step === 'device') { setReady(false); const t = setTimeout(() => setReady(true), step === 'card' ? 1500 : 2500); return () => clearTimeout(t) }
    if (step === 'processing') {
      const t = setTimeout(() => {
        if (sent.current) return
        sent.current = true
        const sale = tender === 'cash' ? { tender: 'cash', cash_tendered: cash } : { tender: tender === 'device' ? 'card' : tender, cash_tendered: null }
        setResult({ ...sale, change: tender === 'cash' ? changeDue(grand, cash) : null })
        onComplete(sale)
        setStep('done')
      }, 1000)
      return () => clearTimeout(t)
    }
    return undefined
  }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  const next = () => setStep(tender)
  const otherLabel = CHOICES.find(([k]) => k === other)?.[1]
  const count = items.reduce((n, it) => n + it.qty, 0)

  let body = null
  let actions = null
  if (step === 'method') {
    body = (
      <>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 32 }}>
          <span style={h18}>Payment Method</span>
          <span style={{ display: 'flex', alignItems: 'center', fontWeight: 600, fontSize: 16 }}>
            Split
            <span aria-hidden="true" style={{ width: 44, height: 22, borderRadius: 11, background: '#E8EAED', marginLeft: 8, position: 'relative' }}>
              <span style={{ position: 'absolute', left: 2, top: 2, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.3)' }} />
            </span>
          </span>
        </div>
        {member && (
          <button type="button" className="abc-pay-card" onClick={() => setMethod('device')}
            style={{ marginTop: 16, width: '100%', background: '#fff', padding: '0 14px', cursor: 'pointer', fontFamily: 'inherit', color: '#202124' }}>
            <span className={`abc-radio ${method === 'device' ? 'on' : ''}`} />
            <svg width="14" height="18" viewBox="0 0 14 18" style={{ margin: '0 12px 0 18px' }} aria-hidden="true"><rect x="2" y="1" width="10" height="16" rx="2" fill="none" stroke="#5F6368" strokeWidth="1.5" /><circle cx="7" cy="14" r="1" fill="#5F6368" /></svg>
            <span style={t16}>Continue on Member&rsquo;s Device</span>
          </button>
        )}
        <div className="abc-pay-card" style={{ marginTop: 16, position: 'relative' }}>
          <button type="button" onClick={() => setMethod('other')}
            style={{ flex: 1, display: 'flex', alignItems: 'center', height: 42, background: 'none', border: 0, padding: '0 14px', cursor: 'pointer', fontFamily: 'inherit', color: '#202124' }}>
            <span className={`abc-radio ${method === 'other' ? 'on' : ''}`} />
            <span style={{ ...t16, marginLeft: 14 }}>{otherLabel}</span>
          </button>
          <button type="button" aria-label="More payment methods" onClick={() => setMenu(m => !m)}
            style={{ width: 43, height: 42, borderLeft: '1px solid #DADCE0', background: 'none', borderTop: 0, borderRight: 0, borderBottom: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ borderTop: '5px solid #5F6368', borderLeft: '4px solid transparent', borderRight: '4px solid transparent' }} />
          </button>
          {menu && (
            <div role="listbox" style={{ position: 'absolute', left: -1, right: -1, top: 44, background: '#fff', border: '1px solid #DADCE0', zIndex: 2, boxShadow: '0 4px 12px rgba(0,0,0,.12)' }}>
              {choices.map(([k, label]) => (
                <div key={k} role="option" aria-selected={k === other} onClick={() => { setOther(k); setMethod('other'); setMenu(false) }}
                  style={{ ...t16, padding: '10px 16px', cursor: 'pointer', background: k === other ? '#F1F3F4' : '#fff' }}>{label}</div>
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
          <Row style={grey} left="Sub-Total" right={money(totals.total)} />
          <Row style={grey} left="Invoice Discount" right={money(0)} />
          <Row style={grey} left="Tax" right={money(totals.tax)} />
        </Fold>
      </>
    )
    actions = (
      <>
        <button type="button" className="abc-pay-btn dark" onClick={next}>Continue</button>
        <button type="button" className="abc-pay-btn light" style={{ marginTop: 12 }} onClick={onCancel}>Cancel</button>
      </>
    )
  } else if (step === 'cash') {
    const change = changeDue(grand, cash)
    body = (
      <>
        <div style={{ ...h18, marginTop: 32 }}>Cash</div>
        <label style={{ display: 'block', marginTop: 16 }}>
          <span style={{ ...grey, display: 'block', marginBottom: 6 }}>Amount Tendered</span>
          <MoneyInput value={0} onChange={setCash} onEnter={() => change !== null && setStep('processing')} autoFocus className="abc-pay-input" />
        </label>
        <div className="abc-pay-card" style={{ marginTop: 24, padding: '16px 24px', display: 'block' }}>
          <Row style={{ ...t16, marginBottom: 8 }} left="Grand Total" right={money(grand)} />
          <Row style={h18} left="Change Due" right={change === null ? money(0) : money(change)} />
        </div>
      </>
    )
    actions = (
      <>
        <button type="button" className="abc-pay-btn dark" disabled={change === null} onClick={() => setStep('processing')}>Continue</button>
        <button type="button" className="abc-pay-btn light" style={{ marginTop: 12 }} onClick={() => setStep('method')}>Cancel</button>
      </>
    )
  } else if (step === 'card' || step === 'card_on_file' || step === 'device') {
    const title = { card: 'Credit Card', card_on_file: 'Card on File', device: 'Continue on Member’s Device' }[step]
    const ok = step === 'card_on_file' || ready
    body = (
      <>
        <div style={{ ...h18, marginTop: 32 }}>{title}</div>
        <div style={{ ...grey, fontSize: 16, lineHeight: '24px', marginTop: 8 }}>Amount {money(grand)}</div>
        {step === 'card_on_file' ? (
          <div className="abc-pay-card" style={{ marginTop: 16, padding: '0 14px' }}>
            <span className="abc-radio on" />
            <span style={{ ...t16, marginLeft: 14 }}>Visa ending in 4242</span>
            <span style={{ ...grey, marginLeft: 'auto' }}>Exp 08/29</span>
          </div>
        ) : (
          <div className="abc-pay-card" style={{ marginTop: 16, padding: '16px 14px', ...t16 }}>
            {step === 'card'
              ? (ready ? 'Card approved: Visa ending in 1881' : 'Insert, tap or swipe the card on the card reader.')
              : (ready ? 'Payment received from the member’s device.' : 'Waiting for the member to finish paying on their device.')}
          </div>
        )}
      </>
    )
    actions = (
      <>
        <button type="button" className="abc-pay-btn dark" disabled={!ok} onClick={() => setStep('processing')}>Continue</button>
        <button type="button" className="abc-pay-btn light" style={{ marginTop: 12 }} onClick={() => setStep('method')}>Cancel</button>
      </>
    )
  } else if (step === 'done') {
    body = (
      <div style={{ textAlign: 'center', marginTop: 96 }}>
        <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" style={{ display: 'block', margin: '0 auto' }}><circle cx="32" cy="32" r="30" fill="none" stroke="#202124" strokeWidth="3" /><path d="M19 33l9 9 17-19" fill="none" stroke="#202124" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <div style={{ ...h18, fontSize: 22, marginTop: 16 }}>Payment Complete</div>
        <div style={{ ...grey, fontSize: 16, lineHeight: '24px', marginTop: 8 }}>Paid {money(grand)}</div>
        {result && result.change != null && <div style={{ ...h18, marginTop: 24 }}>Change Due {money(result.change)}</div>}
      </div>
    )
    actions = <button type="button" className="abc-pay-btn dark" onClick={onCancel}>Done</button>
  }

  return (
    <>
      <div className="abc-backdrop" />
      <div className="abc-pay" role="dialog" aria-label="Payment">
        {step !== 'blank' && step !== 'processing' && (
          <div className="abc-pay-in">
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <span style={{ marginLeft: 36 }}><ClubLogo size={40} /></span>
              <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                <div style={{ fontWeight: 700, fontSize: 16, lineHeight: '20px' }}>{member ? `${member.first_name} ${member.last_name}` : 'Guest'}</div>
                <div style={{ fontWeight: 700, fontSize: 14, lineHeight: '20px', color: '#5F6368', opacity: 0.9 }}>{String(club?.name || '').toUpperCase()}</div>
              </div>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>{body}</div>
            <div style={{ flex: 'none', paddingTop: 16 }}>{actions}</div>
          </div>
        )}
      </div>
    </>
  )
}
