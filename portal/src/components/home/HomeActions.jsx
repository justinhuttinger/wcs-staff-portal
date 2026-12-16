import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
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

const SHORT = { tour: 'Tour', dayone: 'Day One', vip: 'VIP', ticket: 'Ticket', receipt: 'Receipt' }

function Glyph({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      {P[name].split(' M').map((d, i) => <path key={i} strokeLinecap="round" strokeLinejoin="round" d={i ? 'M' + d : d} />)}
    </svg>
  )
}

// Tours book on the website's own page now; Day One and VIP still come from
// each club's form link in app settings.
export const tourUrl = slug => `https://book.westcoaststrength.com/tour/${slug}`

const slugOf = name => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

async function formUrl(kind, slug) {
  if (!slug) return null
  if (kind === 'tour') return tourUrl(slug)
  if (kind === 'vip' && slug === 'milwaukie') return null // Milwaukie doesn't run the VIP survey
  const key = `${kind === 'dayone' ? 'dayone' : 'vip'}_url_${slug}`
  try { return (await getAppSettings(key))[key] || null } catch { return null }
}

export function useClubForms(location) {
  const [urls, setUrls] = useState({ tour: null, dayone: null, vip: null })
  useEffect(() => {
    const slug = slugOf(location)
    if (!slug) return
    let live = true
    Promise.all(['tour', 'dayone', 'vip'].map(k => formUrl(k, slug)))
      .then(([tour, dayone, vip]) => live && setUrls({ tour, dayone, vip }))
    return () => { live = false }
  }, [location])
  return urls
}

// "Which club?" — shown first when the person covers more than one club.
function ClubPick({ title, clubs, onPick, onClose }) {
  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  return createPortal(
    <div className="b-sheet hq-pick" role="dialog" aria-modal="true" aria-label={`${title}: pick a club`}>
      <button type="button" className="b-sheet__scrim" aria-label="Close" onClick={onClose} />
      <div className="b-sheet__panel">
        <div className="b-sheet__grip" />
        <button type="button" className="b-sheet__x" onClick={onClose} aria-label="Close" title="Close">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
        <div className="b-sheet__head">
          <div>
            <p className="b-eyebrow">{title}</p>
            <h2 className="b-display b-sheet__title">Which club?</h2>
          </div>
        </div>
        <div className="hq-pick__list">
          {clubs.map(c => (
            <button key={c.slug} type="button" className="hq-pick__club" onClick={() => onPick(c)}>
              <span>{c.name}</span>
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}

// The phone's "New" sheet: every quick action as a row.
function NewMenu({ items, onPick, onClose }) {
  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  return createPortal(
    <div className="b-sheet hq-pick" role="dialog" aria-modal="true" aria-label="New">
      <button type="button" className="b-sheet__scrim" aria-label="Close" onClick={onClose} />
      <div className="b-sheet__panel">
        <div className="b-sheet__grip" />
        <button type="button" className="b-sheet__x" onClick={onClose} aria-label="Close" title="Close">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
        <div className="b-sheet__head"><div><h2 className="b-display b-sheet__title">New</h2></div></div>
        <div className="hq-menu">
          {items.map(i => (
            <button key={i.key} type="button" className="hq-menu__row" onClick={() => onPick(i)}>
              <span className="hq-menu__ic"><Glyph name={i.icon} /></span>
              <span>{i.label}</span>
              <svg className="hq-menu__chev" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/**
 * @param location  the person's own club
 * @param clubs     every club they cover ([{ slug, name }]); more than one asks first
 * @param club      a club already chosen on Home (skips the question)
 * @param extra     [{ key, label, icon: 'ticket'|'receipt', onClick }]
 */
export default function HomeActions({ location, clubs = [], club = null, extra = [], variant = 'desk' }) {
  const multi = !club && clubs.length > 1
  const fixed = club || (multi ? null : location)
  const urls = useClubForms(fixed)
  const [popup, setPopup] = useState(null)
  const [asking, setAsking] = useState(null) // { key, label }
  const [missing, setMissing] = useState(null)
  const [menu, setMenu] = useState(false)

  const forms = [
    { key: 'tour', label: 'Book tour', icon: 'tour' },
    { key: 'dayone', label: 'Book Day One', icon: 'dayone' },
    { key: 'vip', label: 'Add VIP', icon: 'vip' },
  ]
  const items = (multi ? forms : forms.filter(f => urls[f.key]))
    .map(f => ({
      ...f,
      onClick: () => (multi ? setAsking(f) : setPopup({ title: f.label, url: urls[f.key] })),
    }))
    .concat(extra.filter(Boolean))

  async function pick(c) {
    const f = asking
    setAsking(null)
    const url = await formUrl(f.key, c.slug)
    if (url) setPopup({ title: `${f.label} · ${c.name}`, url })
    else setMissing(`${c.name} has no ${f.key === 'vip' ? 'VIP' : 'Day One'} form set up yet.`)
  }

  useEffect(() => {
    if (!missing) return
    const t = setTimeout(() => setMissing(null), 3500)
    return () => clearTimeout(t)
  }, [missing])

  if (items.length === 0) return null

  return (
    <>
      {variant === 'phone' ? (
        // Phone: one red "New" button; the actions slide up from it.
        <button type="button" className="hq-new" onClick={() => setMenu(true)} aria-haspopup="dialog">
          <span className="hq-new__plus" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </span>
          <span className="hq-new__t">New</span>
          <span className="hq-new__s">{items.map(i => SHORT[i.key] || i.label).join(' · ')}</span>
        </button>
      ) : (
        <nav className={`hq hq--${variant}`} aria-label="Quick actions">
          {items.map(i => (
            <button key={i.key} type="button" className="hq-btn" onClick={i.onClick} title={i.label} aria-label={i.label}>
              <span className="hq-btn__ic"><Glyph name={i.icon} /></span>
              {/* Short one-word labels keep every tile one line, so the icons line up. */}
              <span className="hq-btn__l">{SHORT[i.key] || i.label}</span>
            </button>
          ))}
        </nav>
      )}
      {menu && <NewMenu items={items} onPick={i => { setMenu(false); i.onClick() }} onClose={() => setMenu(false)} />}
      {asking && <ClubPick title={asking.label} clubs={clubs} onPick={pick} onClose={() => setAsking(null)} />}
      {missing && createPortal(<div className="hq-toast" role="status">{missing}</div>, document.body)}
      {popup && <ActionPopup title={popup.title} url={popup.url} onClose={() => setPopup(null)} />}
    </>
  )
}
