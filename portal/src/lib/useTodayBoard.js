import { useEffect, useState } from 'react'
import { getTours, getDayOneTrackerAppointments, getLeaderboard } from './api'
import { localDateStr, mergeToday, withState } from './todayBoard'

export { localDateStr, mergeToday, withState, greeting, timeLabel, ordinal } from './todayBoard'

// Today's tours and Day Ones for one club, merged into a single time-ordered
// list, plus the club's leaderboard. Feeds the Home screens of the top-nav
// themes (desktop PortalHome, mobile HomeScreen).
//
// Same two reads CalendarView makes for a single day, and the same leaderboard
// read PointsChip makes; nothing here is a new endpoint. Every read degrades to
// empty on failure, so a club with no tours configured still renders a Home.

export function useTodayBoard({ locationId, location, clubs }) {
  const [state, setState] = useState({ loading: true, rows: [], leaderboard: null })
  const slug = (location || 'salem').toLowerCase()
  // Several clubs: today's tours and Day Ones from each, every row tagged with
  // its club. The leaderboard stays the home club's.
  const list = clubs && clubs.length ? clubs : null
  const clubKey = list ? list.map(c => c.id + ':' + c.slug).join('|') : ''

  useEffect(() => {
    let live = true
    const today = localDateStr()
    const targets = list || [{ id: locationId, slug, name: location }]
    const multi = targets.length > 1
    setState(s => ({ ...s, loading: true }))
    Promise.all([
      Promise.all(targets.map(c => Promise.all([
        c.id
          ? getTours({ location_id: c.id, start_date: today, end_date: today }).catch(() => ({ tours: [] }))
          : Promise.resolve({ tours: [] }),
        getDayOneTrackerAppointments({ location_slug: c.slug, start_date: today, end_date: today }).catch(() => ({ appointments: [] })),
      ]).then(([t, d]) => mergeToday(t?.tours, d?.appointments, today)
        .map(r => ({ ...r, id: multi ? c.slug + '-' + r.id : r.id, club: c.name, clubId: c.id }))))),
      getLeaderboard({ location_slug: slug }).catch(() => null),
    ]).then(([parts, lb]) => {
      if (!live) return
      const rows = parts.flat().sort((x, y) => new Date(x.time) - new Date(y.time))
      setState({ loading: false, rows, leaderboard: lb })
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationId, slug, clubKey])

  return { ...state, rows: withState(state.rows) }
}
