import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { receipts as api } from '../../lib/api'
import {
  fmtMoney, fmtDay, fmtTime, fmtStamp, localDayStr, rangeFor, groupLabel,
  STATUS_STYLE, SORT_OPTIONS, STATUS_FILTERS, EVENT_LABELS, FIELD_NAMES,
} from './receiptsFormat'

// Receipt Logbook — the digital receipt folder.
//
// Built phone-first (the snap happens at the register), and the same component
// renders on desktop where bookkeeping does its review + export. Three screens:
//   list   — your receipts (or everyone's, for accounting), sorted/filtered
//   detail — the photo(s) + the typed details, editable until reviewed
// Snapping a photo uploads it, opens the detail screen, and asks the server to
// read the receipt; the person checks the filled-in fields, adds what it was
// for, and submits.
//
// `Header` is the host's header component (MobileHeader on the phone), so the
// tool looks native in both shells.
// Home's New → Receipt opens the camera straight from Home (it has to, the
// tap is what lets the phone open it); the photo is handed over here and
// uploaded as soon as the Receipts page is up.
let pendingFiles = null
export function queueReceiptFiles(files) { pendingFiles = files }

export default function ReceiptsApp({ Header, onBack }) {
  const [meta, setMeta] = useState(null)
  const [metaError, setMetaError] = useState('')
  const [screen, setScreen] = useState({ name: 'list' })
  // Filters live here so opening a receipt and coming back keeps them.
  const [filters, setFilters] = useState({ scope: 'all', status: 'active', sort: 'purchased_desc', range: 'all', from: '', to: '', location_slug: '', person: '', category: '', q: '' })
  // Everyone starts on the simple page: snap / upload + your own recent
  // receipts.
  const accountingView = false // full accounting view (filters, totals, export) is hidden for now

  useEffect(() => {
    api.meta().then(setMeta).catch(e => setMetaError(e.message || 'Could not load receipts'))
  }, [])

  if (metaError) {
    return <Shell><Header title="Receipts" onBack={onBack} /><Card><p className="text-sm text-text-muted text-center py-6">{metaError}</p></Card></Shell>
  }
  if (!meta) return <Shell><Header title="Receipts" onBack={onBack} /><Spinner label="Loading…" /></Shell>

  if (screen.name === 'detail') {
    return (
      <Detail
        Header={Header}
        meta={meta}
        id={screen.id}
        autoRead={screen.autoRead}
        onBack={() => setScreen({ name: 'list' })}
        onOpen={(id) => setScreen({ name: 'detail', id })}
      />
    )
  }
  return (
    <List
      Header={Header}
      onBack={onBack}
      meta={meta}
      filters={accountingView && meta.is_accounting ? filters : SIMPLE_FILTERS}
      setFilters={setFilters}
      simple={!(accountingView && meta.is_accounting)}
      onOpen={(id, autoRead) => setScreen({ name: 'detail', id, autoRead })}
    />
  )
}

// The simple page: your own receipts, most recently uploaded first.
const SIMPLE_FILTERS = { scope: 'mine', status: 'active', sort: 'uploaded_desc', range: 'all', from: '', to: '', location_slug: '', person: '', category: '', q: '' }

// --- Shared bits ------------------------------------------------------------

function Shell({ children }) {
  return <div className="rcp pt-4 px-4 pb-8 space-y-3 max-w-5xl mx-auto w-full">{children}</div>
}

function Card({ children, className = '' }) {
  return <div className={`bg-surface border border-border rounded-2xl p-4 ${className}`}>{children}</div>
}

function Spinner({ label }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 gap-3 text-text-muted">
      <div className="w-8 h-8 border-4 border-wcs-red/20 border-t-wcs-red rounded-full animate-spin" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  )
}

function StatusPill({ status }) {
  const s = STATUS_STYLE[status] || STATUS_STYLE.draft
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${s.chip}`}>{s.label}</span>
}

function CameraIcon({ className = 'w-6 h-6' }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
    </svg>
  )
}

function DocIcon({ className = 'w-6 h-6' }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
    </svg>
  )
}

const inputCls = 'w-full px-3 py-2.5 text-base sm:text-sm bg-bg border border-border rounded-xl text-text-primary focus:outline-none focus:ring-2 focus:ring-wcs-red/30 disabled:opacity-60'
const labelCls = 'block text-xs font-semibold text-text-muted mb-1'

// --- List ---------------------------------------------------------------------

const PAGE = 50
const ALLOWED_UPLOAD = /^image\/(?!svg)|^application\/pdf$/

function List({ Header, onBack, meta, filters, setFilters, simple, onOpen }) {
  const [rows, setRows] = useState([])
  const [summary, setSummary] = useState(null)
  const [totalRows, setTotalRows] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState(null)
  const [showFilters, setShowFilters] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [queue, setQueue] = useState([])
  const [dragging, setDragging] = useState(false)
  const [asPages, setAsPages] = useState(false)
  const queueSeq = useRef(0)
  const cameraRef = useRef(null)
  const pickRef = useRef(null)

  const params = useMemo(() => {
    const { range, ...rest } = filters
    const r = range === 'custom' ? { from: filters.from, to: filters.to } : rangeFor(range)
    return { ...rest, from: r.from, to: r.to }
  }, [filters])

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const res = await api.list({ ...params, limit: PAGE, offset: 0 })
      setRows(res.receipts || []); setSummary(res.summary || null); setTotalRows(res.total_rows || 0)
    } catch (e) { setError(e.message || 'Could not load receipts') } finally { setLoading(false) }
  }, [params])
  useEffect(() => { load() }, [load])

  async function loadMore() {
    setLoadingMore(true)
    try {
      const res = await api.list({ ...params, limit: PAGE, offset: rows.length })
      setRows(prev => [...prev, ...(res.receipts || [])])
    } catch { /* keep what we have */ } finally { setLoadingMore(false) }
  }

  // One file: open it straight away so the person can confirm the details.
  // Several files (a batch of emailed invoices): each becomes its own receipt,
  // uploaded and read in the background, and lands as a draft to finish —
  // unless "pages of one receipt" is ticked, then they are one receipt.
  async function handleFiles(files) {
    files = files.filter(f => ALLOWED_UPLOAD.test(f.type || '') || /\.(pdf|jpe?g|png|heic|webp)$/i.test(f.name || ''))
    if (!files.length) { setUploadError({ message: 'Only PDFs and images can be uploaded' }); return }
    setUploadError(null)
    if (files.length === 1 || asPages) {
      setUploading(true)
      try {
        const res = await api.create(files)
        onOpen(res.receipt.id, true)
      } catch (err) {
        setUploadError({ message: err.message || 'Upload failed', duplicate_of: err.duplicate_of || null })
      } finally { setUploading(false) }
      return
    }
    const start = queueSeq.current
    queueSeq.current += files.length
    setQueue(q => [...q, ...files.map((f, i) => ({ key: start + i, name: f.name || 'file', status: 'waiting' }))])
    const patch = (key, p) => setQueue(q => q.map(it => (it.key === key ? { ...it, ...p } : it)))
    let next = 0
    const worker = async () => {
      while (next < files.length) {
        const i = next++
        const key = start + i
        patch(key, { status: 'uploading' })
        try {
          const res = await api.create([files[i]])
          patch(key, { status: 'reading', id: res.receipt.id })
          try {
            const ex = await api.extract(res.receipt.id)
            patch(key, { status: 'done', vendor: ex.receipt?.vendor, total: ex.receipt?.total })
          } catch {
            patch(key, { status: 'done', note: 'Couldn\u2019t read it — fill in by hand' })
          }
        } catch (err) {
          patch(key, { status: 'error', error: err.message || 'Upload failed', duplicate_of: err.duplicate_of || null })
        }
      }
    }
    await Promise.all([worker(), worker()])
    load()
  }

  async function onFiles(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length) handleFiles(files)
  }

  // Drag-and-drop anywhere on the screen, and Ctrl/Cmd+V of a screenshot.
  const dragDepth = useRef(0)
  function onDragEnter(e) {
    if (!meta.can_snap || !Array.from(e.dataTransfer?.types || []).includes('Files')) return
    e.preventDefault(); dragDepth.current++; setDragging(true)
  }
  function onDragLeave() { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false) }
  function onDragOver(e) { if (meta.can_snap) e.preventDefault() }
  function onDrop(e) {
    if (!meta.can_snap) return
    e.preventDefault(); dragDepth.current = 0; setDragging(false)
    const files = Array.from(e.dataTransfer?.files || [])
    if (files.length) handleFiles(files)
  }
  const handleFilesRef = useRef(handleFiles)
  handleFilesRef.current = handleFiles
  useEffect(() => {
    if (!pendingFiles || !meta.can_snap) return
    const f = pendingFiles; pendingFiles = null
    handleFilesRef.current(f)
  }, [meta.can_snap])
  useEffect(() => {
    if (!meta.can_snap) return
    const onPaste = (e) => {
      const t = e.target
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const files = Array.from(e.clipboardData?.files || []).filter(f => ALLOWED_UPLOAD.test(f.type || ''))
      if (!files.length) return
      e.preventDefault()
      handleFilesRef.current(files.map((f, i) => (f.name && f.name !== 'image.png' ? f
        : new File([f], `pasted-${new Date().toISOString().replace(/[:.]/g, '-')}-${i}.${(f.type.split('/')[1] || 'png')}`, { type: f.type }))))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [meta.can_snap])

  async function exportCsv() {
    setExporting(true)
    try { await api.exportCsv(params) } catch (e) { alert(e.message) } finally { setExporting(false) }
  }

  const set = (patch) => setFilters(f => ({ ...f, ...patch }))
  const activeFilterCount = ['location_slug', 'person', 'category', 'q'].filter(k => filters[k]).length + (filters.range !== 'all' ? 1 : 0)
  const everyone = meta.is_accounting && filters.scope === 'all'

  // Insert section headers between rows when the group label changes.
  const sections = []
  let last = undefined
  for (const r of rows) {
    const g = simple ? null : groupLabel(r, filters.sort)
    if (g !== last) { sections.push({ header: g, rows: [] }); last = g }
    sections[sections.length - 1].rows.push(r)
  }

  return (
    <div onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={onDragOver} onDrop={onDrop} className="min-h-full">
    <Shell>
      <Header title="Receipts" subtitle={simple ? 'My receipts' : 'Accounting'} onBack={onBack} />

      {/* Capture — the thing people come here to do. Phones get the camera
          first; desktops get a drop zone for emailed invoices and PDFs. */}
      {simple && meta.can_snap && (
        <>
          <div className="grid grid-cols-[1fr_auto] gap-2 md:hidden">
            <button onClick={() => cameraRef.current?.click()} disabled={uploading}
              className="rcp-snap flex items-center justify-center gap-2 py-4 rounded-2xl bg-wcs-red text-white font-bold text-base shadow-sm active:scale-[0.99] transition-transform disabled:opacity-60">
              <CameraIcon />
              {uploading ? 'Uploading…' : 'Snap a receipt'}
            </button>
            <button onClick={() => pickRef.current?.click()} disabled={uploading}
              className="flex flex-col items-center justify-center px-4 rounded-2xl bg-surface border border-border text-text-primary text-xs font-semibold disabled:opacity-60">
              <DocIcon className="w-5 h-5 mb-0.5" />
              Upload
            </button>
          </div>
          <div className="hidden md:block">
            <button onClick={() => pickRef.current?.click()} disabled={uploading}
              className={`w-full flex flex-col items-center justify-center gap-1.5 py-7 rounded-2xl border-2 border-dashed transition-colors disabled:opacity-60 bg-surface ${dragging ? 'border-wcs-red ring-4 ring-wcs-red/20' : 'border-border hover:border-wcs-red/60'}`}>
              <DocIcon className="w-8 h-8 text-wcs-red" />
              <span className="text-base font-bold text-text-primary">{uploading ? 'Uploading…' : 'Drop receipts & invoices here, or click to choose'}</span>
              <span className="text-xs text-text-muted">PDFs from email, scans, photos or screenshots · several at once · or paste a screenshot with Ctrl+V</span>
            </button>
            <label className="flex items-center gap-2 mt-2 text-xs text-text-muted select-none bg-surface border border-border rounded-xl px-3 py-2 w-fit">
              <input type="checkbox" checked={asPages} onChange={e => setAsPages(e.target.checked)} />
              Several files are pages of the <b className="text-text-primary">same</b> receipt (otherwise each file is its own receipt)
            </label>
          </div>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFiles} />
          <input ref={pickRef} type="file" accept="image/*,application/pdf,.pdf,.heic" multiple className="hidden" onChange={onFiles} />
        </>
      )}

      {/* Batch progress */}
      {queue.length > 0 && (
        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wide text-text-muted">
              Uploads · {queue.filter(q => q.status === 'done').length}/{queue.length} done
            </p>
            {queue.every(q => q.status === 'done' || q.status === 'error') && (
              <div className="flex gap-3">
                {queue.some(q => q.status === 'done') && (
                  <button onClick={() => { const first = queue.find(q => q.status === 'done'); setQueue([]); if (first) onOpen(first.id) }} className="text-xs font-semibold text-wcs-red">Finish details →</button>
                )}
                <button onClick={() => setQueue([])} className="text-xs font-semibold text-text-muted">Clear</button>
              </div>
            )}
          </div>
          <ul className="divide-y divide-border">
            {queue.map(q => (
              <li key={q.key} className="py-1.5 flex items-center gap-2 text-sm">
                <span className="flex-1 min-w-0 truncate text-text-primary">{q.name}</span>
                {q.status === 'waiting' && <span className="text-xs text-text-muted">Waiting</span>}
                {q.status === 'uploading' && <span className="text-xs text-text-muted">Uploading…</span>}
                {q.status === 'reading' && <span className="text-xs text-text-muted">Reading…</span>}
                {q.status === 'done' && (
                  <button onClick={() => onOpen(q.id)} className="text-xs font-semibold text-green-700 truncate max-w-[55%]">
                    {q.note || [q.vendor, q.total != null ? fmtMoney(q.total) : null].filter(Boolean).join(' · ') || 'Uploaded'} — open
                  </button>
                )}
                {q.status === 'error' && (
                  <span className="text-xs text-red-600 truncate max-w-[55%]">
                    {q.error}{q.duplicate_of && <> · <button onClick={() => onOpen(q.duplicate_of)} className="underline font-semibold">view</button></>}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {uploadError && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2 flex items-center justify-between gap-2">
          <span>{uploadError.message}</span>
          {uploadError.duplicate_of && (
            <button onClick={() => onOpen(uploadError.duplicate_of)} className="font-semibold underline whitespace-nowrap">View it</button>
          )}
        </div>
      )}

      {/* Accounting view only: scope, status, sort, filters, totals, export */}
      {!simple && (<>
      {/* Mine / Everyone (accounting only) */}
      {(
        <div className="grid grid-cols-2 bg-surface border border-border rounded-xl p-1 text-sm font-semibold">
          {[['all', 'Everyone'], ['mine', 'My receipts']].map(([k, label]) => (
            <button key={k} onClick={() => set({ scope: k, person: '' })}
              className={`py-1.5 rounded-lg ${filters.scope === k ? 'bg-wcs-red text-white' : 'text-text-muted'}`}>{label}</button>
          ))}
        </div>
      )}

      {/* Status chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        {STATUS_FILTERS.map(s => (
          <button key={s.key} onClick={() => set({ status: s.key })}
            className={`rpt-chip px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${filters.status === s.key ? 'is-active ' : ''}${filters.status === s.key ? 'bg-wcs-red text-white border-wcs-red' : 'bg-surface text-text-muted border-border'}`}>
            {s.label}
          </button>
        ))}
      </div>

      {/* Sort + filter toggle */}
      <div className="flex gap-2">
        <select value={filters.sort} onChange={e => set({ sort: e.target.value })} className={inputCls + ' flex-1'} aria-label="Sort by">
          {SORT_OPTIONS.map(o => <option key={o.key} value={o.key}>Sort: {o.label}</option>)}
        </select>
        <button onClick={() => setShowFilters(v => !v)}
          className={`px-4 rounded-xl border text-sm font-semibold whitespace-nowrap ${activeFilterCount ? 'border-wcs-red text-wcs-red bg-wcs-red/5' : 'border-border text-text-primary bg-surface'}`}>
          Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
        </button>
      </div>

      {showFilters && (
        <Card className="space-y-3">
          <div>
            <label className={labelCls}>Search</label>
            <input value={filters.q} onChange={e => set({ q: e.target.value })} placeholder="Vendor, purpose, person…" className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Purchase date</label>
              <select value={filters.range} onChange={e => set({ range: e.target.value })} className={inputCls}>
                <option value="all">Any time</option>
                <option value="this_month">This month</option>
                <option value="last_month">Last month</option>
                <option value="this_year">This year</option>
                <option value="last_year">Last year</option>
                <option value="custom">Custom…</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Location</label>
              <select value={filters.location_slug} onChange={e => set({ location_slug: e.target.value })} className={inputCls}>
                <option value="">All locations</option>
                {meta.locations.map(l => <option key={l.slug} value={l.slug}>{l.name}</option>)}
                <option value="corporate">Corporate</option>
              </select>
            </div>
            {filters.range === 'custom' && (
              <>
                <div><label className={labelCls}>From</label><input type="date" value={filters.from} onChange={e => set({ from: e.target.value })} className={inputCls} /></div>
                <div><label className={labelCls}>To</label><input type="date" value={filters.to} onChange={e => set({ to: e.target.value })} className={inputCls} /></div>
              </>
            )}
            {everyone && (
              <div>
                <label className={labelCls}>Person</label>
                <select value={filters.person} onChange={e => set({ person: e.target.value })} className={inputCls}>
                  <option value="">Everyone</option>
                  {meta.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className={labelCls}>Category</label>
              <select value={filters.category} onChange={e => set({ category: e.target.value })} className={inputCls}>
                <option value="">All categories</option>
                {meta.categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          {activeFilterCount > 0 && (
            <button onClick={() => set({ q: '', range: 'all', from: '', to: '', location_slug: '', person: '', category: '' })}
              className="text-xs font-semibold text-wcs-red">Clear filters</button>
          )}
        </Card>
      )}

      {/* Totals for everything matching the filters (not just this page) */}
      {summary && !loading && (
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Receipts" value={summary.count - summary.drafts} sub={summary.drafts ? `+${summary.drafts} need details` : null} />
          <Stat label="Total" value={fmtMoney(summary.total)} />
          <Stat label="To reimburse" value={summary.needs_reimbursement ? fmtMoney(summary.reimburse_total) : '—'}
            sub={summary.needs_reimbursement ? `${summary.needs_reimbursement} receipt${summary.needs_reimbursement === 1 ? '' : 's'}` : null}
            onClick={summary.needs_reimbursement ? () => set({ status: 'reimburse' }) : null} />
        </div>
      )}

      <button onClick={exportCsv} disabled={exporting || !rows.length}
        className="w-full py-2.5 text-sm font-bold rounded-xl border border-border text-text-primary bg-surface disabled:opacity-40">
        {exporting ? 'Exporting…' : 'Export CSV of this list'}
      </button>
      </>)}

      {simple && rows.length > 0 && !loading && (
        <h3 className="rcp-h inline-block bg-surface/95 border border-border rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-text-primary shadow-sm">Recent receipts</h3>
      )}

      {loading ? <Spinner /> : error ? (
        <Card><p className="text-sm text-red-600 text-center py-4">{error}</p></Card>
      ) : rows.length === 0 ? (
        <Card>
          <div className="text-center py-8">
            <p className="text-sm font-semibold text-text-primary">No receipts here yet</p>
            <p className="text-xs text-text-muted mt-1">{simple ? 'Snap a receipt right after you buy something, or drop in emailed invoices on a computer.' : 'Nothing matches these filters.'}</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {sections.map((s, i) => (
            <div key={i} className="space-y-2">
              {/* On a pill, not bare text: Classic paints a club photo behind
                  every view and loose dark text disappears into it. */}
              {s.header && <h3 className="rcp-h inline-block bg-surface/95 border border-border rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-text-primary shadow-sm">{s.header}</h3>}
              {s.rows.map(r => <Row key={r.id} r={r} showPerson={everyone} onOpen={() => onOpen(r.id)} />)}
            </div>
          ))}
          {rows.length < totalRows && (
            <button onClick={loadMore} disabled={loadingMore}
              className="w-full py-3 rounded-xl border border-border bg-surface text-sm font-semibold text-text-primary disabled:opacity-60">
              {loadingMore ? 'Loading…' : `Show more (${totalRows - rows.length} left)`}
            </button>
          )}
        </div>
      )}
    </Shell>
    </div>
  )
}

function Stat({ label, value, sub, onClick }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick || undefined} className="rcp-stat bg-surface border border-border rounded-2xl px-3 py-2.5 text-left">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">{label}</p>
      <p className="rcp-stat__v text-base font-bold text-text-primary truncate">{value}</p>
      {sub && <p className="text-[10px] text-text-muted truncate">{sub}</p>}
    </Tag>
  )
}

function Row({ r, showPerson, onOpen }) {
  return (
    <button onClick={onOpen}
      className="rcp-row w-full text-left bg-surface border border-border rounded-2xl p-2.5 flex items-center gap-3 active:scale-[0.99] transition-transform">
      <div className="w-14 h-14 rounded-xl bg-bg border border-border overflow-hidden shrink-0 flex items-center justify-center text-text-muted">
        {r.thumb_url ? <img src={r.thumb_url} alt="" loading="lazy" className="w-full h-full object-cover" /> : <DocIcon className="w-6 h-6" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className={`text-sm font-semibold truncate ${r.vendor ? 'text-text-primary' : 'text-text-muted italic'}`}>{r.vendor || 'Vendor not set'}</p>
          <p className={`rcp-amt text-sm font-bold shrink-0 ${r.status === 'void' ? 'line-through text-text-muted' : 'text-text-primary'}`}>{fmtMoney(r.total)}</p>
        </div>
        <p className="text-[11px] text-text-muted truncate mt-0.5">
          {r.purchase_date ? fmtDay(r.purchase_date) : 'No date'}{r.purchase_time ? ` · ${fmtTime(r.purchase_time)}` : ''} · {r.location_name}
        </p>
        <div className="flex items-center gap-1.5 mt-1 min-w-0">
          <StatusPill status={r.status} />
          {r.needs_reimbursement && <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-purple-50 text-purple-700 border-purple-200 whitespace-nowrap">Reimburse</span>}
          {showPerson && <span className="text-[11px] text-text-muted truncate">{r.submitted_by_name}</span>}
          {!showPerson && r.category && <span className="text-[11px] text-text-muted truncate">{r.category}</span>}
        </div>
      </div>
    </button>
  )
}

// --- Detail / edit --------------------------------------------------------------

const FORM_FIELDS = ['vendor', 'purchase_date', 'purchase_time', 'total', 'subtotal', 'tax', 'tip', 'location_slug', 'category', 'payment_method', 'card_last4', 'business_purpose', 'notes']

function toForm(r) {
  const f = {}
  for (const k of FORM_FIELDS) f[k] = r[k] === null || r[k] === undefined ? '' : String(r[k])
  if (!r.location_slug) f.location_slug = 'corporate'
  return f
}

function Detail({ Header, meta, id, autoRead, onBack, onOpen }) {
  const [data, setData] = useState(null)
  const [form, setForm] = useState(null)
  const [loading, setLoading] = useState(true)
  const [reading, setReading] = useState(false)
  const [readNote, setReadNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [missing, setMissing] = useState([])
  const [saved, setSaved] = useState('')
  const [viewer, setViewer] = useState(null)
  const [showMoney, setShowMoney] = useState(false)
  const [showItems, setShowItems] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const addRef = useRef(null)
  const readOnce = useRef(false)

  // The form as last loaded from the server, so a background reload (after the
  // automatic read, or adding a page) can keep whatever the person has typed
  // since instead of wiping it.
  const serverForm = useRef(null)
  const load = useCallback(async ({ keepEdits = false } = {}) => {
    const d = await api.get(id)
    const fresh = toForm(d.receipt)
    const prev = serverForm.current
    serverForm.current = fresh
    setData(d)
    setForm(cur => {
      if (!keepEdits || !cur || !prev) return fresh
      const merged = { ...fresh }
      for (const k of FORM_FIELDS) if (cur[k] !== prev[k]) merged[k] = cur[k]
      return merged
    })
    if (d.receipt.subtotal != null || d.receipt.tax != null || d.receipt.tip != null) setShowMoney(true)
    return d
  }, [id])

  const read = useCallback(async () => {
    setReading(true); setReadNote(''); setError('')
    try {
      const res = await api.extract(id)
      const d = await load({ keepEdits: true })
      if (res.extracted && res.extracted.is_receipt === false) setReadNote('That doesn’t look like a receipt — double-check the photo.')
      else if (res.extracted && res.extracted.legible === false) setReadNote('The photo is hard to read. Check the numbers, or add a clearer photo.')
      else if (!res.filled?.length) setReadNote('Nothing new could be read — fill in what’s missing.')
      else setReadNote('Filled in from the photo — check it’s right.')
      return d
    } catch (e) {
      setReadNote(e.message || 'Couldn’t read the receipt — please fill in the details.')
      // Most receipts are logged the day of the purchase.
      setForm(f => (f && !f.purchase_date ? { ...f, purchase_date: localDayStr() } : f))
    } finally { setReading(false) }
  }, [id, load])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    load().then((d) => {
      if (cancelled) return
      if (autoRead && !readOnce.current && d.receipt.status === 'draft' && d.can.edit) { readOnce.current = true; read() }
    }).catch(e => !cancelled && setError(e.message || 'Could not load the receipt')).finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [load, autoRead, read])

  if (loading && !data) return <Shell><Header title="Receipt" onBack={onBack} /><Spinner /></Shell>
  if (!data) return <Shell><Header title="Receipt" onBack={onBack} /><Card><p className="text-sm text-red-600 text-center py-4">{error || 'Not found'}</p></Card></Shell>

  const { receipt: r, files, can, events, duplicates, extracted_items: items } = data
  const editable = can.edit
  const isDraft = r.status === 'draft'
  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setSaved(''); setMissing(m => m.filter(x => x !== k)) }

  function payload() {
    const p = {}
    for (const k of FORM_FIELDS) p[k] = form[k] === '' ? null : form[k]
    if (p.payment_method !== 'company_card' && p.payment_method !== 'personal') p.card_last4 = null
    return p
  }

  async function save({ submit = false } = {}) {
    setBusy(true); setError(''); setSaved('')
    try {
      const res = await api.update(id, { ...payload(), submit })
      await load()
      setMissing([])
      setSaved(submit ? 'Submitted — it’s in the logbook.' : 'Saved.')
      if (submit && !(res.duplicates || []).length) setTimeout(onBack, 900)
    } catch (e) {
      setError(e.message || 'Could not save')
      setMissing(e.missing || [])
    } finally { setBusy(false) }
  }

  async function act(fn, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(true); setError('')
    try { await fn(); await load({ keepEdits: true }) } catch (e) { setError(e.message || 'Something went wrong') } finally { setBusy(false) }
  }

  async function addPages(e) {
    const picked = Array.from(e.target.files || [])
    e.target.value = ''
    if (!picked.length) return
    setBusy(true); setError('')
    try {
      await api.addFiles(id, picked)
      await load({ keepEdits: true })
      if (isDraft) await read()
    } catch (err) { setError(err.message || 'Could not add the photo') } finally { setBusy(false) }
  }

  async function voidIt() {
    const reason = window.prompt('Why is this receipt being voided? (e.g. "Duplicate of another upload", "Returned the item")')
    if (reason === null) return
    await act(() => api.void(id, reason))
  }

  async function deleteDraft() {
    if (!window.confirm('Delete this draft and its photo? This can’t be undone.')) return
    setBusy(true)
    try { await api.remove(id); onBack() } catch (e) { setError(e.message); setBusy(false) }
  }

  const miss = (k) => missing.includes(k)
  const req = (k) => (miss(k) ? ' ring-2 ring-red-400 border-red-300' : '')

  return (
    <Shell>
      <Header title={r.vendor || 'New receipt'} subtitle={isDraft ? 'Draft' : undefined} onBack={onBack} rightAction={<StatusPill status={r.status} />} />

      <div className="md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-4 space-y-3 md:space-y-0 md:items-start">
        {/* Photos — the original is the record. */}
        <div className="space-y-2 md:sticky md:top-4">
          <div className={`grid gap-2 ${files.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {files.map(f => (
              <div key={f.id} className="relative bg-surface border border-border rounded-2xl overflow-hidden">
                {f.content_type === 'application/pdf' ? (
                  <a href={f.url} target="_blank" rel="noreferrer" className="flex flex-col items-center justify-center gap-2 h-48 text-text-muted">
                    <DocIcon className="w-10 h-10" /><span className="text-xs font-semibold">Open PDF</span>
                  </a>
                ) : f.url ? (
                  <button onClick={() => setViewer(f)} className="block w-full">
                    <img src={f.url} alt={`Receipt page ${f.page_no}`} className={`w-full object-contain bg-white ${files.length > 1 ? 'h-48' : 'max-h-64 md:max-h-[36rem]'}`} />
                  </button>
                ) : <div className="h-48 flex items-center justify-center text-xs text-text-muted">Image unavailable</div>}
                {files.length > 1 && <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px] font-bold">{f.page_no}</span>}
                {can.remove_files && files.length > 1 && (
                  <button onClick={() => act(() => api.removeFile(id, f.id), 'Remove this page?')}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white text-sm font-bold" aria-label="Remove page">×</button>
                )}
              </div>
            ))}
          </div>
          {editable && files.length < 6 && (
            <>
              <button onClick={() => addRef.current?.click()} disabled={busy || reading}
                className="w-full py-2.5 rounded-xl border border-dashed border-border bg-surface text-sm font-semibold text-text-primary disabled:opacity-60">
                + Add another page / photo
              </button>
              <input ref={addRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={addPages} />
            </>
          )}
          {editable && (
            <button onClick={read} disabled={reading || busy} className="w-full text-xs font-semibold text-text-muted py-2 bg-surface border border-border rounded-xl disabled:opacity-60">
              {reading ? 'Reading…' : '↻ Re-read the photo (fills only blank fields)'}
            </button>
          )}
        </div>

        <div className="space-y-3">
          {reading && (
            <Card className="flex items-center gap-3">
              <div className="w-5 h-5 border-[3px] border-wcs-red/20 border-t-wcs-red rounded-full animate-spin shrink-0" />
              <p className="text-sm text-text-primary">Reading your receipt…</p>
            </Card>
          )}
          {readNote && !reading && <p className="text-xs text-text-muted bg-surface border border-border rounded-xl px-3 py-2">{readNote}</p>}

          {r.status === 'void' && (
            <Card className="border-red-200 bg-red-50">
              <p className="text-sm font-semibold text-red-700">Voided {fmtStamp(r.voided_at)}</p>
              <p className="text-sm text-red-700 mt-0.5">{r.void_reason}</p>
            </Card>
          )}

          {duplicates.length > 0 && r.status !== 'void' && (
            <Card className="border-amber-200 bg-amber-50">
              <p className="text-sm font-semibold text-amber-800">This might already be logged</p>
              <p className="text-xs text-amber-800 mt-0.5">Same vendor, date and total as:</p>
              {duplicates.map(d => (
                <button key={d.id} onClick={() => onOpen(d.id)} className="block text-left text-xs font-semibold text-amber-900 underline mt-1">
                  {d.vendor} · {fmtDay(d.purchase_date)} · {fmtMoney(d.total)} · {d.submitted_by_name} ({d.location_name})
                </button>
              ))}
            </Card>
          )}

          {/* Details form */}
          <Card className="space-y-3">
            <div>
              <label className={labelCls}>Vendor *</label>
              <input value={form.vendor} onChange={e => set('vendor', e.target.value)} disabled={!editable} placeholder="e.g. Costco" className={inputCls + req('vendor')} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Date *</label>
                <input type="date" value={form.purchase_date} onChange={e => set('purchase_date', e.target.value)} disabled={!editable} className={inputCls + req('purchase_date')} />
              </div>
              <div>
                <label className={labelCls}>Time</label>
                <input type="time" value={form.purchase_time} onChange={e => set('purchase_time', e.target.value)} disabled={!editable} className={inputCls} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Total *</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted">$</span>
                <input inputMode="decimal" value={form.total} onChange={e => set('total', e.target.value)} disabled={!editable} placeholder="0.00" className={inputCls + ' pl-7 text-lg font-bold' + req('total')} />
              </div>
              {!showMoney && <button onClick={() => setShowMoney(true)} className="text-xs font-semibold text-text-muted mt-1">+ Subtotal / tax / tip</button>}
            </div>
            {showMoney && (
              <div className="grid grid-cols-3 gap-2">
                {[['subtotal', 'Subtotal'], ['tax', 'Tax'], ['tip', 'Tip']].map(([k, l]) => (
                  <div key={k}>
                    <label className={labelCls}>{l}</label>
                    <input inputMode="decimal" value={form[k]} onChange={e => set(k, e.target.value)} disabled={!editable} className={inputCls} />
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className={labelCls}>Paid with *</label>
              <div className={`grid grid-cols-2 sm:grid-cols-3 gap-1.5 rounded-xl ${miss('payment_method') ? 'ring-2 ring-red-400 p-1' : ''}`}>
                {meta.payment_methods.map(p => (
                  <button key={p.key} type="button" disabled={!editable} onClick={() => set('payment_method', p.key)}
                    className={`px-2 py-2 rounded-lg border text-xs font-semibold ${form.payment_method === p.key ? 'bg-wcs-red text-white border-wcs-red' : 'bg-bg text-text-primary border-border'} disabled:opacity-60`}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            {(form.payment_method === 'company_card' || form.payment_method === 'personal') && (
              <div>
                <label className={labelCls}>Card last 4</label>
                <input inputMode="numeric" maxLength={4} value={form.card_last4} onChange={e => set('card_last4', e.target.value.replace(/\D/g, ''))} disabled={!editable} placeholder="1234" className={inputCls + ' w-28'} />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Location</label>
                <select value={form.location_slug} onChange={e => set('location_slug', e.target.value)} disabled={!editable} className={inputCls}>
                  {meta.locations.map(l => <option key={l.slug} value={l.slug}>{l.name}</option>)}
                  <option value="corporate">Corporate</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Category *</label>
                <select value={form.category} onChange={e => set('category', e.target.value)} disabled={!editable} className={inputCls + req('category')}>
                  <option value="">Pick one…</option>
                  {meta.categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className={labelCls}>What was it for? *</label>
              <textarea rows={2} value={form.business_purpose} onChange={e => set('business_purpose', e.target.value)} disabled={!editable}
                placeholder="e.g. Paper towels + disinfectant for the Salem locker rooms" className={inputCls + ' resize-none' + req('business_purpose')} />
            </div>
            <div>
              <label className={labelCls}>Notes</label>
              <textarea rows={2} value={form.notes} onChange={e => set('notes', e.target.value)} disabled={!editable} placeholder="Optional" className={inputCls + ' resize-none'} />
            </div>
          </Card>

          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}
          {saved && <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">{saved}</p>}

          {/* Primary actions */}
          {editable && (
            <div className="flex gap-2">
              {isDraft ? (
                <>
                  <button onClick={() => save()} disabled={busy || reading} className="flex-1 py-3 rounded-xl border border-border bg-surface font-semibold text-sm text-text-primary disabled:opacity-60">Save for later</button>
                  <button onClick={() => save({ submit: true })} disabled={busy || reading} className="flex-[2] py-3 rounded-xl bg-wcs-red text-white font-bold text-sm disabled:opacity-60">Submit receipt</button>
                </>
              ) : (
                <button onClick={() => save()} disabled={busy} className="flex-1 py-3 rounded-xl bg-wcs-red text-white font-bold text-sm disabled:opacity-60">Save changes</button>
              )}
            </div>
          )}

          {/* Accounting */}
          {(can.review || can.reimburse || can.restore) && (
            <Card className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-text-muted">Accounting</p>
              <div className="flex flex-wrap gap-2">
                {can.review && (r.status === 'submitted' ? (
                  <button onClick={() => act(() => api.review(id, true))} disabled={busy} className="px-3 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold disabled:opacity-60">Mark reviewed</button>
                ) : (
                  <button onClick={() => act(() => api.review(id, false))} disabled={busy} className="px-3 py-2 rounded-lg border border-border text-sm font-semibold text-text-primary disabled:opacity-60">Undo review</button>
                ))}
                {can.reimburse && (r.reimbursed_at ? (
                  <button onClick={() => act(() => api.reimburse(id, false), 'Undo the reimbursement mark?')} disabled={busy} className="px-3 py-2 rounded-lg border border-border text-sm font-semibold text-text-primary disabled:opacity-60">Undo reimbursed</button>
                ) : (
                  <button onClick={() => act(() => api.reimburse(id, true))} disabled={busy} className="px-3 py-2 rounded-lg bg-purple-600 text-white text-sm font-semibold disabled:opacity-60">Mark reimbursed</button>
                ))}
                {can.restore && <button onClick={() => act(() => api.restore(id))} disabled={busy} className="px-3 py-2 rounded-lg border border-border text-sm font-semibold text-text-primary disabled:opacity-60">Restore</button>}
              </div>
              {r.reviewed_at && <p className="text-xs text-text-muted">Reviewed by {r.reviewed_by_name} · {fmtStamp(r.reviewed_at)}</p>}
              {r.reimbursed_at && <p className="text-xs text-text-muted">Reimbursed {fmtStamp(r.reimbursed_at)}</p>}
            </Card>
          )}

          {/* Line items as read off the receipt */}
          {items?.length > 0 && (
            <Card>
              <button onClick={() => setShowItems(v => !v)} className="w-full flex justify-between text-xs font-bold uppercase tracking-wide text-text-muted">
                <span>Items on the receipt ({items.length})</span><span>{showItems ? '−' : '+'}</span>
              </button>
              {showItems && (
                <ul className="mt-2 divide-y divide-border">
                  {items.map((it, i) => (
                    <li key={i} className="flex justify-between gap-3 py-1.5 text-sm">
                      <span className="text-text-primary">{it.description}</span>
                      <span className="text-text-muted shrink-0">{it.amount != null ? fmtMoney(it.amount) : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {/* Audit trail */}
          <Card>
            <button onClick={() => setShowHistory(v => !v)} className="w-full flex justify-between text-xs font-bold uppercase tracking-wide text-text-muted">
              <span>History</span><span>{showHistory ? '−' : '+'}</span>
            </button>
            <p className="text-xs text-text-muted mt-1">Logged by {r.submitted_by_name} · {fmtStamp(r.created_at)}</p>
            {showHistory && (
              <ul className="mt-2 space-y-2">
                {events.map(ev => (
                  <li key={ev.id} className="text-xs">
                    <span className="font-semibold text-text-primary">{EVENT_LABELS[ev.action] || ev.action}</span>
                    <span className="text-text-muted"> · {ev.actor_name} · {fmtStamp(ev.created_at)}</span>
                    {ev.changes && (ev.action === 'updated' || ev.action === 'submitted' || ev.action === 'extracted') && Object.keys(ev.changes).length > 0 && (
                      <ul className="mt-0.5 pl-3 text-text-muted">
                        {Object.entries(ev.changes).filter(([, v]) => Array.isArray(v)).map(([k, [a, b]]) => (
                          <li key={k}>{FIELD_NAMES[k] || k}: {a === null || a === '' ? '∅' : String(a)} → {b === null || b === '' ? '∅' : String(b)}</li>
                        ))}
                      </ul>
                    )}
                    {ev.action === 'voided' && ev.changes?.reason && <p className="pl-3 text-text-muted">“{ev.changes.reason}”</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Destructive, kept out of the way */}
          {(can.delete || can.void) && (
            <div className="flex justify-center gap-6 py-2.5 bg-surface border border-border rounded-xl">
              {can.delete && <button onClick={deleteDraft} disabled={busy} className="text-xs font-semibold text-red-600">Delete draft</button>}
              {can.void && <button onClick={voidIt} disabled={busy} className="text-xs font-semibold text-red-600">Void receipt</button>}
            </div>
          )}
        </div>
      </div>

      {viewer && (
        <div className="fixed inset-0 z-[100] bg-black/90 flex flex-col" onClick={() => setViewer(null)}>
          <div className="flex justify-between items-center p-3 text-white text-sm" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
            <a href={viewer.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="font-semibold underline">Open full size</a>
            <button className="w-9 h-9 rounded-full bg-white/20 text-lg font-bold" aria-label="Close">×</button>
          </div>
          <div className="flex-1 overflow-auto flex items-center justify-center p-2">
            <img src={viewer.url} alt="Receipt" className="max-w-full max-h-full object-contain" />
          </div>
        </div>
      )}
    </Shell>
  )
}
