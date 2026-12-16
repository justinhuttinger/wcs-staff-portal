// Marketing → Ideas. Claude comes up with complete ideas (hook, script, copy,
// shot list, references) built on this week's trend research and on what has
// worked for us, and every idea lands on a board to like, pass, riff on, or
// turn into a shoot request, a calendar item or a social post draft.
import { useCallback, useEffect, useRef, useState } from 'react'
import { marketingIdeas } from '../../../lib/api'
import { PageHeader, Tabs, ErrorNote, cardCls, btnPrimary, btnGhost, inputCls } from '../ui'
import IdeaDetail, { FormatBadge, EffortBadge } from './IdeaDetail'
import TrendsPanel from './TrendsPanel'

const STARTERS = [
  { label: 'January rush', brief: { goal: 'joins', timing: 'First three weeks of January', notes: 'New Year resolution crowd. Make it welcoming for beginners, not intimidating.' } },
  { label: 'Win back past members', brief: { goal: 'reactivation', audience: 'People who cancelled in the last 2 years', notes: 'What has changed since they left; make coming back feel easy.' } },
  { label: 'Member spotlights', brief: { goal: 'brand', format: 'reel', notes: 'A repeatable series featuring real members and their wins.' } },
  { label: 'Referral push', brief: { goal: 'referrals', notes: 'Get members to bring a friend.' } },
  { label: 'Kids & childcare', brief: { goal: 'kids', audience: 'Parents of young kids', notes: 'Childcare while you work out, kids programs and camps.' } },
  { label: 'Personal training', brief: { goal: 'pt', notes: 'Show what a session with a coach actually looks like.' } },
  { label: 'Fill a class', brief: { goal: 'event', notes: 'A class or event that needs more people this month.' } },
]

const EMPTY = { format: 'any', goal: 'leads', clubs: [], offer: '', audience: '', timing: '', notes: '', effort: '', count: 5, use_trends: true, use_history: true }

export default function IdeasView({ go }) {
  const [tab, setTab] = useState('new')
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState('')
  const [brief, setBrief] = useState(EMPTY)
  const [run, setRun] = useState(null)
  const [runIdeas, setRunIdeas] = useState([])
  const [runs, setRuns] = useState([])
  const [open, setOpen] = useState(null)
  const [board, setBoard] = useState([])
  const [filter, setFilter] = useState({ status: '', format: '', q: '' })
  const poll = useRef(null)

  const loadMeta = useCallback(() => marketingIdeas.meta().then(setMeta).catch(e => setError(e.message)), [])
  const loadRuns = useCallback(() => marketingIdeas.runs().then(r => setRuns(r.runs || [])).catch(() => {}), [])
  const loadBoard = useCallback(() => marketingIdeas.list({ status: filter.status || undefined, format: filter.format || undefined, q: filter.q || undefined })
    .then(r => setBoard(r.ideas || [])).catch(e => setError(e.message)), [filter])

  useEffect(() => { loadMeta(); loadRuns() }, [loadMeta, loadRuns])
  useEffect(() => { if (tab === 'board') loadBoard() }, [tab, loadBoard])
  useEffect(() => () => clearTimeout(poll.current), [])

  const watch = useCallback((id) => {
    clearTimeout(poll.current)
    const tick = () => marketingIdeas.run(id).then(r => {
      setRun(r.run); setRunIdeas(r.ideas || [])
      if (r.run.status === 'running') poll.current = setTimeout(tick, 3000)
      else { loadRuns(); loadMeta() }
    }).catch(e => { setError(e.message); poll.current = setTimeout(tick, 6000) })
    tick()
  }, [loadRuns, loadMeta])

  const start = async (extra = {}) => {
    setError('')
    try {
      const r = await marketingIdeas.startRun({ ...brief, ...extra })
      setRun(r.run); setRunIdeas([]); setTab('new'); setOpen(null)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      watch(r.run.id)
    } catch (e) { setError(e.message) }
  }

  const replace = (idea) => {
    setRunIdeas(list => list.map(i => (i.id === idea.id ? idea : i)))
    setBoard(list => list.map(i => (i.id === idea.id ? idea : i)))
    setOpen(o => (o && o.id === idea.id ? idea : o))
  }
  const rate = async (idea, rating) => {
    const next = idea.rating === rating ? 0 : rating
    const status = next === 1 && idea.status === 'new' ? 'liked' : next === -1 ? 'passed' : (idea.status === 'passed' || idea.status === 'liked') && next === 0 ? 'new' : idea.status
    replace({ ...idea, rating: next, status })
    try { const r = await marketingIdeas.update(idea.id, { rating: next, status }); replace(r.idea) } catch (e) { setError(e.message) }
  }

  const fromTrend = (text) => {
    setBrief(b => ({ ...b, use_trends: true, notes: text }))
    setTab('new')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div>
      <PageHeader title="Ideas" sub="Complete ideas with scripts, copy and shot lists, built on what's trending and what has worked for us">
        <Tabs value={tab} onChange={setTab} tabs={[{ key: 'new', label: 'New ideas' }, { key: 'board', label: 'Idea board' }, { key: 'trends', label: 'Trends' }]} />
      </PageHeader>
      <ErrorNote error={error} />
      {meta && !meta.ai && <p className={`${cardCls} p-4 text-sm text-text-muted mb-4`}>Ideas need ANTHROPIC_API_KEY on the API service.</p>}

      {tab === 'new' && (
        <div className="grid lg:grid-cols-[380px_1fr] gap-5 items-start">
          <BriefForm meta={meta} brief={brief} setBrief={setBrief} onStart={() => start()} busy={run?.status === 'running'} runs={runs}
            onOpenRun={(r) => { setRun(r); setRunIdeas([]); watch(r.id) }} />
          <div className="min-w-0">
            {!run && <Welcome onPick={(b) => setBrief({ ...EMPTY, ...b })} />}
            {run && <RunView run={run} ideas={runIdeas} onOpen={setOpen} onRate={rate} onRetry={() => start()} />}
          </div>
        </div>
      )}

      {tab === 'board' && (
        <Board ideas={board} filter={filter} setFilter={setFilter} meta={meta} onOpen={setOpen} onRate={rate} />
      )}

      {tab === 'trends' && <TrendsPanel onIdeas={fromTrend} onChanged={loadMeta} />}

      {open && (
        <IdeaDetail idea={open} meta={meta} onClose={() => setOpen(null)} onChange={replace} onRate={rate}
          onRiff={(direction) => start({ seed_idea_id: open.id, riff: direction, count: 3 })}
          onDeleted={(id) => { setOpen(null); setBoard(l => l.filter(i => i.id !== id)); setRunIdeas(l => l.filter(i => i.id !== id)) }}
          go={go} />
      )}
    </div>
  )
}

function Chip({ on, onClick, children }) {
  return (
    <button type="button" onClick={onClick}
      className={`px-2.5 py-1 rounded-full border text-xs font-semibold transition-colors ${on ? 'border-wcs-red bg-wcs-red text-white' : 'border-border bg-surface text-text-muted hover:text-text-primary'}`}>
      {children}
    </button>
  )
}

const Label = ({ children }) => <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted mb-1.5">{children}</p>

function BriefForm({ meta, brief, setBrief, onStart, busy, runs, onOpenRun }) {
  const set = (k, v) => setBrief(b => ({ ...b, [k]: v }))
  const toggleClub = (slug) => set('clubs', brief.clubs.includes(slug) ? brief.clubs.filter(s => s !== slug) : [...brief.clubs, slug])
  const trendAge = meta?.trends ? Math.floor((Date.now() - new Date(meta.trends.created_at).getTime()) / 86400000) : null
  return (
    <div className={`${cardCls} p-4 space-y-4 lg:sticky lg:top-4`}>
      <div>
        <Label>What do you need?</Label>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(meta?.formats || { any: 'A mix' }).map(([k, v]) => (
            <Chip key={k} on={brief.format === k} onClick={() => set('format', k)}>{k === 'any' ? 'Surprise me' : v.split(' (')[0].split(',')[0]}</Chip>
          ))}
        </div>
      </div>
      <div>
        <Label>Goal</Label>
        <select className={inputCls} value={brief.goal} onChange={e => set('goal', e.target.value)}>
          {Object.entries(meta?.goals || { leads: 'Get new leads' }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div>
        <Label>For</Label>
        <div className="flex flex-wrap gap-1.5">
          <Chip on={!brief.clubs.length} onClick={() => set('clubs', [])}>All clubs</Chip>
          {(meta?.clubs || []).map(c => <Chip key={c.slug} on={brief.clubs.includes(c.slug)} onClick={() => toggleClub(c.slug)}>{c.name}</Chip>)}
        </div>
      </div>
      <label className="block"><Label>Offer or promo (optional)</Label>
        <input className={inputCls} value={brief.offer} onChange={e => set('offer', e.target.value)} placeholder="e.g. $0 enrollment through Jan 31" /></label>
      <label className="block"><Label>Who it's for (optional)</Label>
        <input className={inputCls} value={brief.audience} onChange={e => set('audience', e.target.value)} placeholder="e.g. busy parents, 30-45" /></label>
      <label className="block"><Label>When (optional)</Label>
        <input className={inputCls} value={brief.timing} onChange={e => set('timing', e.target.value)} placeholder="e.g. first two weeks of January" /></label>
      <label className="block"><Label>Anything else</Label>
        <textarea className={`${inputCls} min-h-[70px]`} value={brief.notes} onChange={e => set('notes', e.target.value)} placeholder="What's going on, what you've tried, what to avoid…" /></label>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Production</Label>
          <select className={inputCls} value={brief.effort} onChange={e => set('effort', e.target.value)}>
            <option value="">Any</option><option value="phone">Phone only</option><option value="small_shoot">Small shoot</option><option value="full_production">Full production</option>
          </select>
        </div>
        <div>
          <Label>How many</Label>
          <div className="flex gap-1.5">{[3, 5, 8].map(n => <Chip key={n} on={brief.count === n} onClick={() => set('count', n)}>{n}</Chip>)}</div>
        </div>
      </div>
      <div className="space-y-2">
        <label className="flex items-start gap-2 text-sm text-text-primary">
          <input type="checkbox" className="mt-0.5" checked={brief.use_trends} onChange={e => set('use_trends', e.target.checked)} />
          <span>Use what's trending now
            <span className="block text-[11px] text-text-muted">{trendAge == null ? 'Researches the web first (about a minute)' : trendAge > 7 ? `Research is ${trendAge} days old, so it will look again first` : `Uses this week's research (${trendAge === 0 ? 'today' : `${trendAge} day${trendAge === 1 ? '' : 's'} ago`})`}</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-text-primary">
          <input type="checkbox" className="mt-0.5" checked={brief.use_history} onChange={e => set('use_history', e.target.checked)} />
          <span>Learn from what worked for us
            <span className="block text-[11px] text-text-muted">Our cheapest Meta leads, best social posts and best emails (last 90 days), plus ideas you liked or passed on</span>
          </span>
        </label>
      </div>
      <button type="button" disabled={busy || meta?.ai === false} onClick={onStart} className={`${btnPrimary} w-full py-2.5 text-sm`}>
        {busy ? 'Working on it…' : `Give me ${brief.count} ideas`}
      </button>
      {runs.length > 0 && (
        <div className="pt-2 border-t border-border">
          <Label>Recent</Label>
          <ul className="space-y-1">
            {runs.slice(0, 6).map(r => (
              <li key={r.id}>
                <button type="button" onClick={() => onOpenRun(r)} className="w-full text-left text-xs text-text-muted hover:text-text-primary truncate">
                  {new Date(r.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' })} · {meta?.goals?.[r.brief?.goal]?.split(' (')[0] || r.brief?.goal}
                  {r.brief?.seed_idea_id ? ' · riff' : ''} · {r.status === 'done' ? `${r.idea_count} ideas` : r.status === 'running' ? 'working…' : 'failed'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Welcome({ onPick }) {
  return (
    <div className={`${cardCls} p-6`}>
      <h2 className="text-lg font-bold text-text-primary">Not sure where to start?</h2>
      <p className="text-sm text-text-muted mt-1">Pick a starter, change anything on the left, then hit the button. Every idea comes with a hook, a full script, ready-to-use copy, a shot list and what you need to make it.</p>
      <div className="flex flex-wrap gap-2 mt-4">
        {STARTERS.map(s => <button key={s.label} type="button" onClick={() => onPick(s.brief)} className={btnGhost}>{s.label}</button>)}
      </div>
    </div>
  )
}

function RunView({ run, ideas, onOpen, onRate, onRetry }) {
  if (run.status === 'running') {
    return (
      <div className={`${cardCls} p-8 text-center`}>
        <div className="mx-auto w-10 h-10 rounded-full border-4 border-border border-t-wcs-red animate-spin" />
        <p className="text-sm font-semibold text-text-primary mt-4">{run.stage || 'Working on it'}…</p>
        <p className="text-xs text-text-muted mt-1">You can leave this page; the ideas will be on the Idea board when they're done.</p>
      </div>
    )
  }
  if (run.status === 'error') {
    return (
      <div className={`${cardCls} p-6`}>
        <p className="text-sm font-semibold text-wcs-red">That didn't work</p>
        <p className="text-sm text-text-muted mt-1">{run.error}</p>
        <button type="button" className={`${btnGhost} mt-3`} onClick={onRetry}>Try again</button>
      </div>
    )
  }
  return (
    <div className="grid md:grid-cols-2 gap-3">
      {ideas.map(i => <IdeaCard key={i.id} idea={i} onOpen={() => onOpen(i)} onRate={onRate} />)}
    </div>
  )
}

export function IdeaCard({ idea, onOpen, onRate }) {
  const d = idea.data || {}
  return (
    <div className={`${cardCls} p-4 flex flex-col ${idea.status === 'passed' ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <FormatBadge format={d.format} />
        <EffortBadge effort={d.production?.effort} />
        {d.trend && <span className="text-[10px] font-bold uppercase tracking-wide text-violet-700 bg-violet-50 border border-violet-200 rounded px-1.5 py-0.5 truncate max-w-[180px]" title={d.trend}>Trend: {d.trend}</span>}
        {idea.status !== 'new' && <span className="ml-auto text-[10px] font-bold uppercase tracking-wide text-text-muted">{idea.status.replace('_', ' ')}</span>}
      </div>
      <button type="button" onClick={onOpen} className="text-left mt-2 flex-1">
        <h3 className="text-base font-bold text-text-primary leading-snug">{idea.title}</h3>
        {d.hook && <p className="text-sm text-text-primary mt-1.5">“{d.hook}”</p>}
        <p className="text-xs text-text-muted mt-1.5 line-clamp-3">{d.concept}</p>
      </button>
      <div className="flex items-center gap-1 mt-3">
        <button type="button" aria-label="Like" onClick={() => onRate(idea, 1)}
          className={`w-8 h-8 rounded-lg border text-sm ${idea.rating === 1 ? 'border-emerald-600 bg-emerald-50' : 'border-border'}`}>👍</button>
        <button type="button" aria-label="Pass" onClick={() => onRate(idea, -1)}
          className={`w-8 h-8 rounded-lg border text-sm ${idea.rating === -1 ? 'border-wcs-red bg-wcs-red/5' : 'border-border'}`}>👎</button>
        <span className="text-[11px] text-text-muted ml-1">{(d.script || []).length} script parts · {(d.shot_list || []).length} shots</span>
        <button type="button" onClick={onOpen} className={`${btnPrimary} ml-auto`}>Open</button>
      </div>
    </div>
  )
}

function Board({ ideas, filter, setFilter, meta, onOpen, onRate }) {
  const STAT = [['', 'Active'], ['new', 'New'], ['liked', 'Liked'], ['in_production', 'In production'], ['used', 'Used'], ['passed', 'Passed'], ['all', 'Everything']]
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="flex flex-wrap gap-1.5">{STAT.map(([k, l]) => <Chip key={k} on={filter.status === k} onClick={() => setFilter(f => ({ ...f, status: k }))}>{l}</Chip>)}</div>
        <select className={`${inputCls} !w-auto`} value={filter.format} onChange={e => setFilter(f => ({ ...f, format: e.target.value }))}>
          <option value="">Every format</option>
          {Object.entries(meta?.formats || {}).filter(([k]) => k !== 'any').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input className={`${inputCls} !w-56`} placeholder="Search titles" value={filter.q} onChange={e => setFilter(f => ({ ...f, q: e.target.value }))} />
      </div>
      {ideas.length === 0
        ? <p className={`${cardCls} p-6 text-sm text-text-muted text-center`}>No ideas here yet. Generate some on the New ideas tab.</p>
        : <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{ideas.map(i => <IdeaCard key={i.id} idea={i} onOpen={() => onOpen(i)} onRate={onRate} />)}</div>}
    </div>
  )
}
