import { useEffect, useState } from 'react'
import ActionPopup from '../ActionPopup'
import { getAppSettings } from '../../lib/api'

// Quick actions on Home: the club's booking forms (tour, Day One, VIP survey,
// set per club in app settings and opened in the same popup as the top-bar
// menu) plus a couple of everyday tools passed in by the caller.
// A form the club hasn't configured is simply left out.

const P = {
  tour: 'M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z',
  dayone: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5 M12 12.75v3m-1.5-1.5h3',
  vip: 'M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z',
  ticket: 'M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 0 1 0 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 0 1 0-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375Z',
  receipt: 'M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z',
}

function Glyph({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      {P[name].split(' M').map((d, i) => <path key={i} strokeLinecap="round" strokeLinejoin="round" d={i ? 'M' + d : d} />)}
    </svg>
  )
}

export function useClubForms(location) {
  const [urls, setUrls] = useState({ tour: null, dayone: null, vip: null })
  useEffect(() => {
    const slug = (location || '').toLowerCase()
    if (!slug) return
    let live = true
    const pull = key => getAppSettings(key).then(s => s[key] || null).catch(() => null)
    Promise.all([pull('tour_url_' + slug), pull('dayone_url_' + slug), pull('vip_url_' + slug)])
      .then(([tour, dayone, vip]) => live && setUrls({ tour, dayone, vip }))
    return () => { live = false }
  }, [location])
  return urls
}

/**
 * @param location  club name, for the per-club form links
 * @param extra     [{ key, label, icon: 'ticket'|'receipt', onClick }]
 */
export default function HomeActions({ location, extra = [], variant = 'desk' }) {
  const urls = useClubForms(location)
  const [popup, setPopup] = useState(null)
  const noVip = (location || '').toLowerCase() === 'milwaukie'
  const items = [
    { key: 'tour', label: 'Book a tour', icon: 'tour', url: urls.tour },
    { key: 'dayone', label: 'Book a Day One', icon: 'dayone', url: urls.dayone },
    { key: 'vip', label: 'Submit a VIP', icon: 'vip', url: noVip ? null : urls.vip },
  ].filter(i => i.url).map(i => ({ ...i, onClick: () => setPopup({ title: i.label, url: i.url }) }))
    .concat(extra.filter(Boolean))

  if (items.length === 0) return null

  return (
    <>
      <nav className={`hq hq--${variant}`} aria-label="Quick actions">
        {items.map((i, n) => (
          <button key={i.key} type="button" className={`hq-btn${n === 0 ? ' is-primary' : ''}`} onClick={i.onClick}>
            <span className="hq-btn__ic"><Glyph name={i.icon} /></span>
            <span className="hq-btn__l">{i.label}</span>
          </button>
        ))}
      </nav>
      {popup && <ActionPopup title={popup.title} url={popup.url} onClose={() => setPopup(null)} />}
    </>
  )
}
