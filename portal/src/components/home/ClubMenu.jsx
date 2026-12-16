import { useEffect, useRef, useState } from 'react'

// Desktop Home's club picker: a quiet button ("All clubs ▾") that opens a
// small menu, in place of the browser's own dropdown.
export default function ClubMenu({ clubs, scope, onChange, allLabel = 'All clubs', hint = '' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const down = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const key = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open])
  if (!clubs || clubs.length <= 1) return null
  const current = scope === 'all' ? allLabel : (clubs.find(c => c.slug === scope)?.name || allLabel)
  const pick = v => { onChange(v); setOpen(false) }
  const Opt = ({ value, label, sub }) => (
    <button type="button" role="menuitemradio" aria-checked={scope === value} className={`cmenu__opt${scope === value ? ' is-on' : ''}`} onClick={() => pick(value)}>
      <span>{label}{sub && <small>{sub}</small>}</span>
      {scope === value && <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="m5 10.5 3.2 3.2L15 7" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </button>
  )
  return (
    <div className="cmenu" ref={ref}>
      <button type="button" className={`cmenu__btn${open ? ' is-open' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg className="cmenu__pin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11A6.5 6.5 0 0 1 18.5 10c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></svg>
        <span className="cmenu__label">{current}</span>
        {hint && <span className="cmenu__hint">{hint}</span>}
        <svg className="cmenu__chev" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="cmenu__pop" role="menu">
          <Opt value="all" label={allLabel} sub={`${clubs.length} clubs added up`} />
          <div className="cmenu__sep" />
          {clubs.map(c => <Opt key={c.slug} value={c.slug} label={c.name} />)}
        </div>
      )}
    </div>
  )
}
