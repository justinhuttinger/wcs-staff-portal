// "Who's training?" — asked each time Training opens on a signed-in portal,
// because the person signed in (often the GM) usually isn't the person
// training. Lists the club's active employees from ABC; progress is saved to
// whoever is picked, whichever portal login they use.
import { useEffect, useMemo, useState } from 'react'
import { trainingApi } from './trainingApi'
import LinkCell from './LinkCell'
import { addRecent, ago, filterPeople, forgetRecent, initials, loadRecent } from './who'

export default function WhoIsTraining({ me, onPick, onCancel }) {
  const clubs = me.clubs || []
  const [club, setClub] = useState(() => {
    const recentClub = loadRecent()[0]?.club_number
    return clubs.find(c => c.club_number === recentClub)?.club_number || clubs[0]?.club_number || ''
  })
  const [people, setPeople] = useState(null)
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [recent, setRecent] = useState(loadRecent)

  useEffect(() => {
    if (!club) return
    setPeople(null); setErr('')
    trainingApi.people(club).then(r => setPeople(r.people || [])).catch(e => { setErr(e.message); setPeople([]) })
  }, [club])

  const shown = useMemo(() => filterPeople(people || [], q), [people, q])
  const choose = async (p) => {
    setBusy(p.employee_id || p.trainee_id); setErr('')
    try {
      const r = await trainingApi.pickTrainee(club, p.employee_id)
      addRecent(r.trainee)
      onPick(r.trainee)
    } catch (e) { setErr(e.message); setBusy('') }
  }
  // Managers can make someone's personal link here without starting their training.
  const canLink = !!me.can_manage
  const linkChanged = (p) => (t) => setPeople(ps => ps.map(x => ((x.employee_id || x.trainee_id) === (p.employee_id || p.trainee_id) ? { ...x, trainee_id: t.id, has_link: t.has_link } : x)))
  const traineeIdFor = (p) => async () => (await trainingApi.pickTrainee(club, p.employee_id)).trainee.id
  // A recent pick from this computer: no lookup needed.
  const pickRecent = (t) => { addRecent(t); onPick({ id: t.id, name: t.name, club_number: t.club_number }) }

  return (
    <div className="tr-who">
      <div className="tr-who__card tp-card">
        <div className="tr-who__head">
          <div>
            <div className="tp-eyebrow">Training</div>
            <h2 className="tr-who__title">Who&rsquo;s training?</h2>
            <p className="tr-muted">Pick the person using Training now. Their scores and progress follow them, whoever&rsquo;s signed in.</p>
            {canLink && <p className="tr-muted tr-small">Sending someone their own link instead? Press <b>Make link</b> on their row. It doesn&rsquo;t start their training here.</p>}
          </div>
          {onCancel && <button type="button" className="tp-btn" onClick={onCancel}>Back</button>}
        </div>

        {recent.length > 0 && (
          <div className="tr-who__recent">
            <div className="tr-lab">On this computer</div>
            <div className="tr-chips">
              {recent.map(t => (
                <span key={t.id} className="tr-chipbtn">
                  <button type="button" onClick={() => pickRecent(t)}><i>{initials(t.name)}</i>{t.name}</button>
                  <button type="button" className="tr-chipbtn__x" aria-label={`Remove ${t.name}`} onClick={() => setRecent(forgetRecent(t.id))}>&times;</button>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="tr-who__bar">
          {clubs.length > 1 && (
            <select className="tp-input" value={club} onChange={e => setClub(e.target.value)} aria-label="Club">
              {clubs.map(c => <option key={c.club_number} value={c.club_number}>{c.name}</option>)}
            </select>
          )}
          <input className="tp-input tr-grow" autoFocus placeholder="Search your name" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        {err && <p className="tr-err">{err}</p>}
        {!clubs.length ? (
          <p className="tp-empty">Your portal account isn&rsquo;t assigned to a club, so there&rsquo;s no one to pick. Ask an admin to add your club.</p>
        ) : people === null ? (
          <p className="tp-empty">Loading the team from ABC…</p>
        ) : shown.length === 0 ? (
          <p className="tp-empty">{q ? 'No one by that name. ' : ''}Only active employees in ABC are listed.</p>
        ) : (
          <ul className="tr-people">
            {shown.map(p => (
              <li key={p.employee_id || p.trainee_id} className={canLink ? 'has-link' : undefined}>
                <button type="button" className="tr-people__pick" disabled={!!busy || !p.employee_id} onClick={() => choose(p)}>
                  <span className="tp-av">{initials(p.name)}</span>
                  <span className="tr-people__n"><b>{p.name}</b><small>{p.position || (p.not_in_abc ? 'No longer in ABC' : 'Team member')}</small></span>
                  <small className="tr-muted">{p.last_active_at ? `Trained ${ago(p.last_active_at).toLowerCase()}` : 'New'}</small>
                </button>
                {canLink && (p.trainee_id || p.employee_id) && (
                  <div className="tr-people__link">
                    <LinkCell t={{ id: p.trainee_id, name: p.name, has_link: !!p.has_link }} onChanged={linkChanged(p)} getId={traineeIdFor(p)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
