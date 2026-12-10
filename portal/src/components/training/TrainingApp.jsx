// Training tile: practice environments for the CRM (GHL) and the front desk
// (ABC), with graded missions built in.
// Spec: docs/superpowers/specs/2026-12-10-training-simulator-design.md
//
// choose (GHL / ABC) -> environment (free play on a fresh sandbox world,
// Reset, Missions drawer) -> mission (its own world + mission bar) -> result
// -> back to the environment. Free play is never graded or stored; a mission
// Submit sends the final state + action log and the server grades it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { trainingApi } from './trainingApi'
import { initSim, dispatchSim } from './sim/store'
import { singleFlight, latestOnly } from './sim/guard'
import MissionBar from './MissionBar'
import ResultPanel from './ResultPanel'
import PracticeWorkspace from './PracticeWorkspace'

const SYSTEMS = {
  crm: { label: 'GHL', title: 'GHL practice', blurb: 'Texts and conversations with leads and members. Reply, tag, and keep the inbox clean.' },
  abc: { label: 'ABC', title: 'ABC practice', blurb: 'Front desk: check members in, look people up, and ring up drinks and snacks.' },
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
      <div className="text-xs text-text-muted">
        {mine.length ? `${passed} of ${mine.length} missions passed` : 'Free practice'}
      </div>
      <span className="self-start px-4 py-2 rounded-lg bg-wcs-red text-white text-sm font-semibold">Open {s.label}</span>
    </button>
  )
}

function MissionsDrawer({ missions, onStart, onClose }) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside className="w-full max-w-[420px] h-full bg-surface border-l border-border p-4 overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center mb-3">
          <h3 className="font-bold text-text-primary">Missions</h3>
          <button type="button" onClick={onClose} className="ml-auto text-text-muted hover:text-text-primary text-xl leading-none" aria-label="Close">×</button>
        </div>
        <p className="text-xs text-text-muted mb-3">Each mission starts a fresh setup and is scored when you submit. 80 passes.</p>
        <div className="space-y-2">
          {missions.length === 0 && <div className="text-sm text-text-muted">No missions here yet.</div>}
          {missions.map(m => (
            <div key={m.key} className="rounded-lg border border-border p-3">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-text-primary">{m.title}</span>
                {m.passed && <span className="ml-auto text-[11px] font-semibold text-green-500">Passed</span>}
              </div>
              <p className="text-xs text-tile-sub mt-1">{m.prompt}</p>
              <div className="flex items-center mt-2">
                <span className="text-xs text-text-muted">{m.attempts ? `Best ${m.best_score} · ${m.attempts} ${m.attempts === 1 ? 'try' : 'tries'}` : 'Not tried yet'}</span>
                <button type="button" onClick={() => onStart(m.key)} className="ml-auto px-3 py-1 rounded-lg bg-wcs-red text-white text-xs font-semibold">
                  {m.attempts ? 'Again' : 'Start'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  )
}

export default function TrainingApp({ onBack }) {
  const [missions, setMissions] = useState([])
  const [error, setError] = useState('')
  const [system, setSystem] = useState(null) // 'crm' | 'abc'
  const [sandbox, setSandbox] = useState(null) // sim for free play
  const [sandboxKey, setSandboxKey] = useState(0) // remounts the workspace on reset
  const [drawer, setDrawer] = useState(false)
  const [attempt, setAttempt] = useState(null) // { id, mission, world }
  const [sim, setSim] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)

  const loadMissions = useCallback(() => {
    trainingApi.missions().then(d => setMissions(d.missions || [])).catch(e => setError(e.message))
  }, [])
  useEffect(() => { loadMissions() }, [loadMissions])

  // Only the newest sandbox load lands (GHL -> Back -> ABC, or double Reset).
  const latestSandbox = useMemo(() => latestOnly(), [])
  const openSystem = async (k) => {
    setError('')
    setSystem(k)
    setSandbox(null)
    try {
      const { current, value } = await latestSandbox(trainingApi.sandbox(k))
      if (!current) return
      setSandbox(initSim(value.world))
      setSandboxKey(n => n + 1)
    } catch (e) { setError(e.message) }
  }

  const start = async (key) => {
    setError('')
    setResult(null)
    setDrawer(false)
    try {
      const { attempt: a } = await trainingApi.start(key)
      setAttempt(a)
      setSim(initSim(a.world))
    } catch (e) { setError(e.message) }
  }

  const playDispatch = useCallback((action) => setSandbox(s => dispatchSim(s, action)), [])
  const missionDispatch = useCallback((action) => setSim(s => dispatchSim(s, action)), [])

  // Latest attempt + sim for the guarded submit (it is created once).
  const live = useRef({ attempt: null, sim: null })
  live.current = { attempt, sim }
  const submit = useMemo(() => singleFlight(async () => {
    const { attempt: a, sim: s } = live.current
    if (!a || !s) return
    setSubmitting(true)
    setError('')
    try {
      setResult(await trainingApi.submit(a.id, s.state, s.log))
    } catch (e) { setError(e.message) }
    setSubmitting(false)
  }), [])

  const leaveMission = (openDrawer) => {
    setAttempt(null)
    setSim(null)
    setResult(null)
    loadMissions()
    if (openDrawer) setDrawer(true)
  }

  const back = () => {
    if (attempt) return leaveMission(false)
    if (system) {
      latestSandbox(Promise.resolve(null)) // supersede any load still in flight
      setSystem(null); setSandbox(null); setDrawer(false); return
    }
    onBack()
  }

  const systemMissions = missions.filter(m => m.system === system)

  return (
    <div className="w-full max-w-[1500px] mx-auto px-3 sm:px-6 pb-12">
      <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border px-4 py-2.5 mb-3 flex items-center gap-3">
        <button type="button" onClick={back} className="redundant-back text-sm text-tile-sub hover:text-text-primary shrink-0">&larr; Back</button>
        <span className="text-border" aria-hidden="true">|</span>
        <h2 className="text-sm font-bold text-text-primary">{system ? SYSTEMS[system].title : 'Training'}</h2>
        <span className="text-xs text-text-muted hidden sm:inline">Practice. Nothing here touches real leads or members.</span>
        {system && !attempt && (
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={() => openSystem(system)} className="px-3 py-1.5 rounded-lg border border-border text-sm text-text-primary hover:bg-surface-hover">Reset</button>
            <button type="button" onClick={() => setDrawer(true)} className="px-3 py-1.5 rounded-lg bg-wcs-red text-white text-sm font-semibold">
              Missions{systemMissions.length ? ` (${systemMissions.length})` : ''}
            </button>
          </div>
        )}
      </div>

      {error && <div className="bg-surface rounded-xl border border-wcs-red/50 text-wcs-red text-sm px-4 py-2.5 mb-3">{error}</div>}

      {result && attempt ? (
        <ResultPanel mission={attempt.mission} result={result} onRetry={() => start(attempt.mission.key)} onDone={() => leaveMission(true)} />
      ) : attempt && sim ? (
        <>
          <MissionBar key={attempt.id} mission={attempt.mission} onSubmit={submit} onQuit={() => leaveMission(true)} submitting={submitting} />
          <div className="h-[calc(100vh-260px)] min-h-[620px]">
            <PracticeWorkspace key={attempt.id} system={attempt.mission.system} state={sim.state} dispatch={missionDispatch} />
          </div>
        </>
      ) : system ? (
        sandbox ? (
          <div className="h-[calc(100vh-170px)] min-h-[620px]">
            <PracticeWorkspace key={sandboxKey} system={system} state={sandbox.state} dispatch={playDispatch} />
          </div>
        ) : !error && <div className="bg-surface rounded-xl border border-border p-6 text-sm text-text-muted">Setting up practice…</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 max-w-[900px]">
          <SystemCard k="crm" missions={missions} onOpen={openSystem} />
          <SystemCard k="abc" missions={missions} onOpen={openSystem} />
        </div>
      )}

      {drawer && system && !attempt && <MissionsDrawer missions={systemMissions} onStart={start} onClose={() => setDrawer(false)} />}
    </div>
  )
}
