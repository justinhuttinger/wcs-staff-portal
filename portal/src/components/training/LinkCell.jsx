// A person's personal training link: make, copy, replace or turn off.
// A personal link opens Training as that person with no portal sign-in.
// Making a new link turns the old one off. Used on the Team tab and in the
// "Who's training?" picker (managers only).
import { useState } from 'react'
import { trainingApi } from './trainingApi'
import { personalLinkUrl } from './who'

// t = { id?, name, has_link }. getId() makes the trainee record first when
// the person hasn't trained yet (used from the "Who's training?" picker).
export default function LinkCell({ t, onChanged, getId }) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState('')

  const make = async () => {
    if (t.has_link && !window.confirm(`Make a new link for ${t.name}? Their current link will stop working.`)) return
    setBusy(true); setErr('')
    try {
      const id = t.id || (getId && (await getId()))
      if (!id) throw new Error('Could not find that person')
      const r = await trainingApi.makeLink(id)
      setUrl(personalLinkUrl(r.link))
      onChanged({ ...t, id, has_link: true })
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const off = async () => {
    if (!window.confirm(`Turn off ${t.name}'s link? It stops working straight away.`)) return
    setBusy(true); setErr('')
    try { await trainingApi.linkOff(t.id); setUrl(''); onChanged({ ...t, has_link: false }) } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { /* select it by hand */ }
  }

  if (url) {
    return (
      <div className="tr-linkbox">
        <input className="tp-input" readOnly value={url} onFocus={e => e.target.select()} aria-label={`${t.name}'s link`} />
        <button type="button" className="tp-btn tp-btn--dark" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" className="tr-link" onClick={() => setUrl('')}>Done</button>
        <small className="tr-muted">Send it to {t.name.split(' ')[0]} only. Anyone with it can train as them. It shows once.</small>
      </div>
    )
  }
  return (
    <div className="tr-linkacts">
      {t.has_link && <span className="tp-chip tp-chip--green">Link on</span>}
      <button type="button" className="tp-btn" disabled={busy} onClick={make}>{busy ? 'Making…' : t.has_link ? 'New link' : 'Make link'}</button>
      {t.has_link && <button type="button" className="tr-link" disabled={busy} onClick={off}>Turn off</button>}
      {err && <small className="tr-err">{err}</small>}
    </div>
  )
}
