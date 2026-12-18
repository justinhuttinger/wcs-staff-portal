import { useState } from 'react'
import { ticketing } from '../../../lib/api'

export const isZipName = name => /\.zip$/i.test(name || '')

// Sits under an attachment row (desktop and mobile).
// - On a combined PDF: says which zip it came from and what was left out.
// - On a zip with no combined PDF yet (uploaded before this existed, or the
//   combine failed): a button to make one.
export default function ZipCombine({ att, attachments = [], canCombine = false, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (att.source_attachment_id || att.combine_note) {
    const zip = attachments.find(a => a.id === att.source_attachment_id)
    return (
      <p className="mt-0.5 ml-2.5 text-[11px] text-text-muted">
        One PDF made from {zip ? zip.file_name : 'the zip'}{att.combine_note ? ` · ${att.combine_note}` : ''}
      </p>
    )
  }

  if (!isZipName(att.file_name) || !canCombine) return null
  if (attachments.some(a => a.source_attachment_id === att.id)) return null

  async function combine() {
    setBusy(true); setError('')
    try {
      await ticketing.combineZip(att.id)
      onDone?.()
    } catch (err) {
      setError(err.message || 'Could not combine the zip')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-1 ml-2.5 flex flex-wrap items-center gap-2">
      <button type="button" onClick={combine} disabled={busy}
        className="px-2 py-1 rounded-md border border-border text-[11px] font-semibold text-text-muted hover:border-wcs-red hover:text-wcs-red disabled:opacity-50">
        {busy ? 'Combining…' : 'Combine into one PDF'}
      </button>
      {error && <span className="text-[11px] text-wcs-red">{error}</span>}
    </div>
  )
}
