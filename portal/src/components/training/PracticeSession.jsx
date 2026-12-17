// One practice system filling its whole window, made to feel like the real
// app: the workspace is edge to edge, and practice controls float on top.
//
// Free play on a fresh sandbox world (Reset gets a new one). The Practice
// button opens Missions / Reset / Exit. A mission swaps in its own world and
// shows a floating card (task, timer, hints, Submit). The result shows over
// the screen; Done goes back to free play.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { trainingApi } from './trainingApi'
import { initSim, dispatchSim } from './sim/store'
import { singleFlight, latestOnly } from './sim/guard'
import { clearDayWorld, loadDayWorld, saveDayWorld } from './sim/dayWorld'
import { trainingContext } from './trainingApi'
import ResultPanel from './ResultPanel'
import MissionBoard from './MissionBoard'
import './training.css'
import PracticeWorkspace from './PracticeWorkspace'
import { TypingContext } from './crm/leadReplies'
import { useLeadReplies } from './crm/useLeadReplies'

const LABEL = { crm: 'GHL', abc: 'ABC' }
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const ui = 'font-[Inter,system-ui,sans-serif] text-[13px]'

function MissionCard({ mission, onSubmit, onQuit, submitting }) {
  const [elapsed, setElapsed] = useState(0)
  const [open, setOpen] = useState(true)
  const [hints, setHints] = useState(false)
  useEffect(() => { const t = setInterval(() => setElapsed(s => s + 1), 1000); return () => clearInterval(t) }, [])
  return (
    <div className={`fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[min(560px,calc(100vw-24px))] rounded-xl bg-[#111827]/95 text-white shadow-2xl ring-1 ring-white/10 ${ui}`}>
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="text-[11px] uppercase tracking-wide text-white/60">Mission</span>
        <span className="font-semibold truncate">{mission.title}</span>
        <span className="ml-auto tabular-nums text-white/60" aria-label="Time spent">{mmss(elapsed)}</span>
        <button type="button" onClick={() => setOpen(o => !o)} className="px-2 py-0.5 rounded text-white/70 hover:bg-white/10" aria-label={open ? 'Collapse' : 'Expand'}>{open ? '▴' : '▾'}</button>
      </div>
      {open && (
        <div className="px-3 pb-3">
          <p className="text-white/90">{mission.prompt}</p>
          {hints && <ul className="mt-2 list-disc pl-5 text-white/75 space-y-0.5">{mission.hints.map((h, i) => <li key={i}>{h}</li>)}</ul>}
          <div className="flex items-center gap-2 mt-3">
            {mission.hints?.length > 0 && (
              <button type="button" onClick={() => setHints(v => !v)} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20">{hints ? 'Hide hints' : 'Hints'}</button>
            )}
            <button type="button" onClick={onQuit} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20">Quit</button>
            <button type="button" onClick={onSubmit} disabled={submitting} className="ml-auto px-4 py-1.5 rounded-lg bg-[#c62828] font-semibold disabled:opacity-50">
              {submitting ? 'Checking…' : 'Submit'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function PracticeMenu({ system, missions, onStart, onReset, onExit, onClose }) {
  return (
    <div className="fixed inset-0 z-[70] bg-black/40 flex justify-end" onClick={onClose}>
      <aside className="tm-menu" onClick={e => e.stopPropagation()}>
        <div className="tm-menu__head">
          <div>
            <div className="tm-menu__kick">Practice mode</div>
            <h3 className="tm-menu__title">{LABEL[system]} practice</h3>
          </div>
          <button type="button" onClick={onClose} className="tm-menu__x" aria-label="Close">&times;</button>
          <p>Made-up people and data. Nothing here touches the real {LABEL[system]}. Your practice data stays until tomorrow, then starts fresh.</p>
          <div className="tm-menu__acts">
            <button type="button" onClick={onReset}>Reset practice data</button>
            <button type="button" onClick={onExit}>Exit practice</button>
          </div>
        </div>
        <div className="tm-menu__body">
          <div className="tr-lab">Missions</div>
          <MissionBoard missions={missions} onStart={(m) => onStart(m.key)} compact showSystem={false} />
        </div>
      </aside>
    </div>
  )
}

export default function PracticeSession({ system, onExit, startMission = null }) {
  // Each trainee keeps their own practice world on a shared computer.
  const who = trainingContext()
  const worldId = who.traineeId ? `${system}-${who.traineeId}` : who.link ? `${system}-link` : system
  const [missions, setMissions] = useState([])
  const [error, setError] = useState('')
  const [sandbox, setSandbox] = useState(null)
  const [sandboxKey, setSandboxKey] = useState(0)
  const [menu, setMenu] = useState(false)
  const [attempt, setAttempt] = useState(null)
  const [sim, setSim] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)

  const loadMissions = useCallback(() => {
    trainingApi.missions().then(d => setMissions((d.missions || []).filter(m => m.system === system))).catch(e => setError(e.message))
  }, [system])
  useEffect(() => { loadMissions() }, [loadMissions])

  const latestSandbox = useMemo(() => latestOnly(), [])
  // fresh=false on open: today's saved free-play world if there is one.
  const reset = useCallback(async (fresh = true) => {
    setError('')
    setMenu(false)
    setSandbox(null)
    if (fresh) clearDayWorld(worldId)
    else {
      const saved = loadDayWorld(worldId)
      if (saved) { setSandbox(initSim(saved)); setSandboxKey(n => n + 1); return }
    }
    try {
      const { current, value } = await latestSandbox(trainingApi.sandbox(system))
      if (!current) return
      setSandbox(initSim(value.world))
      setSandboxKey(n => n + 1)
    } catch (e) { setError(e.message) }
  }, [latestSandbox, system, worldId])
  useEffect(() => { reset(false) }, [reset])
  // Keep today's free play (texts, notes, bookings) across refreshes.
  const sandboxState = sandbox && sandbox.state
  useEffect(() => {
    if (!sandboxState) return undefined
    const t = setTimeout(() => saveDayWorld(worldId, sandboxState), 600)
    return () => clearTimeout(t)
  }, [sandboxState, worldId])

  const start = async (key) => {
    setError('')
    setResult(null)
    setMenu(false)
    try {
      const { attempt: a } = await trainingApi.start(key)
      setAttempt(a)
      setSim(initSim(a.world))
    } catch (e) { setError(e.message) }
  }

  // Opened from a mission on the Training page: start it straight away.
  const autoStarted = useRef(false)
  useEffect(() => {
    if (!startMission || autoStarted.current) return
    autoStarted.current = true
    start(startMission)
  }, [startMission]) // eslint-disable-line react-hooks/exhaustive-deps

  const sandboxRef = useRef(null)
  sandboxRef.current = sandbox
  const deliver = useCallback((action) => setSandbox(s => (s ? dispatchSim(s, action) : s)), [])
  const getState = useCallback(() => sandboxRef.current && sandboxRef.current.state, [])
  // Free-play GHL only: texted contacts text back. Missions stay fixed.
  const replies = useLeadReplies({ enabled: system === 'crm', worldKey: sandboxKey, getState, deliver })
  const onReplyAction = replies.onAction
  const playDispatch = useCallback((action) => {
    setSandbox(s => dispatchSim(s, action))
    onReplyAction(action)
  }, [onReplyAction])
  const missionDispatch = useCallback((action) => setSim(s => dispatchSim(s, action)), [])

  const live = useRef({ attempt: null, sim: null })
  live.current = { attempt, sim }
  const submit = useMemo(() => singleFlight(async () => {
    const { attempt: a, sim: s } = live.current
    if (!a || !s) return
    setSubmitting(true)
    setError('')
    try { setResult(await trainingApi.submit(a.id, s.state, s.log)) } catch (e) { setError(e.message) }
    setSubmitting(false)
  }), [])

  const todoCount = missions.filter(m => !m.passed).length
  const leaveMission = () => { setAttempt(null); setSim(null); setResult(null); loadMissions() }

  return (
    <div className="fixed inset-0 bg-white overflow-hidden">
      {attempt && sim ? (
        <PracticeWorkspace key={`ws-${attempt.id}`} system={system} state={sim.state} dispatch={missionDispatch} />
      ) : sandbox ? (
        <TypingContext.Provider value={replies.typing}>
          <PracticeWorkspace key={sandboxKey} system={system} state={sandbox.state} dispatch={playDispatch} />
        </TypingContext.Provider>
      ) : (
        <div className={`h-full grid place-items-center text-gray-500 ${ui}`}>{error ? '' : `Setting up ${LABEL[system]} practice…`}</div>
      )}

      {attempt && sim && !result && <MissionCard key={`card-${attempt.id}`} mission={attempt.mission} onSubmit={submit} onQuit={leaveMission} submitting={submitting} />}

      {!attempt && (
        <button type="button" onClick={() => setMenu(true)}
          // Top-center tab: the one spot neither app puts a button (their corners hold Pay / Check Out).
          className={`fixed top-0 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 px-3 py-1 rounded-b-lg bg-[#111827]/90 text-white text-[12px] shadow-lg ring-1 ring-white/10 hover:bg-black ${ui} font-semibold`}>
          <span className="w-2 h-2 rounded-full bg-[#22c55e]" aria-hidden="true" />
          Practice mode{missions.length ? ` · ${todoCount ? `${todoCount} ${todoCount === 1 ? 'mission' : 'missions'} to go` : 'all missions passed'}` : ''} ▾
        </button>
      )}

      {menu && !attempt && <PracticeMenu system={system} missions={missions} onStart={start} onReset={() => reset(true)} onExit={onExit} onClose={() => setMenu(false)} />}

      {result && attempt && (
        <div className="fixed inset-0 z-[80] bg-black/50 grid place-items-center p-4 overflow-y-auto">
          <div className="w-full max-w-[640px]">
            <ResultPanel mission={attempt.mission} result={result} onRetry={() => start(attempt.mission.key)} onDone={leaveMission} />
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className={`fixed bottom-4 left-4 z-[90] max-w-[480px] rounded-lg bg-[#c62828] text-white px-4 py-2.5 shadow-xl ${ui}`}>
          {error}
          <button type="button" onClick={() => setError('')} className="ml-3 underline">Dismiss</button>
        </div>
      )}
    </div>
  )
}
