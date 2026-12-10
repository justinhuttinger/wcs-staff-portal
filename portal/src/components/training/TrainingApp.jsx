// Training tile: practice missions in look-alike CRM / front desk screens.
// Spec: docs/superpowers/specs/2026-12-10-training-simulator-design.md
//
// home (mission cards) -> runner (mission bar + practice screen) -> result.
// The practice world lives in this component for the attempt; Submit sends
// the final state + action log and the server grades it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { trainingApi } from './trainingApi'
import { initSim, dispatchSim } from './sim/store'
import { singleFlight } from './sim/guard'
import MissionBar from './MissionBar'
import ResultPanel from './ResultPanel'
import CrmShell from './crm/CrmShell'
import Conversations from './crm/Conversations'

const SYSTEM_LABEL = { crm: 'Practice CRM', abc: 'Front Desk', call: 'Sales call' }

function MissionCard({ m, onStart }) {
  return (
    <div className="bg-surface rounded-xl border border-border p-4 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-[11px] uppercase tracking-wide text-text-muted">{SYSTEM_LABEL[m.system] || m.system}</span>
        {m.passed && <span className="ml-auto text-[11px] font-semibold text-green-500">Passed</span>}
      </div>
      <div className="font-bold text-text-primary">{m.title}</div>
      <p className="text-sm text-tile-sub flex-1">{m.prompt}</p>
      <div className="flex items-center gap-2 pt-1">
        <span className="text-xs text-text-muted">
          {m.attempts ? `Best ${m.best_score} · ${m.attempts} ${m.attempts === 1 ? 'try' : 'tries'}` : 'Not tried yet'}
        </span>
        <button type="button" onClick={() => onStart(m.key)} className="ml-auto px-3 py-1.5 rounded-lg bg-wcs-red text-white text-sm font-semibold">
          {m.attempts ? 'Practice again' : 'Start'}
        </button>
      </div>
    </div>
  )
}

export default function TrainingApp({ onBack }) {
  const [missions, setMissions] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(null) // { id, mission, world }
  const [sim, setSim] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)

  const loadMissions = useCallback(() => {
    setError('')
    trainingApi.missions().then(d => setMissions(d.missions || [])).catch(e => setError(e.message))
  }, [])
  useEffect(() => { loadMissions() }, [loadMissions])

  const start = async (key) => {
    setError('')
    setResult(null)
    try {
      const { attempt: a } = await trainingApi.start(key)
      setAttempt(a)
      setSim(initSim(a.world))
    } catch (e) { setError(e.message) }
  }

  const dispatch = useCallback((action) => setSim(s => dispatchSim(s, action)), [])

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

  const backToList = () => {
    setAttempt(null)
    setSim(null)
    setResult(null)
    loadMissions()
  }

  return (
    <div className="w-full max-w-[1400px] mx-auto px-3 sm:px-8 pb-12">
      <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border px-4 py-2.5 mb-3 flex items-center gap-3">
        <button type="button" onClick={attempt ? backToList : onBack} className="redundant-back text-sm text-tile-sub hover:text-text-primary shrink-0">&larr; Back</button>
        <span className="text-border" aria-hidden="true">|</span>
        <h2 className="text-sm font-bold text-text-primary">Training</h2>
        <span className="text-xs text-text-muted">Practice. Nothing here touches real leads or members.</span>
      </div>

      {error && <div className="bg-surface rounded-xl border border-wcs-red/50 text-wcs-red text-sm px-4 py-2.5 mb-3">{error}</div>}

      {result && attempt ? (
        <ResultPanel mission={attempt.mission} result={result} onRetry={() => start(attempt.mission.key)} onDone={backToList} />
      ) : attempt && sim ? (
        <>
          <MissionBar key={attempt.id} mission={attempt.mission} onSubmit={submit} onQuit={backToList} submitting={submitting} />
          <div className="h-[calc(100vh-260px)] min-h-[560px]">
            <CrmShell active="conversations" notice={null}>
              <Conversations state={sim.state} dispatch={dispatch} />
            </CrmShell>
          </div>
        </>
      ) : missions === null ? (
        !error && <div className="bg-surface rounded-xl border border-border p-6 text-sm text-text-muted">Loading missions…</div>
      ) : missions.length === 0 ? (
        <div className="bg-surface rounded-xl border border-border p-6 text-sm text-text-muted">No missions yet.</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {missions.map(m => <MissionCard key={m.key} m={m} onStart={start} />)}
        </div>
      )}
    </div>
  )
}
