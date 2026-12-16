import { useEffect, useState } from 'react'
import { getHomeWins } from '../../lib/api'

// Today's sales across every club. Seller and club only, never the member.
// Refreshes every two minutes while Home is open.
const ago = iso => {
  if (!iso) return 'Today'
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (m < 1) return 'Just now'
  if (m < 60) return `${m}m ago`
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default function WinsFeed({ limit = 8 }) {
  const [data, setData] = useState(undefined)
  const [more, setMore] = useState(false)

  useEffect(() => {
    let live = true
    const pull = () => getHomeWins().then(d => live && setData(d)).catch(() => live && setData(v => (v === undefined ? null : v)))
    pull()
    const id = setInterval(pull, 120000)
    return () => { live = false; clearInterval(id) }
  }, [])

  const wins = data?.wins || []
  const shown = more ? wins : wins.slice(0, limit)
  const lead = data?.clubs?.[0]

  return (
    <section className="home-card wins">
      <header className="home-card__head">
        <h2>Wins today</h2>
        {data && data.total > 0 && <span className="wins-total">{data.total}</span>}
      </header>
      {lead && (
        <p className="wins-lead">
          <span className="wins-lead__club">{lead.name}</span> leads with {lead.memberships + lead.pt} sale{lead.memberships + lead.pt === 1 ? '' : 's'}
        </p>
      )}
      {data === undefined ? (
        <div className="home-skel" aria-hidden="true"><i /><i /></div>
      ) : data === null ? (
        <p className="home-muted">Couldn't load today's wins.</p>
      ) : wins.length === 0 ? (
        <p className="home-muted">No sales logged yet today. First one's yours.</p>
      ) : (
        <>
          <ul className="wins-list">
            {shown.map(w => (
              <li key={w.id} className={`wins-row wins-row--${w.kind}`}>
                <span className="wins-ic" aria-hidden="true">
                  {w.kind === 'pt' ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11" strokeLinecap="round" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 6 9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  )}
                </span>
                <span className="wins-main">
                  <span className="wins-line"><b>{w.who || (w.kind === 'pt' ? 'A trainer' : 'The front desk')}</b> {w.kind === 'pt' ? 'closed PT' : 'sold a membership'}</span>
                  <span className="wins-meta">{[w.club, w.detail].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="wins-when">{ago(w.at)}</span>
              </li>
            ))}
          </ul>
          {wins.length > limit && (
            <button type="button" className="home-link wins-more" onClick={() => setMore(m => !m)}>
              {more ? 'Show fewer' : `Show all ${wins.length}`}
            </button>
          )}
        </>
      )}
    </section>
  )
}
