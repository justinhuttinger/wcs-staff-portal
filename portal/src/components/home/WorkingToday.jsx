import { useEffect, useMemo, useState } from 'react'
import { getHomeStaff } from '../../lib/api'

// "Working today": who has a published Operandio shift. One club lists the
// people; several clubs collapse into one row per club (who's on now, how many
// today) that opens to show that club's people, so "all clubs" stays readable.
const t = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' ', '').toLowerCase()
const span = (a, b) => `${t(a)}–${t(b)}`
const initials = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()

function Person({ s }) {
  return (
    <li className={`wk-row is-${s.state}`}>
      <span className="wk-av" aria-hidden="true">{initials(s.name)}</span>
      <span className="wk-main">
        <span className="wk-name">{s.name}</span>
        <span className="wk-meta">{s.area || 'Shift'}</span>
      </span>
      <span className="wk-time">
        {s.state === 'on' && <span className="wk-on">On now</span>}
        {span(s.start, s.end)}
      </span>
    </li>
  )
}

export default function WorkingToday({ slug, grouped = false }) {
  const [data, setData] = useState(undefined)
  const [open, setOpen] = useState(null)

  useEffect(() => {
    if (!slug) { setData(null); return }
    let live = true
    setData(undefined)
    setOpen(null)
    getHomeStaff(slug).then(d => live && setData(d)).catch(() => live && setData(null))
    return () => { live = false }
  }, [slug])

  const shifts = data?.shifts || []
  const onNow = shifts.filter(s => s.state === 'on').length
  const clubs = useMemo(() => {
    const map = new Map()
    for (const s of shifts) {
      const k = s.club_slug || s.club || '—'
      if (!map.has(k)) map.set(k, { key: k, name: s.club || 'Club', people: [] })
      map.get(k).people.push(s)
    }
    return [...map.values()]
      .map(c => ({ ...c, on: c.people.filter(p => p.state === 'on') }))
      .sort((a, b) => b.on.length - a.on.length || a.name.localeCompare(b.name))
  }, [shifts])

  return (
    <section className="home-card wk">
      <header className="home-card__head">
        <h2>Working today</h2>
        {data && shifts.length > 0 && (
          <span className="wk-sum">{onNow > 0 ? <><i className="wk-dot" />{onNow} on now</> : `${shifts.length} rostered`}</span>
        )}
      </header>

      <div className="wk-body">
        {data === undefined ? (
          <div className="home-skel" aria-hidden="true"><i /><i /><i /></div>
        ) : data === null ? (
          <p className="home-muted">Couldn't load the roster right now.</p>
        ) : shifts.length === 0 ? (
          <p className="home-muted">{data.errors?.shifts ? "Couldn't reach Operandio right now." : 'Nobody is rostered in Operandio today.'}</p>
        ) : grouped && clubs.length > 1 ? (
          <ul className="wk-list">
            {clubs.map(c => {
              const isOpen = open === c.key
              return (
                <li key={c.key} className="wk-club">
                  <button type="button" className="wk-club__row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.key)}>
                    <span className="wk-club__name">{c.name}</span>
                    <span className="wk-stack" aria-hidden="true">
                      {(c.on.length ? c.on : c.people).slice(0, 4).map(p => (
                        <span key={p.id} className={`wk-av wk-av--sm${p.state === 'on' ? ' is-on' : ''}`}>{initials(p.name)}</span>
                      ))}
                    </span>
                    <span className="wk-club__count">
                      {c.on.length > 0 ? <b><i className="wk-dot" />{c.on.length} on</b> : <span>none on</span>}
                      <span className="wk-club__of">{c.people.length} today</span>
                    </span>
                    <span className={`wk-chev${isOpen ? ' is-open' : ''}`} aria-hidden="true">
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </span>
                  </button>
                  {isOpen && <ul className="wk-list wk-list--in">{c.people.map(s => <Person key={s.id} s={s} />)}</ul>}
                </li>
              )
            })}
          </ul>
        ) : (
          <ul className="wk-list">{shifts.map(s => <Person key={s.id} s={s} />)}</ul>
        )}
      </div>
    </section>
  )
}
