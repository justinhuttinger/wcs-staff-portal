// Global search overlay (build sheet section 10): Ctrl+K or the sidebar
// Search. Debounced query, spinner + skeleton rows while loading, grouped
// results with <mark> highlights, app pills (Tab cycles), arrow keys + Enter.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons'
import { Sk } from './ui'
import { TIMING, appointmentsFor, fmtDateTime, fullName, highlight, isLead, searchContacts } from './crmData'

const APPS = [
  ['all', 'All', 'I55'], ['contacts', 'Contacts', 'I48'], ['opportunities', 'Opportunities', 'I23'], ['products', 'Products', 'box'],
  ['calendars', 'Calendars', 'I16'], ['funnels', 'Funnels', 'funnelLine'], ['websites', 'Websites', 'globe'], ['stores', 'Stores', 'store'],
  ['webinars', 'Webinars', 'video'], ['workflows', 'Workflows', 'workflow'], ['conversations', 'Conversations', 'I17'],
  ['abc_agreements', 'ABC Agreements', 'I02'], ['abc_event_attendances', 'ABC Event Attendances', 'I02'],
]
const SECTION_ICON = { contacts: 'I48', opportunities: 'I23', calendars: 'I16', conversations: 'I17' }

// Masked like the real overlay: keep the shape, hide most of the value.
const maskEmail = (e) => String(e || '').replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => `${a}${'*'.repeat(Math.min(6, b.length))}${c}`)
const e164 = (p) => (p ? `+1${String(p).replace(/\D/g, '')}` : '')

function Hl({ text, q }) {
  return highlight(text, q).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>))
}

export function searchAll(state, q) {
  const contacts = searchContacts(state.contacts, q)
  const groups = {
    contacts: contacts.slice(0, 50).map(c => ({ key: `c:${c.id}`, id: c.id, title: fullName(c) || '-', sub: [maskEmail(c.email), e164(c.phone)].filter(Boolean).join(' | '), go: { id: c.id, view: 'associations' } })),
    opportunities: contacts.filter(isLead).map(c => ({ key: `o:${c.id}`, id: c.id, title: fullName(c), go: { id: c.id, view: 'opportunities' } })),
    calendars: contacts.flatMap(c => appointmentsFor(c, state.now || new Date().toISOString(), state).upcoming.map(a => ({ key: `a:${a.id}`, id: c.id, title: a.title, sub: `${fmtDateTime(a.at).date} | ${a.status}`, go: { id: c.id, view: 'appointments' } }))),
    conversations: contacts.filter(c => state.conversations.some(cv => cv.contact_id === c.id)).map(c => ({ key: `v:${c.id}`, id: c.id, title: fullName(c), sub: state.conversations.find(cv => cv.contact_id === c.id)?.messages.at(-1)?.body || '', chips: ['SMS'], go: { id: c.id, conversation: true } })),
  }
  return groups
}

export default function GlobalSearch({ state, onClose, onGo }) {
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [loading, setLoading] = useState(false)
  const [app, setApp] = useState('all')
  const [hi, setHi] = useState(0)
  const input = useRef(null)
  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => {
    if (!q.trim()) { setDebounced(''); setLoading(false); return undefined }
    setLoading(true)
    let t2
    const t1 = setTimeout(() => {
      setDebounced(q)
      t2 = setTimeout(() => setLoading(false), TIMING.searchLoad)
    }, TIMING.searchDebounce)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [q])

  const groups = useMemo(() => (debounced.trim() ? searchAll(state, debounced) : null), [state, debounced])
  const counts = groups ? Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length])) : {}
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const shown = groups ? Object.entries(groups).filter(([k, v]) => v.length && (app === 'all' || app === k)) : []
  const flat = shown.flatMap(([, v]) => (app === 'all' ? v.slice(0, 3) : v))
  useEffect(() => { setHi(0) }, [debounced, app])

  const go = (row) => { if (row) { onGo(row.go); onClose() } }
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setHi(i => Math.min(flat.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(i => Math.max(0, i - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (!loading) go(flat[hi]) }
    else if (e.key === 'Tab') { e.preventDefault(); setApp(a => APPS[(APPS.findIndex(x => x[0] === a) + (e.shiftKey ? APPS.length - 1 : 1)) % APPS.length][0]) }
  }

  let idx = -1
  return (
    <div className="ghl-gs" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }} onKeyDown={onKey} role="dialog" aria-label="Global search">
      <div className="ghl-gs-card gs2-search-card">
        <div className="ghl-gs-in">
          <Icon n="I49" size={16} color="#98a2b3" />
          <input ref={input} value={q} onChange={e => setQ(e.target.value)} placeholder="Search contacts, opportunities, calendars and more" aria-label="Search" />
          {loading
            ? <svg className="ghl-spin" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="#667085" strokeWidth="2.5" strokeLinecap="round"><path d="M12 2a10 10 0 0 1 10 10" /></svg>
            : q && <button type="button" aria-label="Clear" onClick={() => { setQ(''); input.current?.focus() }} style={{ color: '#667085' }}><Icon n="I53" size={16} /></button>}
          <button type="button" className="ghl-gs-ai"><Icon n="I04" size={14} color="#fff" /> Ask AI</button>
          <Icon n="I54" size={18} color="#667085" />
        </div>
        <div className="ghl-gs-pills">
          {APPS.map(([k, label, ic]) => (
            <button key={k} type="button" className={`ghl-pill${app === k ? ' on' : ''}`} onClick={() => setApp(k)}>
              <Icon n={ic} size={14} />{label}
              {groups && !loading && (k === 'all' ? <span className="n">{total}</span> : counts[k] != null && <span className="n">{counts[k]}</span>)}
            </button>
          ))}
        </div>
        <div className="ghl-gs-res">
          {loading ? Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="ghl-gs-row" style={{ cursor: 'default' }}>
              <Sk w={32} h={32} style={{ borderRadius: '50%', flexShrink: 0 }} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}><Sk w="60%" h={12} /><Sk w="35%" h={10} /></div>
            </div>
          )) : !groups ? <div className="ghl-gs-msg">Type to search contacts, opportunities, calendars and conversations.</div>
            : shown.length === 0 ? <div className="ghl-gs-msg">No results for &quot;{debounced.trim()}&quot;</div>
              : shown.map(([k, rows]) => (
                <div key={k}>
                  <div className="ghl-gs-sec"><Icon n={SECTION_ICON[k]} size={14} />{k}<span className="n">{rows.length}</span>{app === 'all' && <button type="button" className="all" onClick={() => setApp(k)}>See all</button>}</div>
                  {(app === 'all' ? rows.slice(0, 3) : rows).map(r => {
                    idx += 1
                    const mine = idx
                    return (
                      <div key={r.key} className={`ghl-gs-row${hi === mine ? ' hi' : ''}`} onMouseEnter={() => setHi(mine)} onClick={() => go(r)} role="option" aria-selected={hi === mine}>
                        <span className="ghl-gs-tile"><Icon n={SECTION_ICON[k]} size={16} /></span>
                        <div style={{ minWidth: 0 }}>
                          <div className="ghl-gs-t trunc"><Hl text={r.title} q={debounced.trim()} /></div>
                          {r.sub && <div className="ghl-gs-s trunc">{r.chips && r.chips.map(c => <span key={c} style={{ background: '#f2f4f7', border: '1px solid #e4e7ec', borderRadius: 4, padding: '0 4px', marginRight: 6, font: '500 11px/14px var(--system)' }}>{c}</span>)}{r.sub}</div>}
                        </div>
                        {hi === mine && (
                          <span className="ghl-gs-act">
                            <span className="ghl-gs-ib"><Icon n="I56" size={14} /></span>
                            <span className="ghl-gs-ib"><Icon n="I57" size={14} /></span>
                            <span className="ghl-gs-open">Open <span className="ghl-kbd" style={{ padding: '0 3px' }}>↵</span></span>
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
        </div>
        <div className="ghl-gs-ft">
          <span><span className="ghl-kbd">↑</span><span className="ghl-kbd">↓</span> Navigate</span>
          <span><span className="ghl-kbd">Tab</span> Switch tab</span>
          <span><span className="ghl-kbd">↵</span> Open</span>
          <span><span className="ghl-kbd">ESC</span> Dismiss</span>
          <span className="gs">Global Search</span>
        </div>
      </div>
    </div>
  )
}
