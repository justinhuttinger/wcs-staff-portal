// Point Of Sale: attach a member (optional), pick items by category or
// search, cart with quantities, totals (no sales tax in Oregon), then pay:
// Quick Cash (exact), Card on File (member only) or Pay (cash with change
// due, or card). Completing records one complete_sale action.
import { useMemo, useRef, useState } from 'react'
import { cartTotal, changeDue } from '../sim/store'
import { fullName, money, searchMembers } from './people'

function TenderDialog({ total, onCancel, onPay }) {
  const [method, setMethod] = useState('cash')
  const [cash, setCash] = useState('')
  const sent = useRef(false)
  const change = changeDue(total, cash || 0)
  const canPay = method === 'card' || (cash !== '' && change !== null)
  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" role="dialog" aria-label="Payment">
      <div className="bg-white rounded-lg w-full max-w-[420px] p-6 text-[#212121]">
        <div className="flex items-center mb-4">
          <h3 className="text-[18px] font-medium">Payment</h3>
          <button type="button" onClick={onCancel} className="ml-auto text-[22px] leading-none text-[#616161]" aria-label="Close">×</button>
        </div>
        <div className="text-[13px] text-[#616161]">Amount due</div>
        <div className="text-[28px] font-bold mb-4">{money(total)}</div>
        <div className="flex gap-2 mb-4">
          {[['cash', 'Cash'], ['card', 'Credit Card']].map(([k, label]) => (
            <button key={k} type="button" onClick={() => setMethod(k)}
              className={`flex-1 py-2 rounded border ${method === k ? 'border-[#1b1b1b] bg-[#1b1b1b] text-white' : 'border-[#bdbdbd]'}`}>{label}</button>
          ))}
        </div>
        {method === 'cash' ? (
          <div className="space-y-2">
            <label className="block">
              <span className="block text-[13px] mb-1">Amount tendered</span>
              <input inputMode="decimal" value={cash} onChange={e => setCash(e.target.value.replace(/[^\d.]/g, ''))}
                placeholder="0.00" className="w-full rounded border border-[#bdbdbd] px-3 py-2 text-[18px] outline-none focus:border-[#1976d2]" autoFocus />
            </label>
            <div className="flex text-[15px]">
              <span>Change due</span>
              <span className="ml-auto font-bold">{cash === '' ? '-' : change === null ? 'Not enough' : money(change)}</span>
            </div>
          </div>
        ) : (
          <div className="rounded border border-dashed border-[#bdbdbd] p-4 text-center text-[#616161]">Swipe, tap or insert card on the reader.</div>
        )}
        <button type="button" disabled={!canPay}
          onClick={() => { if (sent.current) return; sent.current = true; onPay(method === 'cash' ? { tender: 'cash', cash_tendered: Number(cash) } : { tender: 'card', cash_tendered: null }) }}
          className="mt-5 w-full py-2.5 rounded bg-[#2e7d32] text-white font-medium disabled:opacity-40">
          {method === 'cash' ? 'Complete cash sale' : 'Card approved: complete sale'}
        </button>
      </div>
    </div>
  )
}

export default function PointOfSale({ state, dispatch }) {
  const products = state.products || []
  const categories = useMemo(() => ['All', ...new Set(products.map(p => p.category))], [products])
  const [memberQuery, setMemberQuery] = useState('')
  const [member, setMember] = useState(null)
  const [category, setCategory] = useState('All')
  const [itemQuery, setItemQuery] = useState('')
  const [lines, setLines] = useState([])
  const [paying, setPaying] = useState(false)
  const [receipt, setReceipt] = useState(null)
  // One sale per cart: a second fast click on Quick Cash / Card on File is
  // dropped until something new goes in the cart.
  const finishing = useRef(false)

  const memberMatches = member ? [] : searchMembers(state.members || [], memberQuery).slice(0, 6)
  const shown = products.filter(p => (category === 'All' || p.category === category) && p.name.toLowerCase().includes(itemQuery.trim().toLowerCase()))
  const byId = Object.fromEntries(products.map(p => [p.id, p]))
  const total = cartTotal(products, lines)
  const count = lines.reduce((n, l) => n + l.qty, 0)

  const add = (p) => {
    finishing.current = false
    setReceipt(null)
    setLines(ls => ls.some(l => l.product_id === p.id) ? ls.map(l => l.product_id === p.id ? { ...l, qty: l.qty + 1 } : l) : [...ls, { product_id: p.id, qty: 1 }])
  }
  const setQty = (id, qty) => setLines(ls => qty <= 0 ? ls.filter(l => l.product_id !== id) : ls.map(l => l.product_id === id ? { ...l, qty } : l))

  const finish = ({ tender, cash_tendered }) => {
    if (!lines.length || finishing.current) return
    finishing.current = true
    dispatch({ type: 'complete_sale', member_id: member?.id || null, lines, tender, cash_tendered })
    setReceipt({ total, tender, change: tender === 'cash' ? changeDue(total, cash_tendered) : null })
    setLines([])
    setPaying(false)
    setMember(null)
    setMemberQuery('')
  }

  return (
    <div className="flex flex-col h-full min-h-[560px]">
      <div className="px-6 pt-4 flex items-center gap-4">
        <span className="font-bold">Point Of Sale</span>
        <span className="text-[12px] text-[#1565c0]">Practice register: no real charges</span>
      </div>
      <div className="flex-1 min-h-0 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-5 p-6 pt-3">
        <div className="flex flex-col gap-5 min-h-0">
          <section className="bg-white rounded-lg p-4 flex items-center gap-3 relative">
            <span className="text-[18px]">Member</span>
            {member ? (
              <div className="flex-1 flex items-center gap-2 rounded border border-[#bdbdbd] px-3 py-2">
                <span className="font-medium">{fullName(member)}</span>
                <span className="text-[12px] text-[#757575]">{member.barcode}</span>
                <button type="button" onClick={() => setMember(null)} className="ml-auto text-[#616161]" aria-label="Remove member">×</button>
              </div>
            ) : (
              <input value={memberQuery} onChange={e => setMemberQuery(e.target.value)} placeholder="Search Member"
                className="flex-1 min-w-0 rounded border border-[#bdbdbd] px-3 py-2 outline-none focus:border-[#1976d2]" />
            )}
            {memberMatches.length > 0 && (
              <div className="absolute left-4 right-4 top-full mt-1 z-10 bg-white rounded border border-[#e0e0e0] shadow">
                {memberMatches.map(m => (
                  <button key={m.id} type="button" onClick={() => { setMember(m); setMemberQuery('') }}
                    className="w-full text-left px-3 py-2 hover:bg-[#f5f5f5]">
                    {m.last_name}, {m.first_name} <span className="text-[12px] text-[#757575]">· {m.barcode}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
          <section className="bg-white rounded-lg p-4 flex-1 min-h-0 flex flex-col">
            <div className="flex items-center gap-3 mb-3">
              <span className="text-[18px]">Categories</span>
              <select value={category} onChange={e => setCategory(e.target.value)} className="flex-1 rounded border border-[#bdbdbd] px-3 py-2 bg-white">
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <input value={itemQuery} onChange={e => setItemQuery(e.target.value)} placeholder="Search UPC or Item"
              className="rounded border-2 border-[#1976d2] px-3 py-2 outline-none mb-3" />
            <div className="flex gap-6 border-b border-[#e0e0e0] mb-3 text-[14px]">
              <span className="pb-2 border-b-2 border-[#1b1b1b] font-medium">All</span>
              <span className="pb-2 text-[#616161]">Products</span>
              <span className="pb-2 text-[#616161]">Services</span>
            </div>
            <div className="flex-1 overflow-y-auto grid grid-cols-3 gap-3 content-start">
              {shown.map(p => (
                <button key={p.id} type="button" onClick={() => add(p)} className="text-left group">
                  <div className="h-20 rounded-lg border border-[#e0e0e0] grid place-items-center text-[11px] text-[#9e9e9e] uppercase group-hover:border-[#1976d2]">{p.category}</div>
                  <div className="text-[#1565c0] underline text-[13px] mt-1 leading-snug">{p.name}</div>
                  <div className="text-[12px] text-[#616161]">{money(p.price)}</div>
                </button>
              ))}
              {shown.length === 0 && <div className="col-span-3 text-center text-[#757575] py-6">No items</div>}
            </div>
          </section>
        </div>
        <div className="flex flex-col gap-5 min-h-0">
          <section className="bg-white rounded-lg p-4 text-[18px]">Sale{member ? `: ${fullName(member)}` : ''}</section>
          <section className="bg-white rounded-lg p-4 flex-1 min-h-0 flex flex-col">
            <div className="text-[18px] mb-3">Cart</div>
            <div className="grid grid-cols-[minmax(0,2.4fr)_1.2fr_1.2fr_auto] gap-2 px-2 py-2 text-[12px] text-[#616161] uppercase border-b border-[#e0e0e0]">
              <span>Item ({count})</span><span>Qty</span><span>Unit / Extended</span><span />
            </div>
            <div className="flex-1 overflow-y-auto">
              {lines.length === 0 ? (
                <div className="grid place-items-center h-full min-h-[120px] text-[22px] text-[#757575]">
                  {receipt ? `Sale complete${receipt.change != null ? `: change due ${money(receipt.change)}` : ''}` : 'No Rows To Show'}
                </div>
              ) : lines.map(l => {
                const p = byId[l.product_id]
                return (
                  <div key={l.product_id} className="grid grid-cols-[minmax(0,2.4fr)_1.2fr_1.2fr_auto] gap-2 items-center px-2 py-2 border-b border-[#f0f0f0]">
                    <span className="truncate">{p?.name}</span>
                    <span className="flex items-center gap-1">
                      <button type="button" onClick={() => setQty(l.product_id, l.qty - 1)} className="w-7 h-7 rounded border border-[#bdbdbd]" aria-label="Less">−</button>
                      <span className="w-6 text-center">{l.qty}</span>
                      <button type="button" onClick={() => setQty(l.product_id, l.qty + 1)} className="w-7 h-7 rounded border border-[#bdbdbd]" aria-label="More">+</button>
                    </span>
                    <span>{money(p?.price)}<br /><span className="text-[#616161]">{money((p?.price || 0) * l.qty)}</span></span>
                    <button type="button" onClick={() => setQty(l.product_id, 0)} className="text-[#616161] px-1" aria-label="Remove">×</button>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </div>
      <footer className="bg-white border-t border-[#e0e0e0] px-6 py-3">
        <div className="flex items-baseline gap-6 text-[12px] text-[#616161] uppercase mb-3">
          <span>Extended Price <b className="text-[18px] text-[#212121] normal-case">{money(total)}</b></span>
          <span>Discounts <b className="text-[18px] text-[#212121]">{money(0)}</b></span>
          <span>Tax <b className="text-[18px] text-[#212121]">{money(0)}</b></span>
          <span className="ml-auto">Total <b className="text-[22px] text-[#212121]">{money(total)}</b></span>
        </div>
        <div className="flex gap-3">
          <button type="button" disabled className="px-6 py-2.5 rounded border border-[#e0e0e0] text-[#bdbdbd]">Return</button>
          <button type="button" onClick={() => setLines([])} className="px-6 py-2.5 rounded border border-[#1b1b1b]">Drop/Add</button>
          <button type="button" disabled={!lines.length} onClick={() => finish({ tender: 'cash', cash_tendered: total })}
            className="px-6 py-2.5 rounded border border-[#1b1b1b] disabled:border-[#e0e0e0] disabled:text-[#bdbdbd]">Quick Cash</button>
          <button type="button" disabled={!lines.length || !member} onClick={() => finish({ tender: 'card_on_file', cash_tendered: null })}
            title={member ? '' : 'Attach a member to use their card on file'}
            className="px-6 py-2.5 rounded border border-[#1b1b1b] disabled:border-[#e0e0e0] disabled:text-[#bdbdbd]">Card on File</button>
          <button type="button" disabled={!lines.length} onClick={() => setPaying(true)}
            className="ml-auto px-8 py-2.5 rounded bg-[#1b1b1b] text-white font-medium disabled:opacity-40">Pay {lines.length ? money(total) : ''}</button>
        </div>
      </footer>
      {paying && <TenderDialog total={total} onCancel={() => setPaying(false)} onPay={finish} />}
    </div>
  )
}
