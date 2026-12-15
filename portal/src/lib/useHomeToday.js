import { useEffect, useState } from 'react'
import { getHomeToday } from './api'

// The four numbers the calendar does not carry (memberships, Day Ones booked,
// VIPs, PT sold), from /home/today. undefined while loading; null on failure,
// so the boxes show a dash rather than a wrong zero.
export default function useHomeToday(slug) {
  const [data, setData] = useState(undefined)
  useEffect(() => {
    if (!slug) { setData(null); return }
    let live = true
    getHomeToday(slug).then(d => { if (live) setData(d) }).catch(() => { if (live) setData(null) })
    return () => { live = false }
  }, [slug])
  return data
}
