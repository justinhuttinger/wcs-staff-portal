// Trends: Claude searches the web for what is working in fitness marketing
// right now and what is coming up. Ideas reuse the latest research for a week.
import { useCallback, useEffect, useRef, useState } from 'react'
import { marketingIdeas } from '../../../lib/api'
import { cardCls, btnPrimary, btnGhost, inputCls, ErrorNote } from '../ui'

const LIFESPAN = {
  rising: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  peaking: 'text-amber-800 bg-amber-50 border-amber-200',
  fading: 'text-text-muted bg-bg border-border',
  evergreen: 'text-sky-800 bg-sky-50 border-sky-200',
}
const CATEGORY = { video_format: 'Video format', topic: 'Topic', campaign: 'Campaign', tactic: 'Tactic' }

export default function TrendsPanel({ onIdeas, onChanged }) {
  const [state, setState] = useState(null)
  const [focus, setFocus] = useState('')
  const [error, setError] = useState('')
  const [cat, setCat] = useState('')
  const timer = useRef(null)

  const load = useCallback(() => marketingIdeas.trends().then(r => {
    setState(r)
    clearTimeout(timer.current)
    if (r.running) timer.current = setTimeout(load, 4000)
    else onChanged?.()
  }).catch(e => setError(e.message)), [onChanged])
  useEffect(() => { load(); return () => clearTimeout(timer.current) }, [load])

  const research = async () => {
    setError('')
    try { await marketingIdeas.startTrends(focus); load() } catch (e) { setError(e.message) }
  }

  const rep = state?.latest
  const report = rep?.report
  const trends = (report?.trends || []).filter(t => !cat || t.category === cat)
  const failed = state?.last?.status === 'error' ? state.last : null

  return (
    <div className="space-y-4">
      <ErrorNote error={error} />
      <div className={`${cardCls} p-4 flex flex-wrap items-end gap-3`}>
        <label className="flex-1 min-w-[240px]">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted mb-1">Focus (optional)</span>
          <input className={inputCls} value={focus} onChange={e => setFocus(e.target.value)} placeholder="e.g. Reels for strength training, January promos, Hyrox" />
        </label>
        <button type="button" className={btnPrimary} disabled={!!state?.running} onClick={research}>
          {state?.running ? 'Researching…' : rep ? 'Research again' : 'Research trends now'}
        </button>
        <p className="w-full text-[11px] text-text-muted">
          Claude searches the web (about a minute) for video formats, fitness topics, what big brands are running, and dates coming up. New ideas reuse this for 7 days.
          {rep && ` Last researched ${new Date(rep.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}${rep.searches ? ` from ${rep.searches} searches` : ''}.`}
        </p>
      </div>

      {state?.running && (
        <div className={`${cardCls} p-6 text-center`}>
          <div className="mx-auto w-8 h-8 rounded-full border-4 border-border border-t-wcs-red animate-spin" />
          <p className="text-sm text-text-primary mt-3">Searching the web for what's working right now…</p>
        </div>
      )}
      {failed && !state?.running && <p className={`${cardCls} p-4 text-sm text-wcs-red`}>Last research failed: {failed.error}</p>}
      {!rep && !state?.running && state && <p className={`${cardCls} p-6 text-sm text-text-muted text-center`}>No research yet. Hit "Research trends now".</p>}

      {report && (
        <>
          {report.summary && (
            <div className={`${cardCls} p-4 border-l-4 !border-l-wcs-red`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">The big picture</p>
              <p className="text-sm text-text-primary mt-1">{report.summary}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {[['', 'All'], ...Object.entries(CATEGORY)].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setCat(k)}
                className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${cat === k ? 'border-wcs-red bg-wcs-red text-white' : 'border-border bg-surface text-text-muted'}`}>{l}</button>
            ))}
          </div>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
            {trends.map((t, i) => (
              <div key={i} className={`${cardCls} p-4 flex flex-col`}>
                <div className="flex flex-wrap items-center gap-1.5">
                  {t.lifespan && <span className={`text-[10px] font-bold uppercase tracking-wide border rounded px-1.5 py-0.5 ${LIFESPAN[t.lifespan] || LIFESPAN.fading}`}>{t.lifespan}</span>}
                  {t.category && <span className="text-[10px] font-semibold text-text-muted">{CATEGORY[t.category] || t.category}</span>}
                  {t.platforms?.length > 0 && <span className="text-[10px] text-text-muted ml-auto">{t.platforms.join(' · ')}</span>}
                </div>
                <h3 className="text-base font-bold text-text-primary mt-2">{t.name}</h3>
                <p className="text-sm text-text-primary mt-1">{t.what}</p>
                {t.why_it_fits && <p className="text-xs text-text-muted mt-2"><span className="font-semibold">Why it fits: </span>{t.why_it_fits}</p>}
                {t.how_to_use && <p className="text-xs text-text-primary mt-2 bg-bg rounded p-2"><span className="font-semibold">For us: </span>{t.how_to_use}</p>}
                {t.sources?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                    {t.sources.slice(0, 3).map((s, j) => <a key={j} href={s.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-wcs-red hover:underline truncate max-w-[220px]">{s.title || new URL(s.url).hostname}</a>)}
                  </div>
                )}
                <button type="button" className={`${btnGhost} mt-3 self-start`} onClick={() => onIdeas(`Build on this trend: ${t.name}. ${t.how_to_use}`)}>Ideas from this</button>
              </div>
            ))}
          </div>

          {report.moments?.length > 0 && (
            <div className={`${cardCls} p-4`}>
              <h3 className="text-sm font-bold text-text-primary mb-2">Coming up</h3>
              <ul className="divide-y divide-border">
                {report.moments.map((m, i) => (
                  <li key={i} className="py-2 flex items-start gap-3">
                    <span className="text-xs font-bold text-wcs-red w-28 shrink-0">{m.date}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-text-primary">{m.name}</p>
                      <p className="text-xs text-text-muted">{m.angle}</p>
                    </div>
                    <button type="button" className={btnGhost} onClick={() => onIdeas(`Plan around ${m.name} (${m.date}): ${m.angle}`)}>Ideas</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {rep.sources?.length > 0 && (
            <details className={`${cardCls} p-4`}>
              <summary className="text-sm font-semibold text-text-primary cursor-pointer">Everything it read ({rep.sources.length})</summary>
              <ul className="mt-2 space-y-1">
                {rep.sources.map((s, i) => <li key={i}><a href={s.url} target="_blank" rel="noopener noreferrer" className="text-xs text-wcs-red hover:underline">{s.title || s.url}</a></li>)}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  )
}
