import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { getHomeWins } from '../../lib/api'

// Today's wins: memberships, PT, Day Ones booked and VIPs added, newest first,
// for the clubs Home is showing (every club when `slug` is empty). Tap one for
// the details. Refreshes every two minutes while Home is open.

const KINDS = {
  membership: { verb: 'sold a membership', title: 'Membership sold', tab: 'Memberships', fallback: 'The front desk' },
  pt: { verb: 'closed PT', title: 'PT sold', tab: 'PT', fallback: 'A trainer' },
  dayone: { verb: 'booked a Day One', title: 'Day One booked', tab: 'Day Ones', fallback: 'Someone' },
  vip: { verb: 'added a VIP', title: 'VIP added', tab: 'VIPs', fallback: 'Someone' },
}
const ICON = {
  membership: 'M20 6 9 17l-5-5',
  pt: 'M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11',
  dayone: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
  vip: 'm12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5Z',
  dayone_appt: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
}
const time = iso => (iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null)
const day = d => (d ? new Date(d + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : '')

function Glyph({ kind }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[kind] || ICON.membership} /></svg>
}

function WinSheet({ win, onClose }) {
  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  const k = KINDS[win.kind]
  const rows = [
    [win.kind === 'pt' ? 'Trainer' : win.kind === 'membership' ? 'Sold by' : win.kind === 'dayone' ? 'Booked by' : 'Added by', win.who || '—'],
    win.person && [win.kind === 'membership' ? 'Member' : 'Client', win.person],
    win.detail && [win.kind === 'membership' ? 'Plan' : win.kind === 'pt' ? 'Package' : 'Details', win.detail],
    ['Club', win.club],
    ['When', time(win.at) ? `Today, ${time(win.at)}` : 'Today (no time from ABC)'],
  ].filter(Boolean)
  return createPortal(
    <div className="b-sheet" role="dialog" aria-modal="true" aria-label={k.title}>
      <button type="button" className="b-sheet__scrim" aria-label="Close" onClick={onClose} />
      <div className="b-sheet__panel wins-sheet">
        <div className="b-sheet__grip" />
        <button type="button" className="b-sheet__x" onClick={onClose} aria-label="Close" title="Close">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
        <div className="b-sheet__head">
          <div className="wins-sheet__head">
            <span className={`wins-ic wins-ic--lg wins-ic--${win.kind}`}><Glyph kind={win.kind} /></span>
            <div>
              <p className="b-eyebrow">{win.club}{time(win.at) ? ` · ${time(win.at)}` : ''}</p>
              <h2 className="b-display b-sheet__title">{k.title}</h2>
            </div>
          </div>
        </div>
        <dl className="wins-dl">
          {rows.map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{v}</dd></div>)}
        </dl>
        {win.related?.length > 0 && (
          <>
            <p className="wins-sheet__h">Also</p>
            <ul className="wins-rel">
              {win.related.map((r, i) => (
                <li key={i}>
                  <span className={`wins-ic wins-ic--${r.kind === 'dayone_appt' ? 'dayone' : r.kind}`}><Glyph kind={r.kind} /></span>
                  <span>
                    <b>{r.kind === 'dayone_appt' ? `Day One ${day(r.date)}` : `${r.label} today`}</b>
                    <span className="wins-rel__m">
                      {[r.who && (r.kind === 'dayone_appt' ? `with ${r.who}` : `by ${r.who}`), time(r.at), r.outcome && String(r.outcome).replace(/_/g, ' ')].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        {!win.person && <p className="b-sheet__note">Member details show for your own clubs.</p>}
      </div>
    </div>,
    document.body
  )
}

export default function WinsFeed({ slug = '', scopeLabel = '' }) {
  const [data, setData] = useState(undefined)
  const [kind, setKind] = useState('all')
  const [open, setOpen] = useState(null)

  useEffect(() => {
    let live = true
    setData(undefined)
    const pull = () => getHomeWins(slug).then(d => live && setData(d)).catch(() => live && setData(v => (v === undefined ? null : v)))
    pull()
    const id = setInterval(pull, 120000)
    return () => { live = false; clearInterval(id) }
  }, [slug])

  const wins = data?.wins || []
  const counts = data?.counts || {}
  const shown = kind === 'all' ? wins : wins.filter(w => w.kind === kind)
  const lead = !slug.includes(',') && slug ? null : data?.clubs?.[0]

  return (
    <section className="home-card wins">
      <header className="home-card__head">
        <h2>Wins today{scopeLabel ? <span className="home-card__scope"> · {scopeLabel}</span> : null}</h2>
        {data && data.total > 0 && <span className="wins-total">{data.total}</span>}
      </header>

      {data && data.total > 0 && (
        <div className="wins-tabs" role="tablist" aria-label="Kind of win">
          {['all', 'membership', 'pt', 'dayone', 'vip'].map(k => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? 'is-on' : ''} onClick={() => setKind(k)} disabled={k !== 'all' && !counts[k]}>
              {k === 'all' ? 'All' : KINDS[k].tab}<span>{k === 'all' ? data.total : counts[k] || 0}</span>
            </button>
          ))}
        </div>
      )}

      <div className="wins-body">
        {data === undefined ? (
          <div className="home-skel" aria-hidden="true"><i /><i /><i /></div>
        ) : data === null ? (
          <p className="home-muted">Couldn't load today's wins.</p>
        ) : wins.length === 0 ? (
          <p className="home-muted">No wins logged yet today. First one's yours.</p>
        ) : (
          <>
            {lead && kind === 'all' && <p className="wins-lead"><span className="wins-lead__club">{lead.name}</span> leads with {lead.total}</p>}
            <ul className="wins-list">
              {shown.map(w => (
                <li key={w.id}>
                  <button type="button" className={`wins-row wins-row--${w.kind}`} onClick={() => setOpen(w)}>
                    <span className={`wins-ic wins-ic--${w.kind}`}><Glyph kind={w.kind} /></span>
                    <span className="wins-main">
                      <span className="wins-line"><b>{w.who || KINDS[w.kind].fallback}</b> {KINDS[w.kind].verb}</span>
                      <span className="wins-meta">{[w.club, w.detail].filter(Boolean).join(' · ')}{w.related?.length ? ` · +${w.related.length} more` : ''}</span>
                    </span>
                    <span className="wins-when">{time(w.at) || 'Today'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {open && <WinSheet win={open} onClose={() => setOpen(null)} />}
    </section>
  )
}
