import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// One button that shows the range ("Dec 1 – 14, 2026"). It opens a panel with
// the quick ranges down the left and a two-month calendar on the right: click
// a first day, then a last day, and the report updates.
//
// Dates are 'YYYY-MM-DD' strings throughout, built from local parts so a day
// never slips across midnight UTC.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SHORT = MONTHS.map(m => m.slice(0, 3))
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

export function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function parse(s) {
  const [y, m, d] = String(s || '').split('-').map(Number)
  return y ? new Date(y, (m || 1) - 1, d || 1) : new Date()
}

// "Dec 1 – 14, 2026", "Nov 28 – Dec 14, 2026", "Dec 30, 2025 – Jan 4, 2026"
export function formatRange(start, end) {
  if (!start) return 'Pick dates'
  const a = parse(start)
  const b = parse(end || start)
  if (start === (end || start)) return `${SHORT[a.getMonth()]} ${a.getDate()}, ${a.getFullYear()}`
  if (a.getFullYear() !== b.getFullYear()) {
    return `${SHORT[a.getMonth()]} ${a.getDate()}, ${a.getFullYear()} – ${SHORT[b.getMonth()]} ${b.getDate()}, ${b.getFullYear()}`
  }
  if (a.getMonth() === b.getMonth()) return `${SHORT[a.getMonth()]} ${a.getDate()} – ${b.getDate()}, ${b.getFullYear()}`
  return `${SHORT[a.getMonth()]} ${a.getDate()} – ${SHORT[b.getMonth()]} ${b.getDate()}, ${b.getFullYear()}`
}

function Month({ year, month, start, end, hover, picking, today, onPick, onHover }) {
  const first = new Date(year, month, 1)
  const days = new Date(year, month + 1, 0).getDate()
  const cells = []
  for (let i = 0; i < first.getDay(); i++) cells.push(null)
  for (let d = 1; d <= days; d++) cells.push(ymd(new Date(year, month, d)))
  // While choosing the last day, preview the range up to the day under the pointer.
  const lo = picking && hover ? (hover < start ? hover : start) : start
  const hi = picking && hover ? (hover < start ? start : hover) : end
  return (
    <div className="drp-month">
      <div className="drp-month__name">{MONTHS[month]} {year}</div>
      <div className="drp-grid">
        {DOW.map((d, i) => <span key={'h' + i} className="drp-dow">{d}</span>)}
        {cells.map((c, i) => {
          if (!c) return <span key={i} />
          const inRange = lo && hi && c >= lo && c <= hi
          const edge = c === lo || c === hi
          return (
            <button
              key={c}
              type="button"
              disabled={c > today}
              onClick={() => onPick(c)}
              onMouseEnter={() => onHover(c)}
              className={`drp-day${inRange ? ' is-in' : ''}${edge ? ' is-edge' : ''}${c === lo ? ' is-lo' : ''}${c === hi ? ' is-hi' : ''}${c === today ? ' is-today' : ''}`}
            >
              {Number(c.slice(8))}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function DateRangePicker({ start, end, quickRanges = [], activeQuick, onQuick, onRange }) {
  const [open, setOpen] = useState(false)
  const [pickStart, setPickStart] = useState(null) // first click, waiting for the second
  const [hover, setHover] = useState(null)
  const [view, setView] = useState(() => { const e = parse(end); return { y: e.getFullYear(), m: e.getMonth() - 1 } })
  const [coords, setCoords] = useState(null)
  const btnRef = useRef(null)
  const panelRef = useRef(null)
  const today = ymd(new Date())

  useEffect(() => {
    if (!open) return
    setPickStart(null)
    setHover(null)
    const e = parse(end)
    setView({ y: e.getFullYear(), m: e.getMonth() - 1 })
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // Fixed and portalled, like the club picker, so no scrolling or transformed
  // ancestor can clip it. Right-aligned to the button, clamped to the screen.
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const r = btnRef.current?.getBoundingClientRect()
      if (!r) return
      const w = Math.min(680, window.innerWidth - 16)
      const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8))
      setCoords({ left, top: r.bottom + 6, width: w })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const months = [0, 1].map(i => {
    const d = new Date(view.y, view.m + i, 1)
    return { y: d.getFullYear(), m: d.getMonth() }
  })
  const shift = (n) => setView(v => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() } })

  function pick(day) {
    if (!pickStart) { setPickStart(day); return }
    const [a, b] = day < pickStart ? [day, pickStart] : [pickStart, day]
    onRange(a, b)
    setPickStart(null)
    setOpen(false)
  }

  const quickLabel = quickRanges.find(q => q.key === activeQuick)?.label
  const shownStart = pickStart || start
  const shownEnd = pickStart ? pickStart : end

  return (
    <>
      <button ref={btnRef} type="button" className={`drp-btn${open ? ' is-open' : ''}`} onClick={() => setOpen(v => !v)} aria-haspopup="dialog" aria-expanded={open}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="drp-btn__icon"><path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" /></svg>
        {quickLabel && <span className="drp-btn__quick">{quickLabel}</span>}
        <span className="drp-btn__range">{formatRange(start, end)}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="drp-btn__chev"><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25 12 15.75 4.5 8.25" /></svg>
      </button>
      {open && createPortal(
        <div ref={panelRef} role="dialog" aria-label="Choose dates" className="drp-panel" style={coords ? { left: coords.left, top: coords.top, width: coords.width } : { visibility: 'hidden' }}>
          <div className="drp-quick">
            {quickRanges.map(q => (
              <button key={q.key} type="button" className={activeQuick === q.key ? 'is-on' : ''} onClick={() => { onQuick(q.key); setOpen(false) }}>{q.label}</button>
            ))}
          </div>
          <div className="drp-cal">
            <div className="drp-cal__head">
              <button type="button" className="drp-nav" onClick={() => shift(-1)} aria-label="Earlier months">‹</button>
              <span className="drp-cal__hint">{pickStart ? 'Now pick the last day' : formatRange(shownStart, shownEnd)}</span>
              <button type="button" className="drp-nav" onClick={() => shift(1)} aria-label="Later months">›</button>
            </div>
            <div className="drp-months" onMouseLeave={() => setHover(null)}>
              {months.map(mo => (
                <Month
                  key={mo.y + '-' + mo.m}
                  year={mo.y}
                  month={mo.m}
                  start={pickStart || start}
                  end={pickStart ? pickStart : end}
                  hover={hover}
                  picking={!!pickStart}
                  today={today}
                  onPick={pick}
                  onHover={setHover}
                />
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
