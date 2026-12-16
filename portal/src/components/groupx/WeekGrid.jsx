import { useMemo, useState, useEffect } from 'react'
import {
  PX_PER_MINUTE, WEEKDAY_LABELS,
  addDays, toISODate, fmtHour, fmtTime12, parseLocalTimestamp, layoutLanes,
  displayClassName, durationLabel, dayWindow,
} from '../../lib/weekGrid'
// The palette lives in its own module so the board and the printed sheet hash
// a class name to the same colour. The grid keeps that hash and only restyles
// it: palette slot N becomes the soft-tinted .wg-cN block in calendar.css.
import { colorFor, CLASS_COLORS } from '../../lib/classColors'
import './calendar.css'

// Clicking empty grid space creates a class at that slot. Times snap to the
// nearest half hour so a click never produces something like 9:47am.
const SNAP_MINUTES = 30

// Takes the window because it is no longer a constant: on a week with a 5am
// class the grid starts at 5, and a click 30px down means 5:30, not 6:30.
function slotTimeFromOffset(offsetY, startHour, endHour) {
  const raw = startHour * 60 + offsetY / PX_PER_MINUTE
  const snapped = Math.round(raw / SNAP_MINUTES) * SNAP_MINUTES
  const clamped = Math.min(Math.max(snapped, startHour * 60), endHour * 60 - SNAP_MINUTES)
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function colorSlot(label) {
  const i = CLASS_COLORS.indexOf(colorFor(label))
  return `wg-c${i < 0 ? 0 : i}`
}

// Minutes since local midnight, ticking once a minute -- but only while the
// shown week contains today, so other weeks never run a timer.
function useNowMinutes(active) {
  const read = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() }
  const [now, setNow] = useState(read)
  useEffect(() => {
    if (!active) return
    setNow(read())
    const t = setInterval(() => setNow(read()), 60 * 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}

// Week navigation lives in the page header now (see CalendarControls.jsx);
// this is the bare grid.
export default function WeekGrid({ weekStart, classes, onClassClick, onSlotClick, loading }) {
  const todayISO = toISODate(new Date())

  // Bucket classes by local date, then assign lanes so overlapping classes at
  // the same club sit side by side instead of stacking on top of each other.
  const byDate = useMemo(() => {
    const map = new Map()
    for (const c of classes || []) {
      const parsed = parseLocalTimestamp(c.event_timestamp_local)
      if (!parsed) continue
      const startMin = parsed.hour * 60 + parsed.min
      const item = {
        ...c,
        _parsed: parsed,
        _startMin: startMin,
        _endMin: startMin + (c.duration_minutes || 60),
      }
      if (!map.has(parsed.date)) map.set(parsed.date, [])
      map.get(parsed.date).push(item)
    }
    for (const [, list] of map) layoutLanes(list)
    return map
  }, [classes])

  // Grown to contain whatever is actually scheduled, so an early class is
  // never clipped out of existence. See dayWindow().
  const { startHour, endHour } = useMemo(() => dayWindow(classes), [classes])
  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour],
  )
  const gridHeight = (endHour - startHour) * 60 * PX_PER_MINUTE

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const weekHasToday = days.some(d => toISODate(d) === todayISO)
  const nowMin = useNowMinutes(weekHasToday)
  const nowTop = (nowMin - startHour * 60) * PX_PER_MINUTE
  const showNow = weekHasToday && nowMin >= startHour * 60 && nowMin <= endHour * 60

  return (
    <div className="wg tp-card">
      <div className="wg-scroll">
        <div className="wg-inner">
          {/* Day headers: weekday small, date large; today's date in a red circle. */}
          <div className="wg-row wg-head">
            <div className="wg-corner">{loading && <span className="wg-loading">Loading…</span>}</div>
            {days.map(d => {
              const iso = toISODate(d)
              return (
                <div key={iso} className={`wg-day${iso === todayISO ? ' is-today' : ''}`}>
                  {/* Read from the column's own date, not its index -- the
                      week is anchored on Monday. */}
                  {WEEKDAY_LABELS[d.getDay()]}
                  <span className="wg-day__n">{d.getDate()}</span>
                </div>
              )
            })}
          </div>

          <div className="wg-row">
            {/* Hour gutter */}
            <div className="wg-gutter" style={{ height: gridHeight }}>
              {hours.map(h => (
                <div key={h} className="wg-hour" style={{ top: (h - startHour) * 60 * PX_PER_MINUTE }}>
                  {fmtHour(h)}
                </div>
              ))}
            </div>

            {days.map(d => {
              const iso = toISODate(d)
              const isToday = iso === todayISO
              const dayClasses = byDate.get(iso) || []
              return (
                <div
                  key={iso}
                  className={`wg-col${isToday ? ' is-today' : ''}${onSlotClick ? ' is-click' : ''}`}
                  style={{ height: gridHeight }}
                  onClick={e => {
                    // Only fire for the column itself. Clicks on a class block
                    // stop propagation, so this never double-triggers.
                    if (!onSlotClick || e.target !== e.currentTarget) return
                    const y = e.clientY - e.currentTarget.getBoundingClientRect().top
                    onSlotClick({ date: iso, time: slotTimeFromOffset(y, startHour, endHour) })
                  }}
                  title={onSlotClick ? 'Click to add at this time' : undefined}
                >
                  {hours.map(h => (
                    <div key={h} className="wg-line" style={{ top: (h - startHour) * 60 * PX_PER_MINUTE }} />
                  ))}
                  {hours.map(h => (
                    <div key={`h${h}`} className="wg-line wg-line--half" style={{ top: ((h - startHour) * 60 + 30) * PX_PER_MINUTE }} />
                  ))}

                  {dayClasses.map(c => {
                    const top = (c._startMin - startHour * 60) * PX_PER_MINUTE
                    const height = Math.max(22, (c._endMin - c._startMin) * PX_PER_MINUTE - 3)
                    const widthPct = 100 / (c._laneCount || 1)
                    // The "- 30"/"- 60" suffix on split-length classes is dropped
                    // here and shown as a pill instead. Colour keys off the same
                    // trimmed name so both lengths of one class share a colour.
                    const label = displayClassName(c.class_name, c.duration_minutes)
                    const lenLabel = durationLabel(c.duration_minutes)
                    const time = fmtTime12(c._parsed.hour, c._parsed.min)
                    const who = c.instructor_name || 'Unassigned'
                    return (
                      <button
                        key={c.event_id}
                        type="button"
                        onClick={e => { e.stopPropagation(); if (onClassClick) onClassClick(c) }}
                        title={`${label}${lenLabel ? ` (${lenLabel})` : ''} · ${time}${c.instructor_name ? ' · ' + c.instructor_name : ''}`}
                        className={`wg-ev ${colorSlot(label)}`}
                        style={{
                          top: top + 1,
                          height,
                          left: `calc(${(c._laneIndex || 0) * widthPct}% + 3px)`,
                          width: `calc(${widthPct}% - 6px)`,
                        }}
                      >
                        <span className="wg-ev__t">
                          <span className="wg-ev__name">{label}</span>
                          {lenLabel && <span className="wg-ev__len">{lenLabel}</span>}
                        </span>
                        <span className="wg-ev__s">{who} · {time}</span>
                        {/* State reads at a glance: a logged class shows its
                            number, a past unlogged one shows an amber dot. */}
                        {c.headcount != null && <span className="wg-ev__hc">{c.headcount}</span>}
                        {c.is_new && <span className="wg-ev__new">New</span>}
                        {c.needs_attendance && <span className="wg-ev__due" title="Needs an attendance count" />}
                      </button>
                    )
                  })}

                  {isToday && showNow && <div className="wg-now" style={{ top: nowTop }} />}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
