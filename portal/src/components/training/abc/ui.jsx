// Shared ABC widgets: bootstrap-select dropdown, Bootstrap modal, toastr
// toasts, the grey page blocker + loading ring, and the currency-masked input.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Glyph } from './icons'

// ---- bootstrap-select ----
// options: [{ value, label }]. size = rows visible before the list scrolls.
// The menu is portalled to <body> (like ABC's data-container="body") so grid
// cells and modals never clip it.
export function Select({ value, options, onChange, width, size = 6, menuWidth, autoFocus, ariaLabel, className = '', style }) {
  const [open, setOpen] = useState(false)
  const [hot, setHot] = useState(-1)
  const [pos, setPos] = useState(null)
  const btn = useRef(null)
  const menu = useRef(null)
  const idx = options.findIndex(o => o.value === value)
  const label = idx >= 0 ? options[idx].label : ''

  const place = useCallback(() => {
    const r = btn.current.getBoundingClientRect()
    const h = Math.min(options.length, size) * 40 + 2
    const below = window.innerHeight - r.bottom - 7
    const up = below < h && r.top - 7 > below
    setPos({ left: r.left, width: menuWidth || r.width, top: up ? null : r.bottom + 7, bottom: up ? window.innerHeight - r.top + 7 : null, maxHeight: Math.min(options.length, size) * 40 })
  }, [options.length, size, menuWidth])

  const show = () => { place(); setHot(idx); setOpen(true) }
  const close = () => setOpen(false)
  const pick = (o) => { close(); btn.current?.focus(); if (o.value !== value) onChange(o.value) }

  useEffect(() => { if (autoFocus) btn.current?.focus() }, [autoFocus])
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) close() }
    const scroll = (e) => { if (!menu.current?.contains(e.target)) close() }
    document.addEventListener('mousedown', away)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', close)
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', close) }
  }, [open])
  useEffect(() => {
    if (!open || hot < 0) return
    menu.current?.querySelectorAll('li')[hot]?.scrollIntoView({ block: 'nearest' })
  }, [open, hot])

  const onKey = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show() }
      return
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setHot(h => Math.min(options.length - 1, h + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHot(h => Math.max(0, h - 1)) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (options[hot]) pick(options[hot]) }
    else if (e.key === 'Tab') close()
  }

  return (
    <div className={`abc-select ${open ? 'open' : ''} ${className}`} style={{ width, ...style }}>
      <button ref={btn} type="button" className="abc-select-btn" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open}
        onClick={() => (open ? close() : show())} onKeyDown={onKey}>
        <span>{label}</span>
      </button>
      {open && pos && createPortal(
        <div ref={menu} className="abc-menu abc-portal" style={{ left: pos.left, width: pos.width, top: pos.top ?? undefined, bottom: pos.bottom ?? undefined }}>
          <ul role="listbox" style={{ maxHeight: pos.maxHeight }}>
            {options.map((o, i) => (
              <li key={String(o.value)} role="option" aria-selected={i === idx}
                className={`${i === idx ? 'sel' : ''} ${i === hot && i !== idx ? 'hot' : ''}`}
                onMouseDown={e => e.preventDefault()} onClick={() => pick(o)}>{o.label}</li>
            ))}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  )
}

// ---- Bootstrap modal ----
// scope 'main' centres in the page frame (left of Club Check In) like ABC's
// iframe modals; 'window' centres on the whole window (Find Member). The 50%
// backdrop always covers the whole window.
export function Modal({ title, onClose, width = 416, scope = 'main', footer, children, style, label }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && onClose) onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <>
      <div className="abc-backdrop" />
      <div className={`abc-modal-wrap ${scope}`}>
        <div className="abc-modal" role="dialog" aria-label={label || title} style={{ width, ...style }}>
          <div className="abc-modal-head">
            {onClose && <button type="button" className="abc-modal-x" onClick={onClose} aria-label="Close"><Glyph name="cross" /></button>}
            <h5 className="abc-modal-title">{title}</h5>
          </div>
          {children}
          {footer && <div className="abc-modal-foot">{footer}</div>}
        </div>
      </div>
    </>
  )
}

export function Button({ kind = 'secondary', size = 'md', children, ...rest }) {
  return <button type="button" className={`abc-btn ${kind} ${size}`} {...rest}>{children}</button>
}

// ---- grey page blocker + loading ring ----
export function Blocker({ spinner = true }) {
  return (
    <>
      <div className="abc-blocker" />
      {spinner && <div className="abc-wait"><Loading /></div>}
    </>
  )
}

export function Loading({ style }) {
  return (
    <div className="abc-loading" style={style} aria-label="Loading">
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2
        return <i key={i} style={{ transform: `translate(${Math.cos(a) * 22}px, ${Math.sin(a) * 22}px)`, animationDelay: `${-1 + i / 8}s` }} />
      })}
      <span>LOADING</span>
    </div>
  )
}

// ---- toastr ----
// closeButton, bottom-left, preventDuplicates, fadeIn 300ms, timeOut 15s,
// extendedTimeOut 1s after hover, fadeOut 1s. Hover pauses, click closes.
const TOAST_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAYAAACM/rhtAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAExSURBVHgB7ZbREYIwDIZzTsAIjOAI3UA20A10A91AVnAC3IARdANwAkaoKfdz9qlNhcJLvrv/hf41kYYmRIqiKIqyGdbagnVmNazO/njh2ZG2goNXrIHVsk6s0lvb49mU+LqJcsA7AhuBt4T3SmvgAuEIi4Q9BfbcKSc4ti4lOW9vgb0V5QIBysh6F1g3qNvkPyhJzr29Z8QzEvG0rAsJ2ZGcA6uh+TxYhpYGRb6PeCRvsAyVwd/EAk8eqY+EpBzxJqQk2Ie+YCkok7fUn5Kg+1ET8fRQCJfgh5bGXQ3uiqCZZBsi0AmGUP8VXNR5vmAvQBVqdaEEvVaXd7LhAPWMYeFGa+ACxfqy5zXw1rQm3mQzFr3fZVBrJ/TdIesEI0y0wRFOTImfbY7JRVEURVHEfAE+fpWGBA4csAAAAABJRU5ErkJggg=='

export function useToasts() {
  const [toasts, setToasts] = useState([])
  const seq = useRef(0)
  const push = useCallback((text, kind = 'error') => {
    setToasts(ts => (ts.some(t => t.text === text && !t.out) ? ts : [...ts, { id: ++seq.current, text, kind, out: false }]))
  }, [])
  const fade = useCallback((id) => {
    setToasts(ts => ts.map(t => (t.id === id ? { ...t, out: true } : t)))
    setTimeout(() => setToasts(ts => ts.filter(t => t.id !== id)), 1000)
  }, [])
  return { toasts, push, fade }
}

function Toast({ t, onFade }) {
  const timer = useRef(null)
  const [shown, setShown] = useState(false)
  const arm = useCallback((ms) => { clearTimeout(timer.current); timer.current = setTimeout(() => onFade(t.id), ms) }, [onFade, t.id])
  useEffect(() => { const r = requestAnimationFrame(() => setShown(true)); arm(15000); return () => { cancelAnimationFrame(r); clearTimeout(timer.current) } }, [arm])
  return (
    <div role="alert" className={`abc-toast ${t.kind} ${t.out ? 'out' : ''}`}
      style={{ backgroundImage: t.kind === 'error' ? `url(${TOAST_ICON})` : undefined, opacity: t.out ? 0 : shown ? 1 : 0 }}
      onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={() => !t.out && arm(1000)} onClick={() => onFade(t.id)}>
      <button type="button" className="abc-toast-x" aria-label="Close" onClick={(e) => { e.stopPropagation(); onFade(t.id) }} />
      <div>{t.text}</div>
    </div>
  )
}

export function Toasts({ toasts, fade }) {
  if (!toasts.length) return null
  return <div className="abc-toasts">{toasts.map(t => <Toast key={t.id} t={t} onFade={fade} />)}</div>
}

// ---- currency-masked input (Prompt for Extended / Unit Price) ----
// Opens with the whole value selected. Typing "1" shows "1.00" with the caret
// before the decimals; "." moves into the cents; Backspace walks back.
export function MoneyInput({ value, onChange, onEnter, autoFocus, id, style, className = 'abc-input' }) {
  const ref = useRef(null)
  const [m, setM] = useState(() => split(value))
  const caret = useRef(null)
  function split(v) {
    const [i, d] = Number(v || 0).toFixed(2).split('.')
    return { int: i, dec: d, inDec: false, di: 0, fresh: true }
  }
  const text = `${m.int || '0'}.${m.dec}`
  useEffect(() => { if (autoFocus) { ref.current?.focus(); ref.current?.select() } }, [autoFocus])
  useLayoutEffect(() => {
    if (caret.current != null && ref.current) { ref.current.setSelectionRange(caret.current, caret.current); caret.current = null }
  })
  const commit = (n) => {
    setM(n)
    onChange(Number(`${n.int || '0'}.${n.dec}`))
    const intLen = (n.int || '0').length
    caret.current = n.inDec ? intLen + 1 + n.di : intLen
  }
  const onKeyDown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); onEnter && onEnter(); return }
    if (e.ctrlKey || e.metaKey || e.key === 'Tab' || e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') return
    e.preventDefault()
    const el = ref.current
    const all = el && el.selectionStart === 0 && el.selectionEnd === text.length && text.length > 0
    const base = all ? { int: '', dec: '00', inDec: false, di: 0 } : m
    if (/^\d$/.test(e.key)) {
      if (base.inDec) {
        if (base.di >= 2) return
        const dec = base.dec.slice(0, base.di) + e.key + base.dec.slice(base.di + 1)
        commit({ ...base, dec, di: base.di + 1 })
      } else {
        const int = (base.int + e.key).replace(/^0+(?=\d)/, '').slice(0, 7)
        commit({ ...base, int })
      }
    } else if (e.key === '.') {
      commit({ ...base, inDec: true, di: 0 })
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      if (all) return commit({ int: '', dec: '00', inDec: false, di: 0 })
      if (base.inDec && base.di > 0) {
        const di = base.di - 1
        commit({ ...base, dec: base.dec.slice(0, di) + '0' + base.dec.slice(di + 1), di })
      } else if (base.inDec) {
        commit({ ...base, inDec: false })
      } else {
        commit({ ...base, int: base.int.slice(0, -1) })
      }
    }
  }
  return (
    <input ref={ref} id={id} className={className} value={text} placeholder="0.00" inputMode="decimal" style={style}
      onChange={() => {}} onKeyDown={onKeyDown} onFocus={e => e.target.select()} />
  )
}
