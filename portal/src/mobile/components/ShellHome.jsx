import { useState } from 'react'
import InstancePicker, { openInstance } from '../../components/InstancePicker'
import { availableInstances } from '../../config/instances'
import { useTodayBoard, greeting, timeLabel, ordinal } from '../../lib/useTodayBoard'

// Phone Home for the top-nav themes (Press and Athletic): the shift first,
// tools second. Same data as the desktop PortalHome (useTodayBoard), laid out
// for one thumb: headline, four numbers, the next appointment as a card you
// can act on, the rest of the day, then the tools as a compact grid.
//
// `tiles` arrives already filtered by HomeScreen's role and tool gates, so this
// file never decides who may see what.

function initials(name) {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')
}

export default function ShellHome({ theme, user, tiles, navigate, onLogout, showLeaderboard }) {
  const staff = user?.staff || {}
  const [picking, setPicking] = useState(false)
  const locations = staff.locations || []
  const primary = locations.find(l => l.is_primary) || locations[0] || {}
  const location = primary.name || ''
  const { loading, rows, leaderboard } = useTodayBoard({ locationId: primary.id, location })

  const first = (staff.first_name || staff.display_name || '').split(' ')[0]
  const now = new Date()
  const dateLine = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  const weekday = now.toLocaleDateString([], { weekday: 'long' })

  const next = rows.find(r => r.state === 'live') || rows.find(r => r.state === 'next')
  const rest = rows.filter(r => r !== next && r.state !== 'past')
  const left = rows.filter(r => r.state !== 'past').length
  const rankings = leaderboard?.rankings || []
  const myRank = leaderboard?.user_rank || null
  const myPoints = leaderboard?.user_points || 0
  const gap = myRank && myRank > 1 && rankings[0] ? Math.max(0, rankings[0].points - myPoints) : 0

  const athletic = theme === 'athletic'
  const title = athletic && myRank && showLeaderboard
    ? <>You’re <em>{ordinal(myRank)}</em>.</>
    : <>{weekday}</>
  const sub = athletic && myRank && showLeaderboard
    ? (myRank === 1 ? 'Top of the board. Hold it.' : `${gap.toLocaleString()} points to first place.`)
    : `${greeting()}, ${first}.`

  return (
    <div className="mh">
      {picking && <InstancePicker staff={staff} current="ops" onClose={() => setPicking(false)} onPick={openInstance} onSignOut={onLogout} />}
      <header className="mh-top">
        <span className="mh-eyebrow">{dateLine}{location ? ` · ${location}` : ''}</span>
        <button type="button" className="mh-avatar" onClick={() => (availableInstances(staff).length > 1 ? setPicking(true) : onLogout())}
          aria-label={availableInstances(staff).length > 1 ? 'Account' : 'Log out'} title={availableInstances(staff).length > 1 ? 'Switch portal or sign out' : 'Log out'}>
          {initials(staff.display_name || staff.first_name)}
        </button>
      </header>

      <h1 className="mh-title">{title}</h1>
      <p className="mh-sub">{sub}</p>

      <section className="mh-stats" aria-label="Today in numbers">
        <div className="mh-stat">
          <span className="mh-stat__v">{loading ? '–' : rows.length}</span>
          <span className="mh-stat__l">Today</span>
        </div>
        <div className="mh-stat">
          <span className="mh-stat__v">{loading ? '–' : rows.filter(r => r.type === 'tour').length}</span>
          <span className="mh-stat__l">Tours</span>
        </div>
        <div className="mh-stat">
          <span className="mh-stat__v">{loading ? '–' : rows.filter(r => r.type === 'dayone').length}</span>
          <span className="mh-stat__l">Day Ones</span>
        </div>
        {showLeaderboard && (
          <button type="button" className="mh-stat mh-stat--accent" onClick={() => navigate('leaderboard')}>
            <span className="mh-stat__v">{leaderboard ? myPoints.toLocaleString() : '–'}</span>
            <span className="mh-stat__l">{myRank ? `Points · ${ordinal(myRank)}` : 'Points'}</span>
          </button>
        )}
      </section>

      {next ? (
        <button type="button" className="mh-next" onClick={() => navigate('calendar')}>
          <span className="mh-next__eyebrow">Up next · {timeLabel(next.time)}</span>
          <span className="mh-next__name">{next.name}</span>
          <span className="mh-next__meta">{next.type === 'tour' ? 'Gym tour' : 'Day One'}{next.who ? ` with ${next.who}` : ''}</span>
          <span className="mh-next__cta">Open in calendar</span>
        </button>
      ) : !loading && (
        <div className="mh-next mh-next--empty">
          <span className="mh-next__name">{rows.length ? 'All done for today' : 'Nothing booked today'}</span>
          <span className="mh-next__meta">{rows.length ? `${rows.length} appointment${rows.length === 1 ? '' : 's'} finished.` : 'New tours and Day Ones show up here.'}</span>
        </div>
      )}

      {rest.length > 0 && (
        <section className="mh-section">
          <h2 className="mh-h">Later today <span>{left - 1}</span></h2>
          <ol className="mh-list">
            {rest.slice(0, 4).map(r => (
              <li key={r.id} className="mh-row">
                <span className="mh-row__t">{timeLabel(r.time)}</span>
                <span className="mh-row__n">{r.name}</span>
                <span className={`mh-row__k mh-row__k--${r.type}`}>{r.type === 'tour' ? 'Tour' : 'Day One'}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="mh-section">
        <h2 className="mh-h">Tools</h2>
        <div className="mh-tiles">
          {tiles.map(t => (
            <button key={t.route || t.label} type="button" className="mh-tile" onClick={() => navigate(t.route)}>
              <span className="mh-tile__i">{t.icon}</span>
              <span className="mh-tile__l">{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      {showLeaderboard && rankings.length > 0 && (
        <section className="mh-section">
          <h2 className="mh-h">Leaderboard</h2>
          <ol className="mh-list mh-list--lb">
            {rankings.slice(0, 3).concat(myRank > 3 ? rankings.filter(r => r.rank === myRank) : []).map(r => (
              <li key={r.rank + r.name} className={`mh-row${r.rank === myRank ? ' is-me' : ''}`}>
                <span className="mh-row__t">{r.rank}</span>
                <span className="mh-row__n">{r.name}</span>
                <span className="mh-row__p">{(r.points || 0).toLocaleString()}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}
