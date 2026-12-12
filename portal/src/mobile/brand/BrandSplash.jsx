import { useEffect, useState } from 'react'

// Welcome animation on a cold open of the app (once per app session: closing
// the app clears sessionStorage, switching tabs inside it does not). Logo,
// a red sweep and the person's name, then it lifts away to Home.
const KEY = 'wcs-splash-shown'

export function shouldShowSplash() {
  try { return !sessionStorage.getItem(KEY) } catch { return false }
}

export default function BrandSplash({ name, onDone }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const hold = reduce ? 700 : 1700
    const t1 = setTimeout(() => setLeaving(true), hold)
    const t2 = setTimeout(onDone, hold + 450)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [onDone])

  return (
    <div className={leaving ? 'b-splash b-splash--out' : 'b-splash'} onClick={() => { setLeaving(true); setTimeout(onDone, 300) }} aria-hidden="true">
      <img className="b-splash__logo" src="/wcs-logo.png" alt="" />
      <span className="b-splash__bar" />
      <p className="b-splash__eyebrow">Welcome back</p>
      <p className="b-splash__name">{name || 'West Coast Strength'}</p>
    </div>
  )
}
