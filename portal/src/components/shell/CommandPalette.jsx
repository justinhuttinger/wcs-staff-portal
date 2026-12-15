import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon, { iconFor } from './icons'
import AppMark from './AppMark'

// ⌘K / Ctrl+K search over everything the person can open: the nav
// destinations, every Tool and App they are allowed (the same PINNABLE catalog
// the pin picker uses, so the gates are the same), and Quick Actions.
//
// Apps open through a real <a target=_blank> click, the way the Apps board and
// pinned app tabs do, so the Electron launcher still opens them as launcher
// tabs and the vault can still auto-fill.

function openApp(url) {
  const a = document.createElement('a')
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function score(item, q) {
  if (!q) return 1
  const l = item.label.toLowerCase()
  const d = (item.desc || '').toLowerCase()
  if (l.startsWith(q)) return 3
  if (l.split(/\s+/).some(w => w.startsWith(q))) return 2
  if (l.includes(q) || d.includes(q)) return 1
  // Every word somewhere, in any order: "ticket new hire" still finds it.
  const words = q.split(/\s+/).filter(Boolean)
  if (words.length > 1 && words.every(w => l.includes(w) || d.includes(w))) return 1
  return 0
}

export default function CommandPalette({ open, onClose, destinations, catalog, reports }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => {
    if (open) {
      setQ('')
      setSel(0)
      // After paint, or the portal's input is not in the DOM yet.
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const rank = (arr) => arr
      .map(i => ({ i, s: score(i, needle) }))
      .filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s || a.i.label.localeCompare(b.i.label))
      .map(x => x.i)
    const tools = rank((catalog || []).filter(c => c.kind !== 'app'))
    const apps = rank((catalog || []).filter(c => c.kind === 'app'))
    const go = rank(destinations || [])
    // Reports only once something is typed: there are dozens, and an empty
    // search is for the places people go every day.
    const reporting = needle ? rank((reports || []).filter(r => r.kind === 'report')) : []
    const analytics = needle ? rank((reports || []).filter(r => r.kind === 'analytics')) : []
    const tickets = needle ? rank((reports || []).filter(r => r.kind === 'ticket')) : []
    const admin = needle ? rank((reports || []).filter(r => r.kind === 'admin')) : []
    const list = [
      { title: 'Go to', items: go },
      { title: 'Tools', items: needle ? tools : tools.slice(0, 6) },
      { title: 'Apps', items: needle ? apps : apps.slice(0, 6) },
      { title: 'Reports', items: reporting },
      { title: 'Analytics', items: analytics },
      { title: 'New ticket', items: tickets },
      { title: 'Admin', items: admin },
    ].filter(g => g.items.length)
    // With a search typed, the group holding the closest match comes first, so
    // Enter opens "Membership" for "member" rather than a tool that only
    // mentions members in its description. Ties keep the order above.
    if (!needle) return list
    const best = (g) => score(g.items[0], needle)
    return list.map((g, i) => ({ g, i })).sort((a, b) => best(b.g) - best(a.g) || a.i - b.i).map(x => x.g)
  }, [q, catalog, destinations, reports])

  const flat = groups.flatMap(g => g.items)

  useEffect(() => { setSel(0) }, [q])
  useEffect(() => {
    listRef.current?.querySelector('[data-sel="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  function run(item) {
    if (!item) return
    onClose()
    if (item.kind === 'app' && item.url) openApp(item.url)
    else item.open?.()
  }

  function onKey(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(s + 1, flat.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(s - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); run(flat[sel]) }
    else if (e.key === 'Escape') { e.preventDefault(); onClose() }
  }

  if (!open) return null
  let n = -1
  return createPortal(
    <div className="cmdk-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Search the portal">
        <div className="cmdk__input">
          <Icon name="search" size={20} />
          <input
            ref={inputRef}
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Search tools, apps, reports and pages"
            aria-label="Search"
            aria-controls="cmdk-list"
            aria-activedescendant={flat[sel] ? 'cmdk-' + sel : undefined}
          />
          <kbd>esc</kbd>
        </div>
        <div className="cmdk__list" id="cmdk-list" role="listbox" ref={listRef}>
          {groups.length === 0 && <p className="cmdk__empty">Nothing matches “{q}”.</p>}
          {groups.map(g => (
            <div key={g.title} role="group" aria-label={g.title}>
              <p className="cmdk__group">{g.title}</p>
              {g.items.map(item => {
                n += 1
                const i = n
                return (
                  <button
                    key={item.key}
                    id={'cmdk-' + i}
                    type="button"
                    role="option"
                    aria-selected={i === sel}
                    data-sel={i === sel}
                    className={`cmdk__item${i === sel ? ' is-sel' : ''}`}
                    onMouseMove={() => setSel(i)}
                    onClick={() => run(item)}
                  >
                    <span className="cmdk__icon">
                      {item.kind === 'app'
                        ? <AppMark item={item} className="cmdk__letter" />
                        : <Icon name={iconFor(item)} size={17} />}
                    </span>
                    <span className="cmdk__label">{item.label}</span>
                    {item.desc && <span className="cmdk__desc">{item.desc}</span>}
                    {item.kind === 'app' && <Icon name="external" size={14} className="cmdk__ext" />}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <div className="cmdk__foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> to move</span>
          <span><kbd>↵</kbd> to open</span>
        </div>
      </div>
    </div>,
    document.body,
  )
}
