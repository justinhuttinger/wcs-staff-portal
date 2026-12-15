import { useEffect, useRef, useState } from 'react'
import { timeLabel } from '../../lib/useTodayBoard'

// Today's tours and Day Ones as one row of small cards that scrolls sideways
// through the day, so the box stays the same size however many clubs feed it.
// It opens on what's live or next; earlier ones sit to the left, and the
// arrow buttons page through the rest.
export default function DayStrip({ rows, loading, showClub, onOpen, emptyText = 'Nothing booked yet today.' }) {
  const ref = useRef(null)
  const nextId = rows.find(r => r.state === 'live' || r.state === 'next')?.id
  const [edge, setEdge] = useState({ start: true, end: true })

  const measure = () => {
    const box = ref.current
    if (!box) return
    setEdge({ start: box.scrollLeft <= 2, end: box.scrollLeft + box.clientWidth >= box.scrollWidth - 2 })
  }

  useEffect(() => {
    const box = ref.current
    if (!box) return
    const el = nextId && box.querySelector('[data-next="1"]')
    if (el) box.scrollLeft = Math.max(0, el.offsetLeft - box.offsetLeft - 8)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [nextId, rows.length])

  const page = (dir) => {
    const box = ref.current
    if (box) box.scrollBy({ left: dir * Math.max(160, box.clientWidth - 60), behavior: 'smooth' })
  }

  if (loading) return <div className="day-strip day-strip--skel" aria-hidden="true"><i /><i /><i /><i /></div>
  if (!rows.length) return <p className="day-strip__empty">{emptyText}</p>

  const left = rows.filter(r => r.state !== 'past').length
  return (
    <>
      <div className="day-strip" ref={ref} onScroll={measure} role="list" aria-label="Today's tours and Day Ones">
        {rows.map(r => (
          <button
            key={r.id}
            type="button"
            role="listitem"
            data-next={r.id === nextId ? '1' : undefined}
            className={`day-chip is-${r.state} day-chip--${r.type}`}
            onClick={() => onOpen?.(r)}
            title={r.club ? `Open the ${r.club} calendar` : 'Open the calendar'}
          >
            <span className="day-chip__top">
              <span className="day-chip__time">{timeLabel(r.time)}</span>
              {r.state === 'next' && <span className="day-chip__next">Next</span>}
              {r.state === 'live' && <span className="day-chip__next day-chip__live"><i aria-hidden="true" />Live</span>}
            </span>
            <span className="day-chip__name">{r.name}</span>
            <span className="day-chip__meta">{r.type === 'tour' ? 'Tour' : 'Day One'}{r.who ? ` · ${r.who}` : ''}</span>
            {showClub && r.club && <span className="day-chip__club">{r.club}</span>}
          </button>
        ))}
      </div>
      <div className="day-strip__foot">
        <span>{rows.length} today · {left} still to come</span>
        {!(edge.start && edge.end) && (
          <span className="day-strip__nav">
            <button type="button" onClick={() => page(-1)} disabled={edge.start} aria-label="Earlier">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="m12 5-5 5 5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button type="button" onClick={() => page(1)} disabled={edge.end} aria-label="Later">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="m8 5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </span>
        )}
      </div>
    </>
  )
}
