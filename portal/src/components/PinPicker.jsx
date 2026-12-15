import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MAX_PINNED } from '../lib/pinnedTabs'

// The "+" picker behind the pinned shortcuts.
//
// Rendered through a portal to <body> rather than inside the nav: the nav is
// position:sticky, which creates a stacking context, so a panel rendered inside
// it can never escape the nav's own bounds.
//
// The catalog it is handed is already filtered to what this user may reach, so
// nothing here re-checks a role — see PINNABLE in App.jsx. In the WCS theme it
// also carries every report and Analytics report the person can open.

const GROUPS = [
  { key: 'app', label: 'Apps', hint: 'open in a new tab' },
  { key: 'tool', label: 'Tools', hint: 'open in the portal' },
  { key: 'report', label: 'Reports', hint: 'one report, straight away' },
  { key: 'analytics', label: 'Analytics', hint: 'one report, straight away' },
  { key: 'admin', label: 'Admin', hint: 'one admin tool, straight away' },
]

const byLabel = (a, b) => (a.label || '').localeCompare(b.label || '', undefined, { sensitivity: 'base' })

function matches(item, q) {
  if (!q) return true
  const hay = `${item.label || ''} ${item.desc || ''}`.toLowerCase()
  return q.split(/\s+/).filter(Boolean).every(w => hay.includes(w))
}

export default function PinPicker({ catalog, pinned, onToggle, onClose, max = MAX_PINNED }) {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const inputRef = useRef(null)

  // Escape closes, matching every other dismissible surface in the portal.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  useEffect(() => { requestAnimationFrame(() => inputRef.current?.focus()) }, [])

  const full = pinned.length >= max
  const present = GROUPS.filter(g => catalog.some(c => c.kind === g.key))
  const needle = q.trim().toLowerCase()

  const sections = useMemo(() => present
    .filter(g => filter === 'all' || filter === g.key)
    .map(g => ({ ...g, items: catalog.filter(c => c.kind === g.key && matches(c, needle)).sort(byLabel) }))
    .filter(g => g.items.length), [catalog, filter, needle, present])

  const pinnedItems = pinned.map(k => catalog.find(c => c.key === k)).filter(Boolean)
  const kindLabel = (kind) => GROUPS.find(g => g.key === kind)?.label.replace(/s$/, '') || ''

  const row = (item, showKind = false) => {
    const on = pinned.includes(item.key)
    // When the list is full the only useful action left is unpinning.
    const disabled = !on && full
    return (
      <button
        key={item.key}
        type="button"
        disabled={disabled}
        onClick={() => onToggle(item.key)}
        className={`press-pin-row${on ? ' is-on' : ''}`}
        aria-pressed={on}
      >
        <span className="press-pin-row__star" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6">
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z" />
          </svg>
        </span>
        <span className="press-pin-row__text">
          <span className="press-pin-row__label">{item.label}</span>
          {(showKind || item.desc) && (
            <span className="press-pin-row__desc">{showKind ? kindLabel(item.kind) : item.desc}</span>
          )}
        </span>
      </button>
    )
  }

  return createPortal(
    <div className="press-pin-backdrop" onClick={onClose}>
      <div
        className="press-pin-panel pin-picker"
        role="dialog"
        aria-label="Pin a shortcut"
        onClick={e => e.stopPropagation()}
      >
        <div className="press-pin-panel__head">
          <h3>Pin a shortcut</h3>
          <button type="button" onClick={onClose} className="press-pin-panel__close" aria-label="Close">×</button>
        </div>

        <div className="pin-picker__search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            ref={inputRef}
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search apps, tools and reports"
            aria-label="Search"
          />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear search">×</button>}
        </div>

        {present.length > 1 && (
          <div className="pin-picker__tabs" role="tablist" aria-label="Show">
            {[{ key: 'all', label: 'All' }, ...present].map(t => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={filter === t.key}
                className={filter === t.key ? 'is-on' : ''}
                onClick={() => setFilter(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        <p className="press-pin-panel__hint">
          {full ? `That is all ${max}. Unpin one to make room.` : `${pinned.length} of ${max} pinned.`}
        </p>

        <div className="pin-picker__body">
          {pinnedItems.length > 0 && !needle && filter === 'all' && (
            <>
              <p className="press-pin-panel__group">Pinned</p>
              <div className="press-pin-list">{pinnedItems.map(i => row(i, true))}</div>
            </>
          )}
          {sections.map(g => (
            <div key={g.key}>
              <p className="press-pin-panel__group">{g.label} · {g.hint}</p>
              <div className="press-pin-list">{g.items.map(i => row(i))}</div>
            </div>
          ))}
          {sections.length === 0 && <p className="pin-picker__empty">Nothing matches “{q}”.</p>}
        </div>
      </div>
    </div>,
    document.body,
  )
}
