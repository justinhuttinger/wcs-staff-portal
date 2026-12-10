// Score + what each check found, after a mission is submitted.
export default function ResultPanel({ mission, result, onRetry, onDone }) {
  const { score, passed, results = [] } = result
  return (
    <div className="max-w-[640px] mx-auto bg-surface rounded-xl border border-border p-6">
      <div className="flex items-center gap-4">
        <div className={`w-20 h-20 rounded-full grid place-items-center text-2xl font-bold border-4 ${passed ? 'border-green-500 text-green-500' : 'border-wcs-red text-wcs-red'}`}>
          {score}
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-text-muted">{mission.title}</div>
          <div className="text-lg font-bold text-text-primary">{passed ? 'Passed' : 'Not yet'}</div>
          <div className="text-sm text-tile-sub">{passed ? 'Nice work. Practice again any time.' : '80 passes. Read the notes below and try again.'}</div>
        </div>
      </div>
      <ul className="mt-5 divide-y divide-border">
        {results.map(r => (
          <li key={r.id} className="py-2.5 flex gap-3">
            <span className={`shrink-0 w-5 h-5 rounded-full grid place-items-center text-xs font-bold text-white ${r.ok ? 'bg-green-500' : 'bg-wcs-red'}`} aria-label={r.ok ? 'Passed' : 'Missed'}>
              {r.ok ? '✓' : '✗'}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-text-primary">{r.label}</div>
              <div className="text-sm text-tile-sub">{r.message}</div>
            </div>
            <span className="ml-auto text-xs text-text-muted shrink-0">{r.ok ? r.weight : 0}/{r.weight}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex gap-2 justify-end">
        <button type="button" onClick={onDone} className="px-4 py-2 rounded-lg border border-border text-sm text-text-primary hover:bg-surface-hover">Back to missions</button>
        <button type="button" onClick={onRetry} className="px-4 py-2 rounded-lg bg-wcs-red text-white text-sm font-semibold">Try again</button>
      </div>
    </div>
  )
}
