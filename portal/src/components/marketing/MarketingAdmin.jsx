// Marketing Admin: the settings behind the Marketing instance, laid out like
// the Operations Admin panel: a page of tools, click one to open it.
//   Monthly budget   category × club plan for each month
//   Categories       the budget categories everyone picks from
//   Audiences        saved email audiences (tags + custom fields)
//   Brand voice      what the Copy Generator writes in
import { useCallback, useEffect, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { MonthlyPlan } from './BudgetView'
import { VoiceEditor } from './CopyGenerator'
import { AudiencePicker, audienceText, normAudience } from './EmailMarketing'
import { ErrorNote, Field, Modal, inputCls, btnPrimary, btnGhost, cardCls, fmtNum, useHubMeta, refreshHubMeta } from './ui'

const GROUPS = [
  { title: 'Budget', tools: [
    { key: 'admin/plan', label: 'Monthly budget', desc: 'Set each month’s budget by category and by club' },
    { key: 'admin/categories', label: 'Budget categories', desc: 'The categories payments and budgets use' },
  ] },
  { title: 'Email', tools: [
    { key: 'admin/audiences', label: 'Saved audiences', desc: 'Named groups of contacts by club, tags and custom fields' },
  ] },
  { title: 'Content', tools: [
    { key: 'admin/voice', label: 'Brand voice', desc: 'How the Copy Generator and email drafts sound' },
  ] },
]
const TOOLS = GROUPS.flatMap(g => g.tools)
export const ADMIN_KEYS = ['admin', ...TOOLS.map(t => t.key)]

export default function MarketingAdmin({ section, go }) {
  const tool = TOOLS.find(t => t.key === section)
  const [query, setQuery] = useState('')
  if (!tool) {
    const q = query.trim().toLowerCase()
    const groups = GROUPS.map(g => ({ ...g, tools: g.tools.filter(t => !q || t.label.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q)) })).filter(g => g.tools.length)
    return (
      <div>
        <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border p-5 mb-6">
          <h2 className="text-xl font-bold text-text-primary">Marketing Admin</h2>
        </div>
        <div className="bg-surface rounded-xl border border-border p-6">
          <input type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter admin tools…"
            className="w-full max-w-md mb-6 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-wcs-red/30" />
          {groups.length === 0 ? <p className="text-sm text-text-muted">No admin tools match “{query}”.</p> : (
            <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-8 [column-fill:balance]">
              {groups.map(g => (
                <div key={g.title} className="mb-7 break-inside-avoid">
                  <h3 className="mb-2 pb-1.5 border-b border-border text-sm font-bold uppercase tracking-wide text-wcs-red">{g.title}</h3>
                  <ul className="space-y-0.5">
                    {g.tools.map(t => (
                      <li key={t.key}>
                        <button type="button" onClick={() => go(t.key)} title={t.desc}
                          className="group flex w-full items-center gap-1.5 rounded-md py-1 px-1.5 -mx-1.5 text-left transition-colors hover:bg-bg">
                          <span className="truncate text-sm text-text-primary group-hover:text-wcs-red transition-colors">{t.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }
  return (
    <div>
      <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border p-5 mb-6">
        <button type="button" onClick={() => go('admin')} className="flex items-center gap-2 text-sm text-text-muted hover:text-text-primary transition-colors mb-2">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Back to Marketing Admin
        </button>
        <h2 className="text-xl font-bold text-text-primary">{tool.label}</h2>
        <p className="text-sm text-text-muted">{tool.desc}</p>
      </div>
      {section === 'admin/plan' && <PlanTool />}
      {section === 'admin/categories' && <Categories />}
      {section === 'admin/audiences' && <Audiences />}
      {section === 'admin/voice' && <Voices />}
    </div>
  )
}

function PlanTool() {
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  return (
    <div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={year} onChange={e => setYear(Number(e.target.value))} aria-label="Year">
          {[thisYear - 1, thisYear, thisYear + 1].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <p className="text-xs text-text-muted">Pick a month, fill in what each category can spend at each club (Corporate is spend that isn't tied to one club), then Save. “Copy to rest of year” repeats a month.</p>
      </div>
      <MonthlyPlan year={year} />
    </div>
  )
}

// ---------- Saved audiences ----------

function Audiences() {
  const meta = useHubMeta()
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const load = useCallback(() => marketingHub.segments().then(r => setList(r.segments)).catch(e => setError(e.message)), [])
  useEffect(() => { load() }, [load])
  async function remove(sg) {
    if (!confirm(`Delete the audience “${sg.name}”? Emails already using it keep their filters.`)) return
    try { await marketingHub.deleteSegment(sg.id); load() } catch (e) { setError(e.message) }
  }
  return (
    <div>
      <ErrorNote error={error} />
      <div className={`${cardCls} overflow-hidden`}>
        <div className="px-4 py-3 flex items-center justify-between border-b border-border">
          <p className="text-xs text-text-muted">Pick one of these on any email instead of setting the filters each time.</p>
          <button type="button" className={btnPrimary} onClick={() => setEditing({ name: '', description: '', audience: { clubs: (meta?.clubs || []).map(c => c.slug) } })}>+ New audience</button>
        </div>
        <div className="divide-y divide-border/70">
          {!list && !error && <p className="py-8 text-center text-xs text-text-muted">Loading…</p>}
          {list?.length === 0 && <p className="py-8 text-center text-xs text-text-muted">No saved audiences yet.</p>}
          {list?.map(sg => (
            <div key={sg.id} className="px-4 py-2.5 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-text-primary">{sg.name}</p>
                <p className="text-[11px] text-text-muted truncate">{sg.description ? `${sg.description} · ` : ''}{audienceText(sg.audience, meta)}</p>
              </div>
              <button type="button" className={btnGhost} onClick={() => setEditing(sg)}>Edit</button>
              <button type="button" className={`${btnGhost} !text-wcs-red`} onClick={() => remove(sg)}>Delete</button>
            </div>
          ))}
        </div>
      </div>
      {editing && <AudienceModal segment={editing} meta={meta} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}

function AudienceModal({ segment, meta, onClose, onSaved }) {
  const [name, setName] = useState(segment.name || '')
  const [description, setDescription] = useState(segment.description || '')
  const [audience, setAudience] = useState(() => normAudience(segment.audience))
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const clean = () => ({ ...audience, created_after: audience.created_after || null, fields: audience.fields.filter(f => f.name) })
  async function count() {
    setBusy('count')
    try { setPreview(await marketingHub.previewAudience(clean())) } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  async function save() {
    setBusy('save'); setError('')
    try {
      const body = { name, description, audience: clean() }
      if (segment.id) await marketingHub.updateSegment(segment.id, body); else await marketingHub.createSegment(body)
      onSaved()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  return (
    <Modal title={segment.id ? 'Edit audience' : 'New audience'} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Name"><input className={inputCls} value={name} onChange={e => setName(e.target.value)} placeholder="Active members" /></Field>
          <Field label="Note (optional)"><input className={inputCls} value={description} onChange={e => setDescription(e.target.value)} placeholder="Everyone currently paying" /></Field>
        </div>
        <AudiencePicker value={audience} onChange={(a) => { setAudience(a); setPreview(null) }} showSaved={false} preview={preview} onPreview={count} busy={busy === 'count'} meta={meta} title="Filters" />
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2">
          {preview && <span className="text-xs text-text-muted mr-auto self-center">{fmtNum(preview.count)} people right now</span>}
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={!name.trim() || !audience.clubs.length || busy === 'save'} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save audience'}</button>
        </div>
      </div>
    </Modal>
  )
}

// ---------- Categories ----------

function Categories() {
  const [list, setList] = useState(null)
  const [defaults, setDefaults] = useState([])
  const [lockedList, setLocked] = useState([])
  const [draft, setDraft] = useState('')
  const [msg, setMsg] = useState('')
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  useEffect(() => { marketingHub.settings().then(s => { setList(s.categories); setDefaults(s.defaultCategories); setLocked(s.locked || []) }).catch(e => setMsg(e.message)) }, [])
  if (!list) return <p className="text-sm text-text-muted">{msg || 'Loading…'}</p>

  const locked = (c) => lockedList.includes(c)
  const change = (next) => { setList(next); setDirty(true); setMsg('') }
  const move = (i, d) => { const n = [...list]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; change(n) }
  function add() {
    const v = draft.trim()
    if (!v) return
    if (list.some(c => c.toLowerCase() === v.toLowerCase())) return setMsg('Already on the list')
    change([...list, v]); setDraft('')
  }
  async function save() {
    setSaving(true)
    try { const r = await marketingHub.saveCategories(list); setList(r.categories); setDirty(false); setMsg('Saved'); refreshHubMeta() } catch (e) { setMsg(e.message) } finally { setSaving(false) }
  }

  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className={`${cardCls} p-4 lg:col-span-2`}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-text-primary">Budget categories</h3>
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-muted">{msg}</span>
            <button type="button" className={btnPrimary} disabled={saving || !dirty} onClick={save}>{saving ? 'Saving…' : 'Save categories'}</button>
          </div>
        </div>
        <ul className="divide-y divide-border">
          {list.map((c, i) => (
            <li key={c} className="py-1.5 flex items-center gap-2">
              <span className="flex-1 text-sm text-text-primary">{c}{locked(c) && <span className="ml-2 text-[11px] text-text-muted">ad spend posts here automatically</span>}</span>
              <button type="button" className="text-text-muted hover:text-text-primary px-1" onClick={() => move(i, -1)} aria-label={`Move ${c} up`}>↑</button>
              <button type="button" className="text-text-muted hover:text-text-primary px-1" onClick={() => move(i, 1)} aria-label={`Move ${c} down`}>↓</button>
              <button type="button" className="text-xs text-wcs-red disabled:opacity-30 px-1" disabled={locked(c)} onClick={() => change(list.filter(x => x !== c))}>Remove</button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2 mt-3">
          <input className={inputCls} placeholder="New category, e.g. Radio" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} />
          <button type="button" className={btnGhost} onClick={add}>Add</button>
        </div>
      </div>
      <div className={`${cardCls} p-4 text-xs text-text-muted space-y-2 self-start`}>
        <p>These are the categories on the Budget page, the payment form, the CSV import and the annual budget.</p>
        <p>Removing one hides it from new entries. Payments and plan lines already in it keep it and still show in reports.</p>
        <p>{lockedList.join(' and ')} stay: the ad platforms post their spend into them.</p>
        <button type="button" className="text-wcs-red font-semibold hover:underline" onClick={() => change([...new Set([...lockedList, ...defaults])])}>Reset to the starting list</button>
      </div>
    </div>
  )
}

// ---------- Brand voice ----------

function Voices() {
  const [voices, setVoices] = useState(null)
  const load = () => marketingHub.voices().then(r => setVoices(r.voices)).catch(() => setVoices([]))
  useEffect(() => { load() }, [])
  if (!voices) return <p className="text-sm text-text-muted">Loading…</p>
  return (
    <>
      <p className="text-xs text-text-muted mb-3">The Copy Generator and the email writer use these. Only Marketing Admin can change them.</p>
      <VoiceEditor voices={voices} onChanged={load} />
    </>
  )
}
