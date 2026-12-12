import { useEffect, useState } from 'react'
import { getLeaderboard } from '../../lib/api'
import { LOCATION_NAMES } from '../../config/locations'

// WCS Leaderboard: the same data and controls as MobileLeaderboard (month,
// My Club / All Locations for managers, club picker for multi-club staff),
// laid out like the member app: a podium for the top three, then one white
// card of ranked rows.

const ROLES = ['team_member', 'lead', 'manager', 'corporate', 'admin']
const POINTS = [
  { label: 'Day One', pts: 10 },
  { label: 'Membership', pts: 5 },
  { label: 'Same Day', pts: 5 },
  { label: 'VIP', pts: 2 },
]

function monthKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
function monthLabel(d) { return d.toLocaleString('default', { month: 'long', year: 'numeric' }) }
function title(s) { return String(s || '').replace(/(^|[\s-])\w/g, c => c.toUpperCase()) }

function Chevron({ dir }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" width="18" height="18" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={dir === 'left' ? 'M15 18l-6-6 6-6' : 'M9 6l6 6-6 6'} />
    </svg>
  )
}

function statLine(e) {
  return [
    e.memberships ? `${e.memberships} sales` : null,
    e.day_ones ? `${e.day_ones} D1` : null,
    e.same_day ? `${e.same_day} SD` : null,
    e.vips ? `${e.vips} VIP` : null,
  ].filter(Boolean).join(' · ')
}

export default function BrandLeaderboard({ user }) {
  const staff = user?.staff || {}
  const role = staff.role || ''
  const isManager = ROLES.indexOf(role) >= ROLES.indexOf('manager')
  const allClubs = role === 'admin' || role === 'corporate' || role === 'director'
  const myClubs = (staff.locations || []).map(l => l.name).filter(Boolean)
  const clubs = allClubs ? [...LOCATION_NAMES] : myClubs
  const primary = (staff.locations || []).find(l => l.is_primary)?.name || myClubs[0] || clubs[0] || 'Salem'

  const now = new Date()
  const [month, setMonth] = useState(new Date(now.getFullYear(), now.getMonth(), 1))
  const [view, setView] = useState('club')
  const [club, setClub] = useState(primary.toLowerCase())
  const [state, setState] = useState({ loading: true, data: null, error: null })
  const isCurrent = monthKey(month) === monthKey(now)

  useEffect(() => {
    let live = true
    setState(s => ({ ...s, loading: true, error: null }))
    getLeaderboard({ month: monthKey(month), location_slug: view === 'club' ? club : 'all' })
      .then(data => { if (live) setState({ loading: false, data, error: null }) })
      .catch(err => { if (live) setState({ loading: false, data: null, error: err.message || 'Could not load the leaderboard' }) })
    return () => { live = false }
  }, [month, view, club])

  const { loading, data, error } = state
  const isClub = view === 'club'
  const list = isClub
    ? (data?.rankings || []).map((e, i) => ({
        key: e.staff_id || e.name || i,
        rank: e.rank || i + 1,
        name: e.display_name || e.name || 'Staff',
        meta: statLine(e),
        pts: e.points ?? 0,
        me: e.rank === data?.user_rank,
      }))
    : (data?.locations || []).map((l, i) => ({
        key: l.location || i,
        rank: l.rank || i + 1,
        name: title(l.location || l.name),
        meta: l.top_performer ? `Top: ${l.top_performer}` : `${l.staff_count || 0} on the board`,
        pts: l.total_points ?? 0,
        me: false,
      }))
  const podium = list.slice(0, 3)
  const rest = list.slice(3)
  const me = isClub && data?.user_rank ? list.find(r => r.me) : null
  const ahead = me && me.rank > 1 ? list.find(r => r.rank === me.rank - 1) : null
  const meLine = !me ? '' : ahead ? `${(ahead.pts - me.pts).toLocaleString()} pts behind ${ahead.name}` : 'Top of the board'

  return (
    <div className="b-lb">
      <header className="b-lb__head">
        <p className="b-eyebrow">{isClub ? title(club) : 'All locations'} · points</p>
        <h1 className="b-display b-lb__title">Leaderboard</h1>
      </header>

      <div className="b-lb__month">
        <button type="button" className="b-icon-btn" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Chevron dir="left" /></button>
        <span className="b-lb__monthlabel">{monthLabel(month)}</span>
        <button type="button" className="b-icon-btn" aria-label="Next month" disabled={isCurrent} onClick={() => !isCurrent && setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Chevron dir="right" /></button>
      </div>

      {isManager && (
        <div className="b-seg2" role="tablist">
          <button type="button" role="tab" aria-selected={isClub} className={isClub ? 'is-on' : ''} onClick={() => setView('club')}>My club</button>
          <button type="button" role="tab" aria-selected={!isClub} className={!isClub ? 'is-on' : ''} onClick={() => setView('all')}>All locations</button>
        </div>
      )}

      {isClub && clubs.length > 1 && (
        <div className="b-chips">
          {clubs.map(c => (
            <button key={c} type="button" className={c.toLowerCase() === club ? 'b-chip is-on' : 'b-chip'} onClick={() => setClub(c.toLowerCase())}>{c}</button>
          ))}
        </div>
      )}

      {me && (
        <div className="b-lb__me">
          <span className="b-lb__me-rank">{me.rank}</span>
          <span className="b-lb__me-main"><span className="b-eyebrow">Your place</span><span className="b-lb__me-name">{meLine}</span></span>
          <span className="b-lb__me-pts">{me.pts.toLocaleString()}<small>pts</small></span>
        </div>
      )}

      {loading ? (
        <p className="b-card__lede b-lb__state">Loading…</p>
      ) : error ? (
        <p className="b-card__lede b-lb__state">{error}</p>
      ) : list.length === 0 ? (
        <p className="b-card__lede b-lb__state">No points yet this month.</p>
      ) : (
        <>
          <ol className="b-podium">
            {podium.map(p => (
              <li key={p.key} className={`b-podium__step b-podium__step--${p.rank}${p.me ? ' is-me' : ''}`}>
                <span className="b-podium__rank">{p.rank}</span>
                <span className="b-podium__name">{p.name}</span>
                <span className="b-podium__pts">{p.pts.toLocaleString()}</span>
              </li>
            ))}
          </ol>
          {rest.length > 0 && (
            <section className="b-card">
              <ol className="b-rows">
                {rest.map(r => (
                  <li key={r.key} className={r.me ? 'b-row b-row--me' : 'b-row'}>
                    <span className="b-row__rank">{r.rank}</span>
                    <span className="b-row__main">
                      <span className="b-row__name">{r.name}</span>
                      {r.meta && <span className="b-row__meta">{r.meta}</span>}
                    </span>
                    <span className="b-row__pts">{r.pts.toLocaleString()}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}

      <p className="b-lb__legend">
        {POINTS.map(p => <span key={p.label}><strong>{p.pts}</strong> {p.label}</span>)}
      </p>
    </div>
  )
}
