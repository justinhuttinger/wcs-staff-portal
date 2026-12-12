import { useEffect, useRef, useState } from 'react'

// WCS welcome, on a cold open of the app (once per app session: closing the
// app clears sessionStorage, switching screens inside it does not).
//
// Mounted by main.jsx BEFORE the app itself loads, so it is the first thing on
// screen and the app boots underneath it; it waits for `ready` (the session
// restored) as well as its own minimum run, so nobody sees the loader after it.
//
// Ink ground, a red slash cuts across, the logo punches in, WEST COAST /
// STRENGTH rises out of masks, the name lands, a red line runs along the
// bottom while the app loads, then the whole sheet wipes up to reveal Home.

const KEY = 'wcs-splash-shown'
const NAME_KEY = 'wcs-splash-name'
const MIN_MS = 2400
const MAX_MS = 6500

export function shouldShowSplash() {
  try {
    return !sessionStorage.getItem(KEY)
      && localStorage.getItem('wcs-portal-theme') === 'wcs'
      && !!localStorage.getItem('wcs_token')
  } catch { return false }
}

export function rememberSplashName(first) {
  try { if (first) localStorage.setItem(NAME_KEY, first) } catch { /* private mode */ }
}

function savedName() {
  try { return localStorage.getItem(NAME_KEY) || '' } catch { return '' }
}

export default function BrandSplash({ ready, onDone }) {
  const [leaving, setLeaving] = useState(false)
  const [minDone, setMinDone] = useState(false)
  const name = useRef(savedName()).current
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ }
    const t1 = setTimeout(() => setMinDone(true), reduce ? 700 : MIN_MS)
    const t2 = setTimeout(() => setLeaving(true), MAX_MS)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [reduce])

  useEffect(() => { if (minDone && ready) setLeaving(true) }, [minDone, ready])

  // mobile.html painted the page ink for the first frame; hand it back.
  useEffect(() => () => document.documentElement.classList.remove('wcs-boot'), [])

  useEffect(() => {
    if (!leaving) return
    const t = setTimeout(onDone, reduce ? 200 : 620)
    return () => clearTimeout(t)
  }, [leaving, onDone, reduce])

  return (
    <div className={leaving ? 'b-splash b-splash--out' : 'b-splash'} aria-hidden="true" onClick={() => setLeaving(true)}>
      <span className="b-splash__slash" />
      <span className="b-splash__slash b-splash__slash--2" />
      <div className="b-splash__stack">
        <img className="b-splash__logo" src="/wcs-logo.png" alt="" />
        <p className="b-splash__word"><span>West Coast</span></p>
        <p className="b-splash__word b-splash__word--red"><span>Strength</span></p>
        <p className="b-splash__hello">
          {name ? <>Welcome back, <b>{name}</b></> : <>Welcome back</>}
        </p>
      </div>
      <span className={ready ? 'b-splash__load is-ready' : 'b-splash__load'} />
    </div>
  )
}
