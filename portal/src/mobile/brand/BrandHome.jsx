import { useEffect, useRef, useState } from 'react'
import { useTodayBoard, timeLabel, ordinal } from '../../lib/useTodayBoard'
import useHomeToday from '../../lib/useHomeToday'
import BrandSheet from './BrandSheet'
import { toolGlyph } from '../../lib/toolGlyphs'
import useHomeClubs from '../../lib/useHomeClubs'
import ClubSwitch from '../../components/home/ClubSwitch'
import DayStrip from '../../components/home/DayStrip'
import { queueReceiptFiles } from '../../components/receipts/ReceiptsApp'
import InstancePicker, { openInstance, instanceLabel } from '../../components/InstancePicker'
import { availableInstances } from '../../config/instances'
import WorkingToday from '../../components/home/WorkingToday'
import WinsFeed from '../../components/home/WinsFeed'
import HomeActions from '../../components/home/HomeActions'

// The WCS theme's phone Home, laid out like the member app's: logo and an
// account menu up top, a welcome over the name, six of today's numbers (each
// opens the list behind it), then the rest of the day, the board and tools.

function initials(name) {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')
}

export function AccountMenu({ staff, location, onLogout, current = 'ops' }) {
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const canSwitch = availableInstances(staff).length > 1
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  const name = [staff.first_name, staff.last_name].filter(Boolean).join(' ') || staff.display_name || ''
  return (
    <div className="b-menu" ref={ref}>
      <button
        type="button"
        className="b-icon-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account"
        onClick={() => setOpen(o => !o)}
      >
        {initials(staff.display_name || name)}
      </button>
      {open && (
        <div className="b-menu__pop" role="menu">
          <div className="b-menu__who">
            <span className="b-menu__name">{name}</span>
            <span className="b-menu__meta">{[staff.role && staff.role.replace('_', ' '), location].filter(Boolean).join(' · ')}</span>
          </div>
          {canSwitch && (
            <button type="button" role="menuitem" className="b-menu__item" onClick={() => { setOpen(false); setPicking(true) }}>
              Instance <span className="b-menu__meta" style={{ display: 'inline' }}>· {instanceLabel(current)}</span>
            </button>
          )}
          <button type="button" role="menuitem" className="b-menu__item b-menu__item--danger" onClick={() => { setOpen(false); onLogout() }}>
            Sign out
          </button>
        </div>
      )}
      {picking && <InstancePicker staff={staff} current={current} onClose={() => setPicking(false)} onPick={openInstance} />}
    </div>
  )
}

// Two-tone icon in the tool's own colour on a white circle, like the desktop
// Tools page; a tile with no entry in toolGlyphs keeps its own icon.
export function TileIcon({ label, icon }) {
  const g = toolGlyph(label)
  if (!g) return <span className="b-tile__icon">{icon}</span>
  return (
    <span className="b-tile__icon has-glyph">
      <svg viewBox="0 0 256 256" fill={g.c} aria-hidden="true">
        {g.p.map(([d, faint], i) => <path key={i} d={d} opacity={faint ? 0.2 : undefined} />)}
      </svg>
    </span>
  )
}

export default function BrandHome({ user, tiles, navigate, onLogout, showLeaderboard }) {
  // New → Receipt opens the camera from here (the tap has to be the one that
  // opens it), then Receipts uploads the photo.
  const cameraRef = useRef(null)
  function onCameraPhoto(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    queueReceiptFiles(files)
    navigate('receipts')
  }
  const staff = user?.staff || {}
  const locations = staff.locations || []
  const primary = locations.find(l => l.is_primary) || locations[0] || {}
  const location = primary.name || ''
  const slug = location.toLowerCase()
  // Numbers and today's strip add up every club the person has (all clubs
  // for corporate/admin), with a switch to look at one.
  const hc = useHomeClubs(user)
  const scoped = hc.ready && hc.scopeClubs.length ? hc.scopeClubs : null
  const board = useTodayBoard({ locationId: primary.id, location, clubs: scoped })
  const { rows, leaderboard } = board
  const loading = board.loading || !hc.ready
  const today = useHomeToday(scoped ? scoped.map(c => c.slug).join(',') : (hc.ready ? slug : null))
  const scopeName = hc.label || location
  const [sheet, setSheet] = useState(null)

  const first = (staff.first_name || staff.display_name || '').split(' ')[0]
  const weekday = new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })

  const tourRows = rows.filter(r => r.type === 'tour')
  const dayOneRows = rows.filter(r => r.type === 'dayone')
  const asItems = (list) => list.map(r => ({
    id: r.id,
    name: r.name,
    detail: [timeLabel(r.time), r.who, hc.multi && r.club].filter(Boolean).join(' · '),
  }))

  const myRank = leaderboard?.user_rank || null

  const serverList = (key) => (today && Array.isArray(today[key]) ? today[key] : null)
  const kpis = [
    { key: 'memberships', label: 'Memberships sold', items: serverList('memberships'), empty: 'No memberships sold yet today.' },
    { key: 'day_ones_booked', label: 'Day Ones booked', items: serverList('day_ones_booked'), empty: 'No Day Ones booked yet today.' },
    { key: 'vips', label: 'VIPs collected', items: serverList('vips'), empty: 'No VIPs collected yet today.' },
    { key: 'tours', label: 'Tours today', items: loading ? null : asItems(tourRows), empty: 'No tours on the calendar today.', link: 'calendar' },
    { key: 'dayones', label: 'Day Ones today', items: loading ? null : asItems(dayOneRows), empty: 'No Day Ones on the calendar today.', link: 'calendar' },
    { key: 'pt_sold', label: 'PT sold', items: serverList('pt_sold'), empty: 'No PT sold from Day Ones yet today.', note: 'From Day One outcomes logged as a sale.' },
  ]
  const pending = today === undefined

  return (
    <div className="b-home">
      <header className="b-home__bar">
        <img className="b-home__logo" src="/wcs-logo.png" alt="West Coast Strength" />
        <AccountMenu staff={staff} location={location} onLogout={onLogout} />
      </header>

      <div className="b-home__head">
        <div>
          <p className="b-eyebrow">{weekday}{scopeName ? ` · ${scopeName}` : ''}</p>
          <h1 className="b-display b-home__name">Welcome, {first || 'back'}</h1>
        </div>
        {showLeaderboard && myRank ? (
          <button type="button" className="b-pill b-pill--ink" onClick={() => navigate('leaderboard')}>
            {ordinal(myRank)} place
          </button>
        ) : null}
      </div>

      {hc.clubs.length > 1 && (
        <ClubSwitch className="club-switch--m" clubs={hc.clubs} scope={hc.scope} onChange={hc.setScope} allLabel={hc.clubs.length > 3 ? 'All clubs' : 'All my clubs'} />
      )}

      <section className="b-kpis" aria-label="Today's numbers">
        {kpis.map(k => {
          const value = k.items ? k.items.length : (pending || (loading && (k.key === 'tours' || k.key === 'dayones')) ? '…' : '–')
          return (
            <button key={k.key} type="button" className="b-kpi" onClick={() => setSheet(k)}>
              <span className="b-kpi__v">{value}</span>
              <span className="b-kpi__l">{k.label}</span>
            </button>
          )
        })}
      </section>

      <HomeActions
        location={location}
        clubs={hc.clubs}
        club={hc.scope !== 'all' ? hc.clubs.find(c => c.slug === hc.scope)?.name : null}
        variant="phone"
        extra={[
          tiles.some(t => t.route === 'ticketing') && { key: 'ticket', label: 'New ticket', icon: 'ticket', onClick: () => navigate('ticketing/new') },
          tiles.some(t => t.route === 'receipts') && { key: 'receipt', label: 'Receipt', icon: 'receipt', onClick: () => cameraRef.current?.click() },
        ]}
      />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onCameraPhoto} />

      <section className="b-card">
        <div className="b-card__head">
          <h2 className="b-card__title">Today{hc.multi ? <span className="b-card__scope"> · {scopeName}</span> : null}</h2>
          <button type="button" className="b-link" onClick={() => navigate('calendar')}>Calendar</button>
        </div>
        <DayStrip rows={rows} loading={loading} showClub={hc.multi} onOpen={r => {
          // Hand the tapped appointment's club to the calendar, which opens on it.
          try { if (r?.clubId) sessionStorage.setItem('wcs-cal-club', JSON.stringify({ id: r.clubId, name: r.club })) } catch { /* private mode */ }
          navigate('calendar')
        }} emptyText="Nothing booked yet today." />
      </section>


      <WorkingToday slug={scoped ? scoped.map(c => c.slug).join(',') : (hc.ready ? slug : null)} grouped={hc.multi} />
      <WinsFeed slug={hc.clubs.length > 1 && scoped ? scoped.map(c => c.slug).join(',') : ''} scopeLabel={hc.clubs.length > 1 ? scopeName : 'All clubs'} />

      <section className="b-card">
        <div className="b-card__head"><h2 className="b-card__title">Tools</h2></div>
        <div className="b-tiles">
          {tiles.map(t => (
            <button key={t.route || t.label} type="button" className="b-tile" onClick={() => navigate(t.route)}>
              <TileIcon label={t.label} icon={t.icon} />
              <span className="b-tile__label">{t.label}</span>
              {t.desc && <span className="b-tile__desc">{t.desc}</span>}
            </button>
          ))}
        </div>
      </section>

      {sheet && (
        <BrandSheet
          title={sheet.label}
          eyebrow={`Today${scopeName ? ` · ${scopeName}` : ''}`}
          items={sheet.items}
          empty={sheet.items === null ? "Couldn't load this right now." : sheet.empty}
          note={sheet.note}
          action={sheet.link ? { label: 'Open calendar', onClick: () => { setSheet(null); navigate(sheet.link) } } : null}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  )
}
