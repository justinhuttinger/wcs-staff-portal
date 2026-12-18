import { useState, useEffect, useCallback, useRef } from 'react'
import {
  createHRDocument,
  getPaychexWorkers,
  getPaychexWorkerDocuments,
  getPaychexLocations,
  getHRDocuments,
  downloadHRDocumentPdf,
} from '../lib/api'
import SignaturePad from './SignaturePad'
import HRUploadedFiles, { HRFileUploader, HRFileList } from './HRUploadedFiles'
import ToolPage from './shell/ToolPage'
import { CompensationPackagesView, CompensationPackageList } from './CompensationPackage'
import './hr.css'

const REASONS = [
  { value: 'coaching_conversation', label: 'Coaching Conversation' },
  { value: 'verbal_warning', label: 'Verbal Warning' },
  { value: 'written_warning', label: 'Written Warning' },
  { value: 'termination', label: 'Termination' },
]

// Not a document type the server knows: picking it in the Document Type
// dropdown swaps the written form for a file upload.
const CUSTOM_UPLOAD = 'custom_upload'

const REASON_LABELS = {
  coaching_conversation: 'Coaching Conversation',
  verbal_warning: 'Verbal Warning',
  written_warning: 'Written Warning',
  termination: 'Termination',
}

const STATUS_LABELS = {
  draft: 'Draft',
  pending_signature: 'Completed',
  completed: 'Completed',
  uploaded: 'Uploaded',
}

const ROLE_LEVELS = { team_member: 0, lead: 1, manager: 2, corporate: 3, admin: 4 }

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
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
    <div className="flex items-center gap-3">
      <button
        onClick={handleDownload}
        disabled={busy}
        className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
        </svg>
        {busy ? 'Preparing PDF...' : 'Download PDF'}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  )
}

function DocumentPreview({ employeeName, reason, shortReason, description, actionPlan, managerName, managerSignature, employeeSignature, date }) {
  return (
    <div className="bg-white rounded-xl border border-border overflow-hidden shadow-sm">
      <div className="bg-[#C41E24] px-6 py-4">
        <h3 className="text-white text-lg font-bold tracking-wide">West Coast Strength</h3>
      </div>
      <div className="p-6 space-y-5">
        <h4 className="text-center text-xl font-black text-text-primary uppercase tracking-wide">
          {REASON_LABELS[reason] || 'Document'}
        </h4>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-text-muted font-medium">Date:</span>
            <span className="ml-2 text-text-primary">{date || formatDate(new Date().toISOString())}</span>
          </div>
          <div>
            <span className="text-text-muted font-medium">Manager:</span>
            <span className="ml-2 text-text-primary">{managerName || '—'}</span>
          </div>
          <div className="col-span-2">
            <span className="text-text-muted font-medium">Employee:</span>
            <span className="ml-2 text-text-primary">{employeeName || '—'}</span>
          </div>
          {shortReason && (
            <div className="col-span-2">
              <span className="text-text-muted font-medium">Reason:</span>
              <span className="ml-2 text-text-primary">{shortReason}</span>
            </div>
          )}
        </div>
        <div>
          <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-2">Description</p>
          <p className="text-sm text-text-secondary whitespace-pre-wrap leading-relaxed">
            {description || '—'}
          </p>
        </div>
        {actionPlan && (
          <div>
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-2">Action Plan / Next Steps</p>
            <p className="text-sm text-text-secondary whitespace-pre-wrap leading-relaxed">
              {actionPlan}
            </p>
          </div>
        )}
        <div className="border-t border-border pt-4 space-y-4">
          <div>
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-1">Manager Signature</p>
            {managerSignature && managerSignature.startsWith('data:image') ? (
              <img src={managerSignature} alt="Manager signature" className="h-16 border-b border-border" />
            ) : (
              <p className="text-sm italic text-text-primary border-b border-border pb-1 inline-block min-w-[200px]">
                {managerName || ''}
              </p>
            )}
          </div>
          <div>
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-1">Employee Signature</p>
            {employeeSignature && employeeSignature.startsWith('data:image') ? (
              <img src={employeeSignature} alt="Employee signature" className="h-16 border-b border-border" />
            ) : (
              <p className="text-xs text-text-muted italic">
                {employeeSignature ? employeeSignature : 'Not provided'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}


// ---------------------------------------------------------------------------
// Submit Document Form — multi-step: employee selected → form → preview → submit
// ---------------------------------------------------------------------------
// `locationSlug` is the club the worker was picked from. It has to travel with
// the document: a manager over two clubs would otherwise file every one of
// them under their primary and lose the other club's.
function SubmitDocumentForm({ worker, user, locationSlug, onBack, onSuccess }) {
  const userName = user?.staff?.display_name || user?.staff?.first_name || ''

  const [reason, setReason] = useState('coaching_conversation')
  const [shortReason, setShortReason] = useState('')
  const [description, setDescription] = useState('')
  const [actionPlan, setActionPlan] = useState('')
  const [managerSignature, setManagerSignature] = useState('')
  const [employeeSignature, setEmployeeSignature] = useState('')
  const [showPreview, setShowPreview] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitMsg, setSubmitMsg] = useState(null)
  const [uploadedNow, setUploadedNow] = useState([])
  const isUpload = reason === CUSTOM_UPLOAD

  async function handleSubmit(e) {
    if (e) e.preventDefault()
    if (isUpload || !description.trim() || !managerSignature) return
    setSubmitting(true)
    setSubmitMsg(null)
    try {
      const doc = await createHRDocument({
        employee_name: worker.displayName,
        worker_id: worker.workerId,
        reason,
        short_reason: shortReason.trim() || null,
        description: description.trim(),
        action_plan: actionPlan.trim() || null,
        manager_signature: managerSignature,
        employee_signature: employeeSignature || null,
        location_slug: locationSlug || undefined,
      })
      // The server saves the document first and reports 'uploaded' only when
      // Paychex took the PDF, so don't claim a delivery that didn't happen.
      setSubmitMsg({
        type: 'success',
        text: doc?.status === 'uploaded'
          ? 'Document submitted and sent to Paychex.'
          : 'Document saved in the portal, but it did not reach Paychex. Add it in Paychex directly.',
      })
    } catch (err) {
      setSubmitMsg({ type: 'error', text: err.message || 'Failed to submit document.' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Worker header */}
      <div className="bg-surface border border-border rounded-xl p-4 flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-wcs-red/10 flex items-center justify-center shrink-0">
          <span className="text-lg font-bold text-wcs-red">
            {(worker.givenName?.[0] || '').toUpperCase()}{(worker.familyName?.[0] || '').toUpperCase()}
          </span>
        </div>
        <div>
          <p className="text-base font-bold text-text-primary">{worker.displayName}</p>
          <div className="flex items-center gap-3 mt-0.5 text-xs text-text-muted">
            {worker.employeeId && <span>ID: {worker.employeeId}</span>}
            {worker.hireDate && <span>Hired {formatDate(worker.hireDate)}</span>}
          </div>
        </div>
      </div>

      {submitMsg && (
        <div className={`rounded-xl border px-4 py-3 text-sm font-medium ${submitMsg.type === 'success' ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
          {submitMsg.text}
          {submitMsg.type === 'success' && (
            <div className="mt-2 flex gap-3">
              <button onClick={onBack} className="text-xs underline hover:no-underline">Back to HR</button>
              {onSuccess && <button onClick={onSuccess} className="text-xs underline hover:no-underline">Submit Another</button>}
            </div>
          )}
        </div>
      )}

      {!submitMsg?.type && !showPreview && (
        <form onSubmit={handleSubmit} className="bg-surface border border-border rounded-xl p-6 space-y-5">
          <div>
            <label className="text-sm font-semibold text-text-primary mb-1 bg-bg/80 rounded-md px-2 py-0.5 inline-block">Document Type</label>
            <select
              value={reason}
              onChange={e => setReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-text-primary text-sm focus:outline-none focus:border-wcs-red"
            >
              {REASONS.map(r => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
              <option value={CUSTOM_UPLOAD}>Upload Custom Documents</option>
            </select>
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
                <div className="flex gap-3 text-xs text-text-primary">
                  <button type="button" onClick={onBack} className="underline hover:no-underline">Back to HR</button>
                  {onSuccess && <button type="button" onClick={onSuccess} className="underline hover:no-underline">Upload for Another Employee</button>}
                </div>
              )}
            </div>
          ) : (
          <>

          <div>
            <label className="text-sm font-semibold text-text-primary mb-1 bg-bg/80 rounded-md px-2 py-0.5 inline-block">Reason</label>
            <input
              type="text"
              value={shortReason}
              onChange={e => setShortReason(e.target.value)}
              placeholder="e.g. Late to shift, No call no show..."
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-text-primary text-sm focus:outline-none focus:border-wcs-red"
            />
          </div>

          <div>
            <label className="text-sm font-semibold text-text-primary mb-1 bg-bg/80 rounded-md px-2 py-0.5 inline-block">Description</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Describe the incident in detail..."
              rows={6}
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-text-primary text-sm focus:outline-none focus:border-wcs-red resize-y"
              required
            />
          </div>

          <div>
            <label className="text-sm font-semibold text-text-primary mb-1 bg-bg/80 rounded-md px-2 py-0.5 inline-block">Action Plan / Next Steps</label>
            <textarea
              value={actionPlan}
              onChange={e => setActionPlan(e.target.value)}
              placeholder="Outline the expected improvements, follow-up actions, or next steps..."
              rows={4}
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-text-primary text-sm focus:outline-none focus:border-wcs-red resize-y"
            />
          </div>

          <SignaturePad
            label="Manager Signature (required)"
            value={managerSignature}
            onChange={setManagerSignature}
          />

          <SignaturePad
            label="Employee Signature (optional)"
            value={employeeSignature}
            onChange={setEmployeeSignature}
          />

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => { if (description.trim() && managerSignature) setShowPreview(true) }}
              disabled={!description.trim() || !managerSignature}
              className="px-5 py-2 text-sm font-semibold rounded-lg border border-border bg-surface text-text-primary hover:bg-bg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Preview
            </button>
            <button
              type="submit"
              disabled={submitting || !description.trim() || !managerSignature}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {submitting ? 'Submitting...' : 'Submit & Send to Paychex'}
            </button>
          </div>
          </>
          )}
        </form>
      )}

      {!submitMsg?.type && showPreview && (
        <div className="space-y-4">
          <DocumentPreview
            employeeName={worker.displayName}
            reason={reason}
            shortReason={shortReason}
            description={description}
            actionPlan={actionPlan}
            managerName={userName}
            managerSignature={managerSignature}
            employeeSignature={employeeSignature}
            date={formatDate(new Date().toISOString())}
          />
          <div className="flex gap-3">
            <button
              onClick={() => setShowPreview(false)}
              className="px-5 py-2 text-sm font-semibold rounded-lg border border-border bg-surface text-text-primary hover:bg-bg transition-colors"
            >
              Edit
            </button>
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {submitting ? 'Submitting...' : 'Submit & Send to Paychex'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}


// ---------------------------------------------------------------------------
// Small helpers for the one-screen layout
// ---------------------------------------------------------------------------
const REASON_CHIP = {
  coaching_conversation: 'tp-chip--blue',
  verbal_warning: 'tp-chip--amber',
  written_warning: 'tp-chip--orange',
  termination: 'tp-chip--red',
}

const STATUS_CHIP = {
  draft: 'tp-chip--grey',
  pending_signature: 'tp-chip--green',
  completed: 'tp-chip--green',
  uploaded: 'tp-chip--blue',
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

// Portal documents for the club, folded per person, so the staff list can show
// a count and a "Drafts" filter. Best effort: if it fails the list simply goes
// without counts. Keyed by Paychex worker id, with the employee name as a
// fallback for older documents filed before worker ids were stored.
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

// ---------------------------------------------------------------------------
// Staff list (left column)
// ---------------------------------------------------------------------------
function StaffList({
  workers, loading, error, needsLocationPick, onRetry, onRefresh,
  statusFilter, onStatusFilter, selectedId, onSelect, docs,
}) {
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
    <div className="tp-card hr-staff">
      <div className="hr-staff__top">
        <div className="hr-search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
          </svg>
          <input
            type="text"
            className="tp-input"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search staff"
            aria-label="Search staff"
            disabled={needsLocationPick}
          />
        </div>
        {!needsLocationPick && (
          <div className="hr-filters">
            <div className="tp-seg" role="group" aria-label="Employment status">
              {[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }].map(opt => (
                <button key={opt.value} type="button" className={statusFilter === opt.value ? 'is-on' : ''}
                  aria-pressed={statusFilter === opt.value} onClick={() => onStatusFilter(opt.value)}>
                  {opt.label}
                </button>
              ))}
            </div>
            {docs.known && draftCount > 0 && (
              <button type="button" aria-pressed={draftsOnly}
                className={`hr-qchip${draftsOnly ? ' is-on' : ''}`} onClick={() => setDraftsOnly(v => !v)}>
                Drafts <span>{draftCount}</span>
              </button>
            )}
          </div>
        )}
        {!needsLocationPick && !loading && !error && (
          <div className="hr-staff__meta">
            <span>{filtered.length} employee{filtered.length !== 1 ? 's' : ''}</span>
            <button type="button" onClick={onRefresh} title="Bypass cache and refetch from Paychex">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
              </svg>
              Refresh
            </button>
          </div>
        )}
      </div>

      <div className="hr-staff__list">
        {needsLocationPick ? (
          <div className="tp-empty">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="hr-empty__icon" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
            </svg>
            <p className="hr-empty__t">Select a location to begin</p>
            <p>Choose a club at the top right to see its staff</p>
          </div>
        ) : loading ? (
          <p className="loading-card mx-auto block my-6">Loading employees from Paychex...</p>
        ) : error ? (
          <div className="tp-empty">
            <p className="hr-error">{error}</p>
            <button type="button" onClick={onRetry} className="tp-btn tp-btn--red">Retry</button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="tp-empty">No employees found</p>
        ) : (
          filtered.map(w => {
            const s = docs.forWorker(w)
            const sel = selectedId === w.workerId
            return (
              <button
                key={w.workerId}
                type="button"
                onClick={() => onSelect(w)}
                className={`hr-row${sel ? ' is-sel' : ''}`}
                aria-current={sel ? 'true' : undefined}
              >
                <span className="tp-av">{initials(w)}</span>
                <span className="hr-row__t">
                  <b>{w.displayName}{w.status === 'IN_PROGRESS' && <OnboardingChip />}</b>
                  <small>
                    {[w.employeeId && `ID ${w.employeeId}`, w.hireDate && `Hired ${formatDate(w.hireDate)}`].filter(Boolean).join(' · ') || w.email || '\u00a0'}
                  </small>
                </span>
                {s && (
                  <span className={`tp-chip ${s.drafts > 0 ? 'tp-chip--amber' : 'tp-chip--grey'}`}
                    title={`${s.count} portal document${s.count !== 1 ? 's' : ''}${s.drafts ? `, ${s.drafts} draft${s.drafts !== 1 ? 's' : ''}` : ''}`}>
                    {s.count}
                  </span>
                )}
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Employee header (right column)
// ---------------------------------------------------------------------------
function WorkerHeader({ worker, action }) {
  const meta = [
    worker.employeeId && `ID ${worker.employeeId}`,
    worker.hireDate && `Hired ${formatDate(worker.hireDate)}`,
    worker.email,
  ].filter(Boolean)
  return (
    <div className="tp-card hr-who">
      <span className="tp-av hr-who__av">{initials(worker)}</span>
      <div className="hr-who__t">
        <b>{worker.displayName}{worker.status === 'IN_PROGRESS' && <OnboardingChip />}</b>
        {meta.length > 0 && <div>{meta.join(' · ')}</div>}
      </div>
      {action}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Worker file — timeline of portal docs, Paychex docs, uploaded files.
// Documents are view only; files can be uploaded.
// ---------------------------------------------------------------------------
function WorkerFile({ worker, locationSlug, onNew, onComp }) {
  const [paychexDocs, setPaychexDocs] = useState([])
  const [localDocs, setLocalDocs] = useState([])
  const [uploadedFiles, setUploadedFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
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

  const timeline = [...localDocs].sort(byNewest)

  return (
    <div className="hr-file">
      <WorkerHeader
        worker={worker}
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" className="tp-btn" onClick={onComp}>
              Compensation package
            </button>
            <button type="button" className="tp-btn tp-btn--red" onClick={onNew}>
              + New document
            </button>
          </div>
        }
      />

      {loading ? (
        <p className="loading-card mx-auto block my-6">Loading documents...</p>
      ) : error ? (
        <div className="tp-card tp-empty">
          <p className="hr-error">{error}</p>
          <button type="button" onClick={fetchDocs} className="tp-btn tp-btn--red">Retry</button>
        </div>
      ) : (
        <div className="hr-file__grid">
          <div className="hr-file__main">
            <section className="tp-card hr-sec">
              <div className="hr-sec__h">
                <span className="tp-lab">File timeline</span>
                {timeline.length > 0 && <span className="tp-chip tp-chip--grey">{timeline.length}</span>}
              </div>
              {timeline.length === 0 ? (
                <p className="hr-none">No portal documents for this employee</p>
              ) : (
                <ol className="hr-tl">
                  {timeline.map(doc => {
                    const isExpanded = expandedId === doc.id
                    return (
                      <li key={doc.id} className={`hr-tl__item hr-tl__item--${doc.reason}`}>
                        <span className="hr-tl__dot" aria-hidden="true" />
                        <button
                          type="button"
                          className="hr-tl__head"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedId(isExpanded ? null : doc.id)}
                        >
                          <span className="hr-tl__chips">
                            <span className={`tp-chip ${REASON_CHIP[doc.reason] || 'tp-chip--amber'}`}>
                              {REASON_LABELS[doc.reason] || doc.reason}
                            </span>
                            <span className={`tp-chip ${STATUS_CHIP[doc.status] || 'tp-chip--grey'}`}>
                              {STATUS_LABELS[doc.status] || doc.status}
                            </span>
                            <span className="hr-tl__date">{formatDate(doc.created_at)}</span>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                              className={`hr-tl__chev${isExpanded ? ' is-open' : ''}`} aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" d="m19 9-7 7-7-7" />
                            </svg>
                          </span>
                          {(doc.short_reason || doc.manager_name) && (
                            <span className="hr-tl__sub">
                              {doc.short_reason}
                              {doc.short_reason && doc.manager_name && ' · '}
                              {doc.manager_name && <em>by {doc.manager_name}</em>}
                            </span>
                          )}
                        </button>

                        {isExpanded && (
                          <div className="hr-tl__body">
                            <DocumentPreview
                              employeeName={doc.employee_name}
                              reason={doc.reason}
                              shortReason={doc.short_reason}
                              description={doc.body || doc.description}
                              actionPlan={doc.action_plan}
                              managerName={doc.manager_name}
                              managerSignature={doc.manager_signature}
                              employeeSignature={doc.employee_signature}
                              date={formatDate(doc.created_at)}
                            />
                            <div className="mt-4">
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

            <CompensationPackageList worker={worker} locationSlug={locationSlug} />

            <HRUploadedFiles
              worker={worker}
              locationSlug={locationSlug}
              files={uploadedFiles}
              onUploaded={row => setUploadedFiles(prev => [row, ...prev])}
            />
          </div>

          <section className="tp-card hr-sec hr-file__side">
            <div className="hr-sec__h"><span className="tp-lab">Paychex documents</span></div>
            {paychexDocs.length === 0 ? (
              <p className="hr-none">Nothing on file in Paychex</p>
            ) : (
              <ul className="hr-px">
                {paychexDocs.map((doc, i) => (
                  <li key={doc.docId || i}>
                    <span className="hr-px__ic" aria-hidden="true">PDF</span>
                    <span className="hr-px__t">
                      <b>{doc.name || `Document ${i + 1}`}</b>
                      {doc.effectiveDate && <small>{formatDate(doc.effectiveDate)}</small>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {!loading && !error && paychexDocs.length === 0 && localDocs.length === 0 && uploadedFiles.length === 0 && (
        <p className="empty-card mx-auto block my-6">No documents found for this employee</p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main HR View — one screen: staff on the left, the chosen person's file on
// the right. A new document is always started from that person's file.
// ---------------------------------------------------------------------------
// The shell's own crumb/close leaves the tool, as with the other tool pages,
// so the caller's onBack isn't drawn here.
// A new hire sent to Paychex who hasn't finished Paychex onboarding yet.
function OnboardingChip() {
  return (
    <span className="tp-chip tp-chip--amber ml-1.5 align-middle"
      title="New hire still finishing Paychex onboarding. Documents save to their Paychex file once they finish.">
      Onboarding
    </span>
  )
}

export default function HRView({ user }) {
  const [workers, setWorkers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [locationSlug, setLocationSlug] = useState('')
  const [locations, setLocations] = useState([])
  const [statusFilter, setStatusFilter] = useState('ACTIVE')
  const [selectedWorker, setSelectedWorker] = useState(null)
  // 'file' shows the person's documents, 'new' the submit form for them,
  // 'comp' the compensation package builder.
  const [mode, setMode] = useState('file')
  const [fileKey, setFileKey] = useState(0)
  const rightRef = useRef(null)

  const canSeeAll = ROLE_LEVELS[user?.staff?.role] >= ROLE_LEVELS.corporate

  // Everyone asks: the route now answers with the clubs the caller may
  // actually choose between — every club for corporate+, their own
  // assignments below that. A manager over one club gets one back and never
  // sees a picker; a manager over two finally gets to switch.
  useEffect(() => {
    getPaychexLocations()
      .then(res => setLocations(res.locations || []))
      .catch(() => {})
  }, [])

  const needsLocationPick = canSeeAll && !locationSlug

  const fetchWorkers = useCallback(async ({ refresh = false } = {}) => {
    if (needsLocationPick) {
      setLoading(false)
      return
    }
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

  const docs = useDocSummary(locationSlug, !needsLocationPick, fileKey)

  function pickLocation(slug) {
    if (slug === locationSlug) return
    setLocationSlug(slug)
    setSelectedWorker(null)
    setMode('file')
  }

  function selectWorker(w) {
    setSelectedWorker(w)
    setMode('file')
    // Stacked layout: bring the file into view under the list.
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      requestAnimationFrame(() => rightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  // Leaving the form goes back to the file, freshly loaded.
  function backToFile() {
    setMode('file')
    setFileKey(k => k + 1)
  }

  const clubPicker = locations.length > 1 ? (
    <label className="hr-club">
      <span className="sr-only">Club</span>
      <select
        className="tp-input"
        value={locationSlug}
        onChange={e => pickLocation(e.target.value)}
      >
        {!locationSlug && <option value="" disabled>Choose a club</option>}
        {locations.map(loc => (
          <option key={loc.slug} value={loc.slug}>{loc.name}</option>
        ))}
      </select>
    </label>
  ) : null

  return (
    <ToolPage
      className="hr"
      eyebrow="Employee files"
      title="HR documents"
      actions={clubPicker}
    >
      <div className="hr-grid">
        <StaffList
          workers={workers}
          loading={loading}
          error={error}
          needsLocationPick={needsLocationPick}
          onRetry={() => fetchWorkers()}
          onRefresh={() => fetchWorkers({ refresh: true })}
          statusFilter={statusFilter}
          onStatusFilter={setStatusFilter}
          selectedId={selectedWorker?.workerId}
          onSelect={selectWorker}
          docs={docs}
        />

        <div className="hr-right" ref={rightRef}>
          {!selectedWorker ? (
            <div className="tp-card hr-pick">
              <span className="hr-pick__ic" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
                </svg>
              </span>
              <b>Pick someone to see their file</b>
              <p>Choose a team member on the left to see their file, write a new document, or build a compensation package.</p>
            </div>
          ) : mode === 'new' ? (
            <div className="hr-new">
              <button type="button" className="tp-back" onClick={backToFile}>
                &larr; Back to {firstName(selectedWorker)}&rsquo;s file
              </button>
              <SubmitDocumentForm
                key={selectedWorker.workerId}
                worker={selectedWorker}
                user={user}
                locationSlug={locationSlug}
                onBack={backToFile}
                onSuccess={() => { setSelectedWorker(null); setMode('file'); setFileKey(k => k + 1) }}
              />
            </div>
          ) : mode === 'comp' ? (
            <div className="hr-new">
              <button type="button" className="tp-back" onClick={backToFile}>
                &larr; Back to {firstName(selectedWorker)}&rsquo;s file
              </button>
              <CompensationPackagesView
                key={selectedWorker.workerId}
                worker={selectedWorker}
                user={user}
                locationSlug={locationSlug}
                onBack={backToFile}
              />
            </div>
          ) : (
            <WorkerFile
              key={`${selectedWorker.workerId}-${fileKey}`}
              worker={selectedWorker}
              locationSlug={locationSlug}
              onNew={() => setMode('new')}
              onComp={() => setMode('comp')}
            />
          )}
        </div>
      </div>
    </ToolPage>
  )
}
