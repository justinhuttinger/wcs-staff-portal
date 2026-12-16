// Training tile. Asks who is training first (WhoIsTraining), then:
//   Practice  — open the practice GHL or ABC in its own window
//   Calls     — sales-call practice with an AI lead, no GHL needed
//   Missions  — graded missions and where this person stands on each
//   Team      — managers: everyone's progress and their personal links
// Spec: docs/superpowers/specs/2026-12-10-training-simulator-design.md
//
// A personal link (/training.html?link=...) renders this same page as that
// person with no portal sign-in (link prop): no person picker, no Team tab.
// If the browser blocks the practice window, practice opens here instead.
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import ToolPage from '../shell/ToolPage'
import { trainingApi, setTrainingContext } from './trainingApi'
import PracticeSession from './PracticeSession'
import WhoIsTraining from './WhoIsTraining'
import CallStudio from './calls/CallStudio'
import TeamPanel from './TeamPanel'
import { openPracticeWindow, initials, ago } from './who'
import './training.css'

const SYSTEMS = {
  crm: { label: 'GHL', name: 'GoHighLevel', blurb: 'Conversations, contacts and leads. Text a lead and they text back. Call them and an AI lead picks up.', icon: 'chat' },
  abc: { label: 'ABC', name: 'ABC Ignite', blurb: 'The front desk: check members in, look people up, sell memberships and ring up drinks and snacks.', icon: 'desk' },
}

const Glyph = ({ n }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {n === 'chat' && <><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /><path d="M8.5 12h.01M12 12h.01M15.5 12h.01" /></>}
    {n === 'desk' && <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>}
    {n === 'phone' && <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />}
  </svg>
)

function SystemCard({ k, missions, isOpen, onOpen }) {
  const s = SYSTEMS[k]
  const mine = missions.filter(m => m.system === k)
  const passed = mine.filter(m => m.passed).length
  const next = mine.find(m => !m.passed)
  return (
    <div className={`tr-sys tr-sys--${k}`}>
      <div className="tr-sys__top">
        <span className="tr-sys__icon"><Glyph n={s.icon} /></span>
        <div className="tr-sys__label">{s.label}</div>
        {isOpen && <span className="tp-chip tp-chip--green">Open</span>}
      </div>
      <p className="tr-sys__blurb">{s.blurb}</p>
      {mine.length > 0 && (
        <div className="tr-sys__prog">
          <div className="tr-sys__progl"><span>Missions</span><b>{passed}/{mine.length}</b></div>
          <i><u style={{ width: `${(passed / mine.length) * 100}%` }} /></i>
          {next && <div className="tr-sys__next">Up next: {next.title}</div>}
        </div>
      )}
      <button type="button" onClick={() => onOpen(k)} className="tp-btn tp-btn--red tp-btn--lg tr-sys__go">
        {isOpen ? `Go to ${s.label}` : `Open ${s.label} practice`}
      </button>
    </div>
  )
}

function Kpis({ missions, calls }) {
  const passed = missions.filter(m => m.passed).length
  const scored = calls.filter(c => c.status === 'graded' && c.score != null)
  const avg = scored.length ? Math.round(scored.reduce((a, c) => a + c.score, 0) / scored.length) : null
  const best = scored.length ? Math.max(...scored.map(c => c.score)) : null
  return (
    <div className="tr-kpis">
      <div><span>Missions passed</span><b>{passed}<small>/{missions.length}</small></b></div>
      <div><span>Calls scored</span><b>{scored.length}</b></div>
      <div><span>Average call</span><b>{avg ?? '—'}</b></div>
      <div><span>Best call</span><b>{best ?? '—'}</b></div>
    </div>
  )
}

function RecentCalls({ calls, onCalls }) {
  const done = calls.filter(c => c.status === 'graded').slice(0, 6)
  return (
    <div className="tp-card tr-list">
      <div className="tr-list__h"><b>Recent calls</b><button type="button" className="tr-link" onClick={onCalls}>Practice a call</button></div>
      {done.length === 0 ? (
        <p className="tr-pad tr-muted">No scored calls yet. Try the Calls tab, or call a contact in GHL practice.</p>
      ) : (
        <ul>
          {done.map(c => (
            <li key={c.id}>
              <span className="tp-av">{initials(c.lead_name)}</span>
              <span className="tr-grow"><b>{c.lead_name || 'Practice lead'}</b><small>{String(c.call_type || '').replace(/_/g, ' ')} · {c.difficulty} · {ago(c.created_at)}</small></span>
              <span className={`tr-score tr-score--${c.score >= 80 ? 'good' : c.score >= 60 ? 'ok' : 'low'}`}>{c.score}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function MissionTable({ missions, onOpen }) {
  return (
    <div className="tr-missions">
      {Object.keys(SYSTEMS).map(k => {
        const list = missions.filter(m => m.system === k)
        if (!list.length) return null
        const passed = list.filter(m => m.passed).length
        return (
          <div key={k} className="tp-card tr-list">
            <div className="tr-list__h">
              <b>{SYSTEMS[k].label} missions</b>
              <span className="tr-muted">{passed} of {list.length} passed</span>
              <button type="button" className="tp-btn" onClick={() => onOpen(k)}>Open {SYSTEMS[k].label}</button>
            </div>
            <ul>
              {list.map((m, i) => (
                <li key={m.key}>
                  <span className={`tr-num${m.passed ? ' is-done' : ''}`}>{m.passed ? '✓' : i + 1}</span>
                  <span className="tr-grow"><b>{m.title}</b>{m.prompt && <small>{m.prompt}</small>}</span>
                  {m.passed ? <span className="tp-chip tp-chip--green">Passed · {m.best_score}</span>
                    : m.attempts ? <span className="tp-chip tp-chip--amber">Best {m.best_score}</span>
                      : <span className="tp-chip tp-chip--grey">Not tried</span>}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      <p className="tr-muted tr-small">Start a mission from the menu in GHL or ABC practice. A mission passes at 80 or more.</p>
    </div>
  )
}

export default function TrainingApp({ onBack, link = null }) {
  const [me, setMe] = useState(null)
  const [trainee, setTrainee] = useState(null)
  const [picking, setPicking] = useState(false)
  const [tab, setTab] = useState('practice')
  const [missions, setMissions] = useState([])
  const [calls, setCalls] = useState([])
  const [error, setError] = useState('')
  const [inline, setInline] = useState(null) // system shown here when the window was blocked
  const [opened, setOpened] = useState({}) // system -> window (or true when it went to a desktop-app tab)

  // Who's signed in (or whose link this is). Signed in, always ask who's training.
  useEffect(() => {
    setTrainingContext({ link })
    trainingApi.me().then(m => {
      setMe(m)
      if (m.via_link) setTrainee(m.trainee)
      else setPicking(true)
    }).catch(e => setError(e.link_invalid ? e.message : (e.message || 'Could not open Training.')))
  }, [link])

  const load = useCallback(() => {
    if (!trainee) return
    trainingApi.missions().then(d => setMissions(d.missions || [])).catch(e => {
      if (e.trainee_invalid) { setTrainee(null); setPicking(true) } else setError(e.message)
    })
    trainingApi.calls().then(d => setCalls(d.calls || [])).catch(() => {})
  }, [trainee])
  useEffect(() => { load() }, [load])
  // Scores change in the practice window; refresh when coming back to this tab.
  useEffect(() => {
    const onFocus = () => {
      load()
      setOpened(o => Object.fromEntries(Object.entries(o).filter(([, w]) => w === true || (w && !w.closed))))
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [load])

  const pick = (t) => {
    // Practice windows opened for the last person keep saving to them; close them.
    for (const w of Object.values(opened)) if (w && w !== true && !w.closed) w.close()
    setOpened({})
    setTrainingContext({ traineeId: t.id })
    setTrainee(t); setPicking(false); setMissions([]); setCalls([]); setError('')
  }

  const open = (k) => {
    const prev = opened[k]
    if (prev && prev !== true && !prev.closed) { prev.focus(); return }
    const win = openPracticeWindow(k, { traineeId: trainee?.id, link })
    if (win) { win.focus(); setOpened(o => ({ ...o, [k]: win })) }
    // The WCS desktop app turns new windows into its own tabs and hands back
    // nothing; practice is already open there, so don't open it here too.
    else if (window.wcsElectron) setOpened(o => ({ ...o, [k]: true }))
    else setInline(k)
  }

  if (inline) {
    // Rendered on <body>: inside the portal's page area (which animates with a
    // transform) a fixed full-screen box is clipped to nothing and the page
    // looks blank.
    return createPortal(
      <div className="fixed inset-0 z-[100]"><PracticeSession system={inline} onExit={() => { setInline(null); load() }} /></div>,
      document.body,
    )
  }

  if (error && !trainee) {
    return (
      <ToolPage title="Training" onBack={onBack}>
        <div className="tp-card tr-pad"><b>{error}</b></div>
      </ToolPage>
    )
  }
  if (!me) return <ToolPage title="Training" onBack={onBack}><p className="tp-empty">Loading…</p></ToolPage>
  if (picking || !trainee) {
    return (
      <div className="tp">
        {onBack && <button type="button" className="tp-back" onClick={onBack}>&larr; Back</button>}
        <WhoIsTraining me={me} onPick={pick} onCancel={trainee ? () => setPicking(false) : null} />
      </div>
    )
  }

  const club = (me.clubs || []).find(c => c.club_number === trainee.club_number)
  const first = String(trainee.name || '').split(' ')[0]
  const openNames = Object.keys(opened).map(k => SYSTEMS[k].label)
  const tabs = [
    { key: 'practice', label: 'Practice' },
    { key: 'calls', label: 'Calls', count: calls.filter(c => c.status === 'graded').length || null },
    { key: 'missions', label: 'Missions', count: missions.length ? `${missions.filter(m => m.passed).length}/${missions.length}` : null },
    ...(me.can_manage ? [{ key: 'team', label: 'Team' }] : []),
  ]

  return (
    <ToolPage
      onBack={onBack}
      eyebrow={link ? 'Your training' : `Training${club ? ` · ${club.name}` : ''}`}
      title="Training"
      actions={(
        <div className="tr-whochip">
          <span className="tp-av">{initials(trainee.name)}</span>
          <span><small>Training now</small><b>{trainee.name}</b></span>
          {!link && <button type="button" className="tp-btn" onClick={() => setPicking(true)}>Switch person</button>}
        </div>
      )}
      tabs={tabs} tab={tab} onTab={setTab}
    >
      {error && <div className="tp-card tr-pad tr-err">{error}</div>}
      {openNames.length > 0 && (
        <div className="tp-card tr-pad tr-banner">
          <span><b>{openNames.join(' and ')}</b> practice is open in {window.wcsElectron ? 'its own tab' : 'its own window'}. Scores here update when you come back.</span>
          {Object.keys(opened).map(k => (
            <button key={k} type="button" onClick={() => { setOpened(o => { const n = { ...o }; delete n[k]; return n }); setInline(k) }}
              className="tr-link">Open {SYSTEMS[k].label} here instead</button>
          ))}
        </div>
      )}

      {tab === 'practice' && (
        <>
          <div className="tr-hero">
            <div className="tr-hero__l">
              <div className="tr-hero__kick">Practice floor</div>
              <h2 className="tr-hero__title">Let&rsquo;s get reps in, <em>{first}</em>.</h2>
              <p>Practice copies of GHL and ABC with made-up people. Nothing here touches real leads, members or money.</p>
            </div>
            <Kpis missions={missions} calls={calls} />
          </div>
          <div className="tr-grid">
            <SystemCard k="crm" missions={missions} isOpen={!!opened.crm} onOpen={open} />
            <SystemCard k="abc" missions={missions} isOpen={!!opened.abc} onOpen={open} />
            <div className="tr-sys tr-sys--calls">
              <div className="tr-sys__top">
                <span className="tr-sys__icon"><Glyph n="phone" /></span>
                <div className="tr-sys__label">Calls</div>
              </div>
              <p className="tr-sys__blurb">Sales calls with an AI lead, with your club&rsquo;s script on screen. Pick the call, the objection and the personality, then get scored.</p>
              <button type="button" onClick={() => setTab('calls')} className="tp-btn tp-btn--dark tp-btn--lg tr-sys__go">Practice a call</button>
            </div>
          </div>
          <RecentCalls calls={calls} onCalls={() => setTab('calls')} />
        </>
      )}
      {tab === 'calls' && <CallStudio traineeName={trainee.name} clubName={club?.name || ''} onCallDone={load} />}
      {tab === 'missions' && <MissionTable missions={missions} onOpen={open} />}
      {tab === 'team' && me.can_manage && <TeamPanel clubs={me.clubs || []} initialClub={trainee.club_number} />}
    </ToolPage>
  )
}
