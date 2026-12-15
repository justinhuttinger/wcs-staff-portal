import { useEffect, useRef, useState } from 'react'
import { getMembershipCategories } from '../../lib/api'

// ---------------------------------------------------------------------------
// Which kinds of membership to count.
//
// TICK BOXES, NOT A DROPDOWN, and everything ticked to begin with. A dropdown
// asks "which one kind of membership are you looking at" — one at a time, and
// never the combination anybody actually wants, which is usually "everything
// except Insurance". Tick boxes let the question be asked the way it is asked
// out loud.
//
// EVERYTHING TICKED MEANS NO FILTER AT ALL, not "include these three". The
// named categories do not sum to the whole: a membership type nobody has mapped
// yet belongs to none of them. Reading this as an allow-list would quietly drop
// those the day it shipped, and every figure would move for a reason invisible
// on the page. The server takes the UNTICKED list and excludes exactly that,
// so the default is byte-identical to the numbers before this existed.
//
// The list comes from the mapping in the database rather than a constant here,
// so a category added in Admin appears without a deploy.
// ---------------------------------------------------------------------------

export default function MembershipCategoryFilter({ excluded = [], onChange }) {
  const [categories, setCategories] = useState([])

  useEffect(() => {
    let alive = true
    getMembershipCategories({ cache: true })
      .then(r => { if (alive) setCategories(r?.categories || []) })
      // A failed lookup hides the control rather than showing an empty one:
      // no boxes means no filter, which is the safe reading.
      .catch(() => { if (alive) setCategories([]) })
    return () => { alive = false }
  }, [])

  if (categories.length === 0) return null

  const toggle = (cat) => {
    const next = excluded.includes(cat)
      ? excluded.filter(c => c !== cat)
      : [...excluded, cat]
    onChange(next)
  }

  const filtering = excluded.length > 0

  // Tucked behind one "Filters" button so the report header stays clean. The
  // button turns red and shows a count while anything is left out, so a
  // filtered report never passes for the full one.
  return <FilterMenu categories={categories} excluded={excluded} toggle={toggle} onReset={() => onChange([])} filtering={filtering} />
}

function FilterMenu({ categories, excluded, toggle, onReset, filtering }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className={`flt-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
          filtering ? 'border-wcs-red text-wcs-red bg-wcs-red/5' : 'border-border text-text-primary bg-surface hover:bg-bg'
        }`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 5h18M6 12h12M10 19h4" /></svg>
        Filters
        {filtering && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-wcs-red text-white text-[10px] leading-[18px] text-center">{excluded.length}</span>}
      </button>
      {open && (
        <div className="flt-pop absolute left-0 top-full mt-2 z-40 w-60 rounded-xl border border-border bg-surface shadow-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] text-text-muted uppercase tracking-wide font-semibold">Membership types</span>
            {filtering && <button type="button" onClick={onReset} className="text-[11px] text-wcs-red font-semibold">Reset</button>}
          </div>
          {categories.map(cat => {
            const on = !excluded.includes(cat)
            return (
              <label key={cat} className="flex items-center gap-2 px-1.5 py-1.5 rounded-md text-sm cursor-pointer select-none hover:bg-bg">
                <input
                  id={`membership-category-${cat.toLowerCase()}`}
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(cat)}
                  className="accent-wcs-red w-4 h-4"
                />
                <span className={on ? 'text-text-primary' : 'text-text-muted line-through'}>{cat}</span>
              </label>
            )
          })}
          {/* Unticking everything is allowed but says so, because an empty
              report and a broken one look identical otherwise. */}
          {excluded.length === categories.length && (
            <p className="mt-2 text-[11px] text-wcs-red">Every type is unticked, so the report will be empty.</p>
          )}
        </div>
      )}
    </div>
  )
}
