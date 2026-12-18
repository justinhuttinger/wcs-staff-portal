import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { loadAbcPlanList } from './OnlineJoinAbcPicker'
import { CLUBS, CLUB_NAME_BY_NUMBER } from '../../config/locations'
import { pickerCategoryLive, pickerDay, pickerPlanKey, previewTabs, seedCategories } from '../../lib/abcPlanPicker'

// Admin > WCS ABC Plans: each club's plan picker categories. Build categories,
// drag them into the order staff see, click one to choose which of the club's
// ABC plans go in it. Plans in no category land in "Other". Each category has
// an On / Scheduled / Off switch (Scheduled follows its start and remove-on
// dates). A club without categories yet starts from the automatic tabs (from
// plan names). Saved settings reach WCS ABC 0.0.32+ within 5 minutes.
// The club's plans come from ABC's plan API (the list Online Join uses); the
// portal decides the categories and WCS ABC shows exactly those. WCS ABC can
// only pick a plan ABC's dropdown offers at that desk, so when a front desk
// has reported its dropdown, plans it lacks are flagged, and any desk-only
// plans the API missed are listed too so they can be sorted.

const inputCls = 'px-2 py-1.5 rounded-md border border-border bg-bg text-sm text-text-primary focus:outline-none focus:border-wcs-red'
const label = 'text-[10px] uppercase tracking-wide text-text-muted font-semibold'

const SWITCH = [
  ['on', 'On', 'Always shown'],
  ['dates', 'Scheduled', 'Shown between its dates'],
  ['off', 'Off', 'Hidden'],
]

function stateOf(cat, day) {
  if (cat.active === 'off') return ['Off', 'bg-gray-100 text-gray-600 border-gray-300']
  if (cat.active === 'on') return ['On', 'bg-green-50 text-green-700 border-green-300']
  if (cat.start && day < cat.start) return ['Starts ' + cat.start, 'bg-amber-50 text-amber-700 border-amber-300']
  if (cat.end && day >= cat.end) return ['Ended ' + cat.end, 'bg-gray-100 text-gray-600 border-gray-300']
  return [cat.end ? 'Live · gone ' + cat.end : 'Live', 'bg-green-50 text-green-700 border-green-300']
}

function Chip({ cat, day }) {
  const [text, cls] = stateOf(cat, day)
  return <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${cls}`}>{text}</span>
}

function DateField({ name, value, onChange, disabled }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className={label}>{name}</span>
      <span className="flex items-center gap-1">
        <input type="date" value={value || ''} disabled={disabled} onChange={e => onChange(e.target.value || null)} className={inputCls + ' disabled:opacity-40'} />
        {value && !disabled && <button type="button" onClick={() => onChange(null)} className="text-xs text-text-muted hover:text-wcs-red" title="Clear">✕</button>}
      </span>
    </label>
  )
}

const newCategory = (name) => ({ name, active: 'on', start: null, end: null, plans: [] })

export default function WcsAbcPlanPickerAdmin() {
  const [loaded, setLoaded] = useState(false)
  const [lists, setLists] = useState([])
  const [cfg, setCfg] = useState({ tabs: [], plans: [], clubs: {} })
  const [club, setClub] = useState('')
  const [cats, setCats] = useState(null)       // the club's categories being edited
  const [seeded, setSeeded] = useState(false)  // cats came from the automatic tabs
  const [sel, setSel] = useState(null)         // index of the open category
  const [drag, setDrag] = useState(null)
  const [query, setQuery] = useState('')
  const [show, setShow] = useState('all')
  const [day, setDay] = useState(pickerDay())
  const [preview, setPreview] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [apiLists, setApiLists] = useState({}) // club -> { names } | { loading } | { error }

  useEffect(() => {
    api('/launcher/abc-plan-picker/settings')
      .then(res => {
        const c = res.config || {}
        setCfg({ tabs: c.tabs || [], plans: c.plans || [], clubs: c.clubs || {} })
        const pl = res.plan_lists || []
        setLists(pl)
        setClub(pl[0]?.club_number || CLUBS[0]?.clubNumber || '')
        setLoaded(true)
      })
      .catch(e => setError(e.message || 'Failed to load'))
  }, [])

  const pcNames = useMemo(() => (lists.find(l => l.club_number === club) || {}).names || [], [lists, club])
  const listSeen = (lists.find(l => l.club_number === club) || {}).seen_at
  const apiList = apiLists[club]
  const apiNames = useMemo(() => apiList?.names || [], [apiList])
  // ABC's list first, then any plan only a front desk has reported.
  const names = useMemo(() => {
    const seen = new Set(apiNames.map(pickerPlanKey))
    return [...apiNames, ...pcNames.filter(n => !seen.has(pickerPlanKey(n)))]
  }, [apiNames, pcNames])
  const apiKeys = useMemo(() => new Set(apiNames.map(pickerPlanKey)), [apiNames])
  const deskKeys = useMemo(() => new Set(pcNames.map(pickerPlanKey)), [pcNames])
  const listReady = !!apiList && !apiList.loading

  // The club's plans from ABC's plan API.
  useEffect(() => {
    if (!loaded || !club || apiLists[club]) return
    setApiLists(m => ({ ...m, [club]: { loading: true } }))
    loadAbcPlanList(club)
      .then(rows => {
        const seen = new Set()
        const list = rows.map(r => String(r.name || '').replace(/\s+/g, ' ').trim())
          .filter(n => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()))
        setApiLists(m => ({ ...m, [club]: { names: list } }))
      })
      .catch(e => setApiLists(m => ({ ...m, [club]: { error: e.message || 'Could not load plans from ABC' } })))
  }, [loaded, club, apiLists])

  // Load the club: its saved categories, else start from the automatic tabs.
  useEffect(() => {
    if (!loaded || !club || !listReady) return
    const own = cfg.clubs[club]?.categories || []
    if (own.length) { setCats(own.map(c => ({ ...c, plans: [...c.plans] }))); setSeeded(false) }
    else if (names.length) { setCats(seedCategories(names)); setSeeded(true) }
    else { setCats([]); setSeeded(false) }
    setSel(null); setDirty(false); setQuery('')
  }, [loaded, club, cfg, names, listReady])

  const owner = useMemo(() => {
    const m = new Map()
    // plan -> index of its category
    ;(cats || []).forEach((c, i) => { for (const n of c.plans) if (!m.has(pickerPlanKey(n))) m.set(pickerPlanKey(n), i) })
    return m
  }, [cats])
  const unsorted = names.filter(n => !owner.has(pickerPlanKey(n)))
  // Plans in a category that ABC doesn't offer at this club: not in ABC's
  // list, or (once a front desk has reported) not in the desk's dropdown.
  const missing = (c) => c.plans.filter(n => {
    const k = pickerPlanKey(n)
    if (pcNames.length) return !deskKeys.has(k)
    return apiNames.length > 0 && !apiKeys.has(k)
  })

  function edit(fn) { setCats(cs => fn(cs.map(c => ({ ...c, plans: [...c.plans] })))); setDirty(true); setMessage('') }
  const setCat = (i, patch) => edit(cs => { cs[i] = { ...cs[i], ...patch }; return cs })

  function addCategory() {
    let n = 1
    const taken = (name) => (cats || []).some(c => c.name.toLowerCase() === name.toLowerCase())
    while (taken('New category' + (n > 1 ? ' ' + n : ''))) n++
    edit(cs => [...cs, newCategory('New category' + (n > 1 ? ' ' + n : ''))])
    setSel((cats || []).length)
    setShow('unsorted')
  }

  function removeCategory(i) {
    if (!confirm(`Delete "${cats[i].name}"? Its plans go to Other.`)) return
    edit(cs => cs.filter((_, j) => j !== i))
    setSel(null)
  }

  // Tick a plan into the open category (taking it out of any other), or untick it.
  function togglePlan(name, on) {
    edit(cs => {
      const key = pickerPlanKey(name)
      for (const c of cs) c.plans = c.plans.filter(n => pickerPlanKey(n) !== key)
      if (on) cs[sel].plans.push(name)
      return cs
    })
  }

  function drop(to) {
    if (drag === null || drag === to) { setDrag(null); return }
    const order = [...cats]
    const [moved] = order.splice(drag, 1)
    order.splice(to, 0, moved)
    const openCat = sel !== null ? cats[sel] : null
    edit(() => order.map(c => ({ ...c, plans: [...c.plans] })))
    if (openCat) setSel(order.indexOf(openCat))
    setDrag(null)
  }

  async function save(next = cats) {
    setSaving(true); setError(''); setMessage('')
    const clubs = { ...cfg.clubs }
    if (next === null) delete clubs[club]
    else clubs[club] = { tabs: [], plans: [], categories: next }
    try {
      const res = await api('/launcher/abc-plan-picker/settings', { method: 'PUT', body: JSON.stringify({ config: { ...cfg, clubs } }) })
      setCfg({ tabs: res.config.tabs || [], plans: res.config.plans || [], clubs: res.config.clubs || {} })
      setMessage(next === null ? 'Back to automatic tabs.' : `Saved. WCS ABC at ${CLUB_NAME_BY_NUMBER[club] || club} picks this up within 5 minutes.`)
    } catch (e) {
      setError(e.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  if (!loaded) {
    return error ? <p className="text-sm text-wcs-red text-center my-6">{error}</p> : <p className="loading-card mx-auto block my-6">Loading...</p>
  }

  const clubName = CLUB_NAME_BY_NUMBER[club] || club
  const hasSaved = !!(cfg.clubs[club]?.categories || []).length
  const open = sel !== null && cats ? cats[sel] : null
  const q = query.trim().toLowerCase()
  const rows = names.filter(n => {
    if (q && !n.toLowerCase().includes(q)) return false
    const o = owner.get(pickerPlanKey(n))
    if (show === 'unsorted') return o === undefined
    if (show === 'this') return open && o === sel
    return true
  })
  const pv = preview && cats ? previewTabs(names, { categories: cats }, day) : null
  const nameProblem = (i) => {
    const n = (cats[i].name || '').trim().toLowerCase()
    if (!n) return 'Give it a name'
    if (n === 'other') return '"Other" is kept for unsorted plans'
    if (cats.some((c, j) => j !== i && (c.name || '').trim().toLowerCase() === n)) return 'Another category has this name'
    return null
  }
  const anyNameProblem = !!cats && cats.some((_, i) => nameProblem(i))

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Club */}
      <div className="bg-surface border border-border rounded-xl p-5 flex items-end gap-4 flex-wrap">
        <label className="flex flex-col gap-0.5">
          <span className={label}>Club</span>
          <select value={club} onChange={e => {
            if (dirty && !confirm('Discard unsaved changes for ' + clubName + '?')) return
            setMessage(''); setError('')
            setClub(e.target.value)
          }} className={inputCls + ' min-w-[200px] font-semibold'}>
            {CLUBS.map(c => {
              const has = (cfg.clubs[c.clubNumber]?.categories || []).length
              return <option key={c.clubNumber} value={c.clubNumber}>{c.name}{has ? '' : ' (automatic)'}</option>
            })}
          </select>
        </label>
        <p className="text-xs text-text-muted flex-1 min-w-[260px] pb-1.5 leading-relaxed">
          Build the categories staff see in WCS ABC when they start an agreement. Drag tiles to reorder, click one to choose its plans. Plans in no category go to <b>Other</b>. Term and Card/Bank are still asked inside each category.
        </p>
      </div>

      {names.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
          {!listReady ? `Loading ${clubName}'s plans from ABC…`
            : apiList?.error ? `Couldn't load ${clubName}'s plans from ABC (${apiList.error}). Reload to try again.`
            : `ABC returned no plans for ${clubName}.`}
        </div>
      )}

      {seeded && names.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800">
          {clubName} has no categories yet. This is a rough draft from {clubName}'s ABC plan names; adjust it and <b>Save</b> to lock it in (until then WCS ABC keeps guessing from plan names).{' '}
          <button type="button" className="underline font-semibold" onClick={() => { setCats([]); setSeeded(false); setSel(null); setDirty(true) }}>Start from scratch</button> instead.
        </div>
      )}

      {cats && (names.length > 0 || cats.length > 0) && (
        <div className="bg-surface border border-border rounded-xl p-5 space-y-4">
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <div>
              <p className="text-sm text-text-primary font-semibold">Categories · {clubName}</p>
              <p className="text-xs text-text-muted">Left to right, top to bottom is the order staff see.</p>
            </div>
            <div className="flex items-end gap-3">
              <DateField name="Status on" value={day} onChange={v => setDay(v || pickerDay())} />
              <label className="flex items-center gap-1.5 text-xs font-semibold text-text-muted pb-2">
                <input type="checkbox" checked={preview} onChange={e => setPreview(e.target.checked)} /> Preview as staff
              </label>
            </div>
          </div>

          {/* Tiles, as WCS ABC draws them */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2.5">
            {cats.map((c, i) => {
              const live = pickerCategoryLive(c, day)
              const gone = missing(c).length
              return (
                <button
                  key={i}
                  type="button"
                  draggable
                  onDragStart={() => setDrag(i)}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => drop(i)}
                  onDragEnd={() => setDrag(null)}
                  onClick={() => { setSel(sel === i ? null : i); setShow('all'); setQuery('') }}
                  className={`relative text-left min-h-[88px] p-3.5 pr-20 rounded border bg-white cursor-grab active:cursor-grabbing transition-colors
                    ${sel === i ? 'border-[#16181d] shadow-[inset_0_-3px_0_#ff0000]' : 'border-black/15 hover:border-[#16181d] hover:bg-[#f4f4f2]'}
                    ${drag === i ? 'opacity-40' : ''} ${live ? '' : 'opacity-60'}`}
                >
                  <span className="block font-bold uppercase tracking-wide text-[15px] leading-tight text-[#16181d] break-words">{c.name || 'Unnamed'}</span>
                  {nameProblem(i) && <span className="block text-[11px] text-wcs-red">{nameProblem(i)}</span>}
                  <span className="block text-xs text-text-muted mt-1">{c.plans.length} plan{c.plans.length === 1 ? '' : 's'}{gone ? ` · ${gone} not in ABC` : ''}</span>
                  <span className="absolute top-2 right-2"><Chip cat={c} day={day} /></span>
                </button>
              )
            })}
            <div className="min-h-[88px] p-3.5 rounded border border-dashed border-black/20 bg-[#f4f4f2]">
              <span className="block font-bold uppercase tracking-wide text-[15px] text-text-muted">Other</span>
              <span className="block text-xs text-text-muted mt-1">{unsorted.length} unsorted plan{unsorted.length === 1 ? '' : 's'} · always last</span>
            </div>
            <button type="button" onClick={addCategory} className="min-h-[88px] rounded border border-dashed border-black/25 text-sm font-semibold text-text-muted hover:text-text-primary hover:border-[#16181d]">
              + New category
            </button>
          </div>

          {/* Open category */}
          {open && (
            <div className="border border-border rounded-lg p-4 space-y-4 bg-bg/40">
              <div className="flex items-end gap-4 flex-wrap">
                <label className="flex flex-col gap-0.5">
                  <span className={label}>Name staff see</span>
                  <input value={open.name} onChange={e => setCat(sel, { name: e.target.value })} className={inputCls + ' w-56 font-semibold' + (nameProblem(sel) ? ' !border-wcs-red' : '')} />
                  {nameProblem(sel) && <span className="text-[11px] text-wcs-red">{nameProblem(sel)}</span>}
                </label>
                <div className="flex flex-col gap-0.5">
                  <span className={label}>Status</span>
                  <div className="flex rounded-md border border-border overflow-hidden">
                    {SWITCH.map(([v, t, tip]) => (
                      <button key={v} type="button" title={tip} onClick={() => setCat(sel, { active: v })}
                        className={`px-3 py-1.5 text-xs font-semibold ${open.active === v ? (v === 'off' ? 'bg-gray-600 text-white' : v === 'on' ? 'bg-green-600 text-white' : 'bg-amber-500 text-white') : 'bg-surface text-text-muted hover:text-text-primary'}`}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                <DateField name="Start" value={open.start} disabled={open.active !== 'dates'} onChange={v => setCat(sel, { start: v })} />
                <DateField name="Remove on" value={open.end} disabled={open.active !== 'dates'} onChange={v => setCat(sel, { end: v })} />
                <button type="button" onClick={() => removeCategory(sel)} className="ml-auto pb-2 text-xs font-semibold text-text-muted hover:text-wcs-red">Delete category</button>
              </div>
              <p className="text-xs text-text-muted -mt-2">
                {open.active === 'dates'
                  ? 'Shown from Start, gone on Remove on (each PC\'s own calendar). Switch to On or Off to override the dates.'
                  : open.active === 'on' ? 'Always shown. Pick Scheduled to use dates.' : 'Hidden, with its plans. Staff can still reach them from "Use ABC plan list".'}
              </p>

              <div className="flex items-center gap-3 flex-wrap">
                <input value={query} onChange={e => setQuery(e.target.value)} placeholder={`Search ${names.length} ${clubName} plans`} className={inputCls + ' flex-1 min-w-[220px]'} />
                <div className="flex rounded-md border border-border overflow-hidden">
                  {[['all', 'All plans'], ['unsorted', `Unsorted (${unsorted.length})`], ['this', `In this category (${open.plans.length})`]].map(([v, t]) => (
                    <button key={v} type="button" onClick={() => setShow(v)} className={`px-3 py-1.5 text-xs font-semibold ${show === v ? 'bg-text-primary text-white' : 'bg-surface text-text-muted hover:text-text-primary'}`}>{t}</button>
                  ))}
                </div>
              </div>

              <div className="max-h-[420px] overflow-y-auto border border-border rounded-md divide-y divide-border bg-surface">
                {rows.length === 0 && <p className="text-sm text-text-muted p-3">No plans match.</p>}
                {rows.map(n => {
                  const o = owner.get(pickerPlanKey(n))
                  const mine = o === sel
                  return (
                    <label key={n} className={`flex items-center gap-3 px-3 py-2 text-sm cursor-pointer ${mine ? 'bg-green-50' : 'hover:bg-bg'}`}>
                      <input type="checkbox" checked={mine} onChange={e => togglePlan(n, e.target.checked)} />
                      <span className="flex-1 text-text-primary">{n}</span>
                      {o !== undefined && !mine && <span className="text-[11px] text-text-muted">in {cats[o].name || 'Unnamed'}</span>}
                      {o === undefined && <span className="text-[11px] text-amber-700">unsorted</span>}
                      {apiNames.length > 0 && !apiKeys.has(pickerPlanKey(n)) && <span className="text-[11px] text-text-muted" title="Seen in the front desk's ABC dropdown but not in ABC's plan list">front desk only</span>}
                      {pcNames.length > 0 && !deskKeys.has(pickerPlanKey(n)) && <span className="text-[11px] text-amber-700" title="ABC's plan list has it, but the front desk's dropdown doesn't, so staff can't pick it">not at front desk</span>}
                    </label>
                  )
                })}
              </div>
              {missing(open).length > 0 && (
                <p className="text-xs text-amber-700">
                  {pcNames.length ? `Not in ${clubName}'s front desk plan dropdown, so staff can't pick it` : `Not in ABC's plan list for ${clubName}`} (renamed or removed?): {missing(open).join(', ')}.{' '}
                  <button type="button" className="underline" onClick={() => { const gone = new Set(missing(open).map(pickerPlanKey)); edit(cs => { cs[sel].plans = cs[sel].plans.filter(n => !gone.has(pickerPlanKey(n))); return cs }) }}>Remove them</button>
                </p>
              )}
            </div>
          )}

          {/* Preview */}
          {pv && (
            <div className="border border-border rounded-lg p-4 space-y-3">
              <p className="text-xs text-text-muted">What staff at {clubName} see on {day}, with these settings (saved or not).</p>
              {[['Regular', pv.regular], ['Same Day Sale', pv.sameDay]].filter(([, ts]) => ts.length).map(([title, ts]) => (
                <div key={title}>
                  <p className={label + ' mb-1.5'}>{title}</p>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {ts.map(t => (
                      <div key={t.group} className="border border-border rounded-md p-2.5 bg-white">
                        <p className="text-sm font-bold uppercase text-text-primary">{t.label}</p>
                        <ul className="mt-1 space-y-0.5">{t.plans.map(p => <li key={p.id} className="text-xs text-text-muted">{p.name}</li>)}</ul>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {pv.hidden.length > 0 && (
                <div>
                  <p className={label + ' mb-1.5'}>Not shown on {day}</p>
                  <ul className="space-y-0.5">{pv.hidden.map(p => <li key={p.id} className="text-xs text-text-muted line-through">{p.name}</li>)}</ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Save */}
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={() => save()} disabled={saving || !cats || (!dirty && !seeded) || cats.length === 0 || anyNameProblem} className="px-5 py-2 rounded-lg bg-wcs-red text-white text-sm font-semibold hover:bg-wcs-red/90 disabled:opacity-40">
          {saving ? 'Saving...' : seeded && !dirty ? `Save these for ${clubName}` : 'Save'}
        </button>
        {hasSaved && (
          <button onClick={() => { if (confirm(`Drop ${clubName}'s categories and go back to the automatic tabs from plan names?`)) save(null) }} disabled={saving} className="px-3 py-2 rounded-lg border border-border text-xs font-semibold text-text-muted hover:text-wcs-red">
            Back to automatic tabs
          </button>
        )}
        {dirty && <span className="text-xs text-text-muted">Unsaved changes</span>}
        {message && <span className="text-sm text-green-700">{message}</span>}
        {error && <span className="text-sm text-wcs-red whitespace-pre-line">{error}</span>}
        {listSeen && <span className="text-[11px] text-text-muted ml-auto">{clubName}'s plan list last seen {new Date(listSeen).toLocaleString()}</span>}
      </div>
    </div>
  )
}
