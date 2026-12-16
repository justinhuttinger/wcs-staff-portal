// Team tab (leads and up): everyone who has trained at the club, their
// progress, and their personal training link. A personal link opens Training
// as that person with no portal sign-in, so they can keep training when no
// manager is around. Making a new link turns the old one off.
import { useCallback, useEffect, useState } from 'react'
import { trainingApi } from './trainingApi'
import { ago, initials, personalLinkUrl } from './who'

function LinkCell({ t, onChanged }) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState('')

  const make = async () => {
    if (t.has_link && !window.confirm(`Make a new link for ${t.name}? Their current link will stop working.`)) return
    setBusy(true); setErr('')
    try {
      const r = await trainingApi.makeLink(t.id)
      setUrl(personalLinkUrl(r.link))
      onChanged({ ...t, has_link: true })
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
        <small className="tr-muted">Send it to {t.name.split(' ')[0]} only. Anyone with it can train as them. It shows once.</small>
      </div>
    )
  }
  return (
    <div className="tr-linkacts">
      {t.has_link && <span className="tp-chip tp-chip--green">Link on</span>}
      <button type="button" className="tp-btn" disabled={busy} onClick={make}>{t.has_link ? 'New link' : 'Make link'}</button>
      {t.has_link && <button type="button" className="tr-link" disabled={busy} onClick={off}>Turn off</button>}
      {err && <small className="tr-err">{err}</small>}
    </div>
  )
}

export default function TeamPanel({ clubs, initialClub }) {
  const [club, setClub] = useState(initialClub || clubs[0]?.club_number || '')
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')

  const load = useCallback(() => {
    if (!club) return
    setRows(null); setErr('')
    trainingApi.team(club).then(r => setRows(r.trainees || [])).catch(e => { setErr(e.message); setRows([]) })
  }, [club])
  useEffect(() => { load() }, [load])
  const changed = (t) => setRows(rs => rs.map(r => (r.id === t.id ? { ...r, ...t } : r)))

  return (
    <div className="tp-card tr-list">
      <div className="tr-list__h">
        <b>Team progress</b>
        <span className="tr-muted">Everyone who has trained here. Pick someone under Switch person to add them.</span>
        {clubs.length > 1 && (
          <select className="tp-input" value={club} onChange={e => setClub(e.target.value)} aria-label="Club">
            {clubs.map(c => <option key={c.club_number} value={c.club_number}>{c.name}</option>)}
          </select>
        )}
      </div>
      {err && <p className="tr-pad tr-err">{err}</p>}
      {rows === null ? <p className="tp-empty">Loading…</p> : rows.length === 0 ? (
        <p className="tp-empty">No one has trained at this club yet.</p>
      ) : (
        <div className="tr-tablewrap">
          <table className="tp-table tr-team">
            <thead><tr><th>Person</th><th>Missions</th><th className="n">Calls</th><th className="n">Avg call</th><th className="n">Best</th><th>Last trained</th><th>Personal link</th></tr></thead>
            <tbody>
              {rows.map(t => (
                <tr key={t.id}>
                  <td><span className="tr-person"><span className="tp-av">{initials(t.name)}</span><b>{t.name}</b></span></td>
                  <td>
                    <span className="tr-mini"><i><u style={{ width: `${t.missions_total ? (t.missions_passed / t.missions_total) * 100 : 0}%` }} /></i>{t.missions_passed}/{t.missions_total}</span>
                  </td>
                  <td className="n">{t.calls}</td>
                  <td className="n">{t.avg_call ?? '—'}</td>
                  <td className="n">{t.best_call ?? '—'}</td>
                  <td>{t.last_active_at ? ago(t.last_active_at) : '—'}</td>
                  <td><LinkCell t={t} onChanged={changed} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
