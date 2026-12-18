import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { CLUBS, CLUB_NAME_BY_NUMBER } from '../../config/locations'
import { PLAN_MAIN_TYPES, allTabs, pickerDay, previewTabs } from '../../lib/abcPlanPicker'

// Admin > WCS ABC Plans: the tabs of WCS ABC's plan picker (order, names,
// start and remove dates, hidden) and rules for single plans, for all clubs or
// one club (a club with its own settings ignores the all-clubs ones). Saved
// settings reach every WCS ABC within 5 minutes; no WCS ABC release needed.
// The preview runs the picker's own rules (lib/abcPlanPicker.js) on the plan
// list WCS ABC last saw at the chosen club.

const inputCls = 'px-2 py-1.5 rounded-md border border-border bg-bg text-sm text-text-primary focus:outline-none focus:border-wcs-red'
const btnGhost = 'px-2 py-1 rounded-md border border-border bg-surface text-xs font-semibold text-text-muted hover:text-text-primary disabled:opacity-30'

function statusOf(rule, day) {
  if (rule.hidden) return ['Hidden', 'bg-gray-100 text-gray-600 border-gray-300']
  if (rule.start && day < rule.start) return ['Starts ' + rule.start, 'bg-amber-50 text-amber-700 border-amber-300']
  if (rule.end && day >= rule.end) return ['Ended', 'bg-gray-100 text-gray-600 border-gray-300']
  if (rule.end) return ['Live · gone ' + rule.end, 'bg-green-50 text-green-700 border-green-300']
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
const EMPTY = { tabs: [], plans: [], clubs: {} }

export default function WcsAbcPlanPickerAdmin() {
  const [loaded, setLoaded] = useState(false)
  const [lists, setLists] = useState([])
  // The whole saved shape: all-clubs tabs + plans, and clubs[number] for clubs
  // with their own settings.
  const [cfg, setCfg] = useState(EMPTY)
  // Which settings are being edited: '' = all clubs, else a club number.
  const [scope, setScope] = useState('')
  const [previewClub, setPreviewClub] = useState('')
  const [day, setDay] = useState(pickerDay())
  const [newTab, setNewTab] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api('/launcher/abc-plan-picker/settings')
      .then(res => {
        const c = res.config || EMPTY
        setCfg({ tabs: c.tabs || [], plans: c.plans || [], clubs: c.clubs || {} })
        const pl = res.plan_lists || []
        setLists(pl)
        setPreviewClub(pl[0]?.club_number || CLUBS[0]?.clubNumber || '')
        setLoaded(true)
      })
      .catch(e => setError(e.message || 'Failed to load'))
  }, [])

  const scopeName = scope ? (CLUB_NAME_BY_NUMBER[scope] || scope) : 'All clubs'
  const hasOwn = !!(scope && cfg.clubs[scope])
  // The settings shown: the club's own, else all clubs' (read-only for a club
  // that doesn't have its own).
  const set = hasOwn ? cfg.clubs[scope] : cfg
  const editable = !scope || hasOwn
  const listFor = (club) => (lists.find(l => l.club_number === club) || {}).names || []

  // Tab rows: saved tabs first (their order), then the standard types and any
  // tab the club's plans make (all clubs: every club's plans).
  const tabs = useMemo(() => {
    const rows = [...set.tabs]
    const have = new Set(rows.map(t => t.name.toLowerCase()))
    const add = (g) => { if (g !== 'Other' && !have.has(g.toLowerCase())) { have.add(g.toLowerCase()); rows.push(blankTab(g)) } }
    PLAN_MAIN_TYPES.forEach(add)
    for (const l of lists) if (!scope || l.club_number === scope) allTabs(l.names || [], set).forEach(add)
    return rows
  }, [set, lists, scope])
  const plans = set.plans

  const pClub = scope || previewClub
  const names = useMemo(() => listFor(pClub), [lists, pClub])
  const preview = useMemo(() => previewTabs(names, cfg.clubs[pClub] || cfg, day), [names, cfg, pClub, day])

  // Every edit replaces the shown set (all clubs, or the club's own).
  function updateSet(fn) {
    setCfg(c => {
      if (!scope) { const next = fn({ tabs, plans: c.plans }); return { ...c, tabs: next.tabs, plans: next.plans } }
      return { ...c, clubs: { ...c.clubs, [scope]: fn({ tabs, plans: c.clubs[scope].plans }) } }
    })
    setDirty(true); setMessage('')
  }
  const setTabs = (fn) => updateSet(s => ({ ...s, tabs: fn(s.tabs) }))
  const setPlans = (fn) => updateSet(s => ({ ...s, plans: fn(s.plans) }))
  const change = (fn) => fn()
  const setTab = (i, patch) => setTabs(ts => ts.map((t, j) => j === i ? { ...t, ...patch } : t))
  const moveTab = (i, d) => setTabs(ts => {
    const next = ts.slice()
    const [t] = next.splice(i, 1)
    next.splice(i + d, 0, t)
    return next
  })
  const setPlan = (i, patch) => setPlans(ps => ps.map((p, j) => j === i ? { ...p, ...patch } : p))

  function giveOwn() {
    // Start from the all-clubs settings, tab rows included.
    setCfg(c => ({ ...c, clubs: { ...c.clubs, [scope]: { tabs: tabs.map(t => ({ ...t })), plans: c.plans.map(p => ({ ...p })) } } }))
    setDirty(true); setMessage('')
  }
  function dropOwn() {
    if (!confirm(`${scopeName} will go back to the All clubs settings. Its own settings are deleted when you save.`)) return
    setCfg(c => { const clubs = { ...c.clubs }; delete clubs[scope]; return { ...c, clubs } })
    setDirty(true); setMessage('')
  }

  function addTab(e) {
    e.preventDefault()
    const name = newTab.trim()
    if (!name) return
    if (tabs.some(t => t.name.toLowerCase() === name.toLowerCase())) { setError(`"${name}" is already a tab`); return }
    setError('')
    setTabs(ts => [blankTab(name), ...ts])
    setNewTab('')
  }

  async function save() {
    setSaving(true); setError(''); setMessage('')
    try {
      const res = await api('/launcher/abc-plan-picker/settings', { method: 'PUT', body: JSON.stringify({ config: cfg }) })
      setCfg({ tabs: res.config.tabs || [], plans: res.config.plans || [], clubs: res.config.clubs || {} })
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
  const ownClubs = Object.keys(cfg.clubs)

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

      {/* Which settings */}
      <div className="bg-surface border border-border rounded-xl p-5 space-y-3">
        <div className="flex items-end gap-4 flex-wrap">
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Settings for</span>
            <select value={scope} onChange={e => { setScope(e.target.value); setError('') }} className={inputCls + ' min-w-[200px] font-semibold'}>
              <option value="">All clubs</option>
              {CLUBS.map(c => (
                <option key={c.clubNumber} value={c.clubNumber}>{c.name}{cfg.clubs[c.clubNumber] ? ' (own settings)' : ''}</option>
              ))}
            </select>
          </label>
          <p className="text-xs text-text-muted pb-2 flex-1 min-w-[260px]">
            {!scope && (ownClubs.length
              ? <>Every club uses these, except {ownClubs.map(n => CLUB_NAME_BY_NUMBER[n] || n).join(', ')}, which {ownClubs.length === 1 ? 'has its' : 'have their'} own.</>
              : <>Every club uses these. Pick a club to give it its own settings.</>)}
            {scope && !hasOwn && <>{scopeName} uses the All clubs settings (shown below, read-only).</>}
            {scope && hasOwn && <>{scopeName} has its own settings. Changes to All clubs don't reach it.</>}
          </p>
          {scope && !hasOwn && (
            <button type="button" onClick={giveOwn} className="px-3 py-2 rounded-md bg-text-primary text-white text-xs font-semibold">Give {scopeName} its own settings</button>
          )}
          {scope && hasOwn && (
            <button type="button" onClick={dropOwn} className="px-3 py-2 rounded-md border border-border text-xs font-semibold text-text-muted hover:text-wcs-red">Use All clubs settings instead</button>
          )}
        </div>
      </div>

      <fieldset disabled={!editable} className={`space-y-5 ${editable ? '' : 'opacity-60'}`}>
      {/* Tabs */}
      <div className="bg-surface border border-border rounded-xl p-5 space-y-3">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <p className="text-sm text-text-primary font-semibold">Tabs · {scopeName}</p>
            <p className="text-xs text-text-muted">Top to bottom is the order staff see. "Other" is always last.</p>
          </div>
          <form onSubmit={addTab} className="flex gap-2">
            <input value={newTab} onChange={e => setNewTab(e.target.value)} placeholder="Add a tab, e.g. Gympass" className={inputCls} />
            <button className="px-3 py-1.5 rounded-md bg-text-primary text-white text-xs font-semibold">Add tab</button>
          </form>
        </div>
        <p className="text-xs text-text-muted">The tab name must match the type part of the plan names in ABC. Adding one (e.g. "Gympass") moves those plans out of "Other" into their own tab.</p>
        <div className="divide-y divide-border border border-border rounded-lg">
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
            <p className="text-sm text-text-primary font-semibold">Single plans · {scopeName}</p>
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
                  {names.length > 0 && p.match.trim() && <span className="text-xs text-text-muted">{matchCount(p.match)} plan{matchCount(p.match) === 1 ? '' : 's'} at {CLUB_NAME_BY_NUMBER[pClub] || pClub}</span>}
                  <Status rule={p} day={day} />
                  <button type="button" onClick={() => change(() => setPlans(ps => ps.filter((_, j) => j !== i)))} className="text-xs text-text-muted hover:text-wcs-red">Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <datalist id="wcs-abc-plan-names">{names.map(n => <option key={n} value={n} />)}</datalist>
      </div>

      </fieldset>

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
              <select value={pClub} onChange={e => setPreviewClub(e.target.value)} disabled={!!scope} className={inputCls}>
                {CLUBS.map(c => <option key={c.clubNumber} value={c.clubNumber}>{c.name}{listFor(c.clubNumber).length ? '' : ' (no plan list yet)'}</option>)}
              </select>
            </label>
            <DateField label="Date" value={day} onChange={v => setDay(v || pickerDay())} />
          </div>
        </div>
        {names.length === 0 ? (
          <p className="text-sm text-text-muted">No plan list from {CLUB_NAME_BY_NUMBER[pClub] || pClub} yet. It arrives the first time WCS ABC 0.0.30 or later opens that club's "Select an Agreement Plan" screen. The settings above still work without it.</p>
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
              Plan list from {CLUB_NAME_BY_NUMBER[pClub] || pClub}, last seen {new Date((lists.find(l => l.club_number === pClub) || {}).seen_at).toLocaleString()}{cfg.clubs[pClub] ? ', with its own settings' : ', with the All clubs settings'}.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

