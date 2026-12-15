import { useEffect, useState } from 'react'
import { getHomeToday } from './api'

// The four numbers the calendar does not carry (memberships, Day Ones booked,
// VIPs, PT sold), from /home/today. undefined while loading; null on failure,
// so the boxes show a dash rather than a wrong zero.
// `slug` may be one club or a comma list ("salem,keizer"): the server adds them up.
export default function useHomeToday(slug) {
  const [data, setData] = useState(undefined)
  useEffect(() => {
    if (!slug) { setData(null); return }
    let live = true
    setData(undefined)
    getHomeToday(slug).then(d => { if (live) setData(d) }).catch(() => { if (live) setData(null) })
    return () => { live = false }
  }, [slug])
  return data
}
