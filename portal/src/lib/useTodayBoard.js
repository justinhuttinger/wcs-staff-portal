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

export function useTodayBoard({ locationId, location }) {
  const [state, setState] = useState({ loading: true, rows: [], leaderboard: null })
  const slug = (location || 'salem').toLowerCase()

  useEffect(() => {
    let live = true
    const today = localDateStr()
    Promise.all([
      locationId
        ? getTours({ location_id: locationId, start_date: today, end_date: today }).catch(() => ({ tours: [] }))
        : Promise.resolve({ tours: [] }),
      getDayOneTrackerAppointments({ location_slug: slug, start_date: today, end_date: today }).catch(() => ({ appointments: [] })),
      getLeaderboard({ location_slug: slug }).catch(() => null),
    ]).then(([t, d, lb]) => {
      if (!live) return
      setState({
        loading: false,
        rows: mergeToday(t?.tours, d?.appointments, today),
        leaderboard: lb,
      })
    })
    return () => { live = false }
  }, [locationId, slug])

  return { ...state, rows: withState(state.rows) }
}
