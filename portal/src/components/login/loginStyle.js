import { useEffect, useState } from 'react'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'
const CACHE = 'wcs-login-style'      // last answer from the server
const PREVIEW = 'wcs-login-preview'  // this browser only: ?login=new / ?login=classic

// Which sign-in page to show. Admin -> Appearance turns the new one on for
// everyone (app_config login_style). Before that, anyone can preview it on
// their own browser with ?login=new, and go back with ?login=classic.
//
// The last server answer is cached so the page doesn't flash from one design
// to the other on load; the fresh answer replaces it a moment later.
export function useLoginStyle() {
  const [style, setStyle] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('login')
      if (q === 'new') localStorage.setItem(PREVIEW, 'new')
      if (q === 'classic') localStorage.removeItem(PREVIEW)
      if (localStorage.getItem(PREVIEW) === 'new') return 'new'
      // The new page is the base: with no saved answer it shows first, and
      // only an explicit 'classic' from the server switches it back.
      return localStorage.getItem(CACHE) === 'classic' ? 'classic' : 'new'
    } catch { return 'new' }
  })
  useEffect(() => {
    let live = true
    let preview = false
    try { preview = localStorage.getItem(PREVIEW) === 'new' } catch { /* private mode */ }
    if (preview) return
    fetch(API_URL + '/public/login-style')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!live || !d) return
        const s = d.style === 'classic' ? 'classic' : 'new'
        try { localStorage.setItem(CACHE, s) } catch { /* private mode */ }
        setStyle(s)
      })
      .catch(() => {})
    return () => { live = false }
  }, [])
  return style
}
