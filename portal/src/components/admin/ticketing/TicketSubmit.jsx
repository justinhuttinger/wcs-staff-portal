import { useState, useEffect, useRef } from 'react'
import { ticketing } from '../../../lib/api'
import DynamicFields from './DynamicFields'
import { buildSubmission, summarizeErrors, findMissingRequired } from './shared'

// Submit a new ticket: pick an active type, fill its fields (file-upload fields
// are part of the type's schema — added by an admin in the builder).
export default function TicketSubmit({ onDone, onCancel, initialTypeId = null }) {
  const [types, setTypes] = useState([])
  const [loading, setLoading] = useState(true)
  const [type, setType] = useState(null)
  const [values, setValues] = useState({})
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  // Set once the ticket row exists but its attachments didn't all land. A retry
  // reuses this id rather than creating a second ticket.
  const pendingId = useRef(null)
  // Files already stored, held by object identity: swap a file in the picker
  // and it's a new File, so it uploads; keep it and the retry skips it.
  const stored = useRef(new Set())

  useEffect(() => {
    ticketing.listTypes(true)
      .then(res => {
        const list = res.types || []
        setTypes(list)
        // Opened from search for one type: go straight to its form.
        const start = initialTypeId && list.find(t => String(t.id) === String(initialTypeId))
        if (start) setType(start)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  function pick(t) {
    setType(t); setValues({}); setErrors({}); setError('')
    // A different type can't reuse the half-finished ticket from the last one.
    pendingId.current = null; stored.current = new Set()
  }

  async function submit() {
    // Catch blank required fields here so the message names them right away.
    const missing = findMissingRequired(type.schema || [], values)
    if (Object.keys(missing).length > 0) {
      setErrors(missing)
      setError(summarizeErrors(type.schema || [], missing))
      return
    }
    setSubmitting(true); setError(''); setErrors({})
    try {
      const { data, files } = buildSubmission(type.schema || [], values)
      const res = await ticketing.create({
        type_id: type.id,
        data,
        // Present only when an earlier attempt already wrote the row.
        reuse_ticket_id: pendingId.current || undefined,
      })
      const ticketId = res.ticket.id
      pendingId.current = ticketId
      // Upload file-field attachments sequentially so a failure is easy to attribute.
      for (const f of files) {
        if (stored.current.has(f)) continue
        await ticketing.uploadAttachment(ticketId, f)
        stored.current.add(f)
      }
      pendingId.current = null; stored.current = new Set()
      onDone(ticketId)
    } catch (err) {
      if (err.errors) {
        setErrors(err.errors)
        setError(summarizeErrors(type.schema || [], err.errors) || err.message)
      } else if (pendingId.current) {
        // The ticket itself saved; only an attachment failed. Say so, so the
        // fix is "retry the file", not "fill the form in again".
        setError(`${err.message || 'The file could not be attached'}. Your ticket is saved — fix the file and submit again; this won't create a duplicate.`)
      } else {
        setError(err.message || 'Could not submit ticket')
      }
    } finally { setSubmitting(false) }
  }

  if (loading) return <p className="loading-card mx-auto block my-6">Loading…</p>

  // Step 1 — choose a type
  if (!type) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 bg-surface border border-border rounded-xl px-4 py-3">
          <button onClick={onCancel} className="text-sm text-text-muted hover:text-text-primary">← Back</button>
          <h3 className="text-sm font-bold text-text-primary">Choose a ticket type</h3>
        </div>
        {types.length === 0 ? (
          <p className="text-sm text-text-muted text-center py-10 bg-surface border border-border rounded-xl">
            No active ticket types. Create one in the “Ticket Types” tab first.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {types.map(t => (
              <button key={t.id} onClick={() => pick(t)}
                className="flex flex-col justify-center text-left rounded-xl border border-border bg-surface p-6 min-h-[120px] hover:-translate-y-px hover:shadow-md transition-all">
                <p className="text-lg font-bold text-text-primary">{t.name}</p>
                {t.description && <p className="text-sm text-text-muted mt-1.5">{t.description}</p>}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  // Step 2 — fill the form
  return (
    <div className="max-w-xl space-y-4">
      <div className="flex items-center gap-3 bg-surface border border-border rounded-xl px-4 py-3">
        <button onClick={() => setType(null)} className="text-sm text-text-muted hover:text-text-primary">← Change type</button>
        <h3 className="text-sm font-bold text-text-primary">{type.name}</h3>
      </div>

      <div className="bg-surface border border-border rounded-xl p-5 space-y-4">
        <DynamicFields schema={type.schema || []} values={values} errors={errors}
          onChange={(id, v) => setValues(prev => ({ ...prev, [id]: v }))} />

        {error && <p className="text-sm text-wcs-red">{error}</p>}

        <div className="flex gap-3 justify-end pt-1">
          <button onClick={onCancel} className="px-4 py-2 text-sm font-semibold rounded-lg border border-border bg-surface text-text-primary hover:bg-bg">Cancel</button>
          <button onClick={submit} disabled={submitting} className="px-4 py-2 text-sm font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 disabled:opacity-40">
            {submitting ? 'Submitting…' : 'Submit Ticket'}
          </button>
        </div>
      </div>
    </div>
  )
}
