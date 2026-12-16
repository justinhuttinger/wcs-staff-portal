import { useState } from 'react'
import Icon, { iconFor } from '../shell/icons'
import AppMark from '../shell/AppMark'
import { useTodayBoard, greeting, timeLabel, ordinal } from '../../lib/useTodayBoard'
import useHomeToday from '../../lib/useHomeToday'
import BrandSheet from '../../mobile/brand/BrandSheet'
import CalendarCard from './CalendarCard'
import WorkingToday from './WorkingToday'
import WinsFeed from './WinsFeed'
import HomeActions from './HomeActions'
import ClubSwitch from './ClubSwitch'
import ClubMenu from './ClubMenu'
import DayStrip from './DayStrip'
import useHomeClubs from '../../lib/useHomeClubs'

// Home for the top-nav themes: the shift at a glance. Today's tours and Day
// Ones, where you stand on the leaderboard, your shortcuts and your apps, with
// search one click away.
//
// One component for Press and Athletic. The only content difference is the
// headline — Press leads with the day and the club, Athletic with your rank —
// and everything else is the same markup dressed by index.css.

function openApp(url) {
  const a = document.createElement('a')
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export default function PortalHome({
  theme,
  user,
  location,
  locationId,
  catalog,
  pins,
  onSearch,
  onSelect,
  onOpenPicker,
  quickActions,
  showLeaderboard = true,
  onOpenCalendar,
  onNewTicket,
}) {
  const wcs = theme === 'wcs'
  // WCS: numbers and today's strip add up every club the person has (all
  // clubs for corporate/admin), with a switch to look at one.
  const hc = useHomeClubs(user)
  const scoped = wcs && hc.ready && hc.scopeClubs.length ? hc.scopeClubs : null
  const { loading: boardLoading, rows, leaderboard } = useTodayBoard({ locationId, location, clubs: scoped })
  const loading = boardLoading || (wcs && !hc.ready)
  const today = useHomeToday(wcs ? (scoped ? scoped.map(c => c.slug).join(',') : (hc.ready ? (location || '').toLowerCase() : null)) : null)
  const scopeName = wcs && hc.label ? hc.label : location
  const [sheet, setSheet] = useState(null)
  const first = (user?.staff?.first_name || user?.staff?.display_name || '').split(' ')[0]
  const now = new Date()
  const weekday = now.toLocaleDateString([], { weekday: 'long' })
  const dateLine = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })

  const tours = rows.filter(r => r.type === 'tour').length
  const dayOnes = rows.filter(r => r.type === 'dayone').length
  const left = rows.filter(r => r.state !== 'past').length

  const rankings = leaderboard?.rankings || []
  const myRank = leaderboard?.user_rank || null
  const myPoints = leaderboard?.user_points || 0
  const leader = rankings[0]
  const gap = myRank && myRank > 1 && leader ? Math.max(0, (leader.points || 0) - myPoints) : 0
  const top = rankings.slice(0, 5)
  const meOutside = myRank && myRank > 5 ? rankings.find(r => r.rank === myRank) : null

  const tools = (catalog || []).filter(c => c.kind !== 'app')
  const apps = (catalog || []).filter(c => c.kind === 'app')
  const shortcuts = (pins && pins.length ? pins : tools.slice(0, 6))

  // WCS: the same six numbers as the phone Home, each opening its list.
  const asItems = (list) => list.map(r => ({ id: r.id, name: r.name, detail: [timeLabel(r.time), r.who, hc.multi && r.club].filter(Boolean).join(' · ') }))
  const serverList = (key) => (today && Array.isArray(today[key]) ? today[key] : null)
  const kpis = [
    { key: 'memberships', label: 'Memberships sold', items: serverList('memberships'), empty: 'No memberships sold yet today.' },
    { key: 'day_ones_booked', label: 'Day Ones booked', items: serverList('day_ones_booked'), empty: 'No Day Ones booked yet today.' },
    { key: 'vips', label: 'VIPs collected', items: serverList('vips'), empty: 'No VIPs collected yet today.' },
    { key: 'tours', label: 'Tours today', items: loading ? null : asItems(rows.filter(r => r.type === 'tour')), empty: 'No tours on the calendar today.', link: 'calendar' },
    { key: 'dayones', label: 'Day Ones today', items: loading ? null : asItems(rows.filter(r => r.type === 'dayone')), empty: 'No Day Ones on the calendar today.', link: 'calendar' },
    { key: 'pt_sold', label: 'PT sold', items: serverList('pt_sold'), empty: 'No PT sold from Day Ones yet today.', note: 'From Day One outcomes logged as a sale.' },
  ]
  const kpiPending = (k) => (['tours', 'dayones'].includes(k.key) ? loading : today === undefined)

  const sub = loading
    ? `${greeting()}, ${first}.`
    : rows.length === 0
      ? `${greeting()}, ${first}. Nothing is booked for today yet.`
      : `${greeting()}, ${first}. ${left} of ${rows.length} appointment${rows.length === 1 ? '' : 's'} still to come today.`

  const athletic = theme === 'athletic'
  const headline = athletic && myRank
    ? (myRank === 1
      ? <>You’re <em>1st</em>.<br />Hold the top.</>
      : <>You’re <em>{ordinal(myRank)}</em>.<br />{gap.toLocaleString()} to the top.</>)
    : wcs
      ? <>Welcome, <em>{first || 'back'}</em></>
      : <>{weekday}<br />at <em>{location || 'your club'}</em></>

  return (
    <div className="home">
      <section className="home-hero">
        <div className="home-hero__text">
          <p className="home-eyebrow">{dateLine}{scopeName ? ` · ${scopeName}` : ''}</p>
          <h1 className="home-title">{headline}</h1>
          <p className="home-sub">{sub}</p>
        </div>
        <div className="home-hero__actions">
          {wcs && hc.clubs.length > 1 && (
            <div className="home-scope">
              <ClubMenu clubs={hc.clubs} scope={hc.scope} onChange={hc.setScope} allLabel={hc.clubs.length > 3 ? 'All clubs' : 'All my clubs'} />
            </div>
          )}
          {/* WCS: the top bar already has search, so the hero keeps just the quick actions. */}
          {!wcs && (
            <button type="button" className="home-search" onClick={onSearch}>
              <Icon name="search" size={20} />
              <span>What do you need?</span>
            </button>
          )}
          {wcs ? (
            <HomeActions
              location={location}
              clubs={hc.clubs}
              club={hc.scope !== 'all' ? hc.clubs.find(c => c.slug === hc.scope)?.name : null}
              extra={[
                catalog?.find(c => c.key === 'tool:ticketing') && { key: 'ticket', label: 'New ticket', icon: 'ticket', onClick: () => (onNewTicket ? onNewTicket() : catalog.find(c => c.key === 'tool:ticketing').open()) },
                catalog?.find(c => c.key === 'tool:receipts') && { key: 'receipt', label: 'Receipt', icon: 'receipt', onClick: () => catalog.find(c => c.key === 'tool:receipts').open() },
              ]}
            />
          ) : quickActions && <div className="home-quick">{quickActions}</div>}
        </div>
      </section>

      {wcs ? (
      <section className="home-stats home-stats--six" aria-label="Today in numbers">
        {kpis.map(k => (
          <button key={k.key} type="button" className="home-stat home-stat--btn" onClick={() => setSheet(k)}>
            <span className="home-stat__label">{k.label}</span>
            <span className="home-stat__value">{kpiPending(k) ? '–' : k.items ? k.items.length : '–'}</span>
            <span className="home-stat__note">See list <Icon name="arrow" size={12} stroke={2} /></span>
          </button>
        ))}
      </section>
      ) : (
      <section className="home-stats" aria-label="Today in numbers">
        <div className="home-stat">
          <span className="home-stat__label">Appointments today</span>
          <span className="home-stat__value">{loading ? '–' : rows.length}</span>
          <span className="home-stat__note">{loading ? '' : `${left} still to come`}</span>
        </div>
        <div className="home-stat">
          <span className="home-stat__label">Tours</span>
          <span className="home-stat__value">{loading ? '–' : tours}</span>
          <span className="home-stat__note">booked today</span>
        </div>
        <div className="home-stat">
          <span className="home-stat__label">Day Ones</span>
          <span className="home-stat__value">{loading ? '–' : dayOnes}</span>
          <span className="home-stat__note">booked today</span>
        </div>
        {showLeaderboard && (
          <button type="button" className="home-stat home-stat--accent" onClick={() => onSelect('leaderboard')}>
            <span className="home-stat__label">Your points</span>
            <span className="home-stat__value">{leaderboard ? myPoints.toLocaleString() : '–'}</span>
            <span className="home-stat__note">
              {myRank ? `${ordinal(myRank)} of ${leaderboard.total_staff || rankings.length} at ${location}` : 'This month'}
            </span>
          </button>
        )}
      </section>
      )}

      <div className={`home-grid${wcs ? ' home-grid--quad' : ''}`}>
        <div className="home-main">
        <section className="home-card home-today">
          <header className="home-card__head">
            <h2>Today{wcs && scopeName ? <span className="home-card__scope"> · {scopeName}</span> : null}</h2>
            <button type="button" className="home-link" onClick={() => onSelect('calendar')}>
              Open calendar <Icon name="arrow" size={14} stroke={2} />
            </button>
          </header>
          {wcs ? (
            <DayStrip rows={rows} loading={loading} showClub={hc.multi} onOpen={r => (onOpenCalendar ? onOpenCalendar(r?.clubId ? { id: r.clubId, name: r.club } : null) : onSelect('calendar'))} emptyText="No tours or Day Ones today." />
          ) : loading ? (
            <div className="home-skel" aria-hidden="true"><i /><i /><i /></div>
          ) : rows.length === 0 ? (
            <div className="home-empty">
              <Icon name="calendar" size={28} />
              <p>No tours or Day Ones today.</p>
            </div>
          ) : (
            <ol className="home-agenda">
              {rows.map(r => (
                <li key={r.id} className={`home-appt is-${r.state}`}>
                  <span className="home-appt__time">{timeLabel(r.time)}</span>
                  <span className="home-appt__dot" aria-hidden="true" />
                  <span className="home-appt__main">
                    <span className="home-appt__name">{r.name}</span>
                    <span className="home-appt__meta">
                      {r.type === 'tour' ? 'Gym tour' : 'Day One'}{r.who ? ` · ${r.who}` : ''}
                    </span>
                  </span>
                  <span className={`home-tag home-tag--${r.type}`}>
                    {r.state === 'live' ? 'Live' : r.state === 'next' ? 'Up next' : r.state === 'past' ? 'Done' : r.type === 'tour' ? 'Tour' : 'Day One'}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
        {wcs && <WorkingToday slug={scoped ? scoped.map(c => c.slug).join(',') : (hc.ready ? (location || '').toLowerCase() : null)} grouped={hc.multi} />}
        </div>

        <div className="home-side">
          {/* WCS Home has no leaderboard card; the Leaderboard page has it. */}
          {showLeaderboard && !wcs && (
            <section className="home-card">
              <header className="home-card__head">
                <h2>Leaderboard</h2>
                <button type="button" className="home-link" onClick={() => onSelect('leaderboard')}>
                  Full board <Icon name="arrow" size={14} stroke={2} />
                </button>
              </header>
              {!leaderboard ? (
                <div className="home-skel" aria-hidden="true"><i /><i /></div>
              ) : top.length === 0 ? (
                <p className="home-muted">No points logged yet this month.</p>
              ) : (
                <ol className="home-board">
                  {[...top, ...(meOutside ? [meOutside] : [])].map(r => (
                    <li key={r.rank + r.name} className={`home-rank${r.rank === myRank ? ' is-me' : ''}`}>
                      <span className="home-rank__n">{r.rank}</span>
                      <span className="home-rank__name">{r.name}</span>
                      <span className="home-rank__pts">{(r.points || 0).toLocaleString()}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          {wcs && <CalendarCard />}
          {wcs && <WinsFeed slug={hc.clubs.length > 1 && scoped ? scoped.map(c => c.slug).join(',') : ''} scopeLabel={hc.clubs.length > 1 ? scopeName : 'All clubs'} />}
          {wcs ? null : (
          <section className="home-card">
            <header className="home-card__head">
              <h2>{pins && pins.length ? 'Your shortcuts' : 'Popular tools'}</h2>
              {onOpenPicker && (
                <button type="button" className="home-link" onClick={onOpenPicker}>
                  {pins && pins.length ? 'Edit' : 'Pin your own'}
                </button>
              )}
            </header>
            <div className="home-shortcuts">
              {shortcuts.map(s => (
                <button
                  key={s.key}
                  type="button"
                  className="home-shortcut"
                  onClick={() => (s.kind === 'app' ? openApp(s.url) : s.open?.())}
                >
                  <span className="home-shortcut__icon">
                    {s.kind === 'app' ? <span className="home-letter">{s.label[0]}</span> : <Icon name={iconFor(s)} size={18} />}
                  </span>
                  <span className="home-shortcut__label">{s.label}</span>
                  {s.badge ? <span className="shell-badge">{s.badge}</span> : null}
                </button>
              ))}
            </div>
          </section>
          )}
        </div>
      </div>

      {apps.length > 0 && (
        <section className="home-apps">
          <header className="home-card__head">
            <h2>Apps</h2>
            <button type="button" className="home-link" onClick={() => onSelect('apps')}>
              All apps <Icon name="arrow" size={14} stroke={2} />
            </button>
          </header>
          <div className="home-apps__row">
            {apps.slice(0, 10).map(a => (
              <a key={a.key} href={a.url} target="_blank" rel="noopener noreferrer" className="home-app" title={a.desc || a.label}>
                {wcs ? <AppMark item={a} className="home-letter" /> : <span className="home-letter">{a.label[0]}</span>}
                <span className="home-app__label">{a.label}</span>
              </a>
            ))}
          </div>
        </section>
      )}
      {sheet && (
        <BrandSheet
          title={sheet.label}
          eyebrow={scopeName ? `Today · ${scopeName}` : 'Today'}
          items={sheet.items}
          empty={sheet.items === null ? "Couldn't load this right now." : sheet.empty}
          note={sheet.note}
          action={sheet.link ? { label: 'Open calendar', onClick: () => { setSheet(null); onSelect(sheet.link) } } : null}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  )
}
