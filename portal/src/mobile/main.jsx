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
