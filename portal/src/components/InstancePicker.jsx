import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { availableInstances, saveInstance } from '../config/instances'

// Full-screen "Instance" picker for phones, opened from the account menu.
// Lists every instance this person can use as a big card. onPick(key) is only
// called for an instance other than the current one.
export default function InstancePicker({ staff, current, onPick, onClose, onSignOut }) {
  const list = availableInstances(staff)
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev }
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-[150] bg-bg flex flex-col" role="dialog" aria-modal="true" aria-label="Instance">
      <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),16px)] pb-3 border-b border-border bg-surface">
        <h2 className="text-lg font-bold text-text-primary">Instance</h2>
        <button type="button" onClick={onClose} className="w-9 h-9 rounded-full border border-border text-text-muted text-lg leading-none" aria-label="Close">×</button>
      </div>
      <div className="flex-1 overflow-y-auto p-5 space-y-3">
        {list.map(i => {
          const on = i.key === current
          return (
            <button key={i.key} type="button" aria-current={on ? 'true' : undefined}
              onClick={() => (on ? onClose() : onPick(i.key))}
              className={`w-full text-left flex items-center gap-4 p-5 rounded-2xl border-2 bg-surface transition-colors ${on ? 'border-wcs-red' : 'border-border active:border-text-muted'}`}>
              <span className={`w-12 h-12 rounded-xl shrink-0 flex items-center justify-center text-white text-lg font-bold ${i.key === 'marketing' ? 'bg-violet-500' : 'bg-wcs-red'}`} aria-hidden="true">
                {i.label[0]}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-base font-bold text-text-primary">{i.label}</span>
                <span className="block text-sm text-text-muted">{i.desc}</span>
              </span>
              {on && <span className="text-xs font-semibold text-wcs-red">Current</span>}
            </button>
          )
        })}
      </div>
      {onSignOut && (
        <div className="p-5 pb-[max(env(safe-area-inset-bottom),20px)] border-t border-border bg-surface">
          <button type="button" onClick={onSignOut} className="w-full py-3 rounded-xl border border-wcs-red text-wcs-red font-semibold">Sign out</button>
        </div>
      )}
    </div>,
    document.body,
  )
}

// Phones open Operations in the mobile app; everything else stays on this page.
export const isPhone = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches

export const INSTANCE_EVENT = 'wcs-instance-change'

// Inside the mobile app (/mobile.html) both instances live in the app itself:
// save the choice and tell MobileApp, which re-renders on the new instance.
// Anywhere else, save it and open the portal's home page, which reads it.
export function openInstance(key) {
  saveInstance(key)
  if (typeof window === 'undefined') return
  if (window.location.pathname.startsWith('/mobile')) {
    window.location.hash = 'home'
    window.dispatchEvent(new CustomEvent(INSTANCE_EVENT, { detail: key }))
  } else if (key !== 'ops') window.location.href = '/'
}

export const instanceLabel = (key) => (key === 'marketing' ? 'Marketing' : 'Operations')
