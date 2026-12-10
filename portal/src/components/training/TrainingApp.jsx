// Training tile: pick GHL or ABC; each opens in its own full-size window
// (/training.html?system=...) so the practice copy feels like the real app.
// Free play + graded missions live in that window (PracticeSession).
// Spec: docs/superpowers/specs/2026-12-10-training-simulator-design.md
//
// If the browser blocks the new window, the same practice opens filling this
// screen instead.
import { useCallback, useEffect, useState } from 'react'
import { trainingApi } from './trainingApi'
import PracticeSession from './PracticeSession'

const SYSTEMS = {
  crm: { label: 'GHL', blurb: 'Conversations, contacts and leads. Reply, tag and work the inbox like the real thing.' },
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

function SystemCard({ k, missions, onOpen }) {
  const s = SYSTEMS[k]
  const mine = missions.filter(m => m.system === k)
  const passed = mine.filter(m => m.passed).length
  return (
    <button type="button" onClick={() => onOpen(k)}
      className="text-left bg-surface rounded-xl border border-border p-6 hover:border-wcs-red transition-colors flex flex-col gap-3">
      <div className="text-3xl font-black tracking-tight text-text-primary">{s.label}</div>
      <p className="text-sm text-tile-sub flex-1">{s.blurb}</p>
      <div className="text-xs text-text-muted">{mine.length ? `${passed} of ${mine.length} missions passed` : 'Free practice'}</div>
      <span className="self-start px-4 py-2 rounded-lg bg-wcs-red text-white text-sm font-semibold">Open {s.label}</span>
    </button>
  )
}

export default function TrainingApp({ onBack }) {
  const [missions, setMissions] = useState([])
  const [error, setError] = useState('')
  const [inline, setInline] = useState(null) // system shown here when the window was blocked

  const loadMissions = useCallback(() => {
    trainingApi.missions().then(d => setMissions(d.missions || [])).catch(e => setError(e.message))
  }, [])
  useEffect(() => { loadMissions() }, [loadMissions])
  // Scores change in the practice window; refresh when coming back to this tab.
  useEffect(() => {
    const onFocus = () => loadMissions()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [loadMissions])

  const open = (k) => {
    const win = openPracticeWindow(k)
    if (win) win.focus()
    else setInline(k)
  }

  if (inline) {
    return <div className="fixed inset-0 z-[100]"><PracticeSession system={inline} onExit={() => { setInline(null); loadMissions() }} /></div>
  }

  return (
    <div className="w-full max-w-[1500px] mx-auto px-3 sm:px-6 pb-12">
      <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border px-4 py-2.5 mb-3 flex items-center gap-3">
        <button type="button" onClick={onBack} className="redundant-back text-sm text-tile-sub hover:text-text-primary shrink-0">&larr; Back</button>
        <span className="text-border" aria-hidden="true">|</span>
        <h2 className="text-sm font-bold text-text-primary">Training</h2>
        <span className="text-xs text-text-muted hidden sm:inline">Practice opens in its own window. Nothing there touches real leads or members.</span>
      </div>
      {error && <div className="bg-surface rounded-xl border border-wcs-red/50 text-wcs-red text-sm px-4 py-2.5 mb-3">{error}</div>}
      <div className="grid gap-4 sm:grid-cols-2 max-w-[900px]">
        <SystemCard k="crm" missions={missions} onOpen={open} />
        <SystemCard k="abc" missions={missions} onOpen={open} />
      </div>
    </div>
  )
}
