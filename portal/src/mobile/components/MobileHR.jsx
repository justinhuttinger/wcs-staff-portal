import React, { useState, useEffect, useCallback } from 'react'
import {
  createHRDocument,
  getPaychexWorkers,
  getPaychexWorkerDocuments,
  getPaychexLocations,
  getHRDocuments,
  downloadHRDocumentPdf,
} from '../../lib/api'
import SignaturePad from '../../components/SignaturePad'
import HRUploadedFiles, { HRFileUploader, HRFileList } from '../../components/HRUploadedFiles'
import MobileLoading from './MobileLoading'
import MobileEmptyState from './MobileEmptyState'
import MobileHeader from './MobileHeader'
import { CompensationPackagesView, CompensationPackageList } from '../../components/CompensationPackage'
import './mobileHR.css'

const ROLES = ['team_member', 'lead', 'manager', 'corporate', 'admin']

const REASON_OPTIONS = [
  { key: 'coaching_conversation', label: 'Coaching' },
  { key: 'verbal_warning', label: 'Verbal' },
  { key: 'written_warning', label: 'Written' },
  { key: 'termination', label: 'Termination' },
]

// Not a document type the server knows: picking it swaps the written form for
// a file upload.
const CUSTOM_UPLOAD = 'custom_upload'

const REASON_COLORS = {
  coaching_conversation: 'bg-blue-50 text-blue-700 border-blue-200',
  verbal_warning: 'bg-amber-50 text-amber-700 border-amber-200',
  written_warning: 'bg-orange-50 text-orange-700 border-orange-200',
  termination: 'bg-red-50 text-red-700 border-red-200',
}

const REASON_LABELS = {
  coaching_conversation: 'Coaching Conversation',
  verbal_warning: 'Verbal Warning',
  written_warning: 'Written Warning',
  termination: 'Termination',
}

const STATUS_COLORS = {
  draft: 'bg-gray-50 text-gray-600 border-gray-200',
  pending_signature: 'bg-green-50 text-green-700 border-green-200',
  completed: 'bg-green-50 text-green-700 border-green-200',
  uploaded: 'bg-blue-50 text-blue-700 border-blue-200',
}

const STATUS_LABELS = {
  draft: 'Draft',
  pending_signature: 'Completed',
  completed: 'Completed',
  uploaded: 'Uploaded',
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  })
}

function pdfFileName(doc) {
  const who = (doc.employee_name || 'employee').replace(/[^a-zA-Z0-9]+/g, '_')
  const when = (doc.created_at || new Date().toISOString()).slice(0, 10)
  return `${doc.reason}_${who}_${when}.pdf`
}

// Downloads the rendered PDF for a portal HR document. The server generates it
// on demand for older documents that never had one stored.
function DownloadPdfButton({ doc }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function handleDownload() {
    setBusy(true)
    setError(null)
    try {
      await downloadHRDocumentPdf(doc.id, pdfFileName(doc))
    } catch (err) {
      setError(err.message || 'Download failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <button
        onClick={handleDownload}
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-wcs-red text-white active:bg-wcs-red/90 transition-colors disabled:opacity-40"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
        </svg>
        {busy ? 'Preparing PDF...' : 'Download PDF'}
      </button>
      {error && <p className="text-xs text-red-600 mt-2 text-center">{error}</p>}
    </div>
  )
}

function WorkersSkeleton() {
  return <MobileLoading variant="hr-workers" count={6} className="px-0 py-0" />
}

function DocsSkeleton() {
  return <MobileLoading variant="hr-docs" count={4} className="px-0 py-0" />
}

function Toast({ message, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3000)
    return () => clearTimeout(t)
  }, [onClose])
  return (
    <div className="fixed top-4 left-4 right-4 z-[999] flex justify-center animate-fade-in">
      <div className="bg-green-600 text-white px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium">
        {message}
      </div>
    </div>
  )
}

// --- Submit Document Form ---
// `locationSlug` is the club the worker was picked from, and it travels with
// the document — see HRView for why.
function SubmitDocumentForm({ worker, user, locationSlug, onBack, onSuccess }) {
  const [reason, setReason] = useState('coaching_conversation')
  const [description, setDescription] = useState('')
  const [actionPlan, setActionPlan] = useState('')
  const [managerSignature, setManagerSignature] = useState('')
  const [employeeSignature, setEmployeeSignature] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [uploadedNow, setUploadedNow] = useState([])
  const isUpload = reason === CUSTOM_UPLOAD

  // Employee signature is optional and only offered for the more formal doc types.
  const offerEmployeeSignature = reason === 'written_warning' || reason === 'termination'

  async function handleSubmit(e) {
    e.preventDefault()
    if (isUpload || !description.trim() || !managerSignature) return
    setSubmitting(true)
    setError(null)
    try {
      const payload = {
        employee_name: worker.displayName,
        worker_id: worker.workerId,
        reason,
        description: description.trim(),
        action_plan: actionPlan.trim() || null,
        manager_signature: managerSignature,
        location_slug: locationSlug || undefined,
      }
      if (offerEmployeeSignature && employeeSignature) {
        payload.employee_signature = employeeSignature
      }
      await createHRDocument(payload)
      onSuccess()
    } catch (err) {
      setError(err.message || 'Failed to submit document')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="px-4 pt-4 pb-24">
      <MobileHeader title="New document" subtitle="Submit HR document" onBack={onBack} />
      <div className="h-3" />

      {/* Worker card */}
      <div className="bg-surface border border-border rounded-2xl p-4 flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-full bg-wcs-red/10 flex items-center justify-center shrink-0">
          <span className="text-sm font-bold text-wcs-red">
            {(worker.givenName?.[0] || '').toUpperCase()}{(worker.familyName?.[0] || '').toUpperCase()}
          </span>
        </div>
        <div>
          <p className="text-sm font-bold text-text-primary">{worker.displayName}</p>
          {worker.employeeId && <p className="text-[11px] text-text-muted">ID: {worker.employeeId}</p>}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Reason pills */}
        <div>
          <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1.5 bg-surface/95 backdrop-blur-sm rounded-lg px-2.5 py-1 inline-block">Reason</label>
          <div className="flex gap-2 flex-wrap">
            {REASON_OPTIONS.map(opt => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setReason(opt.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                  reason === opt.key
                    ? REASON_COLORS[opt.key]
                    : 'bg-surface border-border text-text-muted'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setReason(CUSTOM_UPLOAD)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                isUpload
                  ? 'bg-gray-100 text-gray-700 border-gray-300'
                  : 'bg-surface border-border text-text-muted'
              }`}
            >
              Upload Files
            </button>
          </div>
        </div>

        {isUpload ? (
          <div className="space-y-3">
            <HRFileUploader
              worker={worker}
              locationSlug={locationSlug}
              onUploaded={row => setUploadedNow(prev => [row, ...prev])}
            />
            <HRFileList files={uploadedNow} />
            {uploadedNow.length > 0 && (
              <button
                type="button"
                onClick={onBack}
                className="w-full py-3 rounded-xl border border-border bg-surface text-text-primary font-semibold text-sm active:scale-[0.98] transition-transform"
              >
                Done
              </button>
            )}
          </div>
        ) : (
        <>
        <div>
          <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1.5 bg-surface/95 backdrop-blur-sm rounded-lg px-2.5 py-1 inline-block">Description</label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Describe the incident or reason..."
            rows={6}
            className="w-full px-3 py-2.5 bg-surface border border-border rounded-xl text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-wcs-red/30 resize-none"
            required
          />
        </div>

        <div>
          <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1.5 bg-surface/95 backdrop-blur-sm rounded-lg px-2.5 py-1 inline-block">Action Plan / Next Steps</label>
          <textarea
            value={actionPlan}
            onChange={e => setActionPlan(e.target.value)}
            placeholder="Outline expected improvements..."
            rows={4}
            className="w-full px-3 py-2.5 bg-surface border border-border rounded-xl text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-wcs-red/30 resize-none"
          />
        </div>

        <div>
          <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1.5 bg-surface/95 backdrop-blur-sm rounded-lg px-2.5 py-1 inline-block">Manager Signature</label>
          <SignaturePad label="" hideHelper value={managerSignature} onChange={setManagerSignature} />
          <p className="text-[10px] text-text-muted mt-1 bg-surface/95 backdrop-blur-sm rounded-lg px-2.5 py-0.5 inline-block">Draw your signature above</p>
        </div>

        {offerEmployeeSignature && (
          <div>
            <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1.5 bg-surface/95 backdrop-blur-sm rounded-lg px-2.5 py-1 inline-block">Employee Signature (optional)</label>
            <SignaturePad label="" hideHelper value={employeeSignature} onChange={setEmployeeSignature} />
            <p className="text-[10px] text-text-muted mt-1 bg-surface/95 backdrop-blur-sm rounded-lg px-2.5 py-0.5 inline-block">Draw your signature above</p>
          </div>
        )}

        {error && (
          <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
        )}

        <button
          type="submit"
          disabled={submitting || !description.trim() || !managerSignature}
          className="w-full py-3 rounded-xl bg-wcs-red text-white font-semibold text-sm disabled:opacity-50 active:scale-[0.98] transition-transform"
        >
          {submitting ? 'Submitting...' : 'Submit Document'}
        </button>
        </>
        )}
      </form>
    </div>
  )
}

const REASON_SHORT = {
  coaching_conversation: 'Coaching',
  verbal_warning: 'Verbal warning',
  written_warning: 'Written warning',
  termination: 'Termination',
}

function initials(w) {
  return `${(w?.givenName?.[0] || '').toUpperCase()}${(w?.familyName?.[0] || '').toUpperCase()}`
}

function firstName(w) {
  return w?.preferredName || w?.givenName || (w?.displayName || '').split(' ')[0] || ''
}

function byNewest(a, b) {
  return new Date(b.created_at || 0) - new Date(a.created_at || 0)
}

function shortDate(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// Portal documents for the club, folded per person, so the staff cards can
// show a count, the latest document and a "Drafts" filter. Best effort: if it
// fails the list just goes without them. Mirrors HRView.
function useDocSummary(locationSlug, enabled, reloadKey) {
  const [summary, setSummary] = useState(null)

  useEffect(() => {
    if (!enabled || !locationSlug) { setSummary(null); return }
    let alive = true
    getHRDocuments({ location_slug: locationSlug, limit: 200 })
      .then(rows => {
        if (!alive) return
        const byWorker = {}
        const byName = {}
        for (const d of (Array.isArray(rows) ? rows : [])) {
          const add = (map, key) => {
            if (!key) return
            const s = map[key] || (map[key] = { count: 0, drafts: 0, latest: null })
            s.count += 1
            if (d.status === 'draft') s.drafts += 1
            if (!s.latest || byNewest(d, s.latest) < 0) s.latest = d
          }
          if (d.worker_id) add(byWorker, d.worker_id)
          else add(byName, (d.employee_name || '').trim().toLowerCase())
        }
        setSummary({ byWorker, byName })
      })
      .catch(() => { if (alive) setSummary(null) })
    return () => { alive = false }
  }, [locationSlug, enabled, reloadKey])

  const forWorker = useCallback(w => {
    if (!summary) return null
    const a = summary.byWorker[w.workerId]
    const b = summary.byName[(w.displayName || '').trim().toLowerCase()]
    if (!a && !b) return { count: 0, drafts: 0, latest: null }
    if (!a || !b) return a || b
    return {
      count: a.count + b.count,
      drafts: a.drafts + b.drafts,
      latest: byNewest(a.latest, b.latest) <= 0 ? a.latest : b.latest,
    }
  }, [summary])

  return { known: !!summary, forWorker }
}

// --- Staff (GET employees first). Lives in the main component so the list
// survives opening someone's file and coming back. ---
function useStaff(user) {
  const [workers, setWorkers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [locationSlug, setLocationSlug] = useState('')
  const [locations, setLocations] = useState([])
  const [statusFilter, setStatusFilter] = useState('ACTIVE')

  const canSeeAll = ['corporate', 'admin', 'director'].includes(user?.staff?.role)

  // Everyone asks: the route answers with the clubs the caller may actually
  // choose between — every club for corporate+, their own assignments below
  // that. Mirrors HRView.
  useEffect(() => {
    getPaychexLocations()
      .then(res => setLocations(res.locations || []))
      .catch(() => {})
  }, [])

  const needsLocationPick = canSeeAll && !locationSlug

  const fetchWorkers = useCallback(async ({ refresh = false } = {}) => {
    if (needsLocationPick) { setLoading(false); return }
    setLoading(true)
    setError(null)
    try {
      const res = await getPaychexWorkers(
        locationSlug || undefined,
        statusFilter,
        { refresh },
      )
      setWorkers(res.workers || [])
      if (!locationSlug && res.location) setLocationSlug(res.location)
    } catch (err) {
      setError(err.message || 'Failed to load employees')
    } finally {
      setLoading(false)
    }
  }, [locationSlug, canSeeAll, needsLocationPick, statusFilter])

  useEffect(() => { fetchWorkers() }, [fetchWorkers])

  return {
    workers, loading, error, locationSlug, setLocationSlug, locations,
    statusFilter, setStatusFilter, needsLocationPick, fetchWorkers,
  }
}

function StaffList({ staff, docs, onSelectWorker, onAdd }) {
  const {
    workers, loading, error, locationSlug, setLocationSlug, locations,
    statusFilter, setStatusFilter, needsLocationPick, fetchWorkers,
  } = staff
  const [search, setSearch] = useState('')
  const [draftsOnly, setDraftsOnly] = useState(false)

  const searched = workers.filter(w => {
    if (!search) return true
    const q = search.toLowerCase()
    return w.displayName.toLowerCase().includes(q) ||
      w.employeeId?.toLowerCase().includes(q) ||
      (w.preferredName && w.preferredName.toLowerCase().includes(q))
  })
  const draftCount = docs.known ? workers.filter(w => docs.forWorker(w)?.drafts > 0).length : 0
  const filtered = draftsOnly && docs.known
    ? searched.filter(w => docs.forWorker(w)?.drafts > 0)
    : searched

  return (
    <div className="space-y-3">
      {/* Location pills, for anyone with more than one club to pick from */}
      {locations.length > 1 && (
        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4">
          {locations.map(loc => (
            <button
              key={loc.slug}
              onClick={() => setLocationSlug(loc.slug)}
              className={`hr-m-club${locationSlug === loc.slug ? ' is-on' : ''}`}
            >
              {loc.name}
            </button>
          ))}
        </div>
      )}

      {needsLocationPick ? (
        <div className="bg-surface border border-border rounded-2xl shadow-sm px-5 py-8 text-center">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-10 h-10 text-text-muted mx-auto mb-3">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
          </svg>
          <p className="text-sm font-medium text-text-primary">Select a location to begin</p>
          <p className="text-xs text-text-muted mt-1">Choose a location above to view employees</p>
        </div>
      ) : (
        <>
          {/* Search, with the one way to start a new document */}
          <div className="hr-m-search">
            <label className="hr-m-search__box">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search staff"
                aria-label="Search staff"
              />
            </label>
            {onAdd && (
              <button type="button" className="hr-m-add" onClick={onAdd} aria-label="New document">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
              </button>
            )}
          </div>

          {/* Active / Inactive, plus Drafts when there are any */}
          <div className="hr-m-seg" role="group" aria-label="Filter staff">
            {[
              { value: 'ACTIVE', label: 'Active' },
              { value: 'INACTIVE', label: 'Inactive' },
            ].map(opt => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={statusFilter === opt.value && !draftsOnly}
                className={statusFilter === opt.value && !draftsOnly ? 'is-on' : ''}
                onClick={() => { setStatusFilter(opt.value); setDraftsOnly(false) }}
              >
                {opt.label}
              </button>
            ))}
            {docs.known && draftCount > 0 && (
              <button
                type="button"
                aria-pressed={draftsOnly}
                className={draftsOnly ? 'is-on' : ''}
                onClick={() => setDraftsOnly(v => !v)}
              >
                Drafts · {draftCount}
              </button>
            )}
          </div>

          {!loading && (
            <div className="flex items-center justify-between px-1">
              <p className="text-[11px] text-text-muted">{filtered.length} employee{filtered.length !== 1 ? 's' : ''}</p>
              <button
                onClick={() => fetchWorkers({ refresh: true })}
                className="flex items-center gap-1 text-[11px] font-semibold text-text-muted active:text-wcs-red transition-colors"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                </svg>
                Refresh
              </button>
            </div>
          )}

          {loading ? (
            <WorkersSkeleton />
          ) : error ? (
            <div className="text-center py-8">
              <p className="text-sm text-red-600 mb-3">{error}</p>
              <button onClick={() => fetchWorkers()} className="px-4 py-2 text-xs font-semibold rounded-lg bg-wcs-red text-white">Retry</button>
            </div>
          ) : filtered.length === 0 ? (
            <MobileEmptyState>No employees found</MobileEmptyState>
          ) : (
            <div className="hr-m-list">
              {filtered.map(w => {
                const s = docs.forWorker(w)
                const latest = s?.latest
                const line = latest
                  ? [REASON_SHORT[latest.reason] || latest.reason, latest.status === 'draft' && 'draft', shortDate(latest.created_at)].filter(Boolean).join(' · ')
                  : s
                    ? 'No documents'
                    : [w.employeeId && `ID ${w.employeeId}`, w.hireDate && `Hired ${formatDate(w.hireDate)}`].filter(Boolean).join(' · ')
                return (
                  <button key={w.workerId} type="button" onClick={() => onSelectWorker(w)} className="hr-m-card">
                    <span className="hr-m-av">{initials(w)}</span>
                    <span className="hr-m-card__t">
                      <b>{w.displayName}{w.status === 'IN_PROGRESS' && <span className="ml-1.5 align-middle text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Onboarding</span>}</b>
                      {line && <small>{line}</small>}
                    </span>
                    {s && (
                      <span className={`hr-m-count${s.drafts > 0 ? ' hr-m-count--draft' : ''}`}>{s.count}</span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}

// --- Worker Detail: the person's file as a timeline + submit new doc ---
function WorkerDetail({ worker, user, locationSlug, onBack, onSubmitted }) {
  const [paychexDocs, setPaychexDocs] = useState([])
  const [localDocs, setLocalDocs] = useState([])
  const [uploadedFiles, setUploadedFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showSubmit, setShowSubmit] = useState(false)
  const [showComp, setShowComp] = useState(false)
  const [toast, setToast] = useState(null)
  const [expandedId, setExpandedId] = useState(null)

  const fetchDocs = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await getPaychexWorkerDocuments(worker.workerId, worker.displayName)
      setPaychexDocs(res.paychexDocuments || [])
      setLocalDocs(res.localDocuments || [])
      setUploadedFiles(res.uploadedFiles || [])
    } catch (err) {
      setError(err.message || 'Failed to load documents')
    } finally {
      setLoading(false)
    }
  }, [worker.workerId, worker.displayName])

  useEffect(() => { fetchDocs() }, [fetchDocs])

  if (showSubmit) {
    return (
      <SubmitDocumentForm
        worker={worker}
        user={user}
        locationSlug={locationSlug}
        onBack={() => setShowSubmit(false)}
        onSuccess={() => {
          setShowSubmit(false)
          setToast('Document submitted')
          fetchDocs()
          onSubmitted?.()
        }}
      />
    )
  }

  if (showComp) {
    return (
      <div className="pt-4 px-4 pb-24">
        <MobileHeader title="Compensation package" subtitle={worker.displayName} onBack={() => setShowComp(false)} />
        <div className="mt-3">
          <CompensationPackagesView
            worker={worker}
            user={user}
            locationSlug={locationSlug}
            onBack={() => setShowComp(false)}
          />
        </div>
      </div>
    )
  }

  const timeline = [...localDocs].sort(byNewest)
  const meta = [
    worker.employeeId && `ID ${worker.employeeId}`,
    worker.hireDate && `Hired ${formatDate(worker.hireDate)}`,
  ].filter(Boolean).join(' · ')

  return (
    <div className="pt-4 px-4 pb-24">
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}

      <MobileHeader title="Employee file" subtitle="HR documents" onBack={onBack} />

      {/* Worker card */}
      <div className="hr-m-who">
        <span className="hr-m-av hr-m-av--lg">{initials(worker)}</span>
        <div className="flex-1 min-w-0">
          <p className="text-base font-bold text-text-primary truncate">{worker.displayName}{worker.status === 'IN_PROGRESS' && <span className="ml-1.5 align-middle text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Onboarding</span>}</p>
          {meta && <p className="text-xs text-text-muted mt-0.5">{meta}</p>}
          {worker.email && <p className="text-xs text-text-muted truncate">{worker.email}</p>}
        </div>
      </div>

      {/* Submit new doc button */}
      <button
        onClick={() => setShowSubmit(true)}
        className="w-full py-3 rounded-xl bg-wcs-red text-white font-semibold text-sm mb-4 active:scale-[0.98] transition-transform"
      >
        + New document for {firstName(worker)}
      </button>
      <button
        onClick={() => setShowComp(true)}
        className="w-full py-3 rounded-xl border border-border bg-surface text-text-primary font-semibold text-sm mb-4 -mt-2 active:scale-[0.98] transition-transform"
      >
        Compensation package
      </button>

      {/* Documents */}
      {loading ? (
        <DocsSkeleton />
      ) : error ? (
        <div className="text-center py-8">
          <p className="text-sm text-red-600 mb-3">{error}</p>
          <button onClick={fetchDocs} className="px-4 py-2 text-xs font-semibold rounded-lg bg-wcs-red text-white">Retry</button>
        </div>
      ) : (
        <>
          <section className="hr-m-sec">
            <p className="hr-m-lab">File timeline {timeline.length > 0 && <span>{timeline.length}</span>}</p>
            {timeline.length === 0 ? (
              <p className="text-sm text-text-muted py-2">No portal documents for this employee</p>
            ) : (
              <ol className="hr-m-tl">
                {timeline.map(doc => {
                  const isExpanded = expandedId === doc.id
                  return (
                    <li key={doc.id} className={`hr-m-tl__item hr-m-tl__item--${doc.reason}`}>
                      <span className="hr-m-tl__dot" aria-hidden="true" />
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedId(isExpanded ? null : doc.id)}
                        className="w-full text-left"
                      >
                        <span className="flex items-center gap-1.5 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${REASON_COLORS[doc.reason] || ''}`}>
                            {REASON_LABELS[doc.reason] || doc.reason}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${STATUS_COLORS[doc.status] || ''}`}>
                            {STATUS_LABELS[doc.status] || doc.status}
                          </span>
                          <span className="ml-auto text-[11px] text-text-muted shrink-0">{formatDate(doc.created_at)}</span>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`w-4 h-4 text-text-muted transition-transform shrink-0 ${isExpanded ? 'rotate-180' : ''}`}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="m19 9-7 7-7-7" />
                          </svg>
                        </span>
                        {doc.short_reason && <span className="block text-[13px] text-text-primary mt-1">{doc.short_reason}</span>}
                      </button>
                      {isExpanded && (
                        <div className="mt-3 pt-3 border-t border-border space-y-3 text-sm">
                          <div>
                            <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">Description</p>
                            <p className="text-text-primary whitespace-pre-wrap">{doc.body || doc.description}</p>
                          </div>
                          {doc.action_plan && (
                            <div>
                              <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">Action Plan</p>
                              <p className="text-text-primary whitespace-pre-wrap">{doc.action_plan}</p>
                            </div>
                          )}
                          {doc.manager_signature && (
                            <div>
                              <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">Manager Signature</p>
                              {doc.manager_signature.startsWith('data:image') ? (
                                <img src={doc.manager_signature} alt="Manager signature" className="h-12 border-b border-border" />
                              ) : (
                                <p className="text-text-primary italic">{doc.manager_signature}</p>
                              )}
                            </div>
                          )}
                          {doc.employee_signature && (
                            <div>
                              <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">Employee Signature</p>
                              {doc.employee_signature.startsWith('data:image') ? (
                                <img src={doc.employee_signature} alt="Employee signature" className="h-12 border-b border-border" />
                              ) : (
                                <p className="text-text-primary italic">{doc.employee_signature}</p>
                              )}
                            </div>
                          )}
                          <div className="pt-1">
                            <DownloadPdfButton doc={doc} />
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
          </section>

          {paychexDocs.length > 0 && (
            <section className="hr-m-sec">
              <p className="hr-m-lab">Paychex documents</p>
              <ul className="hr-m-px">
                {paychexDocs.map((doc, i) => (
                  <li key={doc.docId || i}>
                    <span className="hr-m-px__ic" aria-hidden="true">PDF</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium text-text-primary truncate">{doc.name || `Document ${i + 1}`}</span>
                      {doc.effectiveDate && <span className="block text-[11px] text-text-muted">{formatDate(doc.effectiveDate)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-4">
            <CompensationPackageList worker={worker} locationSlug={locationSlug} />
          </div>

          <div className="mt-4">
            <HRUploadedFiles
              worker={worker}
              locationSlug={locationSlug}
              files={uploadedFiles}
              onUploaded={row => { setUploadedFiles(prev => [row, ...prev]); setToast('File uploaded') }}
            />
          </div>

          {paychexDocs.length === 0 && localDocs.length === 0 && uploadedFiles.length === 0 && (
            <MobileEmptyState>No documents found for this employee</MobileEmptyState>
          )}
        </>
      )}
    </div>
  )
}

// --- Main Component ---
// One list of staff: tap someone to open their file (timeline), or tap the
// red + by the search box to start a new document and then pick who it's for.
export default function MobileHR({ user }) {
  const role = user?.staff?.role || 'team_member'
  const isManager = ROLES.indexOf(role) >= ROLES.indexOf('manager')

  // Navigation: list | submit-pick | submit-form | worker-detail
  const [view, setView] = useState('list')
  const [selectedWorker, setSelectedWorker] = useState(null)
  const [toast, setToast] = useState(null)
  const [docsKey, setDocsKey] = useState(0)

  const staff = useStaff(user)
  const docs = useDocSummary(staff.locationSlug, isManager && !staff.needsLocationPick, docsKey)

  if (!isManager) {
    return (
      <div className="px-4 pt-16 text-center">
        <div className="bg-surface border border-border rounded-2xl p-8">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-12 h-12 mx-auto text-text-muted mb-3">
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
          </svg>
          <h2 className="text-lg font-bold text-text-primary mb-1">Access Restricted</h2>
          <p className="text-sm text-text-muted">HR documents are only available to managers and above.</p>
        </div>
      </div>
    )
  }

  // New document — pick who it's for
  if (view === 'submit-pick') {
    return (
      <div className="pt-4 px-4 pb-24">
        {toast && <Toast message={toast} onClose={() => setToast(null)} />}
        <MobileHeader title="New document" subtitle="Select an employee" onBack={() => setView('list')} />
        <div className="mt-3">
          <StaffList
            staff={staff}
            docs={docs}
            onSelectWorker={w => { setSelectedWorker(w); setView('submit-form') }}
          />
        </div>
      </div>
    )
  }

  // Submit form for selected worker
  if (view === 'submit-form' && selectedWorker) {
    return (
      <>
        {toast && <Toast message={toast} onClose={() => setToast(null)} />}
        <SubmitDocumentForm
          worker={selectedWorker}
          user={user}
          locationSlug={staff.locationSlug}
          onBack={() => setView('submit-pick')}
          onSuccess={() => {
            setToast('Document submitted successfully')
            setView('list')
            setSelectedWorker(null)
            setDocsKey(k => k + 1)
          }}
        />
      </>
    )
  }

  if (view === 'worker-detail' && selectedWorker) {
    return (
      <WorkerDetail
        worker={selectedWorker}
        user={user}
        locationSlug={staff.locationSlug}
        onBack={() => { setView('list'); setSelectedWorker(null) }}
        onSubmitted={() => setDocsKey(k => k + 1)}
      />
    )
  }

  // Staff list
  return (
    <div className="pt-4 px-4 pb-24">
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
      <MobileHeader title="HR documents" subtitle="Employee files" />
      <div className="mt-3">
        <StaffList
          staff={staff}
          docs={docs}
          onSelectWorker={w => { setSelectedWorker(w); setView('worker-detail') }}
          onAdd={() => setView('submit-pick')}
        />
      </div>
    </div>
  )
}
