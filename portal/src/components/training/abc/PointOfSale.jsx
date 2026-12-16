// Point Of Sale, copied from ABC's register: Member / Sale / Categories / Cart
// widgets, the cart grid (QTY, unit + extended price links, item discount,
// waive tax, expiration, commission, pre-tax total, remove), footer totals and
// Return / Drop/Add / Quick Cash / Check Out. Search UPC or Item + Enter opens
// Find Club Item; picking an item adds it. The first item opens Sale Item
// (commissions) with ABC's red toast; later items reuse that commission.
// After that first commission, a sale with no member opens Find Member.
// Check Out opens the pay page (PayDialog); once paid, the cart area shows
// "Last Sale" (member, receipt #, payment method, amounts, Void This Sale)
// beside the items sold, until the next item goes in the cart.
import { useEffect, useMemo, useRef, useState } from 'react'
import { lineAmounts, saleTotals } from '../sim/store'
import { fullName, money } from './people'
import { lastCommissions, needsCommission, saleLines } from './cart'
import { DEPARTMENTS, DISCOUNTS, categoryOptions, discountLabel, discountValue, employeesIn, fakeOnHand, fakeUpc } from './pos'
import { Glyph, InfoBlue, SearchIcon } from './icons'
import { Button, Loading, Modal, MoneyInput, Select } from './ui'
import PayDialog from './PayDialog'
import ReceiptModal from './Receipt'
import { saleToReceipt } from './history'

const EMPLOYEE_TOAST = 'First 100 employees returned, please select a department.'
const NOT_IN_PRACTICE = 'Not part of practice yet.'
const QTY_OPTIONS = Array.from({ length: 200 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))
const CART_COLS = [
  ['ITEM', 160], ['QTY', 90], [['UNIT PRICE', 'EXTENDED PRICE'], 125, 'right'], [['ITEM', 'DISCOUNT'], 95],
  ['WAIVE TAX', 95], ['EXPIRATION', 120], ['COMMISSION', 150], ['PRE-TAX TOTAL', 115, 'right'],
]
// ag-grid's centre container is 1045 wide (50px past the columns), so the
// 7px scrollbar thumb is the same length as ABC's.
const CART_WIDTH = 1045
const ARROW = (off) => <div className={`abc-arrow ${off ? 'off' : ''}`}><Glyph name="chevronDown" /></div>

function Widget({ title, children, right, arrow = true, arrowOff, style, bodyStyle, body }) {
  return (
    <div className="abc-widget" style={style}>
      <div className="abc-widget-head">
        <span className="abc-widget-title">{title}</span>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center' }}>{children}</div>
        {right}
        {arrow && ARROW(arrowOff)}
      </div>
      {body && <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', ...bodyStyle }}>{body}</div>}
    </div>
  )
}

// ---------- Sale Item: Commissions ----------
function CommissionModal({ itemName, initial, onCancel, onUpdate }) {
  const [dept, setDept] = useState('All')
  const [emp, setEmp] = useState('')
  const [rows, setRows] = useState(() => (initial || []).map(r => ({ ...r })))
  const [busy, setBusy] = useState(false)
  const staff = employeesIn(dept)
  const add = (name) => {
    setEmp('')
    if (!name || rows.some(r => r.employee === name)) return
    setBusy(true)
    setTimeout(() => { setBusy(false); setRows(rs => [...rs, { employee: name, pct: rs.length ? 0 : 100 }]) }, 400)
  }
  const split = () => setRows(rs => rs.map((r, i) => ({ ...r, pct: Math.round((100 / rs.length) * 100) / 100 + (i === 0 ? Math.round((100 - Math.round((100 / rs.length) * 100) / 100 * rs.length) * 100) / 100 : 0) })))
  return (
    <Modal title="Sale Item" onClose={onCancel}
      footer={<><Button onClick={onCancel} style={{ width: 93 }}>Cancel</Button><Button kind="primary" onClick={() => onUpdate(rows.filter(r => r.employee))} style={{ width: 95 }}>Update</Button></>}>
      <div style={{ position: 'relative', padding: '8px 28px 0' }}>
        <div>
          <h5 className="abc-block-title">Commissions</h5>
          <div style={{ fontSize: 16, lineHeight: '21px', marginTop: 16 }}>{itemName}</div>
          <div style={{ display: 'flex', gap: 24, marginTop: 16 }}>
            <label style={{ width: 168 }}><span className="abc-label">Department</span>
              <Select width={168} value={dept} options={DEPARTMENTS.map(d => ({ value: d, label: d }))} onChange={(d) => { setDept(d); setEmp('') }} ariaLabel="Department" />
            </label>
            <label style={{ width: 168 }}><span className="abc-label">Employee</span>
              <Select width={168} value={emp} options={[{ value: '', label: 'Select One' }, ...staff.map(e => ({ value: e.name, label: e.name }))]} onChange={add} ariaLabel="Employee" />
            </label>
          </div>
          <div style={{ marginTop: 16, height: 250, border: '1px solid #F0F0F0', display: 'flex', flexDirection: 'column' }}>
            <div className="abc-grid-head" style={{ height: 30, flex: 'none' }}>
              <div className="abc-gh" style={{ width: 186 }}>EMPLOYEE NAME</div>
              <div className="abc-gh" style={{ width: 127 }}>PERCENTAGE %</div>
              <div className="abc-gh" style={{ width: 46 }} />
            </div>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
              {rows.length === 0 ? <div className="abc-norows">No Rows To Show</div> : rows.map((r, i) => (
                <div key={r.employee} className="abc-grow" style={{ alignItems: 'center', minHeight: 56 }}>
                  <div className="abc-gc" style={{ width: 186, fontSize: 16, padding: '8px 12px' }}>{r.employee}</div>
                  <div className="abc-gc" style={{ width: 127 }}>
                    <input className="abc-input" style={{ width: 42, padding: '8px 4px' }} value={String(r.pct)} aria-label={`${r.employee} percentage`}
                      onChange={e => { const v = e.target.value.replace(/[^\d.]/g, ''); setRows(rs => rs.map((x, j) => (j === i ? { ...x, pct: v === '' ? 0 : Number(v) } : x))) }} />
                  </div>
                  <div className="abc-gc" style={{ width: 46, justifyContent: 'center' }}>
                    <Glyph name="closeRound" size={20} color="#242128" style={{ cursor: 'pointer' }} onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          {rows.length > 0
            ? <button type="button" className="abc-field-link" style={{ margin: '14px 0 8px', display: 'block' }} onClick={split}>Split Commissions Equally</button>
            : <div style={{ height: 24 }} />}
        </div>
        {busy && <div style={{ position: 'absolute', left: '50%', top: 150, transform: 'translateX(-50%)' }}><Loading /></div>}
      </div>
    </Modal>
  )
}

// ---------- Select Item Discount ----------
function DiscountModal({ current, onCancel, onOk }) {
  const opts = [{ value: -1, label: 'None' }, ...DISCOUNTS.map((d, i) => ({ value: i, label: discountLabel(d) }))]
  const [v, setV] = useState(() => (current ? DISCOUNTS.findIndex(d => d.name === current.name) : -1))
  return (
    <Modal title="Select Item Discount" onClose={onCancel}
      footer={<><Button onClick={onCancel} style={{ width: 93 }}>Cancel</Button><Button kind="primary" onClick={() => onOk(v >= 0 ? { ...DISCOUNTS[v] } : null)} style={{ width: 92 }}>OK</Button></>}>
      <div className="abc-modal-body">
        <div className="abc-col">
          <span className="abc-label">Discount</span>
          <Select width={360} value={v} options={opts} onChange={setV} autoFocus ariaLabel="Discount" />
        </div>
      </div>
    </Modal>
  )
}

// ---------- Sale Item: Prompt for Unit / Extended Price ----------
function PriceModal({ kind, itemName, value, onCancel, onUpdate }) {
  const [reason, setReason] = useState('None')
  const [v, setV] = useState(value)
  const update = () => onUpdate(v)
  return (
    <Modal title="Sale Item" onClose={onCancel}
      footer={<><Button onClick={onCancel} style={{ width: 93 }}>Cancel</Button><Button kind="primary" onClick={update} style={{ width: 95 }}>Update</Button></>}>
      <div className="abc-modal-body">
        <div className="abc-col">
          <h5 className="abc-block-title">{kind === 'unit' ? 'Prompt for Unit Price' : 'Prompt for Extended Price'}</h5>
          <div style={{ marginTop: 16 }}>
            <span className="abc-label">Reason Code</span>
            <Select width={360} value={reason} options={['None', 'Discount', 'Inventory Incorrect'].map(r => ({ value: r, label: r }))} onChange={setReason} ariaLabel="Reason Code" />
          </div>
          <div style={{ display: 'flex', gap: 24, marginTop: 16, alignItems: 'flex-start' }}>
            <div style={{ width: 168, fontSize: 16, lineHeight: '21px' }}>{itemName}</div>
            <div style={{ width: 168 }}>
              <MoneyInput id="saleItemExtendedPrice" value={value} onChange={setV} onEnter={update} autoFocus />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ---------- Find Club Item (results page) ----------
const FCI_COLS = [['ITEM NAME', 414], ['ITEM UPC', 295], ['PROFIT CENTER', 295], ['CATEGORY', 295], ['SALE PRICE', 118], ['QUANTITY', 118]]

export function findItems(products, query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return []
  return products.filter(p => p.name.toLowerCase().includes(q) || fakeUpc(p.id) === q)
    .sort((a, b) => a.name.localeCompare(b.name))
}

function FindClubItem({ products, query, onQuery, onPick, onBack }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(query)
  const rows = findItems(products, query)
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '8px 24px', flex: 'none', display: 'flex', alignItems: 'center' }} className="abc-crumb">
        <a className="abc-link" style={{ fontWeight: 400, letterSpacing: 0.4 }} onClick={onBack}>Point Of Sale</a>
        <span style={{ margin: '0 8px', fontWeight: 400 }}>&rsaquo;</span>
        <span>Find Club Item</span>
      </div>
      <div style={{ padding: '0 24px', flex: 'none' }}>
        <div className="abc-widget">
          <div className="abc-widget-head" style={{ cursor: 'pointer' }} onClick={() => setOpen(o => !o)}>
            <span className="abc-widget-title">Search Options</span>
            <div style={{ flex: 1 }} />
            {ARROW(false)}
          </div>
          {open && (
            <div style={{ padding: '0 16px 16px', display: 'flex', gap: 16, alignItems: 'flex-end' }}>
              <label style={{ width: 350 }}><span className="abc-label">Item Name or UPC</span>
                <input className="abc-input" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') onQuery(text) }} />
              </label>
              <Button kind="primary" onClick={() => onQuery(text)}>Search</Button>
            </div>
          )}
        </div>
      </div>
      <div style={{ margin: '24px 24px 0', flex: 1, minHeight: 0, background: '#fff', display: 'flex', flexDirection: 'column' }}>
        <div className="abc-grid-head" style={{ height: 30, flex: 'none' }}>
          {FCI_COLS.map(([l, w], i) => <div key={l} className="abc-gh" style={{ width: w, flex: i === 0 ? '1 0 auto' : 'none' }}>{i === 0 ? `${l} (${rows.length})` : l}</div>)}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {rows.length === 0 ? <div className="abc-norows">No Rows To Show</div> : rows.map(p => (
            <div key={p.id} style={{ display: 'flex', height: 42, alignItems: 'center', background: '#fff' }}>
              <div style={{ width: 414, flex: '1 0 auto', padding: '0 12px' }}><a className="abc-link" style={{ cursor: 'pointer' }} onClick={() => onPick(p)}>{p.name}</a></div>
              <div style={{ width: 295, padding: '0 12px' }}>{fakeUpc(p.id)}</div>
              <div style={{ width: 295, padding: '0 12px' }}>Club {p.category}</div>
              <div style={{ width: 295, padding: '0 12px' }}>{p.category}</div>
              <div style={{ width: 118, padding: '0 12px' }}>{Number(p.price).toFixed(2)}</div>
              <div style={{ width: 118, padding: '0 12px' }}>{fakeOnHand(p.id)}</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ margin: '7px 24px 0', height: 40, background: '#fff', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 24, paddingRight: 19, color: '#CECED9' }}>
        <span>&lsaquo; Previous</span><span>Next &rsaquo;</span>
      </div>
      <div style={{ marginTop: 17, height: 64, background: '#fff', flex: 'none', padding: '12px 24px', display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onBack}>Cancel</Button>
      </div>
    </div>
  )
}

// ---------- the register ----------
// initialItemId: an item tile clicked on Club Home, added once on arrival.
export default function PointOfSale({ state, cart, cartDispatch, busy, toast, openFindMember, completeSale, initialItemId, onOpenMember }) {
  const products = state.products || []
  const byId = useMemo(() => Object.fromEntries(products.map(p => [p.id, p])), [products])
  const member = cart.member_id ? (state.members || []).find(m => m.id === cart.member_id) : null
  const [view, setView] = useState({ page: 'pos', query: '' })
  const [category, setCategory] = useState('Drinks')
  const [tab, setTab] = useState('All')
  const [upc, setUpc] = useState('')
  const [memberQuery, setMemberQuery] = useState('')
  const [modal, setModal] = useState(null) // { kind: 'commission'|'discount'|'price', key, first?, priceKind? }
  const [options, setOptions] = useState(false)
  const [paying, setPaying] = useState(false)
  const [lastSale, setLastSale] = useState(null) // receipt of the sale just paid
  const [showReceipt, setShowReceipt] = useState(false)
  const upcRef = useRef(null)
  const cats = useMemo(() => categoryOptions(products), [products])
  const totals = saleTotals(products, cart.lines)
  const empty = cart.lines.length === 0
  const lineOf = (key) => cart.lines.find(l => l.key === key)

  useEffect(() => { if (view.page === 'pos' && !modal && !paying) upcRef.current?.focus() }, [view.page]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!options) return undefined
    const away = () => setOptions(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [options])

  const pickMember = () => openFindMember('select', {}, (m) => { cartDispatch({ type: 'set_member', member_id: m.id }); setTimeout(() => upcRef.current?.focus(), 50) })

  const addItem = (p) => {
    busy(900, () => {
      setView({ page: 'pos', query: view.query })
      setUpc('')
      setTimeout(() => upcRef.current?.focus(), 0)
      const key = `l${cart.seq + 1}`
      const first = needsCommission(cart)
      cartDispatch({ type: 'add_item', product_id: p.id, commissions: first ? [] : lastCommissions(cart) })
      if (first) {
        setModal({ kind: 'commission', key, first: true })
        toast(EMPLOYEE_TOAST)
      }
    })
  }

  useEffect(() => {
    const p = initialItemId && (state.products || []).find(x => x.id === initialItemId)
    if (p) addItem(p)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const closeCommission = (rows) => {
    const m = modal
    if (rows) cartDispatch({ type: 'set_commissions', key: m.key, commissions: rows })
    setModal(null)
    if (m.first && !cart.member_id) setTimeout(pickMember, 250)
  }

  const searchItem = () => {
    const q = upc.trim()
    if (!q) return
    const exact = products.find(p => fakeUpc(p.id) === q)
    if (exact) { setUpc(''); return addItem(exact) }
    busy(900, () => setView({ page: 'find', query: q }))
  }

  const searchMember = () => {
    const q = memberQuery.trim()
    setMemberQuery('')
    const hit = /^\d+$/.test(q) && (state.members || []).find(m => m.barcode === q)
    if (hit) return cartDispatch({ type: 'set_member', member_id: hit.id })
    openFindMember('select', q ? (/^\d+$/.test(q) ? { barcode: q } : { last: q }) : {}, (m) => cartDispatch({ type: 'set_member', member_id: m.id }))
  }

  // Record the sale and keep its receipt for the Last Sale panel.
  const finishSale = (tender, cashTendered) => {
    const sale = { member_id: cart.member_id, lines: saleLines(cart), tender, cash_tendered: cashTendered, at: new Date().toISOString() }
    completeSale({ member_id: sale.member_id, lines: sale.lines, tender, cash_tendered: cashTendered })
    setLastSale({ ...saleToReceipt(sale, (state.sales || []).length, state, member), member_id: cart.member_id, grand: totals.grand })
    cartDispatch({ type: 'clear' })
  }

  const quickCash = () => busy(900, () => {
    finishSale('cash', totals.grand)
    toast('Sale completed.', 'success')
  })

  const payItems = cart.lines.map(l => {
    const p = byId[l.product_id]
    const a = lineAmounts(l, p ? p.price : 0)
    return { key: l.key, name: p ? p.name : '', qty: l.qty, extended: a.extended, discount: a.discount, discountText: l.discount ? discountValue(l.discount) : '' }
  })

  if (view.page === 'find') {
    return (
      <FindClubItem products={products} query={view.query}
        onQuery={(q) => busy(700, () => setView({ page: 'find', query: q }))}
        onPick={addItem} onBack={() => busy(500, () => setView({ page: 'pos', query: view.query }))} />
    )
  }

  const tiles = tab === 'Services' ? [] : products.filter(p => p.category === category)

  return (
    <div className="point-of-sale" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      {/* page header */}
      <div style={{ height: 53, flex: 'none', display: 'flex', alignItems: 'center', margin: '0 24px', paddingTop: 1 }}>
        <span className="abc-crumb">Point Of Sale</span>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}>
          {(member || !empty) && <Button size="sm" onClick={() => busy(500, () => cartDispatch({ type: 'clear' }))} style={{ width: 78 }}>Clear</Button>}
          <button type="button" className="abc-options" onMouseDown={e => e.stopPropagation()} onClick={() => setOptions(o => !o)}>Options<span className="abc-wcaret" /></button>
          {options && (
            <div className="abc-ddmenu" onMouseDown={e => e.stopPropagation()}>
              {['Receipts', 'Calendar', 'Gift Card Transactions', 'Gift Card Balance Inquiry', 'Display Group'].map(o => (
                <button key={o} type="button" onClick={() => { setOptions(false); toast(NOT_IN_PRACTICE) }}>{o}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* widgets */}
      <div className="abc-scroll" style={{ flex: 1, minHeight: 0, padding: '0 1px 0 12px', marginBottom: 16 }}>
        <div style={{ display: 'flex', height: '100%', minHeight: 520 }}>
          <div style={{ width: '33.3333%', padding: '0 12px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ paddingBottom: 24 }}>
              <Widget title="Member" arrowOff={!member}>
                {member ? (
                  <>
                    <InfoBlue style={{ margin: '0 12px', cursor: 'pointer', flex: 'none' }} />
                    <a id="memberName" className="abc-link" style={{ fontWeight: 500, lineHeight: '24px', textTransform: 'capitalize', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fullName(member)}</a>
                    <button type="button" aria-label="Remove member" onClick={() => cartDispatch({ type: 'set_member', member_id: null })}
                      style={{ margin: '0 12px', background: 'none', border: 0, padding: 0, display: 'flex', cursor: 'pointer' }}>
                      <Glyph name="cross" size={17} bold />
                    </button>
                  </>
                ) : (
                  <div className="abc-search" style={{ padding: '0 12px', flex: 1 }}>
                    <SearchIcon style={{ left: 30 }} onClick={searchMember} />
                    <input id="searchString" className="abc-input" placeholder="Search Member" aria-label="Search Member" autoComplete="off"
                      value={memberQuery} onChange={e => setMemberQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') searchMember() }} />
                  </div>
                )}
              </Widget>
            </div>
            <div style={{ paddingBottom: 8, flex: 1, minHeight: 0, display: 'flex' }}>
              <Widget title="Categories" arrow={false} style={{ flex: 1 }}
                body={(
                  <div style={{ padding: '0 4px 8px', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                    <div className="abc-search" style={{ padding: '8px 12px 0' }}>
                      <SearchIcon style={{ left: 30, top: 28 }} onClick={searchItem} />
                      <input ref={upcRef} id="upc" className="abc-input" placeholder="Search UPC or Item" aria-label="Search UPC or Item" autoComplete="off"
                        value={upc} onChange={e => setUpc(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') searchItem() }} />
                    </div>
                    <div style={{ margin: '16px 12px 0', position: 'relative', flex: 'none' }}>
                      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', height: 44 }}>
                        {['All', 'Products', 'Services'].map(t => (
                          <li key={t} style={{ position: 'relative' }}>
                            <a role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                              style={{ display: 'block', padding: '0 12px', lineHeight: '42px', cursor: 'pointer', fontWeight: tab === t ? 700 : 400, color: '#242128' }}>{t}</a>
                            {tab === t && <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, border: '1px solid #231F20', borderRadius: 1.5, background: '#231F20', zIndex: 1 }} />}
                          </li>
                        ))}
                      </ul>
                      <div style={{ height: 1, background: '#CECED9', marginTop: -2 }} />
                    </div>
                    <div className="abc-scroll" style={{ flex: 1, minHeight: 0, margin: '16px 0 0 12px', padding: '8px 7px 0 4px' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap' }}>
                        {tiles.map(p => (
                          <div key={p.id} style={{ width: '33.333%', padding: '0 12px', marginBottom: 8 }}>
                            <div style={{ maxWidth: 120, position: 'relative', cursor: 'pointer' }} onClick={() => addItem(p)}>
                              <div style={{ paddingTop: '100%' }} />
                              <div style={{ position: 'absolute', inset: 0, background: '#fff', border: '1px solid #EFEFEF', borderRadius: 8, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8, textAlign: 'center', color: '#75707D', fontSize: 14, lineHeight: '16px' }}>
                                {p.name}
                              </div>
                            </div>
                            <a className="abc-field-link" style={{ display: 'block', padding: '8px 0', textAlign: 'left' }} onClick={() => addItem(p)}>{p.name}</a>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}>
                <Select value={category} options={cats.map(c => ({ value: c, label: c }))} onChange={setCategory} style={{ flex: 1, marginLeft: 12 }} ariaLabel="Category" />
              </Widget>
            </div>
          </div>

          <div style={{ width: '66.6667%', padding: '0 12px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ paddingBottom: 24 }}>
              <Widget title="Sale" right={<button type="button" className="abc-field-link" style={{ paddingRight: 24 }} onClick={() => toast(NOT_IN_PRACTICE)}>Load Previous Sale</button>} />
            </div>
            <div style={{ paddingBottom: 8, flex: 1, minHeight: 0, display: 'flex' }}>
              {lastSale && empty && !paying
                ? <LastSale sale={lastSale} member={(state.members || []).find(m => m.id === lastSale.member_id)} onOpenMember={onOpenMember}
                  onReceipt={() => setShowReceipt(true)} onVoid={() => toast('Voiding a sale is not part of practice. On the real register, Void This Sale needs a manager.')} />
                : <Widget title="Cart" arrow={false} style={{ flex: 1 }}
                  body={<CartGrid cart={cart} byId={byId} dispatch={cartDispatch} setModal={setModal} />} bodyStyle={{ padding: '8px 16px 16px' }} />}
            </div>
          </div>
        </div>
      </div>

      {/* footer */}
      <div style={{ height: 108, flex: 'none', background: '#fff', padding: '12px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', height: 28, marginBottom: 8 }}>
          <Total label="Extended Price" value={money(totals.extended)} />
          <Total label="Discounts" value={money(totals.discounts)} />
          <Total label="Tax" value={money(totals.tax)} />
          <div style={{ marginLeft: 'auto', display: 'flex' }}>
            <Total label="Total" value={money(totals.total)} />
            <Total label="Grand Total" value={<a id="grandTotalAmount" className="abc-link" style={{ fontWeight: 500 }}>{money(totals.grand)}</a>} last />
          </div>
        </div>
        <div style={{ display: 'flex', paddingTop: 8, gap: 8 }}>
          <Button id="returnButton" disabled={empty} onClick={() => toast(NOT_IN_PRACTICE)} style={{ width: 92 }}>Return</Button>
          <Button onClick={() => toast(NOT_IN_PRACTICE)} style={{ width: 110 }}>Drop/Add</Button>
          <Button id="quickCashButton" disabled={empty} onClick={quickCash} style={{ width: 121 }}>Quick Cash</Button>
          <Button id="totalButton" kind="primary" disabled={empty} onClick={() => busy(700, () => setPaying(true))} style={{ width: 115, marginLeft: 'auto' }}>Check Out</Button>
        </div>
      </div>

      {modal && modal.kind === 'commission' && lineOf(modal.key) && (
        <CommissionModal itemName={byId[lineOf(modal.key).product_id]?.name} initial={lineOf(modal.key).commissions}
          onCancel={() => closeCommission(null)} onUpdate={closeCommission} />
      )}
      {modal && modal.kind === 'discount' && lineOf(modal.key) && (
        <DiscountModal current={lineOf(modal.key).discount} onCancel={() => setModal(null)}
          onOk={(d) => { cartDispatch({ type: 'set_discount', key: modal.key, discount: d }); setModal(null) }} />
      )}
      {modal && modal.kind === 'price' && lineOf(modal.key) && (() => {
        const l = lineOf(modal.key)
        const p = byId[l.product_id]
        const a = lineAmounts(l, p ? p.price : 0)
        return (
          <PriceModal kind={modal.priceKind} itemName={p?.name} value={modal.priceKind === 'unit' ? a.unit : a.extended}
            onCancel={() => setModal(null)}
            onUpdate={(v) => { cartDispatch({ type: 'set_price', key: modal.key, kind: modal.priceKind, value: v }); setModal(null) }} />
        )
      })()}
      {paying && (
        <PayDialog member={member} club={state.club} items={payItems} totals={totals}
          onCancel={() => setPaying(false)}
          onComplete={({ tender, cash_tendered }) => finishSale(tender, cash_tendered)}
          onDone={({ emailed }) => busy(900, () => {
            setPaying(false)
            const who = lastSale && (state.members || []).find(m => m.id === lastSale.member_id)
            if (emailed) toast(who ? `Receipt emailed to ${fullName(who)}.` : 'Receipt emailed.', 'success')
          })} />
      )}
      {showReceipt && lastSale && (
        <ReceiptModal receipt={lastSale} member={(state.members || []).find(m => m.id === lastSale.member_id)} club={state.club}
          onEmail={() => { setShowReceipt(false); toast('Receipt emailed.', 'success') }} onClose={() => setShowReceipt(false)} />
      )}
    </div>
  )
}

// ---------- Last Sale (after Check Out) ----------
function LastSale({ sale, member, onOpenMember, onReceipt, onVoid }) {
  const rows = [
    ['Member', member ? <a className="abc-link" onClick={() => onOpenMember && onOpenMember(member.id)}>{fullName(member)}</a> : 'Guest'],
    ['Receipt #', <a className="abc-link" onClick={onReceipt}>{sale.receipt}</a>],
    ['Payment Method', sale.tenderLabel],
    ['Amount Collected', money(sale.collected)],
    ['Grand Total', money(sale.grand)],
    ['Subtract from Club Account', money(0)],
    ['Pre-Pay Balance', money(0)],
    ['Change Due', money(sale.change)],
    ['AVS Code', sale.tender === 'cash' ? 'N/A' : 'Y'],
  ]
  return (
    <div style={{ flex: 1, display: 'flex', gap: 16, minWidth: 0 }}>
      <section className="abc-widget abc-lastsale" style={{ flex: 1 }} aria-label="Last Sale">
        <div className="abc-widget-head"><span className="abc-widget-title">Last Sale</span></div>
        <div style={{ padding: '0 16px 16px' }}>
          {rows.map(([k, v]) => <div key={k} className="abc-lastsale-row"><span>{k}</span><span>{v}</span></div>)}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <Button size="sm" onClick={onVoid}>Void This Sale</Button>
          </div>
        </div>
      </section>
      <section className="abc-widget" style={{ flex: 1, padding: '8px 16px' }} aria-label="Items sold">
        <div className="abc-lastsale-items abc-lastsale-head"><span>ITEM</span><span>QTY</span><span>TOTAL</span></div>
        {sale.items.map((it, i) => <div key={i} className="abc-lastsale-items"><span>{it.name}</span><span>{it.qty}</span><span>{money(it.total)}</span></div>)}
      </section>
    </div>
  )
}

function Total({ label, value, last }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', paddingRight: last ? 0 : 24 }}>
      <span style={{ fontWeight: 500, fontSize: 12, lineHeight: '16px', textTransform: 'uppercase', letterSpacing: 0.75, color: '#75707D', paddingRight: 8 }}>{label}</span>
      <span style={{ fontWeight: 500, fontSize: 18, lineHeight: '28px' }}>{value}</span>
    </div>
  )
}

function CartGrid({ cart, byId, dispatch, setModal }) {
  const n = cart.lines.length
  return (
    <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
      <div id="shoppingCart" className="abc-hscroll" style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
        <div className="abc-grid-head" style={{ height: 48, width: CART_WIDTH, minWidth: '100%', position: 'sticky', top: 0, zIndex: 2 }}>
          {CART_COLS.map(([label, w, align], i) => (
            <div key={i} className="abc-gh" style={{ width: w, justifyContent: align === 'right' ? 'flex-end' : 'flex-start', textAlign: align || 'left' }}>
              {Array.isArray(label) ? <span>{label[0]}<br />{label[1]}</span> : i === 0 ? `${label} (${n})` : label}
            </div>
          ))}
          <div className="abc-gh abc-pinned" style={{ width: 45, position: 'sticky', right: 0, background: '#fff', marginLeft: 'auto' }} />
        </div>
        {cart.lines.map(l => {
          const p = byId[l.product_id]
          const a = lineAmounts(l, p ? p.price : 0)
          const cell = (w, extra) => ({ width: w, padding: '8px 12px', alignItems: 'flex-start', lineHeight: '20px', ...extra })
          return (
            <div key={l.key} className="abc-grow" style={{ width: CART_WIDTH, minWidth: '100%', minHeight: 60 }}>
              <div className="abc-gc" style={cell(160, { paddingTop: 10 })}>{p ? p.name : ''}</div>
              <div className="abc-gc" style={cell(90)}>
                <Select width={64} size={4} value={l.qty} options={QTY_OPTIONS} onChange={(q) => dispatch({ type: 'set_qty', key: l.key, qty: q })} ariaLabel="QTY" />
              </div>
              <div className="abc-gc" style={cell(125, { flexDirection: 'column', alignItems: 'flex-end', paddingTop: 10 })}>
                <a className="abc-link" onClick={() => setModal({ kind: 'price', key: l.key, priceKind: 'unit' })}>{money(a.unit)}</a>
                <a className="abc-link" onClick={() => setModal({ kind: 'price', key: l.key, priceKind: 'extended' })}>{money(a.extended)}</a>
              </div>
              <div className="abc-gc" style={cell(95, { flexDirection: 'column', paddingTop: 10 })}>
                {l.discount ? (
                  <>
                    <a className="abc-link" onClick={() => setModal({ kind: 'discount', key: l.key })}>{l.discount.name}</a>
                    <a className="abc-link" onClick={() => setModal({ kind: 'discount', key: l.key })}>({discountValue(l.discount)})</a>
                  </>
                ) : <a className="abc-link" onClick={() => setModal({ kind: 'discount', key: l.key })}>None</a>}
              </div>
              <div className="abc-gc" style={cell(95, { paddingTop: 10 })}>
                <button type="button" className={`abc-check ${l.waive_tax ? 'on' : ''}`} role="checkbox" aria-checked={l.waive_tax} aria-label="Waive tax"
                  onClick={() => dispatch({ type: 'toggle_waive_tax', key: l.key })}>
                  {l.waive_tax && <svg width="12" height="10" viewBox="0 0 12 10" aria-hidden="true"><path d="M1 5l3.5 3.5L11 1.5" fill="none" stroke="#fff" strokeWidth="2" /></svg>}
                </button>
              </div>
              <div className="abc-gc" style={cell(120, { paddingTop: 10 })}><span id="displayExpirationDate">--</span></div>
              <div className="abc-gc" style={cell(150, { paddingTop: 10 })}>
                <a className="abc-link" onClick={() => setModal({ kind: 'commission', key: l.key })}>{l.commissions.length ? l.commissions[0].employee : 'Select Employee'}</a>
              </div>
              <div className="abc-gc" style={cell(115, { justifyContent: 'flex-end', paddingTop: 10 })}>{money(a.preTax)}</div>
              <div className="abc-gc abc-pinned" style={{ width: 45, position: 'sticky', right: 0, background: 'inherit', justifyContent: 'center', alignItems: 'flex-start', paddingTop: 10, marginLeft: 'auto' }}>
                <button type="button" aria-label="Remove item" onClick={() => dispatch({ type: 'remove_line', key: l.key })}
                  style={{ background: 'none', border: 0, padding: 0, display: 'flex', cursor: 'pointer', color: '#242128' }}>
                  <Glyph name="cross" size={17} bold />
                </button>
              </div>
            </div>
          )
        })}
        <div style={{ width: CART_WIDTH, height: 1 }} />
      </div>
      {n === 0 && <div className="abc-norows" style={{ position: 'absolute', left: 0, right: 0, top: '50%', transform: 'translateY(-50%)', paddingTop: 0, pointerEvents: 'none' }}>No Rows To Show</div>}
    </div>
  )
}
