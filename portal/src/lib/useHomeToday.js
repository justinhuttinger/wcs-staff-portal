import { useEffect, useState } from 'react'
import { getHomeToday } from './api'
import { readSnapshot, writeSnapshot } from './homeSnapshot'

// The four numbers the calendar does not carry (memberships, Day Ones booked,
// VIPs, PT sold), from /home/today. undefined while loading; null on failure,
// so the boxes show a dash rather than a wrong zero.
// `slug` may be one club or a comma list ("salem,keizer"): the server adds them up.
//
// The last answer for today is drawn straight away from this device, then
// refreshed quietly; a failed refresh keeps the last numbers rather than a dash.
export default function useHomeToday(slug) {
  const id = slug ? 'today:' + slug : null
  const [data, setData] = useState(() => readSnapshot(id))
  useEffect(() => {
    if (!slug) { setData(null); return }
    let live = true
    const snap = readSnapshot(id)
    setData(snap)
    getHomeToday(slug, { silent: snap !== undefined })
      .then(d => { if (!live) return; setData(d); writeSnapshot(id, d) })
      .catch(() => { if (live && snap === undefined) setData(null) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug])
  return data
}
