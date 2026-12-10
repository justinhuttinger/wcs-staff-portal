// The right-hand "Club Check In" panel: search by last name or barcode, pick
// the member, and the live feed of today's check-ins (newest first) with any
// red alert under the name.
import { useState } from 'react'
import { clock, fullName, initials, minutesAgo, searchMembers, swatch } from './people'

function Avatar({ m, alert }) {
  return (
    <div className={`w-10 h-10 rounded-full grid place-items-center text-white text-[13px] font-semibold shrink-0 ${alert ? 'ring-2 ring-[#e53935] ring-offset-1' : ''}`}
      style={{ background: swatch(m.id) }}>
      {initials(m)}
    </div>
  )
}

export function AlertPill({ text }) {
  return (
    <div className="mt-1 inline-flex items-center gap-2 rounded border border-[#f5b5b5] bg-[#fdecec] px-3 py-1 text-[12px] text-[#c62828] uppercase">
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3l10 18H2L12 3zM12 10v5M12 18h.01" /></svg>
      {text}
    </div>
  )
}

export default function CheckInPanel({ state, dispatch, onOpenMember }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const byId = Object.fromEntries(state.members.map(m => [m.id, m]))

  const checkIn = (m, via) => {
    dispatch({ type: 'check_in', member_id: m.id, via })
    setQuery('')
    setResults(null)
    onOpenMember && onOpenMember(m.id, 'attended')
  }

  const search = () => {
    const found = searchMembers(state.members, query)
    if (/^\d+$/.test(query.trim()) && found.length === 1) return checkIn(found[0], 'barcode')
    setResults(found)
  }

  const feed = [...(state.checkins || [])].reverse()

  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="px-6 pt-6 pb-4 border-b border-[#e0e0e0]">
        <h3 className="text-[20px] font-medium text-center mb-5">Club Check In</h3>
        <div className="flex items-center gap-2 rounded border border-[#bdbdbd] px-3 py-2.5 focus-within:border-[#1976d2]">
          <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#616161]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 21l-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z" /></svg>
          <input value={query} onChange={e => { setQuery(e.target.value); setResults(null) }}
            onKeyDown={e => { if (e.key === 'Enter') search() }}
            placeholder="Enter Last Name or Barcode" aria-label="Enter Last Name or Barcode"
            className="flex-1 min-w-0 outline-none bg-transparent text-[14px] placeholder:text-[#9e9e9e]" />
        </div>
        {results && (
          <div className="mt-2 rounded border border-[#e0e0e0] max-h-[260px] overflow-y-auto shadow-sm">
            {results.length === 0 && <div className="px-3 py-3 text-[#757575]">No members found</div>}
            {results.map(m => (
              <button key={m.id} type="button" onClick={() => checkIn(m, 'search')}
                className="w-full text-left px-3 py-2 hover:bg-[#f5f5f5] border-b border-[#f0f0f0] last:border-0">
                <div className="font-medium">{m.last_name}, {m.first_name}</div>
                <div className="text-[12px] text-[#757575]">{m.membership_type} · Barcode {m.barcode} · Born {m.birth_year}</div>
              </button>
            ))}
          </div>
        )}
      </div>
      <ul className="flex-1 overflow-y-auto">
        {feed.map((c, i) => {
          const m = byId[c.member_id]
          if (!m) return null
          const danger = (m.alerts || []).find(a => a.level === 'danger')
          return (
            <li key={`${c.member_id}-${c.at}-${i}`}>
              <button type="button" onClick={() => onOpenMember && onOpenMember(m.id, 'attended')}
                className="w-full text-left flex gap-3 px-6 py-3.5 hover:bg-[#fafafa]">
                <Avatar m={m} alert={!!danger} />
                <div className="min-w-0 flex-1">
                  <div className="flex">
                    <span className="font-bold truncate">{fullName(m)}</span>
                    <span className="ml-auto text-[#1976d2] shrink-0">{clock(c.at)}</span>
                  </div>
                  <div className="flex text-[#757575]">
                    <span className="truncate">{m.membership_type}</span>
                    <span className="ml-auto shrink-0">{minutesAgo(c.at)}</span>
                  </div>
                  {danger && <AlertPill text={danger.text} />}
                </div>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
