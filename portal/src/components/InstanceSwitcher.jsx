import { useEffect, useRef, useState } from 'react'
import { availableInstances } from '../config/instances'

// Top-right dropdown that moves between portal instances (Operations,
// Marketing). Renders nothing for anyone with only one instance.
export default function InstanceSwitcher({ staff, current, onChange, variant = 'press' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const list = availableInstances(staff)

  useEffect(() => {
    if (!open) return
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [open])

  if (list.length < 2) return null
  const active = list.find(i => i.key === current) || list[0]
  const btnCls = variant === 'photo'
    ? 'border-white/30 bg-white/10 text-white hover:border-white/60'
    : 'border-border bg-surface text-text-primary hover:border-text-muted'

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Switch portal"
        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${btnCls}`}
      >
        <span className={`w-2 h-2 rounded-full ${active.key === 'marketing' ? 'bg-violet-500' : 'bg-wcs-red'}`} aria-hidden="true" />
        {active.label}
        <svg viewBox="0 0 20 20" fill="currentColor" className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z" clipRule="evenodd" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-60 z-[200] rounded-xl border border-border bg-surface shadow-[0_12px_40px_rgba(0,0,0,0.18)] p-1.5">
          <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-[0.8px] text-text-muted">Switch portal</p>
          {list.map(i => (
            <button
              key={i.key}
              role="menuitemradio"
              aria-checked={i.key === active.key}
              type="button"
              onClick={() => { setOpen(false); if (i.key !== active.key) onChange(i.key) }}
              className={`w-full text-left flex items-start gap-2.5 px-2.5 py-2 rounded-lg transition-colors ${i.key === active.key ? 'bg-bg' : 'hover:bg-bg'}`}
            >
              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${i.key === 'marketing' ? 'bg-violet-500' : 'bg-wcs-red'}`} aria-hidden="true" />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-text-primary">{i.label}</span>
                <span className="block text-xs text-text-muted">{i.desc}</span>
              </span>
              {i.key === active.key && <span className="text-wcs-red text-sm" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
