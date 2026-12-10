import { useEffect, useState } from 'react'

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// The strip above a practice screen: the task, a timer, hints, Submit / Quit.
export default function MissionBar({ mission, onSubmit, onQuit, submitting }) {
  const [elapsed, setElapsed] = useState(0)
  const [showHints, setShowHints] = useState(false)
  useEffect(() => {
    const t = setInterval(() => setElapsed(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [])

  return (
    <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border px-4 py-3 mb-3">
      <div className="flex items-start gap-3 flex-wrap">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] uppercase tracking-wide text-text-muted">Practice mission</div>
          <div className="font-bold text-text-primary">{mission.title}</div>
          <p className="text-sm text-tile-sub mt-0.5">{mission.prompt}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-sm tabular-nums text-text-muted" aria-label="Time spent">{mmss(elapsed)}</span>
          {mission.hints?.length > 0 && (
            <button type="button" onClick={() => setShowHints(v => !v)} className="px-3 py-1.5 rounded-lg border border-border text-sm text-text-primary hover:bg-surface-hover">
              {showHints ? 'Hide hints' : 'Hints'}
            </button>
          )}
          <button type="button" onClick={onQuit} className="px-3 py-1.5 rounded-lg border border-border text-sm text-text-primary hover:bg-surface-hover">Quit</button>
          <button type="button" onClick={onSubmit} disabled={submitting} className="px-4 py-1.5 rounded-lg bg-wcs-red text-white text-sm font-semibold disabled:opacity-50">
            {submitting ? 'Checking…' : 'Submit'}
          </button>
        </div>
      </div>
      {showHints && (
        <ul className="mt-2 list-disc pl-5 text-sm text-tile-sub space-y-0.5">
          {mission.hints.map((h, i) => <li key={i}>{h}</li>)}
        </ul>
      )}
    </div>
  )
}
