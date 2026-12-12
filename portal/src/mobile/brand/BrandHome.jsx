import { useTodayBoard, greeting, timeLabel, ordinal } from '../../lib/useTodayBoard'

// The WCS theme's phone Home, laid out like the member app's: logo and
// account up top, an eyebrow over a big name, one red hero card for the
// thing you open the app to do, then white cards for the rest of the day.
// Same information as the other Homes (useTodayBoard, the gated `tiles`), so
// nobody loses a tool or a number by switching theme.

function initials(name) {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')
}

export default function BrandHome({ user, tiles, navigate, onLogout, showLeaderboard }) {
  const staff = user?.staff || {}
  const locations = staff.locations || []
  const primary = locations.find(l => l.is_primary) || locations[0] || {}
  const location = primary.name || ''
  const { loading, rows, leaderboard } = useTodayBoard({ locationId: primary.id, location })

  const first = (staff.first_name || staff.display_name || '').split(' ')[0]
  const weekday = new Date().toLocaleDateString([], { weekday: 'long' })

  const next = rows.find(r => r.state === 'next')
  const later = rows.filter(r => r !== next && r.state !== 'past')
  const tours = rows.filter(r => r.type === 'tour').length
  const dayOnes = rows.filter(r => r.type === 'dayone').length
  const rankings = leaderboard?.rankings || []
  const myRank = leaderboard?.user_rank || null
  const myPoints = leaderboard?.user_points || 0
  const lbRows = rankings.slice(0, 3).concat(myRank > 3 ? rankings.filter(r => r.rank === myRank) : [])

  return (
    <div className="b-home">
      <header className="b-home__bar">
        <img className="b-home__logo" src="/wcs-logo.png" alt="West Coast Strength" />
        <button type="button" className="b-icon-btn" onClick={onLogout} aria-label="Log out" title="Log out">
          {initials(staff.display_name || staff.first_name)}
        </button>
      </header>

      <div className="b-home__head">
        <div>
          <p className="b-eyebrow">{weekday}{location ? ` · ${location}` : ''}</p>
          <h1 className="b-display b-home__name">{first || 'Welcome'}</h1>
        </div>
        {showLeaderboard && myRank ? (
          <button type="button" className="b-pill b-pill--ink" onClick={() => navigate('leaderboard')}>
            {ordinal(myRank)} place
          </button>
        ) : null}
      </div>

      {/* The hero: the next person through the door. */}
      {next ? (
        <button type="button" className="b-hero" onClick={() => navigate('calendar')}>
          <span className="b-hero__eyebrow">Up next · {timeLabel(next.time)}</span>
          <span className="b-hero__title">{next.name}</span>
          <span className="b-hero__sub">{next.type === 'tour' ? 'Gym tour' : 'Day One'}{next.who ? ` with ${next.who}` : ''}</span>
          <span className="b-hero__cta">Open calendar</span>
        </button>
      ) : (
        <button type="button" className="b-hero" onClick={() => navigate('calendar')}>
          <span className="b-hero__eyebrow">{greeting()}, {first}</span>
          <span className="b-hero__title">{loading ? 'Loading your day' : rows.length ? 'All done today' : 'Nothing booked yet'}</span>
          <span className="b-hero__cta">Open calendar</span>
        </button>
      )}

      <section className="b-card">
        <div className="b-card__head">
          <h2 className="b-card__title">Today</h2>
          <button type="button" className="b-link" onClick={() => navigate('calendar')}>Calendar</button>
        </div>
        <div className="b-stats">
          <div><span className="b-stats__v">{loading ? '–' : rows.length}</span><span className="b-stats__l">Booked</span></div>
          <div><span className="b-stats__v">{loading ? '–' : tours}</span><span className="b-stats__l">Tours</span></div>
          <div><span className="b-stats__v">{loading ? '–' : dayOnes}</span><span className="b-stats__l">Day Ones</span></div>
        </div>
        {later.length > 0 && (
          <ol className="b-rows">
            {later.slice(0, 5).map(r => (
              <li key={r.id} className="b-row">
                <span className="b-row__time">{timeLabel(r.time)}</span>
                <span className="b-row__main">
                  <span className="b-row__name">{r.name}</span>
                  <span className="b-row__meta">{r.type === 'tour' ? 'Tour' : 'Day One'}{r.who ? ` · ${r.who}` : ''}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {showLeaderboard && lbRows.length > 0 && (
        <section className="b-card">
          <div className="b-card__head">
            <h2 className="b-card__title">Leaderboard</h2>
            <button type="button" className="b-link" onClick={() => navigate('leaderboard')}>Full board</button>
          </div>
          <p className="b-card__lede"><strong>{myPoints.toLocaleString()}</strong> points{myRank ? ` · ${ordinal(myRank)} at ${location}` : ''}</p>
          <ol className="b-rows">
            {lbRows.map(r => (
              <li key={r.rank + r.name} className={r.rank === myRank ? 'b-row b-row--me' : 'b-row'}>
                <span className="b-row__rank">{r.rank}</span>
                <span className="b-row__main"><span className="b-row__name">{r.name}</span></span>
                <span className="b-row__pts">{(r.points || 0).toLocaleString()}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="b-card">
        <div className="b-card__head"><h2 className="b-card__title">Tools</h2></div>
        <div className="b-tiles">
          {tiles.map(t => (
            <button key={t.route || t.label} type="button" className="b-tile" onClick={() => navigate(t.route)}>
              <span className="b-tile__icon">{t.icon}</span>
              <span className="b-tile__label">{t.label}</span>
              {t.desc && <span className="b-tile__desc">{t.desc}</span>}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
