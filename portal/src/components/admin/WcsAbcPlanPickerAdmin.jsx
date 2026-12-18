import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { CLUB_NAME_BY_NUMBER } from '../../config/locations'
import { allTabs, pickerDay, previewTabs } from '../../lib/abcPlanPicker'

// Admin > WCS ABC Plans: the tabs of WCS ABC's plan picker (order, names,
// start and remove dates, hidden) and rules for single plans. Saved settings
// reach every WCS ABC within 5 minutes; no WCS ABC release needed.
// The preview runs the picker's own rules (lib/abcPlanPicker.js) on the plan
// list WCS ABC last saw at the chosen club.

const inputCls = 'px-2 py-1.5 rounded-md border border-border bg-bg text-sm text-text-primary focus:outline-none focus:border-wcs-red'
const btnGhost = 'px-2 py-1 rounded-md border border-border bg-surface text-xs font-semibold text-text-muted hover:text-text-primary disabled:opacity-30'

function statusOf(rule, day) {
  if (rule.hidden) return ['Hidden', 'bg-gray-100 text-gray-600 border-gray-300']
  if (rule.start && day < rule.start) return ['Starts ' + rule.start, 'bg-amber-50 text-amber-700 border-amber-300']
  if (rule.end && day >= rule.end) return ['Ended', 'bg-gray-100 text-gray-600 border-gray-300']
  if (rule.end) return ['Live until ' + rule.end, 'bg-green-50 text-green-700 border-green-300']
  return ['Live', 'bg-green-50 text-green-700 border-green-300']
}

function Status({ rule, day }) {
  const [text, cls] = statusOf(rule, day)
  return <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${cls}`}>{text}</span>
}

function DateField({ label, value, onChange }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">{label}</span>
      <span className="flex items-center gap-1">
        <input type="date" value={value || ''} onChange={e => onChange(e.target.value || null)} className={inputCls} />
        {value && <button type="button" onClick={() => onChange(null)} className="text-xs text-text-muted hover:text-wcs-red" title="Clear">✕</button>}
      </span>
    </label>
  )
}

const blankTab = (name) => ({ name, label: null, start: null, end: null, hidden: false })

export default function WcsAbcPlanPickerAdmin() {
  const [loaded, setLoaded] = useState(false)
  const [lists, setLists] = useState([])
  const [tabs, setTabs] = useState([])
  const [plans, setPlans] = useState([])
  const [club, setClub] = useState('')
  const [day, setDay] = useState(pickerDay())
  const [newTab, setNewTab] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api('/launcher/abc-plan-picker/settings')
      .then(res => {
        const cfg = res.config || { tabs: [], plans: [] }
        const pl = res.plan_lists || []
        setLists(pl)
        setPlans(cfg.plans || [])
        // Saved tabs first (their order), then any tab a club's plans make.
        const names = new Set((cfg.tabs || []).map(t => t.name.toLowerCase()))
        const extra = []
        for (const l of pl) {
          for (const g of allTabs(l.names || [], cfg)) {
            if (g !== 'Other' && !names.has(g.toLowerCase())) { names.add(g.toLowerCase()); extra.push(blankTab(g)) }
          }
        }
        setTabs([...(cfg.tabs || []), ...extra])
        setClub(pl[0]?.club_number || '')
        setLoaded(true)
      })
      .catch(e => setError(e.message || 'Failed to load'))
  }, [])

  const config = useMemo(() => ({ tabs, plans }), [tabs, plans])
  const names = useMemo(() => (lists.find(l => l.club_number === club) || {}).names || [], [lists, club])
  const preview = useMemo(() => previewTabs(names, config, day), [names, config, day])

  function change(fn) { fn(); setDirty(true); setMessage('') }
  const setTab = (i, patch) => change(() => setTabs(ts => ts.map((t, j) => j === i ? { ...t, ...patch } : t)))
  const moveTab = (i, d) => change(() => setTabs(ts => {
    const next = ts.slice()
    const [t] = next.splice(i, 1)
    next.splice(i + d, 0, t)
    return next
  }))
  const setPlan = (i, patch) => change(() => setPlans(ps => ps.map((p, j) => j === i ? { ...p, ...patch } : p)))

  function addTab(e) {
    e.preventDefault()
    const name = newTab.trim()
    if (!name) return
    if (tabs.some(t => t.name.toLowerCase() === name.toLowerCase())) { setError(`"${name}" is already a tab`); return }
    setError('')
    change(() => setTabs(ts => [blankTab(name), ...ts]))
    setNewTab('')
  }

  async function save() {
    setSaving(true); setError(''); setMessage('')
    try {
      const res = await api('/launcher/abc-plan-picker/settings', { method: 'PUT', body: JSON.stringify({ config }) })
      setTabs(res.config.tabs)
      setPlans(res.config.plans)
      setDirty(false)
      setMessage('Saved. Every WCS ABC picks this up within 5 minutes.')
    } catch (e) {
      setError(e.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  if (!loaded) {
    return error ? <p className="text-sm text-wcs-red text-center my-6">{error}</p> : <p className="loading-card mx-auto block my-6">Loading...</p>
  }

  const matchCount = (m) => names.filter(n => n.toLowerCase().includes(String(m || '').trim().toLowerCase())).length

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <div className="bg-surface border border-border rounded-xl p-5">
        <p className="text-sm text-text-primary font-semibold">WCS ABC plan picker</p>
        <p className="text-xs text-text-muted leading-relaxed mt-1">
          Sets the tabs staff see in WCS ABC when they start an agreement. Changes reach every club within 5 minutes, with no WCS ABC update. Dates follow each PC's own calendar: a tab or plan shows from its <b>Start</b> date and is gone on its <b>Remove on</b> date.
          Staff can still reach a hidden plan from "Use ABC plan list", so turn ended promos off in ABC too.
        </p>
        <p className="text-xs text-text-muted leading-relaxed mt-2">
          New plans in ABC show up by themselves. A plan named <code>6. 27c to Join - Single - 1 Year - CC</code> gets its own "27c to Join" tab.
        </p>
      </div>

      {/* Tabs */}
      <div className="bg-surface border border-border rounded-xl p-5 space-y-3">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <p className="text-sm text-text-primary font-semibold">Tabs</p>
            <p className="text-xs text-text-muted">Top to bottom is the order staff see. "Other" is always last.</p>
          </div>
          <form onSubmit={addTab} className="flex gap-2">
            <input value={newTab} onChange={e => setNewTab(e.target.value)} placeholder="Add a tab, e.g. Gympass" className={inputCls} />
            <button className="px-3 py-1.5 rounded-md bg-text-primary text-white text-xs font-semibold">Add tab</button>
          </form>
        </div>
        <p className="text-xs text-text-muted">The tab name must match the type part of the plan names in ABC. Adding one (e.g. "Gympass") moves those plans out of "Other" into their own tab.</p>
        <div className="divide-y divide-border border border-border rounded-lg">
          {tabs.length === 0 && <p className="text-sm text-text-muted p-4">No tabs yet. They appear once WCS ABC 0.0.30 has opened a club's plan screen, or add one above.</p>}
          {tabs.map((t, i) => (
            <div key={t.name} className="flex items-end gap-3 p-3 flex-wrap">
              <div className="flex flex-col gap-1">
                <button type="button" className={btnGhost} disabled={i === 0} onClick={() => moveTab(i, -1)} title="Move up">▲</button>
                <button type="button" className={btnGhost} disabled={i === tabs.length - 1} onClick={() => moveTab(i, 1)} title="Move down">▼</button>
              </div>
              <div className="min-w-[150px]">
                <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Plan type</p>
                <p className="text-sm font-semibold text-text-primary py-1.5">{t.name}</p>
              </div>
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Shown as</span>
                <input value={t.label || ''} placeholder={t.name} onChange={e => setTab(i, { label: e.target.value || null })} className={inputCls + ' w-44'} />
              </label>
              <DateField label="Start" value={t.start} onChange={v => setTab(i, { start: v })} />
              <DateField label="Remove on" value={t.end} onChange={v => setTab(i, { end: v })} />
              <label className="flex items-center gap-1.5 text-xs font-semibold text-text-muted pb-2">
                <input type="checkbox" checked={!!t.hidden} onChange={e => setTab(i, { hidden: e.target.checked })} /> Hide
              </label>
              <div className="pb-2 ml-auto flex items-center gap-3">
                <Status rule={t} day={day} />
                <button type="button" onClick={() => change(() => setTabs(ts => ts.filter((_, j) => j !== i)))} className="text-xs text-text-muted hover:text-wcs-red" title="Forget this tab's settings">Reset</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Plan rules */}
      <div className="bg-surface border border-border rounded-xl p-5 space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm text-text-primary font-semibold">Single plans</p>
            <p className="text-xs text-text-muted">For one or a few plans: any plan whose name contains the text follows the dates.</p>
          </div>
          <button type="button" onClick={() => change(() => setPlans(ps => [...ps, { match: '', start: null, end: null, hidden: false }]))} className="px-3 py-1.5 rounded-md bg-text-primary text-white text-xs font-semibold">Add plan rule</button>
        </div>
        {plans.length > 0 && (
          <div className="divide-y divide-border border border-border rounded-lg">
            {plans.map((p, i) => (
              <div key={i} className="flex items-end gap-3 p-3 flex-wrap">
                <label className="flex flex-col gap-0.5 flex-1 min-w-[220px]">
                  <span className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Plan name contains</span>
                  <input value={p.match} onChange={e => setPlan(i, { match: e.target.value })} placeholder="e.g. 27c to Join - Family" className={inputCls} list="wcs-abc-plan-names" />
                </label>
                <DateField label="Start" value={p.start} onChange={v => setPlan(i, { start: v })} />
                <DateField label="Remove on" value={p.end} onChange={v => setPlan(i, { end: v })} />
                <label className="flex items-center gap-1.5 text-xs font-semibold text-text-muted pb-2">
                  <input type="checkbox" checked={!!p.hidden} onChange={e => setPlan(i, { hidden: e.target.checked })} /> Hide
                </label>
                <div className="pb-2 ml-auto flex items-center gap-3">
                  {club && p.match.trim() && <span className="text-xs text-text-muted">{matchCount(p.match)} plan{matchCount(p.match) === 1 ? '' : 's'} at {CLUB_NAME_BY_NUMBER[club] || club}</span>}
                  <Status rule={p} day={day} />
                  <button type="button" onClick={() => change(() => setPlans(ps => ps.filter((_, j) => j !== i)))} className="text-xs text-text-muted hover:text-wcs-red">Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <datalist id="wcs-abc-plan-names">{names.map(n => <option key={n} value={n} />)}</datalist>
      </div>

      {/* Save */}
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={saving || !dirty} className="px-5 py-2 rounded-lg bg-wcs-red text-white text-sm font-semibold hover:bg-wcs-red/90 disabled:opacity-40 shadow">
          {saving ? 'Saving...' : 'Save'}
        </button>
        {dirty && <span className="text-xs text-text-muted">Unsaved changes</span>}
        {message && <span className="text-sm text-green-700">{message}</span>}
        {error && <span className="text-sm text-wcs-red whitespace-pre-line">{error}</span>}
      </div>

      {/* Preview */}
      <div className="bg-surface border border-border rounded-xl p-5 space-y-3">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <p className="text-sm text-text-primary font-semibold">Preview</p>
            <p className="text-xs text-text-muted">What staff see on this date, with the settings above (saved or not).</p>
          </div>
          <div className="flex gap-3 items-end">
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Club</span>
              <select value={club} onChange={e => setClub(e.target.value)} className={inputCls}>
                {lists.length === 0 && <option value="">No plan lists yet</option>}
                {lists.map(l => <option key={l.club_number} value={l.club_number}>{CLUB_NAME_BY_NUMBER[l.club_number] || l.club_number}</option>)}
              </select>
            </label>
            <DateField label="Date" value={day} onChange={v => setDay(v || pickerDay())} />
          </div>
        </div>
        {lists.length === 0 ? (
          <p className="text-sm text-text-muted">Each club's plan list arrives the first time WCS ABC 0.0.30 or later opens its "Select an Agreement Plan" screen.</p>
        ) : (
          <>
            {[['Regular', preview.regular], ['Same Day Sale', preview.sameDay]].filter(([, ts]) => ts.length).map(([title, ts]) => (
              <div key={title}>
                <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold mb-1.5">{title}</p>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {ts.map(t => (
                    <div key={t.group} className="border border-border rounded-md p-2.5">
                      <p className="text-sm font-bold text-text-primary">{t.label}</p>
                      <ul className="mt-1 space-y-0.5">
                        {t.plans.map(p => <li key={p.id} className="text-xs text-text-muted">{p.name}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {preview.hidden.length > 0 && (
              <div>
                <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold mb-1.5">Not shown on this date</p>
                <ul className="space-y-0.5">
                  {preview.hidden.map(p => <li key={p.id} className="text-xs text-text-muted line-through">{p.name}</li>)}
                </ul>
              </div>
            )}
            <p className="text-[11px] text-text-muted">
              Plan list from {CLUB_NAME_BY_NUMBER[club] || club}, last seen {new Date((lists.find(l => l.club_number === club) || {}).seen_at).toLocaleString()}.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

