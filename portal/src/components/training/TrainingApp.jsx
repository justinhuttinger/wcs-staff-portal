// Training tile: pick GHL or ABC; each opens in its own full-size window
// (/training.html?system=...) so the practice copy feels like the real app.
// Free play + graded missions live in that window (PracticeSession).
// Spec: docs/superpowers/specs/2026-12-10-training-simulator-design.md
//
// If the browser blocks the new window, the same practice opens filling this
// screen instead.
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { trainingApi } from './trainingApi'
import PracticeSession from './PracticeSession'

const SYSTEMS = {
  crm: { label: 'GHL', blurb: 'Conversations, contacts and leads. Text leads and they text back; call them and talk to an AI lead, then get scored.' },
  abc: { label: 'ABC', blurb: 'Front desk: check members in, look people up, and ring up drinks and snacks.' },
}

export function practiceWindowUrl(system) {
  return `/training.html?system=${encodeURIComponent(system)}`
}

// A window as big as the screen, without the portal around it.
export function openPracticeWindow(system, open = window.open, scr = window.screen) {
  const w = scr?.availWidth || 1920
  const h = scr?.availHeight || 1080
  return open(practiceWindowUrl(system), `wcs-practice-${system}`, `popup=yes,left=0,top=0,width=${w},height=${h}`)
}

function SystemCard({ k, missions, isOpen, onOpen }) {
  const s = SYSTEMS[k]
  const mine = missions.filter(m => m.system === k)
  const passed = mine.filter(m => m.passed).length
  return (
    <div className="bg-surface rounded-xl border border-border p-5 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="text-2xl font-black tracking-tight text-text-primary">{s.label}</div>
        {isOpen && <span className="text-[11px] font-semibold uppercase tracking-wide text-green-700 bg-green-50 rounded px-2 py-0.5">Open</span>}
      </div>
      <p className="text-sm text-tile-sub flex-1">{s.blurb}</p>
      {mine.length > 0 && (
        <div>
          <div className="flex items-center justify-between text-xs text-text-muted mb-1"><span>Missions</span><span>{passed} of {mine.length} passed</span></div>
          <div className="h-1.5 rounded bg-border overflow-hidden"><div className="h-full bg-wcs-red" style={{ width: `${(passed / mine.length) * 100}%` }} /></div>
        </div>
      )}
      <button type="button" onClick={() => onOpen(k)} className="self-start px-4 py-2 rounded-lg bg-wcs-red text-white text-sm font-semibold">
        {isOpen ? `Go to ${s.label}` : `Open ${s.label}`}
      </button>
    </div>
  )
}

function MissionList({ missions }) {
  if (!missions.length) return null
  return (
    <div className="bg-surface rounded-xl border border-border">
      <div className="px-4 py-3 border-b border-border text-sm font-bold text-text-primary">Missions</div>
      <ul className="divide-y divide-border">
        {missions.map(m => (
          <li key={m.key} className="px-4 py-2.5 flex items-center gap-3 text-sm">
            <span className="text-[11px] font-bold text-text-muted w-9 shrink-0">{SYSTEMS[m.system]?.label}</span>
            <span className="flex-1 truncate text-text-primary">{m.title}</span>
            <span className={`text-xs shrink-0 ${m.passed ? 'text-green-700' : 'text-text-muted'}`}>
              {m.attempts ? `${m.passed ? 'Passed' : 'Best'} ${m.best_score}` : 'Not tried'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

const when = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }

function RecentCalls({ calls }) {
  const done = calls.filter(c => c.status === 'graded').slice(0, 8)
  return (
    <div className="bg-surface rounded-xl border border-border">
      <div className="px-4 py-3 border-b border-border text-sm font-bold text-text-primary">Practice calls</div>
      {done.length === 0 ? (
        <p className="px-4 py-4 text-sm text-text-muted">No scored calls yet. In GHL, press the phone icon on a contact or Let&rsquo;s Start in Manual Actions.</p>
      ) : (
        <ul className="divide-y divide-border">
          {done.map(c => (
            <li key={c.id} className="px-4 py-2.5 flex items-center gap-3 text-sm">
              <span className="text-xs text-text-muted w-14 shrink-0">{when(c.created_at)}</span>
              <span className="flex-1 truncate text-text-primary">{c.lead_name || 'Practice lead'}</span>
              <span className="text-xs text-text-muted capitalize shrink-0">{c.difficulty}</span>
              <span className="font-semibold tabular-nums w-8 text-right text-text-primary">{c.score}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function TrainingApp({ onBack }) {
  const [missions, setMissions] = useState([])
  const [calls, setCalls] = useState([])
  const [error, setError] = useState('')
  const [inline, setInline] = useState(null) // system shown here when the window was blocked
  const [opened, setOpened] = useState({}) // system -> window (or true when it went to a desktop-app tab)

  const load = useCallback(() => {
    trainingApi.missions().then(d => setMissions(d.missions || [])).catch(e => setError(e.message))
    trainingApi.calls().then(d => setCalls(d.calls || [])).catch(() => {})
  }, [])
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

  const open = (k) => {
    const prev = opened[k]
    if (prev && prev !== true && !prev.closed) { prev.focus(); return }
    const win = openPracticeWindow(k)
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

  const openNames = Object.keys(opened).map(k => SYSTEMS[k].label)

  return (
    <div className="w-full max-w-[1500px] mx-auto px-3 sm:px-6 pb-12">
      <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border px-4 py-2.5 mb-3 flex items-center gap-3">
        <button type="button" onClick={onBack} className="redundant-back text-sm text-tile-sub hover:text-text-primary shrink-0">&larr; Back</button>
        <span className="text-border" aria-hidden="true">|</span>
        <h2 className="text-sm font-bold text-text-primary">Training</h2>
        <span className="text-xs text-text-muted hidden sm:inline">Practice copies of GHL and ABC with fake people. Nothing there touches real leads or members.</span>
      </div>
      {error && <div className="bg-surface rounded-xl border border-wcs-red/50 text-wcs-red text-sm px-4 py-2.5 mb-3">{error}</div>}
      {openNames.length > 0 && (
        <div className="bg-surface rounded-xl border border-border px-4 py-3 mb-3 text-sm text-text-primary flex flex-wrap items-center gap-x-4 gap-y-2">
          <span><b>{openNames.join(' and ')}</b> practice is open in {window.wcsElectron ? 'its own tab' : 'its own window'}. Scores here update when you come back.</span>
          {Object.keys(opened).map(k => (
            <button key={k} type="button" onClick={() => { setOpened(o => { const n = { ...o }; delete n[k]; return n }); setInline(k) }}
              className="text-xs text-tile-sub underline hover:text-text-primary">Open {SYSTEMS[k].label} here instead</button>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)]">
        <SystemCard k="crm" missions={missions} isOpen={!!opened.crm} onOpen={open} />
        <SystemCard k="abc" missions={missions} isOpen={!!opened.abc} onOpen={open} />
        <RecentCalls calls={calls} />
      </div>
      <div className="mt-4 max-w-[900px]">
        <MissionList missions={missions} />
      </div>
    </div>
  )
}
