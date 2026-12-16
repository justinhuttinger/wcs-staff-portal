import { useEffect, useState } from 'react'
import { getHomeStaff } from '../../lib/api'

// "Working today": who is on shift (published Operandio shifts) and, for
// managers and up, the sessions on each trainer's own Google Calendar.
const t = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' ', '').toLowerCase()
const span = (a, b) => `${t(a)}–${t(b)}`
const initials = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()

export default function WorkingToday({ slug, showClub = false, compact = false }) {
  const [data, setData] = useState(undefined)
  const [tab, setTab] = useState('shifts')
  const [openTrainer, setOpenTrainer] = useState(null)

  useEffect(() => {
    if (!slug) { setData(null); return }
    let live = true
    setData(undefined)
    getHomeStaff(slug).then(d => live && setData(d)).catch(() => live && setData(null))
    return () => { live = false }
  }, [slug])

  const shifts = data?.shifts || []
  const trainers = data?.trainers
  const onNow = shifts.filter(s => s.state === 'on').length
  const hasTrainerTab = Array.isArray(trainers)
  const sessionCount = hasTrainerTab ? trainers.reduce((n, tr) => n + tr.sessions.length, 0) : 0
  const view = hasTrainerTab ? tab : 'shifts'

  return (
    <section className={`home-card wk${compact ? ' wk--compact' : ''}`}>
      <header className="home-card__head">
        <h2>Working today</h2>
        {data && (
          <span className="wk-sum">{onNow > 0 ? <><i className="wk-dot" />{onNow} on now</> : `${shifts.length} on the roster`}</span>
        )}
      </header>

      {hasTrainerTab && (
        <div className="wk-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={view === 'shifts'} className={view === 'shifts' ? 'is-on' : ''} onClick={() => setTab('shifts')}>
            Staff <span>{shifts.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={view === 'trainers'} className={view === 'trainers' ? 'is-on' : ''} onClick={() => setTab('trainers')}>
            Trainer sessions <span>{sessionCount}</span>
          </button>
        </div>
      )}

      {data === undefined ? (
        <div className="home-skel" aria-hidden="true"><i /><i /><i /></div>
      ) : data === null ? (
        <p className="home-muted">Couldn't load the roster right now.</p>
      ) : view === 'shifts' ? (
        shifts.length === 0 ? (
          <p className="home-muted">{data.errors?.shifts ? "Couldn't reach Operandio right now." : 'Nobody is rostered in Operandio today.'}</p>
        ) : (
          <ul className="wk-list">
            {shifts.map(s => (
              <li key={s.id} className={`wk-row is-${s.state}`}>
                <span className="wk-av" aria-hidden="true">{initials(s.name)}</span>
                <span className="wk-main">
                  <span className="wk-name">{s.name}</span>
                  <span className="wk-meta">{[s.area, showClub && s.club].filter(Boolean).join(' · ') || 'Shift'}</span>
                </span>
                <span className="wk-time">
                  {s.state === 'on' && <span className="wk-on">On now</span>}
                  {span(s.start, s.end)}
                </span>
              </li>
            ))}
          </ul>
        )
      ) : trainers.length === 0 ? (
        <p className="home-muted">
          No trainer sessions on Google Calendar today.
          {data.trainers_without_calendar > 0 && ` ${data.trainers_without_calendar} trainer${data.trainers_without_calendar === 1 ? ' has' : 's have'} no @wcstrength.com account, so their calendar can't be read.`}
        </p>
      ) : (
        <>
          <ul className="wk-list">
            {trainers.map(tr => {
              const next = tr.sessions.find(x => x.state !== 'done')
              const open = openTrainer === tr.name
              return (
                <li key={tr.name} className="wk-trainer">
                  <button type="button" className="wk-row wk-row--btn" aria-expanded={open} onClick={() => setOpenTrainer(open ? null : tr.name)}>
                    <span className="wk-av" aria-hidden="true">{initials(tr.name)}</span>
                    <span className="wk-main">
                      <span className="wk-name">{tr.name}</span>
                      <span className="wk-meta">
                        {tr.sessions.length} session{tr.sessions.length === 1 ? '' : 's'}
                        {next ? ` · ${next.state === 'on' ? 'in one now' : `next ${t(next.start)}`}` : ' · done for the day'}
                        {showClub && tr.club ? ` · ${tr.club}` : ''}
                      </span>
                    </span>
                    <span className={`wk-chev${open ? ' is-open' : ''}`} aria-hidden="true">
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </span>
                  </button>
                  {open && (
                    <ol className="wk-sessions">
                      {tr.sessions.map(x => (
                        <li key={x.id} className={`is-${x.state}`}>
                          <span className="wk-sessions__t">{span(x.start, x.end)}</span>
                          <span className="wk-sessions__n">{x.title}</span>
                          {x.state === 'on' && <span className="wk-on">Now</span>}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              )
            })}
          </ul>
          {data.trainers_without_calendar > 0 && (
            <p className="wk-note">{data.trainers_without_calendar} more trainer{data.trainers_without_calendar === 1 ? '' : 's'} not shown: no @wcstrength.com Google account.</p>
          )}
        </>
      )}
    </section>
  )
}
