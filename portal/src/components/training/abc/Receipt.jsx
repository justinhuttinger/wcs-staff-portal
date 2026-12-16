// Receipt: the duplicate receipt ABC opens from a receipt # (Club History and
// the POS Last Sale): a monospaced till slip with the club, date + receipt #,
// the employee, Member Info, the items and how it was paid. Email + Close.
// The club's address and phone are invented (555 number).
import { Modal, Button } from './ui'
import { fullName, money } from './people'

const LINE = 44
const pad = (l, r, w = LINE) => `${l}${' '.repeat(Math.max(1, w - l.length - r.length))}${r}`
const rule = (t = '') => { const n = Math.max(0, LINE - t.length); return `${'_'.repeat(Math.floor(n / 2))}${t}${'_'.repeat(Math.ceil(n / 2))}` }
const center = (t) => `${' '.repeat(Math.max(0, Math.floor((LINE - t.length) / 2)))}${t}`
const stamp = (iso) => new Date(iso).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).replace(',', '')

export function receiptText(r, member, club) {
  const out = [rule('SALE'), '', rule('DUPLICATE'), '', center('Thank you'), '',
    center(club?.name || 'Practice Club'), center('123 Main St'), center('Anytown, Oregon 97000'), center('(503) 555-0100'), '',
    pad(stamp(r.at), `#${r.receipt}`), '', pad('Employee:', r.employee || ''), '']
  if (member) {
    out.push(rule('Member Info'), '',
      pad('  Name', `${fullName(member).toUpperCase()}  `), pad('  Agreement#', `${member.agreement_number || ''}  `),
      pad('  Barcode#', `${member.barcode}  `), pad('  Prepay Balance', `${money(0)}  `), pad('  Club Account Balance', `${money(0)}  `), '')
  }
  out.push('_'.repeat(LINE))
  for (const it of r.items) {
    out.push(pad(it.name.slice(0, 22), `${it.qty} @ ${money(it.unit)}   ${money(it.qty * it.unit)}`))
    out.push(`Upc # ${it.upc}`)
    if (it.discount) out.push(pad('  Discount', `-${money(it.discount)}`))
  }
  out.push('', pad('Sub-Total', money(r.total)), pad('Tax', money(0)), pad('Total', money(r.total)), '',
    pad(r.tenderLabel || '', money(r.collected)))
  if (r.change) out.push(pad('Change', money(r.change)))
  return out.join('\n')
}

export default function ReceiptModal({ receipt, member, club, onEmail, onClose, position }) {
  return (
    <Modal title="Receipt" onClose={onClose} width={700}
      footer={(
        <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
          {position && <span style={{ margin: '0 auto', color: '#75707D' }}>{position}</span>}
          <span style={{ marginLeft: position ? 0 : 'auto', display: 'flex', gap: 8 }}>
            <Button onClick={onEmail}>Email</Button>
            <Button onClick={onClose}>Close</Button>
          </span>
        </div>
      )}>
      <div className="abc-scroll" style={{ maxHeight: '58vh', margin: '0 24px', border: '1px solid #242128' }}>
        <pre className="abc-receipt">{receiptText(receipt, member, club)}</pre>
      </div>
    </Modal>
  )
}
