import { useEffect, useState } from 'react'
import { getTheme, THEME_EVENT } from './theme'

// True while the WCS theme is on; follows a theme change without a reload.
export default function useIsWcs() {
  const [wcs, setWcs] = useState(() => getTheme() === 'wcs')
  useEffect(() => {
    const on = () => setWcs(getTheme() === 'wcs')
    window.addEventListener(THEME_EVENT, on)
    return () => window.removeEventListener(THEME_EVENT, on)
  }, [])
  return wcs
}
