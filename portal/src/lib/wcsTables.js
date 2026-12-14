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

function applySort(table, heads) {
  const st = sortState.get(table)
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

function fitsWithoutScroll(table) {
  // Walk up to the nearest box that scrolls sideways; if the table fits in
  // it, let it stop clipping so the sticky header can reach the page.
  let el = table.parentElement
  while (el && el !== document.body) {
    const ox = getComputedStyle(el).overflowX
    if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') {
      el.classList.toggle('wcs-tbl-fit', el.scrollWidth <= el.clientWidth + 1)
      return
    }
    el = el.parentElement
  }
}

function enhance(root) {
  for (const table of root.querySelectorAll('table')) {
    const heads = headCells(table)
    table.classList.add('wcs-tbl')
    for (const tbody of table.tBodies) for (const r of tbody.rows) r.classList.toggle('is-total', isTotalRow(r))
    if (!heads) continue
    markNumbers(table, heads)
    // A table that already sorts itself keeps its own sorting.
    if (heads.some(th => th.classList.contains('cursor-pointer'))) { fitsWithoutScroll(table); continue }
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
        if (next) sortState.set(table, next); else sortState.delete(table)
        applySort(table, headCells(table) || heads)
      }
      th.addEventListener('click', (e) => { if (e.target.closest('button, a, input, select')) return; go() })
      th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } })
    }
    applySort(table, heads)
    fitsWithoutScroll(table)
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
    try { enhance(root) } finally { observer.observe(root, { childList: true, subtree: true, characterData: true }) }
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
