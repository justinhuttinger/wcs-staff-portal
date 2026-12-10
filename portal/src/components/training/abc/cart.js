// The Point Of Sale cart, as a pure reducer so it can be tested. One line per
// item added (ABC appends a row each time); edits made in the cart grid live
// on the line and go to the sale as-is (see sim/store.js for the maths).
const blankLine = (key, productId, commissions) => ({
  key,
  product_id: productId,
  qty: 1,
  unit_price: null, // Prompt for Unit Price
  extended: null, // Prompt for Extended Price
  discount: null, // { name, pct } | { name, amount }
  waive_tax: false,
  commissions: commissions || [], // [{ employee, pct }]
})

export const emptyCart = (seq = 0) => ({ member_id: null, lines: [], seq })

const onLine = (cart, key, fn) => ({ ...cart, lines: cart.lines.map(l => (l.key === key ? fn(l) : l)) })
const price = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null)

export function cartReducer(cart, a) {
  switch (a.type) {
    case 'set_member':
      return { ...cart, member_id: a.member_id || null }
    case 'add_item': {
      if (!a.product_id) return cart
      const seq = cart.seq + 1
      return { ...cart, seq, lines: [...cart.lines, blankLine(`l${seq}`, a.product_id, a.commissions)] }
    }
    case 'set_qty': {
      const qty = Math.min(200, Math.max(1, Math.floor(Number(a.qty) || 1)))
      return onLine(cart, a.key, l => ({ ...l, qty, extended: null }))
    }
    case 'set_price': {
      const v = price(a.value)
      if (v == null) return cart
      return onLine(cart, a.key, l => (a.kind === 'unit' ? { ...l, unit_price: v, extended: null } : { ...l, extended: v }))
    }
    case 'set_discount':
      return onLine(cart, a.key, l => ({ ...l, discount: a.discount || null }))
    case 'toggle_waive_tax':
      return onLine(cart, a.key, l => ({ ...l, waive_tax: !l.waive_tax }))
    case 'set_commissions':
      return onLine(cart, a.key, l => ({ ...l, commissions: a.commissions || [] }))
    case 'remove_line':
      return { ...cart, lines: cart.lines.filter(l => l.key !== a.key) }
    case 'clear':
      return emptyCart(cart.seq)
    default:
      return cart
  }
}

// The commission the next item reuses: the newest line that has one.
export function lastCommissions(cart) {
  const l = [...cart.lines].reverse().find(x => x.commissions && x.commissions.length)
  return l ? l.commissions.map(c => ({ ...c })) : []
}

// The Sale Item (commissions) box opens for an item when nothing to reuse.
export const needsCommission = (cart) => lastCommissions(cart).length === 0

// Lines for complete_sale: product + qty, plus only the edits that were made.
export function saleLines(cart) {
  return cart.lines.map(l => {
    const out = { product_id: l.product_id, qty: l.qty }
    if (l.unit_price != null) out.unit_price = l.unit_price
    if (l.extended != null) out.extended = l.extended
    if (l.discount) out.discount = l.discount
    if (l.waive_tax) out.waive_tax = true
    if (l.commissions && l.commissions.length) out.commissions = l.commissions
    return out
  })
}
