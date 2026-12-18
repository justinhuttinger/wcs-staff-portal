// A past practice call opened from Recent calls: the same review screen you
// get when a call ends (score, scores by area, coaching, transcript).
import { useEffect, useState } from 'react'
import { trainingApi } from '../trainingApi'
import { CallReview } from './CallStudio'
import { DIM_LABEL } from './labels'
import { ago } from '../who'

export default function PastCall({ id, onClose, onPractice }) {
  const [call, setCall] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    setCall(null); setErr('')
    trainingApi.getCall(id).then(r => setCall(r.call)).catch(e => setErr(e.message || 'Could not open that call.'))
  }, [id])
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const type = call ? DIM_LABEL(call.call_type || 'call') : ''
  return (
    <div className="tr-modal" role="dialog" aria-modal="true" aria-label="Call review" onClick={onClose}>
      <div className="tr-modal__card tp-card" onClick={e => e.stopPropagation()}>
        <button type="button" className="tr-modal__x" aria-label="Close" onClick={onClose}>&times;</button>
        {err ? <p className="tr-err tr-pad">{err}</p> : !call ? <p className="tp-empty">Loading the call…</p> : (
          <>
            <div className="tr-modal__when tr-muted tr-small">{ago(call.created_at)} · {call.difficulty}</div>
            <CallReview
              result={call}
              typeLabel={type}
              leadName={call.lead_name}
              footer={(
                <>
                  <button type="button" className="tp-btn" onClick={onClose}>Close</button>
                  {onPractice && <button type="button" className="tp-btn tp-btn--red" onClick={onPractice}>Practice a call</button>}
                </>
              )}
            />
          </>
        )}
      </div>
    </div>
  )
}
