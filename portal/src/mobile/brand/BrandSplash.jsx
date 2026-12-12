import { useEffect, useState } from 'react'

// WCS welcome ("Iris"), on a cold open of the app (once per app session:
// closing the app clears sessionStorage, switching screens inside it does not).
//
// Mounted by main.jsx BEFORE the app itself loads, so it is the first thing on
// screen and the app boots underneath it. On the paper ground the logo spins in
// like a coin; once the session has restored (and the spin has had its moment)
// a red circle opens out of the logo to fill the screen, then fades away to
// reveal Home.

const KEY = 'wcs-splash-shown'
const NAME_KEY = 'wcs-splash-name'
const MIN_MS = 1100   // the coin spin, plus a beat
const MAX_MS = 6500   // never hold the app longer than this
const IRIS_MS = 650   // red circle opening
const FADE_MS = 380   // red fading off Home

export function shouldShowSplash() {
  try {
    return !sessionStorage.getItem(KEY)
      && localStorage.getItem('wcs-portal-theme') === 'wcs'
      && !!localStorage.getItem('wcs_token')
  } catch { return false }
}

// Kept for a welcome line on the next cold open; Iris shows the logo only,
// but the app still records it so another style can greet by name.
export function rememberSplashName(first) {
  try { if (first) localStorage.setItem(NAME_KEY, first) } catch { /* private mode */ }
}

export default function BrandSplash({ ready, onDone }) {
  // in -> iris (circle opens) -> out (fades) -> done
  const [phase, setPhase] = useState('in')
  const [minDone, setMinDone] = useState(false)
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ }
    const t1 = setTimeout(() => setMinDone(true), reduce ? 400 : MIN_MS)
    const t2 = setTimeout(() => setPhase(p => (p === 'in' ? 'iris' : p)), MAX_MS)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [reduce])

  // mobile.html painted the page for the first frame; hand it back.
  useEffect(() => () => document.documentElement.classList.remove('wcs-boot'), [])

  useEffect(() => {
    if (phase === 'in' && minDone && ready) setPhase(reduce ? 'out' : 'iris')
  }, [phase, minDone, ready, reduce])

  useEffect(() => {
    if (phase === 'iris') {
      const t = setTimeout(() => setPhase('out'), IRIS_MS)
      return () => clearTimeout(t)
    }
    if (phase === 'out') {
      const t = setTimeout(onDone, FADE_MS)
      return () => clearTimeout(t)
    }
  }, [phase, onDone])

  return (
    <div
      className={`b-splash b-splash--${phase}`}
      aria-hidden="true"
      onClick={() => setPhase(p => (p === 'in' ? 'iris' : p))}
    >
      <img className="b-splash__logo" src="/wcs-logo.png" alt="" />
      <span className="b-splash__iris" />
    </div>
  )
}
