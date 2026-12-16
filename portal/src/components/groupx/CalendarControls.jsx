import { addDays, MONTH_LABELS } from '../../lib/weekGrid'
import './calendar.css'

// Header controls shared by the Group X schedule and Courts & Pools. They sit
// in the ToolPage actions, to the right of the title.

// "Dec 14 – 20", or "Dec 28 – Jan 3" across a month boundary.
export function shortWeekLabel(weekStart) {
  const end = addDays(weekStart, 6)
  const a = `${MONTH_LABELS[weekStart.getMonth()]} ${weekStart.getDate()}`
  const b = weekStart.getMonth() === end.getMonth()
    ? `${end.getDate()}`
    : `${MONTH_LABELS[end.getMonth()]} ${end.getDate()}`
  return `${a} – ${b}`
}

// "‹ Dec 14 – 20 ›". `title` carries the long label (with the year).
export function WeekNav({ weekStart, onPrev, onNext, title }) {
  return (
    <span className="wg-nav" title={title}>
      <button type="button" className="wg-nav__btn" onClick={onPrev} aria-label="Previous week">&lsaquo;</button>
      <b className="wg-nav__lbl">{shortWeekLabel(weekStart)}</b>
      <button type="button" className="wg-nav__btn" onClick={onNext} aria-label="Next week">&rsaquo;</button>
    </span>
  )
}

// One assigned club is a label, not a choice: a lone control invites a click
// that changes nothing. Two or more become a compact select.
export function ClubPicker({ clubs, club, onChange }) {
  if (!clubs || clubs.length <= 1) {
    return club ? <span className="wg-club"><span className="wg-club__dot" />{club.name}</span> : null
  }
  return (
    <label className="wg-club">
      <span className="wg-club__dot" />
      <select aria-label="Club" value={club?.slug || ''}
        onChange={e => onChange(clubs.find(c => c.slug === e.target.value) || null)}>
        {!club && <option value="" disabled>Pick a club</option>}
        {clubs.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </select>
      <span className="wg-club__caret" aria-hidden="true">&#9662;</span>
    </label>
  )
}
