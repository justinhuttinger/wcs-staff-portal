import { useMemo, useState } from 'react'
import { getTrainingNewHire } from '../../lib/api'
import { exportCSV } from '../../lib/export'
import { useCancellableFetch } from '../../hooks/useCancellableFetch'
import DesktopLoading from '../DesktopLoading'
import { StatBlock, StatCell } from './StatBlock'
import { LOCATION_NAMES } from '../../config/locations'

// ---------------------------------------------------------------------------
// Training — Operandio new hire onboarding, per club and per person.
//
// Training modules first (WCS New Hire Onboarding), then trainer sign-offs
// (New Hire Observation). NO DATE RANGE: this answers "where do we stand right
// now", and something that went overdue last month is still overdue today.
// ---------------------------------------------------------------------------

const CLUB_LABEL = Object.fromEntries(LOCATION_NAMES.map(n => [n.toLowerCase(), n]))
const clubName = slug => CLUB_LABEL[slug] || (slug ? slug[0].toUpperCase() + slug.slice(1) : slug)

// Semantic, and separate from the report accent: these encode state, not brand.
const STATUS_STYLE = {
  complete:    'bg-green-100 text-green-800 border-green-200',
  overdue:     'bg-red-100 text-red-800 border-red-200',
  in_progress: 'bg-amber-100 text-amber-800 border-amber-200',
  not_started: 'bg-gray-100 text-gray-700 border-gray-200',
}

function Pill({ label, style }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${style}`}>
      {label}
    </span>
  )
}

/** A date, or an em dash. Operandio timestamps are UTC instants. */
function fmtDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function Progress({ percent }) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0))
  return (
    <span className="inline-flex items-center gap-2">
      <span className="w-16 h-1.5 rounded-full bg-bg border border-border overflow-hidden">
        <span className="block h-full rounded-full bg-wcs-red/70" style={{ width: `${p}%` }} />
      </span>
      <span className="tabular-nums text-xs text-text-muted w-8 text-right">{p}%</span>
    </span>
  )
}

// ---------------------------------------------------------------------------
// New hire: training modules, then trainer sign-offs (observation).
//
// Skipped sign-offs count as NOT trained. Operandio calls an observation 100%
// complete when the trainer skips; this tab does not.
// ---------------------------------------------------------------------------

const STAGE = {
  online_not_started:      { label: 'Modules Not Started',      style: 'bg-gray-100 text-gray-700 border-gray-200' },
  online_in_progress:      { label: 'Modules In Progress',      style: 'bg-amber-100 text-amber-800 border-amber-200' },
  waiting_observation:     { label: 'Waiting on Observation',  style: 'bg-blue-100 text-blue-800 border-blue-200' },
  observation_in_progress: { label: 'Observation In Progress', style: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  complete:                { label: 'Fully Trained',           style: 'bg-green-100 text-green-800 border-green-200' },
}

const pctText = v => (v == null ? '—' : `${v}%`)

function ModulesCell({ a }) {
  if (!a) return <span className="text-xs text-text-muted">Not assigned</span>
  if (a.status === 'complete') return <span className="text-xs text-green-700">Done {fmtDate(a.completed_at)}</span>
  const total = a.modules_total || 0
  return (
    <span className="inline-flex items-center gap-2">
      <Progress percent={a.percent_complete} />
      {total > 0 && <span className="text-[11px] text-text-muted tabular-nums">{a.modules_done || 0}/{total}</span>}
    </span>
  )
}

function SignoffCell({ a }) {
  if (!a) return <span className="text-xs text-text-muted">Not assigned</span>
  const total = a.modules_total || 0
  return (
    <span className="text-xs tabular-nums">
      <span className="font-semibold text-text-primary">{a.modules_done || 0}/{total || '?'}</span>
      <span className="text-text-muted"> trained</span>
      {a.modules_skipped > 0 && <span className="text-amber-700"> · {a.modules_skipped} skipped</span>}
    </span>
  )
}

function NewHireClubs({ rows }) {
  if (!rows || rows.length === 0) {
    return <p className="text-sm text-text-muted py-6 text-center">Nobody has the new hire courses assigned in this selection.</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[11px] uppercase tracking-wide text-text-muted border-b border-border">
            <th className="text-left py-2 px-3 font-semibold">Club</th>
            <th className="text-right py-2 px-3 font-semibold">New Hires</th>
            <th className="text-right py-2 px-3 font-semibold">Modules In Progress</th>
            <th className="text-right py-2 px-3 font-semibold">Waiting on Obs.</th>
            <th className="text-right py-2 px-3 font-semibold">Obs. In Progress</th>
            <th className="text-right py-2 px-3 font-semibold">Fully Trained</th>
            <th className="text-right py-2 px-3 font-semibold">Overdue</th>
            <th className="text-right py-2 px-3 font-semibold">% Modules Done</th>
            <th className="text-right py-2 px-3 font-semibold">% Fully Trained</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.location_slug} className="border-b border-border/60">
              <td className="py-2 px-3 text-text-primary font-medium">{clubName(r.location_slug)}</td>
              <td className="py-2 px-3 text-right tabular-nums">{r.people}</td>
              <td className="py-2 px-3 text-right tabular-nums">{r.online_not_started + r.online_in_progress}</td>
              <td className={`py-2 px-3 text-right tabular-nums ${r.waiting_observation > 0 ? 'text-blue-700 font-semibold' : 'text-text-muted'}`}>{r.waiting_observation}</td>
              <td className="py-2 px-3 text-right tabular-nums">{r.observation_in_progress}</td>
              <td className="py-2 px-3 text-right tabular-nums text-green-700">{r.complete}</td>
              <td className={`py-2 px-3 text-right tabular-nums ${r.overdue > 0 ? 'text-wcs-red font-semibold' : 'text-text-muted'}`}>{r.overdue}</td>
              <td className="py-2 px-3 text-right tabular-nums">{pctText(r.percent_online_complete)}</td>
              <td className="py-2 px-3 text-right tabular-nums font-semibold text-text-primary">{pctText(r.percent_fully_trained)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function NewHirePersonRow({ p, expanded, onToggle }) {
  const stage = STAGE[p.stage] || STAGE.online_not_started
  const signoffs = p.observation?.modules || []
  const canExpand = signoffs.length > 0
  // The date that matters next: the observation's once the modules are done.
  const next = p.online?.status === 'complete' && p.observation ? p.observation : (p.online || p.observation)
  return (
    <>
      <tr
        className={`border-b border-border/60 ${canExpand ? 'cursor-pointer hover:bg-bg' : ''}`}
        onClick={canExpand ? onToggle : undefined}
      >
        <td className="py-2 px-3">
          <span className="inline-flex items-center gap-2">
            <span className="text-text-muted text-[10px] w-2" aria-hidden="true">{canExpand ? (expanded ? '▼' : '▶') : ''}</span>
            <span className="text-text-primary font-medium">{p.full_name || '—'}</span>
          </span>
        </td>
        <td className="py-2 px-3 text-text-muted">{p.locations.map(clubName).join(', ') || '—'}</td>
        <td className="py-2 px-3">
          <span className="inline-flex items-center gap-1.5 flex-wrap">
            <Pill label={stage.label} style={stage.style} />
            {p.overdue && <Pill label="Overdue" style={STATUS_STYLE.overdue} />}
          </span>
        </td>
        <td className="py-2 px-3"><ModulesCell a={p.online} /></td>
        <td className="py-2 px-3"><SignoffCell a={p.observation} /></td>
        <td className="py-2 px-3 text-xs text-text-muted whitespace-nowrap">
          {p.stage === 'complete' ? '—' : fmtDate(next?.due_at)}
        </td>
      </tr>
      {expanded && signoffs.map((m, i) => (
        <tr key={`${m.id}-${i}`} className="border-b border-border/40 bg-bg/40">
          <td className="py-1.5 px-3 pl-9 text-text-primary" colSpan={3}>{m.name || '—'}</td>
          <td className="py-1.5 px-3" colSpan={3}>
            {m.skipped
              ? <Pill label="Skipped" style={STATUS_STYLE.in_progress} />
              : m.completed_at
                ? <span className="text-xs text-green-700">Trained {fmtDate(m.completed_at)}</span>
                : <span className="text-xs text-text-muted">Not yet</span>}
          </td>
        </tr>
      ))}
    </>
  )
}

function NewHire({ data, search, setSearch }) {
  const [openId, setOpenId] = useState(null)
  const people = data?.people || []
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? people.filter(p => String(p.full_name || '').toLowerCase().includes(q)) : people
  }, [people, search])
  const t = data?.totals

  return (
    <div className="space-y-4">
      <StatBlock cols={6}>
        <StatCell label="New Hires" value={t?.people ?? 0} sub="Assigned onboarding" />
        <StatCell label="Modules In Progress" value={(t?.online_not_started ?? 0) + (t?.online_in_progress ?? 0)} sub={`${pctText(t?.percent_online_complete)} finished modules`} />
        <StatCell label="Waiting on Observation" value={t?.waiting_observation ?? 0} sub="Modules done, no sign-offs" />
        <StatCell label="Observation In Progress" value={t?.observation_in_progress ?? 0} sub="Some sign-offs trained" />
        <StatCell label="Fully Trained" value={t?.complete ?? 0} sub={`${pctText(t?.percent_fully_trained)} of new hires`} />
        <StatCell label="Overdue" value={t?.overdue ?? 0} sub="Either course past due" />
      </StatBlock>

      <NewHireClubs rows={data?.by_location} />

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <input
          id="training-newhire-search"
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search staff"
          className="px-3 py-1.5 text-sm rounded-lg border border-border bg-surface min-w-[200px]"
        />
        <p className="text-[11px] text-text-muted">
          Overdue first, then earliest stage. Skipped sign-offs count as not trained. Click a row for sign-offs.
        </p>
      </div>
      {filtered.length === 0 ? (
        <p className="text-sm text-text-muted py-6 text-center">Nobody matches.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-text-muted border-b border-border">
                <th className="text-left py-2 px-3 font-semibold">Staff</th>
                <th className="text-left py-2 px-3 font-semibold">Club</th>
                <th className="text-left py-2 px-3 font-semibold">Stage</th>
                <th className="text-left py-2 px-3 font-semibold">Modules</th>
                <th className="text-left py-2 px-3 font-semibold">Sign-Offs</th>
                <th className="text-left py-2 px-3 font-semibold">Due</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(p => (
                <NewHirePersonRow
                  key={p.user_id}
                  p={p}
                  expanded={openId === p.user_id}
                  onToggle={() => setOpenId(openId === p.user_id ? null : p.user_id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

export default function TrainingReport({ locationSlug }) {
  const [search, setSearch] = useState('')

  // Every hook above the guards, deliberately (see the Day One white-screen).
  const params = useMemo(() => ({ location_slug: locationSlug || 'all' }), [locationSlug])
  const res = useCancellableFetch(
    signal => getTrainingNewHire(params, { cache: true, signal }), [params])

  if (res.loading) return <DesktopLoading variant="report" />
  if (res.error) return <p className="text-wcs-red text-sm py-4">{res.error.message || String(res.error)}</p>

  const data = res.data
  const people = data?.people || []

  function handleExport() {
    const rows = [['Staff', 'Clubs', 'Stage', 'Overdue', 'Modules Done', 'Modules Total', 'Modules Completed', 'Sign-Offs Trained', 'Sign-Offs Skipped', 'Sign-Offs Total', 'Due']]
    for (const p of people) {
      rows.push([
        p.full_name, p.locations.map(clubName).join(' / '), STAGE[p.stage]?.label || p.stage, p.overdue ? 'Yes' : '',
        p.online ? (p.online.modules_done ?? '') : 'Not assigned', p.online?.modules_total ?? '',
        p.online?.completed_at ? p.online.completed_at.slice(0, 10) : '',
        p.observation ? (p.observation.modules_done ?? '') : 'Not assigned', p.observation?.modules_skipped ?? '',
        p.observation?.modules_total ?? '',
        (p.observation?.due_at || p.online?.due_at || '').slice(0, 10),
      ])
    }
    exportCSV(rows, `new-hire-training-${new Date().toISOString().slice(0, 10)}`)
  }

  return (
    <div className="space-y-4">
      <div className="bg-surface rounded-xl border border-border p-3 flex flex-wrap items-center gap-3">
        <p className="text-[11px] text-text-muted flex-1">
          Where new hire training stands right now, not over a date range.
          {data?.synced_at && <> Synced {fmtDate(data.synced_at)}.</>}
          {data?.sync_error && <span className="text-wcs-red"> Last sync failed: {data.sync_error}</span>}
        </p>
        <button onClick={handleExport} className="text-xs px-2 py-1 rounded border border-border hover:bg-bg">
          Export CSV
        </button>
      </div>
      <div className="bg-surface rounded-xl border border-border p-3">
        <NewHire data={data} search={search} setSearch={setSearch} />
      </div>
    </div>
  )
}
