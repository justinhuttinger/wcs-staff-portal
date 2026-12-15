import { useEffect, useRef } from 'react'
import { timeLabel } from '../../lib/useTodayBoard'

// Today's tours and Day Ones as one row of small cards that scrolls sideways
// through the day, so the box stays the same size however many clubs feed it.
// It opens on the next appointment; earlier ones sit to the left.
export default function DayStrip({ rows, loading, showClub, onOpen, emptyText = 'Nothing booked yet today.' }) {
  const ref = useRef(null)
  const nextId = rows.find(r => r.state === 'next')?.id

  useEffect(() => {
    const box = ref.current
    if (!box || !nextId) return
    const el = box.querySelector('[data-next="1"]')
    if (el) box.scrollLeft = Math.max(0, el.offsetLeft - box.offsetLeft - 8)
  }, [nextId, rows.length])

  if (loading) return <div className="day-strip day-strip--skel" aria-hidden="true"><i /><i /><i /><i /></div>
  if (!rows.length) return <p className="day-strip__empty">{emptyText}</p>

  const left = rows.filter(r => r.state !== 'past').length
  return (
    <>
      <div className="day-strip" ref={ref} role="list" aria-label="Today's tours and Day Ones">
        {rows.map(r => (
          <button
            key={r.id}
            type="button"
            role="listitem"
            data-next={r.state === 'next' ? '1' : undefined}
            className={`day-chip is-${r.state} day-chip--${r.type}`}
            onClick={onOpen}
          >
            <span className="day-chip__top">
              <span className="day-chip__time">{timeLabel(r.time)}</span>
              {r.state === 'next' && <span className="day-chip__next">Next</span>}
            </span>
            <span className="day-chip__name">{r.name}</span>
            <span className="day-chip__meta">{r.type === 'tour' ? 'Tour' : 'Day One'}{r.who ? ` · ${r.who}` : ''}</span>
            {showClub && r.club && <span className="day-chip__club">{r.club}</span>}
          </button>
        ))}
      </div>
      <p className="day-strip__foot">{rows.length} today · {left} still to come{rows.length > 3 ? ' · scroll for more' : ''}</p>
    </>
  )
}
