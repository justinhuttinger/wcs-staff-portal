// WCS theme: one pass that upgrades every report table without touching the
// ~90 report components one by one.
//
//   - Number columns are found and right-aligned (class `is-num`).
//   - Clicking a column heading sorts by it: high-to-low, low-to-high, then
//     back to the report's own order. The heading carries data-sort for the arrow.
//   - A row whose first cell starts with "Total" is styled as the totals row
//     and always stays at the bottom.
//   - The header row stays visible while you scroll, wherever the table's own
//     scroll box is not needed (it does not overflow sideways).
//
// Rows are React's, so sorting moves existing <tr> nodes and never creates
// any. React removes and inserts its rows by reference, so a moved row is
// still found; and whenever a table's rows change (new dates, new club) the
// current sort is applied again.

const NUM_RE = /^[-+(]?\s*[$£€]?\s*[-+]?[\d,]*\.?\d+\s*[%kKmM]?\)?$/
const BLANK_RE = /^(—|–|-|n\/a|na|none|)$/i

export function parseNum(text) {
  const t = String(text || '').trim()
  if (BLANK_RE.test(t)) return null
  if (!NUM_RE.test(t)) return NaN
  const neg = /^\(.*\)$/.test(t) || /^-/.test(t.replace(/[$£€\s]/g, ''))
  let n = parseFloat(t.replace(/[^\d.]/g, ''))
  if (/[kK]\)?$/.test(t)) n *= 1e3
  if (/[mM]\)?$/.test(t)) n *= 1e6
  return neg ? -n : n
}

export function isTotalRow(tr) {
  const first = tr.cells?.[0]
  return !!first && /^\s*(grand\s+)?totals?\b/i.test(first.textContent || '')
}

// Rows that can take part in a sort: one cell per heading, no merged cells.
function sortableRows(tbody, width) {
  return [...tbody.rows].filter(r => r.cells.length === width && ![...r.cells].some(c => c.colSpan > 1 || c.rowSpan > 1))
}

function headCells(table) {
  const row = table.tHead?.rows?.[table.tHead.rows.length - 1]
  if (!row) return null
  if ([...row.cells].some(c => c.colSpan > 1)) return null
  return [...row.cells]
}

function markNumbers(table, heads) {
  const width = heads.length
  const rows = [...table.tBodies].flatMap(b => sortableRows(b, width))
  heads.forEach((th, i) => {
    let nums = 0, filled = 0
    for (const r of rows) {
      const v = parseNum(r.cells[i].textContent)
      if (v === null) continue
      filled++
      if (!Number.isNaN(v)) nums++
    }
    const isNum = filled > 0 && nums / filled >= 0.7
    th.classList.toggle('is-num', isNum)
    for (const r of [...table.tBodies].flatMap(b => [...b.rows])) {
      const c = r.cells[i]
      if (c && r.cells.length === width) c.classList.toggle('is-num', isNum)
    }
    if (table.tFoot) for (const r of table.tFoot.rows) { const c = r.cells[i]; if (c && r.cells.length === width) c.classList.toggle('is-num', isNum) }
  })
}

const original = new WeakMap() // tr -> its place in the report's own order
const sortState = new WeakMap() // table -> { col, dir }
const restoring = new WeakSet() // tables going back to the report's own order

function applySort(table, heads) {
  const st = sortState.get(table)
  // Until someone sorts, the report's own order is left exactly as React drew it.
  const restore = !st && restoring.has(table)
  restoring.delete(table)
  heads.forEach((th, i) => {
    if (st && st.col === i) th.dataset.sort = st.dir
    else th.dataset.sort = 'none'
  })
  for (const tbody of table.tBodies) {
    const rows = [...tbody.rows]
    rows.forEach((r, i) => { if (!original.has(r)) original.set(r, i) })
    const movable = sortableRows(tbody, heads.length).filter(r => !isTotalRow(r))
    // Tables with group rows mixed in are left in the report's own order.
    if (movable.length + rows.filter(isTotalRow).length !== rows.length) continue
    let ordered
    if (!st && !restore) continue
    if (!st) {
      ordered = [...movable].sort((a, b) => original.get(a) - original.get(b))
    } else {
      const numeric = heads[st.col].classList.contains('is-num')
      const key = (r) => {
        const t = r.cells[st.col].textContent || ''
        return numeric ? parseNum(t) : t.trim().toLowerCase()
      }
      ordered = [...movable].sort((a, b) => {
        const ka = key(a), kb = key(b)
        const ea = ka === null || ka === '' || Number.isNaN(ka)
        const eb = kb === null || kb === '' || Number.isNaN(kb)
        if (ea !== eb) return ea ? 1 : -1 // blanks always last
        let c = numeric ? ka - kb : String(ka).localeCompare(String(kb), undefined, { numeric: true })
        if (c === 0) c = original.get(a) - original.get(b)
        return st.dir === 'asc' ? c : -c
      })
    }
    const totals = rows.filter(isTotalRow)
    const want = [...ordered, ...totals]
    if (want.every((r, i) => tbody.rows[i] === r)) continue
    for (const r of want) tbody.appendChild(r)
  }
}

function fitsWithoutScroll(table, root) {
  // A sticky heading row only reaches the page if no box between the table
  // and the report clips it. Boxes that clip only to round their corners, or
  // that scroll sideways but do not need to, switch to `overflow: clip`: it
  // still trims the corners but is not a scroll box, so the row can stick.
  // If a box really scrolls (a wide table, or a list with its own height),
  // the row sticks to the top of that box instead.
  const boxes = []
  let el = table.parentElement
  while (el && el !== root && el !== document.body) {
    const cs = getComputedStyle(el)
    const clipped = el.classList.contains('wcs-tbl-clip')
    if (clipped || cs.overflowX !== 'visible' || cs.overflowY !== 'visible') boxes.push(el)
    el = el.parentElement
  }
  let scrolls = false
  for (const box of boxes) {
    const wide = box.scrollWidth > box.clientWidth + 1
    const tall = box.scrollHeight > box.clientHeight + 1
    if (wide || tall) { scrolls = true; box.classList.remove('wcs-tbl-clip') }
  }
  if (!scrolls) for (const box of boxes) box.classList.add('wcs-tbl-clip')
  table.classList.toggle('in-scrollbox', scrolls)
}

function enhance(root) {
  for (const table of root.querySelectorAll('table')) {
    const heads = headCells(table)
    table.classList.add('wcs-tbl')
    for (const tbody of table.tBodies) for (const r of tbody.rows) r.classList.toggle('is-total', isTotalRow(r))
    if (!heads) continue
    markNumbers(table, heads)
    // A table that already sorts itself keeps its own sorting.
    if (heads.some(th => th.classList.contains('cursor-pointer') || th.querySelector('button'))) { fitsWithoutScroll(table, root); continue }
    table.classList.add('is-sortable')
    for (const [i, th] of heads.entries()) {
      if (th.dataset.wcsSort) continue
      th.dataset.wcsSort = '1'
      th.tabIndex = 0
      const go = () => {
        const cur = sortState.get(table)
        const firstDir = th.classList.contains('is-num') ? 'desc' : 'asc'
        let next
        if (!cur || cur.col !== i) next = { col: i, dir: firstDir }
        else if (cur.dir === firstDir) next = { col: i, dir: firstDir === 'desc' ? 'asc' : 'desc' }
        else next = null
        if (next) sortState.set(table, next); else { sortState.delete(table); restoring.add(table) }
        applySort(table, headCells(table) || heads)
      }
      th.addEventListener('click', (e) => { if (e.target.closest('button, a, input, select')) return; go() })
      th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } })
    }
    applySort(table, heads)
    fitsWithoutScroll(table, root)
  }
}

// Returns a cleanup function.
export function watchTables(root) {
  if (!root) return () => {}
  let frame = 0
  const observer = new MutationObserver(() => schedule())
  const run = () => {
    frame = 0
    observer.disconnect()
    try { enhance(root) } finally { observer.observe(root, { childList: true, subtree: true }) }
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(run) }
  const onResize = () => schedule()
  // Table headings stick just under the report's own fixed toolbar.
  const head = root.closest('.rpt')?.querySelector('.rpt-head')
  const ro = head && typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => root.style.setProperty('--rpt-head-h', head.offsetHeight + 'px'))
    : null
  if (ro) ro.observe(head)
  run()
  window.addEventListener('resize', onResize)
  return () => {
    ro?.disconnect()
    observer.disconnect()
    if (frame) cancelAnimationFrame(frame)
    window.removeEventListener('resize', onResize)
  }
}
