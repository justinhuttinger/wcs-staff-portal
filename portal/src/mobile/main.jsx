import React, { useCallback, useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import '../index.css'
import { applyPrefs, getPrefs } from '../lib/theme'
import { loadClubs } from '../config/locations'
import BrandSplash, { shouldShowSplash } from './brand/BrandSplash'
import { restoreNativeSession } from '../lib/nativeSession'

// Same reason as desktop main.jsx: the pre-paint script in mobile.html sets
// --portal-accent from localStorage but not its derived ink, so without this
// the ink stays at the CSS default for the whole session whenever the API is
// unreachable at boot. applyPrefs, not setPrefs, so it never writes to storage
// or fires THEME_EVENT and cannot race hydrateUiPrefs's later pull.
applyPrefs(getPrefs())

// On-screen keyboard: iOS lays the keyboard over the page rather than
// shrinking it, so bottom sheets (an item's count, a quantity) ended up under
// it. --kb holds the keyboard's height; overlays marked .kb-lift sit on top of
// it, and the field being typed in is scrolled into view inside its sheet.
if (typeof window !== 'undefined' && window.visualViewport) {
  const vv = window.visualViewport
  const setKb = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    document.documentElement.style.setProperty('--kb', kb > 80 ? kb + 'px' : '0px')
  }
  vv.addEventListener('resize', setKb)
  vv.addEventListener('scroll', setKb)
  setKb()
  document.addEventListener('focusin', (e) => {
    const el = e.target
    if (!el || !el.matches?.('input, textarea, select') || !el.closest('.kb-lift')) return
    setTimeout(() => { setKb(); el.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, 300)
  })
}

// Renders straight away so the WCS welcome is the first thing on screen; the
// app loads underneath it. The club list still has to be loaded before the app
// is imported: many components build their club lists at import time (see
// config/locations.js).
function Boot() {
  const [App, setApp] = useState(null)
  const [splash, setSplash] = useState(shouldShowSplash)
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setReady(true), [])
  const endSplash = useCallback(() => setSplash(false), [])

  useEffect(() => {
    // In the native app, put back a sign-in iOS cleared from web storage
    // before api.js (imported with the app) reads the tokens.
    restoreNativeSession()
      .then(() => loadClubs())
      .then(() => import('./MobileApp'))
      .then(m => setApp(() => m.default))
  }, [])

  return (
    <>
      {App && <App onReady={onReady} />}
      {splash && <BrandSplash ready={ready} onDone={endSplash} />}
    </>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Boot />
  </React.StrictMode>
)
