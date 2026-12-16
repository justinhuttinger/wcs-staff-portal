// Marketing → Social: plan, approve and publish Facebook + Instagram posts.
//
// Calendar and Queue show what is going out; Review holds what came in
// through assignment upload links; Assignments hands out those links;
// Posted is the history with links and stats.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { marketingSocial } from '../../../lib/api'
import { inputCls, btnPrimary, btnGhost, cardCls, ErrorNote, Field, Modal, PageHeader, Tabs, clubName, useHubMeta, RangePicker, rangeFor } from '../ui'
import SocialComposer, { StatusPill, PlatformIcons, Thumb } from './SocialComposer'
import SocialReport from './SocialReport'

const pad = n => String(n).padStart(2, '0')
const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}` }
const timeOf = d => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const fmtDay = d => new Date(d).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
const TYPE_LABEL = { feed: 'Post', carousel: 'Carousel', reel: 'Reel', story: 'Story', text: 'Text' }

function monthGrid(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = new Date(first); start.setDate(1 - first.getDay())
  return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d })
}

function PostChip({ p, onOpen, draggable, onDragStart }) {
  return (
    <button type="button" onClick={() => onOpen(p)} draggable={draggable} onDragStart={onDragStart}
      className={`w-full flex items-center gap-1.5 rounded-md border px-1 py-0.5 text-left text-[11px] hover:border-text-muted ${p.status === 'failed' ? 'border-red-300 bg-red-50' : p.status === 'posted' ? 'border-emerald-200 bg-emerald-50/60' : p.status === 'in_review' ? 'border-amber-200 bg-amber-50' : 'border-border bg-surface'}`}>
      <Thumb m={p.media?.[0]} className="w-6 h-6 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1"><PlatformIcons platforms={p.platforms} size={11} /><span className="text-text-muted">{p.scheduled_at ? timeOf(p.scheduled_at) : ''}</span></span>
        <span className={`block truncate text-text-primary ${p.title ? 'font-semibold' : ''}`}>{p.title || p.caption || TYPE_LABEL[p.post_type]}</span>
      </span>
    </button>
  )
}

const VIEWS = [{ key: 'day', label: 'Day' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]
const isPhone = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }

function Calendar({ posts, onOpen, onNew, onMove }) {
  // Phones open on Week: a month grid is too small to read there.
  const [view, setView] = useState(() => { try { return sessionStorage.getItem('wcs-social-view') || (isPhone() ? 'week' : 'month') } catch { return 'month' } })
  useEffect(() => { try { sessionStorage.setItem('wcs-social-view', view) } catch { /* private mode */ } }, [view])
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const month = useMemo(() => new Date(anchor.getFullYear(), anchor.getMonth(), 1), [anchor])
  const days = useMemo(() => monthGrid(month), [month])
  const weekStart = useMemo(() => addDays(anchor, -anchor.getDay()), [anchor])
  const byDay = useMemo(() => {
    const m = {}
    for (const p of posts) {
      const when = p.published_at && ['posted', 'partial'].includes(p.status) ? p.published_at : p.scheduled_at
      if (!when || p.status === 'cancelled') continue
      ;(m[dayKey(when)] ||= []).push(p)
    }
    for (const k of Object.keys(m)) m[k].sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)))
    return m
  }, [posts])
  const today = dayKey(new Date())
  const [dragId, setDragId] = useState(null)

  function step(dir) {
    if (view === 'day') setAnchor(a => addDays(a, dir))
    else if (view === 'week') setAnchor(a => addDays(a, 7 * dir))
    else setAnchor(a => new Date(a.getFullYear(), a.getMonth() + dir, 1))
  }
  const title = view === 'month'
    ? month.toLocaleDateString([], { month: 'long', year: 'numeric' })
    : view === 'week'
      ? `${weekStart.toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${addDays(weekStart, 6).toLocaleDateString([], { month: 'short', day: 'numeric' })}`
      : anchor.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })

  // Day and Week: each day a block with its posts, big enough to tap.
  function dayBlock(d, big) {
    const k = dayKey(d)
    const list = byDay[k] || []
    const past = k < today
    return (
      <section key={k} className={`border-b border-border last:border-b-0 ${big ? 'py-2' : 'py-2.5'}`}>
        <div className="flex items-center justify-between gap-2 px-1">
          <p className={`text-xs font-bold uppercase tracking-wide ${k === today ? 'text-wcs-red' : 'text-text-muted'}`}>
            {k === today ? 'Today · ' : ''}{d.toLocaleDateString([], { weekday: big ? 'long' : 'short', month: 'short', day: 'numeric' })}
          </p>
          {!past && <button type="button" className="text-xs font-semibold text-wcs-red px-2 py-1" onClick={() => onNew(k)}>+ Post</button>}
        </div>
        {list.length === 0
          ? <p className="text-xs text-text-muted px-1 py-1.5">{big ? 'Nothing planned for this day.' : 'Nothing planned.'}</p>
          : <div className="mt-1 rounded-lg border border-border overflow-hidden">{list.map(p => <PostRow key={p.id} p={p} onOpen={onOpen} meta={null} compact />)}</div>}
      </section>
    )
  }

  return (
    <div className={`${cardCls} p-3`}>
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <button type="button" className={btnGhost} onClick={() => step(-1)} aria-label={`Previous ${view}`}>‹</button>
          <h3 className="text-sm font-bold text-text-primary min-w-[8.5rem] text-center">{title}</h3>
          <button type="button" className={btnGhost} onClick={() => step(1)} aria-label={`Next ${view}`}>›</button>
          <button type="button" className={btnGhost} onClick={() => setAnchor(startOfDay(new Date()))}>Today</button>
        </div>
        <div className="inline-flex rounded-lg border border-border p-0.5 bg-bg" role="tablist" aria-label="Calendar view">
          {VIEWS.map(v => (
            <button key={v.key} type="button" role="tab" aria-selected={view === v.key} onClick={() => setView(v.key)}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${view === v.key ? 'bg-surface text-text-primary shadow-sm' : 'text-text-muted'}`}>{v.label}</button>
          ))}
        </div>
      </div>

      {view === 'day' && dayBlock(anchor, true)}
      {view === 'week' && <div>{Array.from({ length: 7 }, (_, i) => dayBlock(addDays(weekStart, i), false))}</div>}

      {view === 'month' && (
        <>
          <p className="text-[11px] text-text-muted hidden md:block mb-1">Click a day to plan a post. Drag a scheduled post to move it.</p>
          <div className="grid grid-cols-7 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="px-1 py-1">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 border-t border-l border-border">
            {days.map(d => {
              const k = dayKey(d)
              const list = byDay[k] || []
              const out = d.getMonth() !== month.getMonth()
              const past = k < today
              return (
                <div key={k} onClick={e => {
                  if (e.target !== e.currentTarget) return
                  // On a phone a tap opens that day; on a computer it plans a post.
                  if (isPhone()) { setAnchor(startOfDay(d)); setView('day') } else if (!past) onNew(k)
                }}
                  onDragOver={e => { if (dragId && !past) e.preventDefault() }}
                  onDrop={e => { e.preventDefault(); if (dragId && !past) onMove(dragId, k); setDragId(null) }}
                  className={`min-h-[56px] md:min-h-[104px] border-r border-b border-border p-1 space-y-1 ${out ? 'bg-bg/60' : 'bg-surface'} ${past ? '' : 'cursor-pointer hover:bg-bg'}`}>
                  <div className={`text-[11px] font-semibold pointer-events-none ${k === today ? 'inline-flex w-5 h-5 items-center justify-center rounded-full bg-wcs-red text-white' : out ? 'text-text-muted/60' : 'text-text-muted'}`}>{d.getDate()}</div>
                  {/* Phones: a dot count per day instead of chips that can't fit. */}
                  {list.length > 0 && (
                    <button type="button" className="md:hidden flex items-center gap-1 text-[10px] font-semibold text-text-primary" onClick={() => { setAnchor(startOfDay(d)); setView('day') }}>
                      <span className="w-1.5 h-1.5 rounded-full bg-wcs-red" />{list.length}
                    </button>
                  )}
                  <div className="hidden md:block space-y-1">
                    {list.slice(0, 4).map(p => (
                      <PostChip key={p.id} p={p} onOpen={onOpen} draggable={p.status === 'scheduled' || p.status === 'draft'}
                        onDragStart={e => { setDragId(p.id); e.dataTransfer.effectAllowed = 'move' }} />
                    ))}
                    {list.length > 4 && <button type="button" onClick={() => { setAnchor(startOfDay(d)); setView('day') }} className="text-[10px] text-text-muted">+{list.length - 4} more</button>}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

function PostRow({ p, onOpen, meta, extra, compact }) {
  return (
    <button type="button" onClick={() => onOpen(p)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-bg border-b border-border last:border-b-0">
      <Thumb m={p.media?.[0]} className="w-12 h-12 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <PlatformIcons platforms={p.platforms} />
          <span>{TYPE_LABEL[p.post_type]}{p.media?.length > 1 ? ` · ${p.media.length} items` : ''}</span>
          <span className="truncate">· {p.page_name || (meta ? clubName(meta, p.location_slug) : p.location_slug)}</span>
        </div>
        {p.title && <p className="text-sm font-semibold text-text-primary truncate">{p.title}</p>}
        <p className={`truncate ${p.title ? 'text-xs text-text-muted' : 'text-sm text-text-primary'}`}>{p.caption || <span className="text-text-muted">No caption</span>}</p>
        {p.error && <p className="text-[11px] text-red-700 truncate">{p.error}</p>}
      </div>
      {extra}
      <div className="text-right shrink-0">
        <StatusPill status={p.status} />
        <div className="text-[11px] text-text-muted mt-1">{p.scheduled_at ? (compact ? timeOf(p.scheduled_at) : `${fmtDay(p.scheduled_at)} ${timeOf(p.scheduled_at)}`) : 'No date'}</div>
      </div>
    </button>
  )
}

function Queue({ posts, onOpen, meta }) {
  const groups = useMemo(() => {
    const up = posts.filter(p => ['scheduled', 'publishing', 'failed', 'partial', 'approved'].includes(p.status)).sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)))
    const drafts = posts.filter(p => p.status === 'draft').sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
    return { up, drafts }
  }, [posts])
  const failed = groups.up.filter(p => ['failed', 'partial'].includes(p.status))
  return (
    <div className="space-y-4">
      {failed.length > 0 && <section className={`${cardCls} border-red-200`}><h3 className="px-3 pt-3 pb-1 text-sm font-bold text-red-700">Needs attention</h3>{failed.map(p => <PostRow key={p.id} p={p} onOpen={onOpen} meta={meta} />)}</section>}
      <section className={cardCls}>
        <h3 className="px-3 pt-3 pb-1 text-sm font-bold text-text-primary">Scheduled</h3>
        {groups.up.filter(p => !failed.includes(p)).map(p => <PostRow key={p.id} p={p} onOpen={onOpen} meta={meta} />)}
        {!groups.up.some(p => !failed.includes(p)) && <p className="px-3 pb-3 text-sm text-text-muted">Nothing scheduled.</p>}
      </section>
      <section className={cardCls}>
        <h3 className="px-3 pt-3 pb-1 text-sm font-bold text-text-primary">Drafts</h3>
        {groups.drafts.map(p => <PostRow key={p.id} p={p} onOpen={onOpen} meta={meta} />)}
        {!groups.drafts.length && <p className="px-3 pb-3 text-sm text-text-muted">No drafts.</p>}
      </section>
    </div>
  )
}

function Review({ posts, onOpen, meta }) {
  const list = posts.filter(p => p.status === 'in_review').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
  if (!list.length) return <p className={`${cardCls} p-6 text-sm text-text-muted text-center`}>Nothing waiting. Submissions from assignment upload links show up here.</p>
  return (
    <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
      {list.map(p => (
        <div key={p.id} className={`${cardCls} overflow-hidden flex flex-col`}>
          <div className="grid grid-cols-3 gap-0.5 bg-border">
            {[...(p.media || []), ...(p.options || [])].slice(0, 3).map(m => <Thumb key={m.path} m={m} className="w-full aspect-square rounded-none" />)}
          </div>
          <div className="p-3 flex-1 flex flex-col">
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span>From {p.submitted_by || 'someone'} · {clubName(meta, p.location_slug)}</span>
              <span>{(() => { const n = (p.media || []).length + (p.options || []).length; return `${n} file${n === 1 ? '' : 's'}` })()}</span>
            </div>
            {p.title && <p className="text-sm font-bold text-text-primary mt-1 truncate">{p.title}</p>}
            {(p.options || []).length > 0 && <p className="text-xs font-semibold text-wcs-red mt-1">{(p.options || []).length + 1} options to pick from</p>}
            {p.submitter_note && <p className="text-xs text-text-muted mt-1 line-clamp-2">“{p.submitter_note}”</p>}
            <p className="text-sm text-text-primary mt-2 line-clamp-3 flex-1">{p.caption || <span className="text-text-muted">No caption suggested</span>}</p>
            <button type="button" onClick={() => onOpen(p)} className={`${btnPrimary} mt-3 self-start`}>Review</button>
          </div>
        </div>
      ))}
    </div>
  )
}

function Posted({ posts, onOpen, meta }) {
  const list = posts.filter(p => ['posted', 'partial'].includes(p.status)).sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)))
  if (!list.length) return <p className={`${cardCls} p-6 text-sm text-text-muted text-center`}>Nothing posted from the portal yet.</p>
  const statLine = s => {
    if (!s) return null
    const ig = s.instagram && !s.instagram.error ? s.instagram : null
    const fb = s.facebook && !s.facebook.error ? s.facebook : null
    const bits = []
    if (ig) bits.push(`IG ${ig.likes ?? 0} likes · ${ig.comments ?? 0} comments${ig.reach != null ? ` · ${Number(ig.reach).toLocaleString()} reach` : ''}`)
    if (fb) bits.push(`FB ${fb.reactions ?? 0} reactions · ${fb.comments ?? 0} comments · ${fb.shares ?? 0} shares`)
    return bits.length ? <span className="text-[11px] text-text-muted text-right hidden md:block max-w-[260px]">{bits.join(' — ')}</span> : null
  }
  return <section className={cardCls}>{list.map(p => <PostRow key={p.id} p={p} onOpen={onOpen} meta={meta} extra={statLine(p.stats)} />)}</section>
}

// ---------- Assignments ----------

function AssignmentEditor({ a, meta, onClose, onSaved }) {
  const [f, setF] = useState(() => ({
    title: a?.title || '', brief: a?.brief || '', location_slug: a?.location_slug || 'all', assignee_name: a?.assignee_name || '',
    assignee_contact: a?.assignee_contact || '', post_type: a?.post_type || 'feed', platforms: a?.platforms || ['facebook', 'instagram'],
    due_date: a?.due_date || '', post_on: a?.post_on || '',
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const save = async () => {
    setBusy(true); setError('')
    try {
      const r = a ? await marketingSocial.updateAssignment(a.id, f) : await marketingSocial.createAssignment(f)
      onSaved(r.assignment)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={a ? 'Edit assignment' : 'New assignment'} onClose={onClose} wide>
      <ErrorNote error={error} />
      <div className="space-y-3">
        <Field label="What do you need?"><input className={inputCls} value={f.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Salem: 3 photos of the new turf area" /></Field>
        <Field label="Brief" hint="Shown on the upload link: shots, angles, vertical or square, who should be in it."><textarea className={`${inputCls} min-h-[100px]`} value={f.brief} onChange={e => set('brief', e.target.value)} /></Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Club">
            <select className={inputCls} value={f.location_slug} onChange={e => set('location_slug', e.target.value)}>
              <option value="all">All clubs</option>
              {(meta?.clubs || []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Kind of post">
            <select className={inputCls} value={f.post_type} onChange={e => set('post_type', e.target.value)}>
              <option value="feed">Post (photo or video)</option><option value="carousel">Carousel (several photos)</option>
              <option value="reel">Reel (vertical video)</option><option value="story">Story</option>
            </select>
          </Field>
          <Field label="Who's doing it"><input className={inputCls} value={f.assignee_name} onChange={e => set('assignee_name', e.target.value)} placeholder="Name" /></Field>
          <Field label="Their phone or email (optional)" hint="Only used for the Text and Email buttons."><input className={inputCls} value={f.assignee_contact} onChange={e => set('assignee_contact', e.target.value)} /></Field>
          <Field label="Due"><input type="date" className={inputCls} value={f.due_date} onChange={e => set('due_date', e.target.value)} /></Field>
          <Field label="Planned post date (optional)" hint="Pre-fills the schedule when you approve it."><input type="date" className={inputCls} value={f.post_on} onChange={e => set('post_on', e.target.value)} /></Field>
        </div>
        <Field label="Post to">
          <div className="flex gap-3 text-sm">
            {['facebook', 'instagram'].map(pl => (
              <label key={pl} className="flex items-center gap-1.5"><input type="checkbox" checked={f.platforms.includes(pl)}
                onChange={e => set('platforms', e.target.checked ? [...f.platforms, pl] : f.platforms.filter(x => x !== pl))} />{pl === 'facebook' ? 'Facebook' : 'Instagram'}</label>
            ))}
          </div>
        </Field>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} disabled={busy || !f.title.trim()} onClick={save}>{busy ? 'Saving…' : a ? 'Save' : 'Create and get link'}</button>
      </div>
    </Modal>
  )
}

const A_STATUS = { open: 'Waiting on upload', submitted: 'Submitted', done: 'Posted', cancelled: 'Cancelled' }
const A_TONE = { open: 'bg-bg text-text-muted border-border', submitted: 'bg-amber-50 text-amber-800 border-amber-200', done: 'bg-emerald-50 text-emerald-800 border-emerald-200', cancelled: 'bg-bg text-text-muted border-border' }

function shareMessage(a) {
  return `Hi${a.assignee_name ? ' ' + a.assignee_name.split(' ')[0] : ''}! Can you send the photos/videos for "${a.title}"${a.due_date ? ` by ${new Date(a.due_date + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' })}` : ''}? Upload them here: ${a.upload_url}`
}

function Assignments({ meta, onOpenPost, refreshKey }) {
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const [copied, setCopied] = useState(null)
  const [show, setShow] = useState('active')
  const load = useCallback(() => marketingSocial.assignments().then(r => setList(r.assignments)).catch(e => setError(e.message)), [])
  useEffect(() => { load() }, [load, refreshKey])
  const copy = async (a) => { try { await navigator.clipboard.writeText(a.upload_url); setCopied(a.id); setTimeout(() => setCopied(null), 1500) } catch { window.prompt('Copy this link', a.upload_url) } }
  const act = async (fn) => { try { await fn(); load() } catch (e) { setError(e.message) } }
  const rows = (list || []).filter(a => (show === 'active' ? ['open', 'submitted'].includes(a.status) : true))
  return (
    <div>
      <ErrorNote error={error} />
      <div className="flex items-center justify-between mb-3">
        <Tabs tabs={[{ key: 'active', label: 'Active' }, { key: 'all', label: 'All' }]} value={show} onChange={setShow} />
        <button type="button" className={btnPrimary} onClick={() => setEditing({})}>+ New assignment</button>
      </div>
      {list === null ? <p className="text-sm text-text-muted">Loading…</p> : !rows.length ? (
        <p className={`${cardCls} p-6 text-sm text-text-muted text-center`}>No assignments. Create one, then text or email its upload link to whoever is shooting.</p>
      ) : (
        <div className={`${cardCls} divide-y divide-border`}>
          {rows.map(a => {
            const overdue = a.status === 'open' && a.due_date && a.due_date < dayKey(new Date())
            const phone = /^[+\d][\d\s().-]{6,}$/.test(a.assignee_contact || '') ? a.assignee_contact.replace(/[^\d+]/g, '') : null
            const email = /@/.test(a.assignee_contact || '') ? a.assignee_contact : null
            const review = (a.submissions || []).find(s => s.status === 'in_review')
            return (
              <div key={a.id} className="p-3 flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-text-primary">{a.title}</span>
                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${A_TONE[a.status]}`}>{A_STATUS[a.status]}</span>
                    {overdue && <span className="text-[11px] font-semibold text-wcs-red">Overdue</span>}
                    {a.post_id && <button type="button" className="text-[11px] font-semibold text-wcs-red hover:underline" onClick={() => onOpenPost(a.post_id)}>Linked post ›</button>}
                  </div>
                  <div className="text-xs text-text-muted mt-0.5">
                    {clubName(meta, a.location_slug)} · {TYPE_LABEL[a.post_type]} · {a.assignee_name || 'Unassigned'}
                    {a.due_date && ` · due ${new Date(a.due_date + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' })}`}
                    {a.submissions?.length ? ` · ${a.submissions.length} submission${a.submissions.length === 1 ? '' : 's'}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {review && <button type="button" className={btnPrimary} onClick={() => onOpenPost(review.id)}>Review</button>}
                  <button type="button" className={btnGhost} onClick={() => copy(a)}>{copied === a.id ? 'Copied ✓' : 'Copy link'}</button>
                  {phone && <a className={btnGhost} href={`sms:${phone}?&body=${encodeURIComponent(shareMessage(a))}`}>Text</a>}
                  {email && <a className={btnGhost} href={`mailto:${email}?subject=${encodeURIComponent('Upload: ' + a.title)}&body=${encodeURIComponent(shareMessage(a))}`}>Email</a>}
                  <a className={btnGhost} href={a.upload_url} target="_blank" rel="noreferrer">Open</a>
                  <button type="button" className={btnGhost} onClick={() => setEditing(a)}>Edit</button>
                  {a.status !== 'cancelled'
                    ? <button type="button" className={btnGhost} onClick={() => act(() => marketingSocial.updateAssignment(a.id, { status: 'cancelled' }))}>Cancel</button>
                    : <button type="button" className={btnGhost} onClick={() => act(() => marketingSocial.updateAssignment(a.id, { status: 'open' }))}>Reopen</button>}
                  <button type="button" className={btnGhost} title="The old link stops working" onClick={() => { if (window.confirm('Make a new link? The old one stops working.')) act(() => marketingSocial.newAssignmentLink(a.id)) }}>New link</button>
                  <button type="button" className={`${btnGhost} text-wcs-red`} onClick={() => { if (window.confirm('Delete this assignment? Its submissions stay in Social.')) act(() => marketingSocial.deleteAssignment(a.id)) }}>Delete</button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {editing && <AssignmentEditor a={editing.id ? editing : null} meta={meta} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}

// ---------- Page ----------

export default function SocialManager({ compact = false }) {
  const meta = useHubMeta()
  const [tab, setTab] = useState('calendar')
  const [accounts, setAccounts] = useState(null)
  const [posts, setPosts] = useState([])
  const [inReview, setInReview] = useState(0)
  const [club, setClub] = useState('all')
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)   // { post } | { day } | {}
  const [refreshKey, setRefreshKey] = useState(0)
  const [range, setRange] = useState(() => ({ key: 'last_30', ...rangeFor('last_30') }))

  useEffect(() => { marketingSocial.accounts().then(setAccounts).catch(e => setAccounts({ connected: false, pages: [], warnings: [e.message] })) }, [])
  const load = useCallback(() => {
    marketingSocial.posts({ club }).then(r => { setPosts(r.posts); setInReview(r.in_review); setError('') }).catch(e => setError(e.message))
  }, [club])
  useEffect(() => { load() }, [load, refreshKey])
  // Posts going out change status on their own; keep the page current.
  useEffect(() => { const t = setInterval(load, 60 * 1000); return () => clearInterval(t) }, [load])

  const openById = (id) => { const p = posts.find(x => x.id === id); if (p) setOpen({ post: p }) }
  const move = async (id, day) => {
    const p = posts.find(x => x.id === id)
    if (!p) return
    const old = p.scheduled_at ? new Date(p.scheduled_at) : new Date(day + 'T10:00:00')
    const next = new Date(day + 'T00:00:00'); next.setHours(old.getHours(), old.getMinutes(), 0, 0)
    try {
      await marketingSocial.updatePost(id, { scheduled_at: next.toISOString() })
      load()
    } catch (e) { setError(e.message) }
  }

  const warnings = accounts?.warnings || []
  const tabs = [
    { key: 'calendar', label: 'Calendar' }, { key: 'queue', label: 'Queue' },
    { key: 'review', label: inReview ? `Review (${inReview})` : 'Review' },
    { key: 'assignments', label: 'Assignments' }, { key: 'posted', label: 'Posted' }, { key: 'results', label: 'Results' },
  ]

  return (
    <div>
      {compact ? (
        <div className="flex items-center gap-2 mb-3">
        <select className={`${inputCls} flex-1 min-w-0`} value={club} onChange={e => setClub(e.target.value)} aria-label="Club">
          <option value="all">All clubs</option>
          {(meta?.clubs || []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <button type="button" className={btnPrimary} disabled={!accounts?.pages?.length} onClick={() => setOpen({})}>+ New post</button>
        </div>
      ) : (
      <PageHeader title="Social" sub="Plan, approve and post to Facebook and Instagram">
          <select className={`${inputCls} w-auto`} value={club} onChange={e => setClub(e.target.value)} aria-label="Club">
            <option value="all">All clubs</option>
            {(meta?.clubs || []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
          <button type="button" className={btnPrimary} disabled={!accounts?.pages?.length} onClick={() => setOpen({})}>+ New post</button>
        </PageHeader>
      )}
      <ErrorNote error={error} />
      {accounts && !accounts.connected && <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">{warnings[0] || 'Meta is not connected.'}</p>}
      {accounts?.connected && !accounts.pages.length && (
        <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">
          The Meta token can't see any Facebook Pages. Give its system user access to each club's Page in Business Settings.{warnings.length ? ` (Meta said: ${warnings.join(' ')})` : ''}
        </p>
      )}
      <div className="mb-4 overflow-x-auto -mx-1 px-1"><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>
      {tab === 'calendar' && <Calendar posts={posts} onOpen={p => setOpen({ post: p })} onNew={day => accounts?.pages?.length && setOpen({ day })} onMove={move} />}
      {tab === 'queue' && <Queue posts={posts} onOpen={p => setOpen({ post: p })} meta={meta} />}
      {tab === 'review' && <Review posts={posts} onOpen={p => setOpen({ post: p })} meta={meta} />}
      {tab === 'assignments' && <Assignments meta={meta} onOpenPost={openById} refreshKey={refreshKey} />}
      {tab === 'posted' && <Posted posts={posts} onOpen={p => setOpen({ post: p })} meta={meta} />}
      {tab === 'results' && (
        <div>
          <div className="mb-3"><RangePicker value={range} onChange={setRange} /></div>
          <SocialReport start={range.start} end={range.end} clubs={club === 'all' ? [] : [club]} />
        </div>
      )}
      {open && (
        <SocialComposer key={open.post?.id || 'new'} post={open.post} startDay={open.day} accounts={accounts}
          onClose={() => setOpen(null)}
          onSaved={(p) => { setRefreshKey(k => k + 1); if (p && ['posted', 'partial', 'failed', 'publishing'].includes(p.status) && open.post) setOpen({ post: p }); else setOpen(null) }} />
      )}
    </div>
  )
}
