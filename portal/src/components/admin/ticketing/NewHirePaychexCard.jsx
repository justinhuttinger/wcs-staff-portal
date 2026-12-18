import { useState } from 'react'
import { ticketing } from '../../../lib/api'
import { packetFieldsFromTicket, CLUB_INFO } from '../../../lib/newHirePacket'

// Shown to handlers on a New Hire Form ticket: creates the hire in their
// club's Paychex company with just enough to open the account (name, email,
// club, optional hire date). Fields start from the ticket's answers and can be
// corrected before sending. Once sent, the card shows that it's done.
export default function NewHirePaychexCard({ ticket, type, onSent }) {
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

  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setMatches(null) }

  async function send(force = false) {
    setBusy(true); setError('')
    try {
      const r = await ticketing.sendToPaychex(ticket.id, { ...form, force })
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
          They finish the rest (address, tax, direct deposit) in Paychex onboarding.
        </p>
        {done.email_error && <p className="text-xs text-amber-700 mt-1">{done.email_error}</p>}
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
        Creates their Paychex account at the club below. Paychex then has them finish onboarding themselves.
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
