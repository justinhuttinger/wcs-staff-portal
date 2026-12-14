import { useState } from 'react'
import { brandIconUrl } from '../ToolButton'

// An outside app's logo for the side menu and search. Falls back to the app's
// first letter when the theme is not WCS or the logo cannot load.
export default function AppMark({ item, className }) {
  const [failed, setFailed] = useState(false)
  const wcs = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'wcs'
  const icon = item.icon || String(item.key || '').replace(/^app:/, '')
  const src = wcs && !failed ? brandIconUrl({ icon, label: item.label, url: item.url }) : null
  if (!src) return <span className={className}>{(item.label || '?')[0]}</span>
  return <img className={`${className} is-logo`} src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
}
