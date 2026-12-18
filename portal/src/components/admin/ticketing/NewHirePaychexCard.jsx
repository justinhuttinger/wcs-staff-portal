import { useState } from 'react'
import { ticketing } from '../../../lib/api'
import { packetFieldsFromTicket, CLUB_INFO } from '../../../lib/newHirePacket'

// Files Paychex takes (the same list HR uploads allow). A zip is unpacked on
// the server and each document inside is sent on its own.
const PAYCHEX_FILE_RE = /\.(pdf|jpe?g|png|webp|heic|heif|docx?|xlsx?|txt|zip)$/i
function paychexCanTake(a) {
  return PAYCHEX_FILE_RE.test(a.file_name || '')
}

// Tick-list of the ticket's files to save to the hire's Paychex file.
function FilePicker({ files, picked, onToggle, results }) {
  if (!files.length) return null
  return (
    <ul className="mt-1 space-y-1">
      {files.map(a => {
        const r = results[a.id]
        const sent = a.paychex_document_id || r?.ok
        const waiting = !sent && (r?.queued || (!r && a.paychex_queued_at))
        const ok = paychexCanTake(a)
        return (
          <li key={a.id} className="flex items-start gap-2 text-xs">
            {sent ? (
              <span className="mt-0.5 w-4 text-green-700" aria-hidden="true">✓</span>
            ) : waiting ? (
              <span className="mt-0.5 w-4 text-amber-600" aria-hidden="true">⏳</span>
            ) : (
              <input type="checkbox" className="mt-0.5 accent-wcs-red" checked={!!picked[a.id]} disabled={!ok}
                onChange={() => onToggle(a.id)} aria-label={`Save ${a.file_name} to Paychex`} />
            )}
            <span className="min-w-0">
              <span className={`break-all ${ok || sent ? 'text-text-primary' : 'text-text-muted'}`}>{a.file_name}</span>
              {sent && <span className="text-green-700"> · in Paychex{r?.count > 1 ? ` (${r.count} files from the zip)` : ''}</span>}
              {r?.ok && r.skipped?.length > 0 && <span className="block text-text-muted">Left out of the zip: {r.skipped.join(', ')}</span>}
              {!sent && !ok && <span className="text-text-muted"> · Paychex can't take this file type</span>}
              {waiting && <span className="block text-amber-700">Waiting: Paychex only takes files once they finish onboarding. It saves on its own after that.</span>}
              {r && !r.ok && !r.queued && <span className="block text-wcs-red">Not saved: {r.error}</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// Shown to handlers on a New Hire Form ticket: creates the hire in their
// club's Paychex company with just enough to open the account (name, email,
// club, optional hire date), and saves the paperwork attached to the ticket
// to their new Paychex file. Fields start from the ticket's answers and can be
// corrected before sending. Once sent, the card shows that it's done, and any
// file not yet in Paychex can still be sent.
export default function NewHirePaychexCard({ ticket, type, attachments = [], onSent }) {
  const fromTicket = packetFieldsFromTicket(type?.schema || [], ticket?.data || {})
  const clubKey = String(fromTicket.club || '').trim().toLowerCase()
  const [form, setForm] = useState({
    firstName: fromTicket.firstName,
    lastName: fromTicket.lastName,
    email: fromTicket.email,
    club: CLUB_INFO[clubKey] ? clubKey : '',
    hireDate: /^\d{4}-\d{2}-\d{2}$/.test(fromTicket.startDate) ? fromTicket.startDate : '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [matches, setMatches] = useState(null)
  const [done, setDone] = useState(ticket?.paychex_worker_id
    ? { paychex_worker_id: ticket.paychex_worker_id, paychex_pushed_at: ticket.paychex_pushed_at }
    : null)

  // Every file on the ticket Paychex can take starts ticked, except a zip
  // that already has its combined PDF: the one PDF goes instead.
  const combinedZips = new Set(attachments.map(a => a.source_attachment_id).filter(Boolean))
  const [picked, setPicked] = useState(() => Object.fromEntries(
    attachments.filter(a => !a.paychex_document_id && paychexCanTake(a) && !combinedZips.has(a.id)).map(a => [a.id, true])))
  const [results, setResults] = useState({})
  const toggle = id => setPicked(p => ({ ...p, [id]: !p[id] }))
  const pickedIds = attachments
    .filter(a => picked[a.id] && !a.paychex_document_id && !a.paychex_queued_at && !results[a.id]?.ok && !results[a.id]?.queued && paychexCanTake(a))
    .map(a => a.id)
  const recordResults = files => setResults(r => ({ ...r, ...Object.fromEntries((files || []).filter(f => f.id).map(f => [f.id, f])) }))

  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setMatches(null) }

  const [check, setCheck] = useState(null)
  async function removeFromPaychex() {
    if (!window.confirm('Remove this person from Paychex? Only works while they are still in progress. You can send them again after.')) return
    setBusy(true); setError('')
    try {
      await ticketing.removeFromPaychex(ticket.id)
      setDone(null); setCheck(null); setResults({})
      onSent?.()
    } catch (err) {
      setError(err.message || 'Could not remove them from Paychex')
    } finally {
      setBusy(false)
    }
  }
  async function checkPaychex() {
    setBusy(true); setError('')
    try { setCheck(await ticketing.paychexWorker(ticket.id)) }
    catch (err) { setError(err.message || 'Could not read the worker from Paychex') }
    finally { setBusy(false) }
  }

  async function sendFiles() {
    setBusy(true); setError('')
    try {
      const r = await ticketing.sendFilesToPaychex(ticket.id, pickedIds)
      recordResults(r.files)
      onSent?.(r)
    } catch (err) {
      setError(err.message || 'Could not save the files to Paychex')
    } finally {
      setBusy(false)
    }
  }

  async function send(force = false) {
    setBusy(true); setError('')
    try {
      const r = await ticketing.sendToPaychex(ticket.id, { ...form, force, attachment_ids: pickedIds })
      recordResults(r.files)
      setDone(r)
      setMatches(null)
      onSent?.(r)
    } catch (err) {
      if (err.matches) setMatches(err.matches)
      setError(err.message || 'Could not send to Paychex')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="bg-surface border border-border rounded-xl p-5">
        <h3 className="text-sm font-bold text-text-primary">Paychex</h3>
        <p className="text-xs text-green-700 mt-1">
          Added to Paychex{done.club ? ` at ${done.club}` : ''}
          {done.paychex_pushed_at ? ` on ${new Date(done.paychex_pushed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}.
          Paychex emails them an invite to finish the rest (address, tax, direct deposit) in Flex. Until then they show under People in Flex as in progress.
        </p>
        {done.email_error && <p className="text-xs text-amber-700 mt-1">{done.email_error}</p>}
        {done.files?.some(f => !f.id && !f.ok) && (
          <p className="text-xs text-amber-700 mt-1">The files were not saved to Paychex: {done.files.find(f => !f.id).error}. Try again below.</p>
        )}
        <div className="mt-2">
          <button onClick={checkPaychex} disabled={busy}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-bg disabled:opacity-40">
            {busy && !check ? 'Checking…' : 'Check in Paychex'}
          </button>
          {(!check || check.status === 'IN_PROGRESS') && (
            <button onClick={removeFromPaychex} disabled={busy}
              title="Delete this in-progress worker from Paychex, e.g. to fix a typo, then send again"
              className="ml-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border text-text-muted hover:border-wcs-red hover:text-wcs-red disabled:opacity-40">
              Remove from Paychex
            </button>
          )}
          {check && (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
              <dt className="text-text-muted">Name</dt><dd className="text-text-primary">{check.name || '—'}</dd>
              <dt className="text-text-muted">Status</dt><dd className="text-text-primary">{check.status || '—'}{check.status_reason ? ` (${check.status_reason})` : ''}</dd>
              <dt className="text-text-muted">Hire date</dt><dd className="text-text-primary">{check.hire_date ? String(check.hire_date).slice(0, 10) : '—'}</dd>
              <dt className="text-text-muted">Contact</dt>
              <dd className="text-text-primary">
                {check.communications.length
                  ? check.communications.map((c, i) => <span key={i} className="block">{c.value} · {String(c.usage || '').toLowerCase()} {String(c.type || '').toLowerCase()}</span>)
                  : (check.communications_error ? `Could not read: ${check.communications_error}` : 'None on file')}
              </dd>
              <dt className="text-text-muted">Paychex ID</dt><dd className="text-text-primary break-all">{check.worker_id}</dd>
            </dl>
          )}
        </div>
        {attachments.length > 0 && (
          <div className="mt-3">
            <p className="text-[11px] font-semibold text-text-muted">Files on their Paychex file</p>
            <FilePicker files={attachments} picked={picked} onToggle={toggle} results={results} />
            {pickedIds.length > 0 && (
              <button onClick={sendFiles} disabled={busy}
                className="mt-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-bg disabled:opacity-40">
                {busy ? 'Saving…' : `Save ${pickedIds.length === 1 ? 'file' : `${pickedIds.length} files`} to Paychex`}
              </button>
            )}
          </div>
        )}
        {error && <p className="mt-2 text-xs text-wcs-red">{error}</p>}
      </div>
    )
  }

  const input = 'w-full px-3 py-1.5 text-sm bg-bg border border-border rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-wcs-red'
  const label = 'text-[11px] font-semibold text-text-muted'
  const ready = form.firstName.trim() && form.lastName.trim() && form.email.trim() && form.club

  return (
    <div className="bg-surface border border-border rounded-xl p-5">
      <h3 className="text-sm font-bold text-text-primary">Send to Paychex</h3>
      <p className="text-xs text-text-muted mt-0.5">
        Creates them in Paychex at the club below and Paychex emails them an invite to finish onboarding in Flex. The ticked files save to their Paychex file once they finish.
      </p>
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1"><span className={label}>First name</span>
          <input className={input} value={form.firstName} onChange={e => set('firstName', e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className={label}>Last name</span>
          <input className={input} value={form.lastName} onChange={e => set('lastName', e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className={label}>Email</span>
          <input type="email" className={input} value={form.email} onChange={e => set('email', e.target.value)} placeholder="Their personal email" /></label>
        <label className="flex flex-col gap-1"><span className={label}>Club</span>
          <select className={input} value={form.club} onChange={e => set('club', e.target.value)}>
            <option value="" disabled>Choose a club</option>
            {Object.entries(CLUB_INFO).map(([slug, c]) => <option key={slug} value={slug}>{c.name}</option>)}
          </select></label>
        <label className="flex flex-col gap-1"><span className={label}>Hire date (optional)</span>
          <input type="date" className={input} value={form.hireDate} onChange={e => set('hireDate', e.target.value)} /></label>
      </div>

      {attachments.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-semibold text-text-muted">Also save to their Paychex file (they'll see these in Paychex; zips are unpacked)</p>
          <FilePicker files={attachments} picked={picked} onToggle={toggle} results={results} />
        </div>
      )}

      {matches?.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <p className="font-semibold">Already in Paychex with this name:</p>
          <ul className="mt-1 list-disc pl-4">
            {matches.map(m => (
              <li key={m.workerId}>{m.name}{m.employeeId ? ` (ID ${m.employeeId})` : ''}{m.status ? ` · ${m.status.toLowerCase()}` : ''}</li>
            ))}
          </ul>
          <p className="mt-1">If this is a different person (or a rehire you want as a new record), create them anyway.</p>
        </div>
      )}
      {error && !matches?.length && <p className="mt-2 text-xs text-wcs-red">{error}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {matches?.length > 0 ? (
          <>
            <button onClick={() => send(true)} disabled={busy}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 disabled:opacity-40">
              {busy ? 'Sending…' : 'Create anyway'}
            </button>
            <button onClick={() => setMatches(null)} className="px-4 py-2 text-sm font-semibold rounded-lg border border-border">Cancel</button>
          </>
        ) : (
          <button onClick={() => send(false)} disabled={busy || !ready}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 disabled:opacity-40">
            {busy ? 'Sending…' : 'Send to Paychex'}
          </button>
        )}
      </div>
    </div>
  )
}
