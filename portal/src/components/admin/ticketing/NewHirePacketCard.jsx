import { useState } from 'react'
import { packetFieldsFromTicket, printNewHirePacket } from '../../../lib/newHirePacket'

// Shown on a New Hire Form ticket: fills the training packet from the
// ticket's answers and opens the print dialog to save it as a PDF. Start date
// and manager aren't on the form, so they're asked for here.
export default function NewHirePacketCard({ ticket, type }) {
  const fromTicket = packetFieldsFromTicket(type?.schema || [], ticket?.data || {})
  const [startDate, setStartDate] = useState(/^\d{4}-\d{2}-\d{2}$/.test(fromTicket.startDate) ? fromTicket.startDate : '')
  const [manager, setManager] = useState(ticket?.submitter_name && ticket.submitter_name !== 'Unknown' ? ticket.submitter_name : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function generate() {
    setBusy(true); setError('')
    try {
      await printNewHirePacket({ ...fromTicket, startDate, manager })
    } catch (err) {
      setError(err?.message || 'Could not build the packet')
    } finally {
      setBusy(false)
    }
  }

  const name = [fromTicket.firstName, fromTicket.lastName].filter(Boolean).join(' ')
  const input = 'px-3 py-1.5 text-sm bg-bg border border-border rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-wcs-red'

  return (
    <div className="bg-surface border border-border rounded-xl p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-text-primary">New hire training packet</h3>
          <p className="text-xs text-text-muted mt-0.5">
            The printable front desk packet, filled in for {name || 'this new hire'}
            {fromTicket.club ? ` at ${fromTicket.club}` : ''}. Choose “Save as PDF” in the print window.
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-text-muted">Start date</span>
          <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 min-w-[12rem] flex-1">
          <span className="text-[11px] font-semibold text-text-muted">Manager</span>
          <input type="text" value={manager} onChange={e => setManager(e.target.value)} placeholder="Who's training them" className={input} />
        </label>
        <button onClick={generate} disabled={busy}
          className="px-4 py-2 text-sm font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 disabled:opacity-40">
          {busy ? 'Preparing…' : 'Generate PDF'}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-wcs-red">{error}</p>}
    </div>
  )
}
