import { useCallback, useEffect, useState } from 'react'
import { getCalendarToday, getCalendarConnectUrl } from '../../lib/api'

// Today's Google Calendar for the signed-in person, with a Join button on
// anything that has a Google Meet link. Each person connects their Google
// account once; until then the card offers that one button.

function clock(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default function CalendarCard({ compact = false }) {
  const [data, setData] = useState(undefined) // undefined = loading, null = failed
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(() => {
    getCalendarToday().then(setData).catch(() => setData(null))
  }, [])

  useEffect(() => {
    load()
    const refresh = setInterval(load, 5 * 60 * 1000)
    const tick = setInterval(() => setNow(Date.now()), 30 * 1000)
    const onMsg = (e) => { if (e?.data?.type === 'google-calendar-auth') load() }
    window.addEventListener('message', onMsg)
    return () => { clearInterval(refresh); clearInterval(tick); window.removeEventListener('message', onMsg) }
  }, [load])

  async function connect() {
    try {
      const { url } = await getCalendarConnectUrl()
      window.open(url, 'google-calendar', 'width=520,height=640')
    } catch { setData(null) }
  }

  const events = data?.events || []
  // Hide what has already finished, but keep anything still running.
  const pending = events.filter(e => e.all_day || !e.end || new Date(e.end).getTime() > now)
  // Only what's on now and what's next (2 at most), so the card stays small;
  // timed events come before all-day ones.
  const shown = [...pending.filter(e => !e.all_day), ...pending.filter(e => e.all_day)].slice(0, 2)
  const more = pending.length - shown.length

  return (
    <section className={`home-card hcal-card${compact ? ' hcal-card--compact' : ''}`}>
      <header className="home-card__head">
        <h2>Your calendar</h2>
        {data?.connected && (
          <a className="home-link" href="https://calendar.google.com/calendar/r/day" target="_blank" rel="noopener noreferrer">Open Google Calendar ↗</a>
        )}
      </header>
      {data === undefined ? (
        <div className="home-skel" aria-hidden="true"><i /><i /></div>
      ) : data === null ? (
        <p className="home-muted">Couldn’t load your calendar right now.</p>
      ) : !data.connected ? (
        <div className="hcal-connect">
          <p>See today’s meetings here and join Google Meet in one click.</p>
          <button type="button" className="hcal-btn hcal-btn--ink" onClick={connect}>Connect Google Calendar</button>
        </div>
      ) : shown.length === 0 ? (
        <p className="home-muted">{events.length ? 'Nothing else on your calendar today.' : 'Nothing on your calendar today.'}</p>
      ) : (
        <ol className="hcal-list">
          {shown.map(e => {
            const start = e.start ? new Date(e.start).getTime() : 0
            const live = !e.all_day && start <= now
            const soon = !e.all_day && !live && start - now < 15 * 60 * 1000
            return (
              <li key={e.id} className={`hcal-ev${live ? ' is-live' : ''}`}>
                <span className="hcal-ev__time">
                  {e.all_day ? 'All day' : <>{clock(e.start)}<i>{clock(e.end)}</i></>}
                </span>
                <span className="hcal-ev__main">
                  <a className="hcal-ev__title" href={e.html_link || undefined} target="_blank" rel="noopener noreferrer">{e.title}</a>
                  <span className="hcal-ev__meta">
                    {live ? 'Happening now' : soon ? 'Starting soon' : e.meet_url ? 'Google Meet' : (e.location || '')}
                  </span>
                </span>
                {e.meet_url && (
                  <a className={`hcal-btn${live || soon ? ' hcal-btn--red' : ''}`} href={e.meet_url} target="_blank" rel="noopener noreferrer">Join</a>
                )}
              </li>
            )
          })}
        </ol>
      )}
      {data?.connected && more > 0 && (
        <a className="hcal-more" href="https://calendar.google.com/calendar/r/day" target="_blank" rel="noopener noreferrer">
          +{more} more later today
        </a>
      )}
    </section>
  )
}
