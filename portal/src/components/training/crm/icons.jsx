// Icons for the practice CRM. Recorded icons come verbatim from iconData.js
// (build sheet section 13); EXTRA holds the few the recording did not capture,
// drawn in the same Untitled-UI line style.
import { ICONS, SIDEBAR_SVG } from './iconData'

const EXTRA = {
  bolt: { vb: '0 0 24 24', mode: 'fill', body: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2z"/>' },
  megaphone: { vb: '0 0 24 24', mode: 'fill', body: '<path d="M18 3.5v17l-6.2-3.7H7.5L8.6 21H6.2l-1.4-4.2H4a2 2 0 0 1-2-2V9.2a2 2 0 0 1 2-2h7.8L18 3.5zM20 9.3a3 3 0 0 1 0 5.4V9.3z"/>' },
  bell: { vb: '0 0 24 24', mode: 'fill', body: '<path d="M12 2a6 6 0 0 0-6 6v3.6L4.3 15a1 1 0 0 0 .9 1.5h13.6a1 1 0 0 0 .9-1.5L18 11.6V8a6 6 0 0 0-6-6zm-2.8 16a2.9 2.9 0 0 0 5.6 0H9.2z"/>' },
  help: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3m.1 4h.01"/>' },
  check: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M20 6 9 17l-5-5"/>' },
  dotsH: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"/>' },
  chevUpDown: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>' },
  chevCircleLeft: { vb: '0 0 24 24', mode: 'fill', body: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1.7 5.3a1 1 0 0 1 0 1.4L10.4 12l3.3 3.3a1 1 0 0 1-1.4 1.4l-4-4a1 1 0 0 1 0-1.4l4-4a1 1 0 0 1 1.4 0z"/>' },
  user: ICONS.I09,
  chat: ICONS.I17,
  calendar: ICONS.I16,
  plus: ICONS.I11,
  x: ICONS.I33,
  pin: ICONS.I62,
  copy: ICONS.I69,
  tag: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M8 8h.01M2 5.2v4.47c0 .49 0 .73.06.96.05.2.13.4.24.58.12.2.3.37.64.72l7.67 7.67c1.19 1.19 1.78 1.78 2.47 2a3 3 0 0 0 1.84 0c.69-.22 1.28-.81 2.47-2l2.21-2.21c1.19-1.19 1.78-1.78 2-2.47a3 3 0 0 0 0-1.84c-.22-.69-.81-1.28-2-2.47L11.9 2.94c-.35-.35-.52-.52-.72-.64a2 2 0 0 0-.58-.24C10.38 2 10.13 2 9.64 2H5.2c-1.12 0-1.68 0-2.1.22a2 2 0 0 0-.88.87C2 3.52 2 4.08 2 5.2z"/>' },
  star: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1L12 2z"/>' },
  inbox: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M2 12h5l2 3h6l2-3h5M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6l3.5-7z"/>' },
  funnelLine: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/>' },
  globe: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10zM22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z"/>' },
  store: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M3 9h18M3 9l1.5-5h15L21 9M3 9v11h18V9M9 20v-6h6v6"/>' },
  video: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="m22 8-6 4 6 4V8zM2 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7z"/>' },
  workflow: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9"/>' },
  box: ICONS.I02,
  grid4: { vb: '0 0 24 24', mode: 'stroke', body: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>' },
  listRows: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>' },
  search: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="m21 21-4.35-4.35M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z"/>' },
  gear: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>' },
  chevL: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="m15 18-6-6 6-6"/>' },
  chevR: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="m9 18 6-6-6-6"/>' },
  chevD: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="m6 9 6 6 6-6"/>' },
  dotsV: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM12 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM12 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"/>' },
  sort: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>' },
  userX: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M14 20.5v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M8 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17 13l4 4m0-4-4 4"/>' },
  phone: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>' },
  note: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zM14 2v6h6M16 13H8M16 17H8"/>' },
  checkSq: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="m9 11 3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>' },
  calPlus: { vb: '0 0 24 24', mode: 'stroke', body: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M12 14v4M10 16h4"/>' },
  trash: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14z"/>' },
  link: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>' },
  snippet: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5"/>' },
  upload: { vb: '0 0 24 24', mode: 'stroke', body: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>' },
}

const PROPS = {
  stroke: (sw) => ({ fill: 'none', stroke: 'currentColor', strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round' }),
  fill: () => ({ fill: 'currentColor' }),
  raw: () => ({ fill: 'none' }),
}

export function Icon({ n, size = 16, color, sw = 2, style, className, title }) {
  const ic = ICONS[n] || EXTRA[n]
  if (!ic) return null
  const w = Array.isArray(size) ? size[0] : size
  const h = Array.isArray(size) ? size[1] : size
  return (
    <svg viewBox={ic.vb} width={w} height={h} className={className} aria-hidden={title ? undefined : 'true'} role={title ? 'img' : undefined}
      style={{ color, flexShrink: 0, display: 'block', ...style }} {...PROPS[ic.mode](sw)}
      dangerouslySetInnerHTML={{ __html: ic.body }} />
  )
}

// Sidebar artwork not in the recording (below the fold): drawn white like the rest.
const W = (d, vb = '0 0 21 21') => `<svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="${vb}" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
const MORE_SIDEBAR = {
  sites: W('<rect x="2.5" y="3.5" width="16" height="14" rx="2"/><path d="M2.5 7.5h16M5.5 5.5h.01M7.5 5.5h.01"/>'),
  memberships: W('<path d="M10.5 2.5 3 6.5l7.5 4 7.5-4-7.5-4zM3 10.5l7.5 4 7.5-4M3 14.5l7.5 4 7.5-4"/>'),
  media: W('<rect x="2.5" y="3.5" width="16" height="14" rx="2"/><circle cx="7.5" cy="8.5" r="1.5"/><path d="m18.5 13.5-4-4-9 8"/>'),
  reputation: W('<path d="m10.5 2.5 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8 2.4-4.9z"/>'),
  reporting: W('<path d="M3 18.5h15M5.5 15.5v-5M10.5 15.5v-10M15.5 15.5v-7"/>'),
  marketplace: W('<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="12" y="3" width="6" height="6" rx="1"/><rect x="3" y="12" width="6" height="6" rx="1"/><rect x="12" y="12" width="6" height="6" rx="1"/>'),
  mobile: W('<rect x="5.5" y="2.5" width="10" height="16" rx="2"/><path d="M9.5 15.5h2"/>'),
}

const url = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
const URLS = Object.fromEntries([...Object.entries(SIDEBAR_SVG), ...Object.entries(MORE_SIDEBAR)].map(([k, v]) => [k, url(v)]))

export function SidebarImg({ name }) {
  return <img src={URLS[name]} alt="" width="20" height="20" className="ghl-nav-img" draggable="false" />
}
