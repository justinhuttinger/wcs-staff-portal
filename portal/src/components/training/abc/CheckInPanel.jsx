// The right-hand "Club Check In" panel, as in ABC: a last name / barcode box
// and the live feed of check-ins (newest on top) with one pill per alert: red
// warning sign for problems, light-blue bell for messages such as NEED PHOTO or
// a nickname, green / orange for alerts made in those colours.
// Enter with a scanned barcode checks in straight away; anything else opens
// Find Member with the text prefilled and searched; an empty Enter (or the
// magnifier) opens Find Member empty.
import { useEffect, useState } from 'react'
import { clock, fullName, minutesAgo } from './people'
import { Glyph, NoPhoto, SearchIcon } from './icons'
import { alertKind, liveAlerts } from './memberInfo'

const Bell = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3.5a4.5 4.5 0 0 0-4.5 4.5v3.5L4 14h12l-1.5-2.5V8A4.5 4.5 0 0 0 10 3.5zM8.5 16a1.5 1.5 0 0 0 3 0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
)

export function AlertPill({ text, alert }) {
  const kind = alert ? alertKind(alert) : 'danger'
  return (
    <div className={`abc-pill ${kind === 'danger' ? '' : kind}`}>
      {kind === 'info' ? <Bell /> : <Glyph name="warn" />}
      <div>{String(text).toUpperCase()}</div>
    </div>
  )
}

export default function CheckInPanel({ state, onBarcode, onFind, onOpenMember, fresh }) {
  const [query, setQuery] = useState('')
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(t) }, [])
  const byId = Object.fromEntries((state.members || []).map(m => [m.id, m]))

  const submit = () => {
    const q = query.trim()
    setQuery('')
    if (!q) return onFind({})
    const hit = /^\d+$/.test(q) && (state.members || []).find(m => m.barcode === q)
    if (hit) return onBarcode(hit)
    onFind(/^\d+$/.test(q) ? { barcode: q } : { last: q })
  }

  // Newest on top: by time, later entries first on a tie (the seed feed is
  // newest-first, live check-ins are appended).
  const feed = [...(state.checkins || [])].map((c, i) => ({ ...c, i }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.i - a.i)

  return (
    <aside className="abc-cip" aria-label="Club Check In">
      <div className="abc-cip-head">
        <div className="abc-cip-title">Club Check In</div>
        <div className="abc-search">
          <SearchIcon onClick={submit} />
          <input id="checkins-barcode" className="abc-input" value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit() } }}
            placeholder="Enter Last Name or Barcode" aria-label="Enter Last Name or Barcode" autoComplete="off" />
        </div>
      </div>
      <div className="abc-cip-list">
        <div className="abc-cip-cards">
          {feed.map(c => {
            const m = byId[c.member_id]
            if (!m) return null
            return (
              <div key={`${c.i}-${c.member_id}`} className={`abc-ccard ${c.i === fresh ? 'fresh' : ''}`}>
                <NoPhoto size={40} zoom />
                <div className="abc-ccard-body">
                  <div className="abc-ccard-row">
                    <div className="abc-ccard-name" onClick={() => onOpenMember(m.id)}>{fullName(m)}</div>
                    <div className="abc-ccard-time">{clock(c.at)}</div>
                  </div>
                  <div className="abc-ccard-row abc-ccard-sub">
                    <span>{m.membership_type}</span>
                    <span style={{ whiteSpace: 'nowrap', marginLeft: 8 }}>{minutesAgo(c.at)}</span>
                  </div>
                  {liveAlerts(m.alerts).map(a => <AlertPill key={a.i} text={a.text} alert={a} />)}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </aside>
  )
}
