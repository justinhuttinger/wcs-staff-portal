import { useEffect, useState } from 'react'

// WCS welcome ("Iris"), on a cold open of the app (once per app session:
// closing the app clears sessionStorage, switching screens inside it does not).
//
// Mounted by main.jsx BEFORE the app itself loads, so it is the first thing on
// screen and the app boots underneath it. The logo pops in with a red ring
// pulsing out of it; once the session has restored, a red circle opens out of
// the logo to fill the screen, then the whole layer fades to reveal Home.
//
// SMOOTHNESS: everything animates only transform and opacity, so it runs on the
// compositor while the app loads on the main thread. The circle opens only
// after Home has painted (two frames plus a beat), never during that mount.

const KEY = 'wcs-splash-shown'
const NAME_KEY = 'wcs-splash-name'
const MIN_MS = 1150   // logo pop and ring, plus a beat
const MAX_MS = 4500   // never hold the app longer than this
const IRIS_MS = 560   // red circle opening
const FADE_MS = 340   // splash fading off Home
const SETTLE_MS = 120 // after Home's first paint, before the circle opens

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
  // mobile.html already painted the logo in place: keep it still (no pop) so
  // the hand-over is seamless, and let the ring do the moving.
  const [painted] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('wcs-boot'))

  useEffect(() => {
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ }
    const t1 = setTimeout(() => setMinDone(true), reduce ? 400 : MIN_MS)
    const t2 = setTimeout(() => setPhase(p => (p === 'in' ? 'iris' : p)), MAX_MS)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [reduce])

  // mobile.html painted the page for the first frame; hand it back.
  useEffect(() => () => document.documentElement.classList.remove('wcs-boot'), [])

  // The logo animates only once its image is decoded, so it never pops in
  // half-drawn on a slow first load.
  const [logoOk, setLogoOk] = useState(false)
  useEffect(() => {
    const img = new Image()
    img.src = '/wcs-logo.png'
    let live = true
    const go = () => { if (live) setLogoOk(true) }
    ;(img.decode ? img.decode() : Promise.resolve()).then(go, go)
    const t = setTimeout(go, 400)
    return () => { live = false; clearTimeout(t) }
  }, [])

  // Wait for Home's first paint before opening the circle: two frames, then a
  // short beat for the main thread to settle.
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (!ready) return
    let t, r2
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => { t = setTimeout(() => setSettled(true), SETTLE_MS) }) })
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); clearTimeout(t) }
  }, [ready])

  useEffect(() => {
    if (phase === 'in' && minDone && settled) setPhase(reduce ? 'out' : 'iris')
  }, [phase, minDone, settled, reduce])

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
      className={`b-splash b-splash--${phase}${logoOk ? ' is-go' : ''}${painted ? ' is-painted' : ''}`}
      aria-hidden="true"
      onClick={() => setPhase(p => (p === 'in' ? 'iris' : p))}
    >
      <span className="b-splash__iris" />
      <span className="b-splash__ring" />
      <img className="b-splash__logo" src="/wcs-logo.png" alt="" decoding="async" />
    </div>
  )
}
