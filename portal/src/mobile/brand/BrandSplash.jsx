import { useEffect, useState } from 'react'

// WCS welcome ("Red sweep"), on a cold open of the app (once per app session:
// closing the app clears sessionStorage, switching screens inside it does not).
//
// Mounted by main.jsx BEFORE the app itself loads, so it is the first thing on
// screen and the app boots underneath it. The logo sits still; once the session
// has restored, a red panel sweeps in from the left over the logo and carries on
// off the right, uncovering Home.
//
// SMOOTHNESS: everything animates only transform and opacity, so it runs on the
// compositor while the app loads on the main thread. The sweep starts only
// after Home has painted (two frames plus a beat), never during that mount.

const KEY = 'wcs-splash-shown'
const NAME_KEY = 'wcs-splash-name'
const MIN_MS = 900    // logo on screen, plus a beat
const MAX_MS = 4500   // never hold the app longer than this
const COVER_MS = 440  // red panel sweeping in over the logo
const UNCOVER_MS = 480 // red panel carrying on off the right
const FADE_MS = 340   // reduced motion: plain fade off Home
const SETTLE_MS = 120 // after Home's first paint, before the sweep starts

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
  // in -> cover (red sweeps in) -> uncover (red sweeps off) -> done; reduced motion: in -> out (fade)
  const [phase, setPhase] = useState('in')
  const [minDone, setMinDone] = useState(false)
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  // mobile.html already painted the logo in place: keep it still (no pop) so
  // the hand-over is seamless.
  const [painted] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('wcs-boot'))

  useEffect(() => {
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ }
    const t1 = setTimeout(() => setMinDone(true), reduce ? 400 : MIN_MS)
    const t2 = setTimeout(() => setPhase(p => (p === 'in' ? (reduce ? 'out' : 'cover') : p)), MAX_MS)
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
    if (phase === 'in' && minDone && settled) setPhase(reduce ? 'out' : 'cover')
  }, [phase, minDone, settled, reduce])

  // Under the red panel, drop mobile.html's first-frame logo (painted on <body>)
  // so Home is clean when the panel slides off.
  useEffect(() => {
    if (phase === 'uncover' || phase === 'out') document.documentElement.classList.remove('wcs-boot')
  }, [phase])

  useEffect(() => {
    if (phase === 'cover') {
      const t = setTimeout(() => setPhase('uncover'), COVER_MS)
      return () => clearTimeout(t)
    }
    if (phase === 'uncover') {
      const t = setTimeout(onDone, UNCOVER_MS)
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
      onClick={() => setPhase(p => (p === 'in' ? (reduce ? 'out' : 'cover') : p))}
    >
      <span className="b-splash__sweep" />
      <img className="b-splash__logo" src="/wcs-logo.png" alt="" decoding="async" />
    </div>
  )
}
