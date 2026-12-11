// Small building blocks shared by the practice CRM screens.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './icons'
import { avatarBg, initials } from './crmData'

// true after `ms` (restarts whenever `key` changes): drives skeleton states.
export function useLoaded(ms, key) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    setDone(false)
    const t = setTimeout(() => setDone(true), ms)
    return () => clearTimeout(t)
  }, [ms, key])
  return done
}

export function useOutside(ref, onOutside, active = true) {
  useEffect(() => {
    if (!active) return undefined
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) onOutside() }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [ref, onOutside, active])
}

export function Avatar({ contact, name, text, size = 24, font = 11, color }) {
  const label = text ?? (contact ? initials(contact) : '?')
  const nm = name ?? (contact ? `${contact.first_name || ''} ${contact.last_name || ''}` : '')
  return (
    <span className="ghl-av" style={{ width: size, height: size, background: label === '?' ? '#f2f4f7' : avatarBg(nm), fontSize: font, lineHeight: `${size}px`, color }}>
      {label}
    </span>
  )
}

export const Sk = ({ w = '100%', h = 12, style, grad }) => <span className={grad ? 'ghl-skg' : 'ghl-sk'} style={{ display: 'block', width: w, height: h, ...style }} />

// A dropdown anchored under its trigger. options: [{ value, label }].
export function Menu({ options, value, onPick, onClose, style, width }) {
  const ref = useRef(null)
  useOutside(ref, onClose)
  const [pending, setPending] = useState(() => Math.max(0, options.findIndex(o => o.value === value)))
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowDown') { e.preventDefault(); setPending(i => Math.min(options.length - 1, i + 1)) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setPending(i => Math.max(0, i - 1)) }
      else if (e.key === 'Enter') { e.preventDefault(); onPick(options[pending].value) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [options, pending, onPick, onClose])
  return (
    <div ref={ref} className="ghl-menu" style={{ width, ...style }} role="listbox">
      {options.map((o, i) => (
        <button key={String(o.value)} type="button" role="option" aria-selected={o.value === value}
          className={`ghl-opt${o.value === value ? ' sel' : ''}${i === pending && o.value !== value ? ' pending' : ''}`}
          onMouseEnter={() => setPending(i)} onClick={() => onPick(o.value)}>
          <span className="trunc">{o.label}</span>
          {o.value === value && <span className="ghl-check"><Icon n="check" size={16} /></span>}
        </button>
      ))}
    </div>
  )
}

// Segmented rail with a sliding capsule (.3s on left and width).
export function Segmented({ items, value, onChange, small, style }) {
  const ref = useRef(null)
  const [cap, setCap] = useState(null)
  useLayoutEffect(() => {
    const el = ref.current?.querySelector(`[data-k="${value}"]`)
    if (el) setCap({ left: el.offsetLeft, width: el.offsetWidth })
  }, [value, items.length])
  return (
    <div ref={ref} className={`ghl-seg${small ? ' sm' : ''}`} style={style} role="tablist">
      {cap && <span className="ghl-seg-cap" style={cap} />}
      {items.map(([k, label]) => (
        <button key={k} data-k={k} type="button" role="tab" aria-selected={k === value} className={k === value ? 'on' : ''} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  )
}

export function Toggle({ on, onChange, label }) {
  return <button type="button" role="switch" aria-checked={!!on} aria-label={label} className={`ghl-tog${on ? ' on' : ''}`} onClick={() => onChange(!on)} />
}
